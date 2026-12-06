import { createPublicClient, http, parseAbi, encodeFunctionData, decodeFunctionResult, namehash, toHex, keccak256, toBytes, type Address, type Hex } from 'viem';
import { packetToBytes } from 'viem/ens';
import { sepolia } from 'viem/chains';
import { addEnsContracts } from '@ensdomains/ensjs';
import { InnerTransactionFailedError } from '@bloxchain/sdk';
import { RPC_URL, UNISWAP_API_KEY } from '../shared/env';
import { publicClient } from '../shared/clients';
import { decodePreference, pickAsset } from '../p4-ens-payment-preference/codec';
import { routerAddr, oneSignature, argsOf } from '../p2-bloxchain-governance/lib';

const ensChain = addEnsContracts(sepolia);
const ensClient = createPublicClient({ chain: ensChain, transport: http(RPC_URL, { retryCount: 8, retryDelay: 2000 }) });
const UR = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes, address)']);
const ENS_READ = parseAbi(['function addr(bytes32) view returns (address)', 'function data(bytes32,string) view returns (bytes)']);
const ROUTER = parseAbi([
  'function pay(bytes32,address,address,uint256,address,uint256,address,bytes) returns (uint256)',
  'function payees(address) view returns (bool approved, bytes32 ensNode)', 'function acceptsToken(address,address) view returns (bool)',
]);
const ROUTER_ERRORS = parseAbi(['error PayeeNotApproved(address)', 'error InsufficientOutput(uint256,uint256)', 'error ExceedsPerPaymentCap(uint256,uint256)', 'error ExceedsDailyCap(uint256,uint256)', 'error InvoiceAlreadyPaid(bytes32)', 'error TokenNotAccepted(address,address)']);
const SEPOLIA = 11155111n;
export const TREASURY_TOKEN = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238' as const; // Circle USDC

export type Invoice = { id: string; ensName: string; amount: bigint }; // amount em unidades do token da tesouraria
export type Outcome =
  | { status: 'PAID'; payee: Address; tokenOut: Address; swapped: boolean }
  | { status: 'NEEDS_APPROVAL' | 'TOKEN_NOT_ACCEPTED' | 'REJECTED_BY_ROUTER' | 'NO_ADDRESS'; reason: string };

async function ensRead(name: string, abi: any, fn: string, args: any[]) {
  const call = encodeFunctionData({ abi, functionName: fn, args: [namehash(name), ...args] } as any);
  const [out] = await ensClient.readContract({ address: ensChain.contracts.ensUniversalResolver.address, abi: UR, functionName: 'resolve', args: [toHex(packetToBytes(name)), call] });
  return decodeFunctionResult({ abi, functionName: fn, data: out } as any);
}

/** Regra determinística: usa a 1ª preferência na Sepolia; sem preferência, paga no token da tesouraria. */
export function chooseToken(prefs: ReturnType<typeof decodePreference>, accepts: (t: Address) => boolean): Address | undefined {
  const onChain = prefs.filter((p) => p.chainId === SEPOLIA && p.token);
  for (const p of onChain) if (accepts(p.token!)) return p.token!;
  return accepts(TREASURY_TOKEN) ? TREASURY_TOKEN : undefined;
}

async function uniswap(path: string, body: unknown) {
  const r = await fetch('https://trade-api.gateway.uniswap.org/v1' + path, { method: 'POST', headers: { 'x-api-key': UNISWAP_API_KEY, 'content-type': 'application/json', 'x-permit2-disabled': 'true' }, body: JSON.stringify(body) });
  const j: any = await r.json();
  if (r.status !== 200) throw new Error(`Uniswap ${path} ${r.status}: ${j.errorCode ?? ''} ${j.detail ?? ''}`);
  return j;
}

export async function payInvoice(inv: Invoice): Promise<Outcome> {
  const payee = (await ensRead(inv.ensName, ENS_READ, 'addr', []).catch(() => null)) as Address | null;
  if (!payee || /^0x0+$/.test(payee)) return { status: 'NO_ADDRESS', reason: `${inv.ensName} não resolve para um endereço` };

  const [approved] = (await publicClient.readContract({ address: routerAddr(), abi: ROUTER, functionName: 'payees', args: [payee] })) as [boolean, Hex];
  if (!approved) return { status: 'NEEDS_APPROVAL', reason: `${payee} não está aprovado; peça revisão (Delayed release + revisor)` };

  const raw = (await ensRead(inv.ensName, ENS_READ, 'data', ['payment-preference']).catch(() => '0x')) as Hex;
  const prefs = (() => { try { return decodePreference(raw); } catch { return []; } })(); // registro malformado = sem preferência
  const accepted = new Map<string, boolean>();
  for (const t of new Set([TREASURY_TOKEN, ...prefs.flatMap((p) => (p.token ? [p.token] : []))]))
    accepted.set(t.toLowerCase(), (await publicClient.readContract({ address: routerAddr(), abi: ROUTER, functionName: 'acceptsToken', args: [payee, t as Address] })) as boolean);
  const tokenOut = chooseToken(prefs, (t) => accepted.get(t.toLowerCase()) === true);
  if (!tokenOut) return { status: 'TOKEN_NOT_ACCEPTED', reason: 'nenhum token da preferência é aceito pelo recebedor aprovado' };

  const invoiceId = keccak256(toBytes(inv.id));
  let swapTarget: Address = '0x0000000000000000000000000000000000000000', swapData: Hex = '0x', minOut = 0n;
  const swapped = tokenOut.toLowerCase() !== TREASURY_TOKEN.toLowerCase();
  if (swapped) {
    const q = await uniswap('/quote', { tokenIn: TREASURY_TOKEN, tokenOut, tokenInChainId: 11155111, tokenOutChainId: 11155111, type: 'EXACT_INPUT', amount: inv.amount.toString(), swapper: routerAddr(), recipient: routerAddr(), slippageTolerance: 3 });
    const sw = await uniswap('/swap', { quote: q.quote });
    swapTarget = sw.swap.to; swapData = sw.swap.data;
    minOut = (BigInt(q.quote.output.amount) * 97n) / 100n;
  }
  const data = argsOf(encodeFunctionData({ abi: ROUTER, functionName: 'pay', args: [invoiceId, payee, TREASURY_TOKEN, inv.amount, tokenOut, minOut, swapTarget, swapData] }));
  const { b, res } = await oneSignature('AGENT', 'pay', routerAddr(), data, 60_000_000n);
  try {
    await b.waitForTransactionAndAssertInner(res, { abi: ROUTER_ERRORS as any });
  } catch (e: any) {
    if (e instanceof InnerTransactionFailedError) return { status: 'REJECTED_BY_ROUTER', reason: `${e.errorName} ${JSON.stringify(e.args, (_, v) => (typeof v === 'bigint' ? v.toString() : v))}` };
    throw e;
  }
  return { status: 'PAID', payee, tokenOut, swapped };
}
