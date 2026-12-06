import type { Address, Hex } from 'viem';
import { config } from '../config.js';
import { DomainError } from '../domain/errors.js';
import { minOut as computeMinOut } from '../domain/amounts.js';
import { readSwapTargetAllowed } from './router.js';

const BASE = 'https://trade-api.gateway.uniswap.org/v1';

export type SwapPlan = {
  target: Address;
  data: Hex;
  quotedOut: bigint;
  minOut: bigint;
  requestId?: string;
  route: string;
};

type ApiResponse = { status: number; json: Record<string, unknown> };

async function api(path: string, body: unknown): Promise<ApiResponse> {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: {
      'x-api-key': config.uniswapApiKey,
      'content-type': 'application/json',
      'x-permit2-disabled': 'true',
      'X-Agent-Info': 'payagentbyname-payment-agent',
    },
    body: JSON.stringify(body),
  });
  let json: Record<string, unknown>;
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    json = {};
  }
  return { status: res.status, json };
}

const num = (v: unknown) => (typeof v === 'number' ? v : undefined);
const record = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : undefined);

/** Quote + calldata from the Uniswap API, validated against the Router allowlist. RF-31. */
export async function quoteAndBuild(params: {
  tokenIn: Address;
  tokenOut: Address;
  amountIn: bigint;
  router: Address;
  slippageBps: number;
}): Promise<SwapPlan> {
  const quoteRes = await api('/quote', {
    tokenIn: params.tokenIn,
    tokenOut: params.tokenOut,
    tokenInChainId: config.chainId,
    tokenOutChainId: config.chainId,
    type: 'EXACT_INPUT',
    amount: params.amountIn.toString(),
    swapper: params.router,
    recipient: params.router,
    slippageTolerance: params.slippageBps / 100,
  });

  if (quoteRes.status === 401 || quoteRes.status === 403) {
    throw new DomainError('UNISWAP_UNAUTHORIZED', 'Uniswap API key rejected');
  }
  if (quoteRes.status !== 200) {
    const detail = String(quoteRes.json.detail ?? quoteRes.json.errorCode ?? '');
    throw new DomainError('UNISWAP_NO_ROUTE', `Uniswap quote failed (${quoteRes.status}): ${detail}`);
  }
  if (quoteRes.json.routing !== 'CLASSIC') {
    throw new DomainError('UNISWAP_NO_ROUTE', `Unsupported routing ${String(quoteRes.json.routing)}`);
  }
  const quote = record(quoteRes.json.quote);
  const output = record(quote?.output);
  const quotedOut = BigInt(String(output?.amount ?? '0'));
  if (quotedOut <= 0n) throw new DomainError('UNISWAP_NO_ROUTE', 'Uniswap returned an empty quote');

  const swapRes = await api('/swap', { quote: quoteRes.json.quote });
  if (swapRes.status !== 200) {
    throw new DomainError('UNISWAP_UNAVAILABLE', `Uniswap swap failed (${swapRes.status})`);
  }
  const swap = record(swapRes.json.swap);
  const target = swap?.to as Address | undefined;
  const data = swap?.data as Hex | undefined;
  if (!target || !data) throw new DomainError('UNISWAP_UNAVAILABLE', 'Uniswap returned no swap calldata');

  if (!(await readSwapTargetAllowed(target))) {
    throw new DomainError('UNISWAP_TARGET_NOT_ALLOWED', `Swap target ${target} is not in the Router allowlist`);
  }

  return {
    target,
    data,
    quotedOut,
    minOut: computeMinOut(quotedOut, params.slippageBps),
    requestId: typeof quoteRes.json.requestId === 'string' ? quoteRes.json.requestId : undefined,
    route: 'CLASSIC',
  };
}

export { num };
