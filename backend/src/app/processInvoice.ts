import { decodeEventLog, formatUnits, keccak256, toBytes, type Address, type Hex } from 'viem';
import { InnerTransactionFailedError } from '@bloxchain/sdk';
import { config } from '../config.js';
import { getStore } from '../adapters/store.js';
import { resolveEnsName } from '../adapters/ens.js';
import { quoteAndBuild } from '../adapters/uniswap.js';
import * as bx from '../adapters/bloxchain.js';
import { ROUTER_ABI, readAcceptsToken, readCaps, readInvoicePaid, readPayee, readSpentToday } from '../adapters/router.js';
import { analyzeInvoice } from '../adapters/llm.js';
import { combine, ruleVerdict } from '../domain/verdict.js';
import { chooseToken } from '../domain/tokenChoice.js';
import { labelForError, DomainError } from '../domain/errors.js';
import { record } from './audit.js';
import { getInvoice } from './invoices.js';
import { requestPayeeReview } from './reviews.js';
import type { Invoice, Verdict } from '../domain/invoice.js';

const ZERO: Address = '0x0000000000000000000000000000000000000000';
const USDC = config.addresses.usdc as Address;
const LINK = config.addresses.link as Address;
const ROUTER = config.addresses.router as Address;
const TERMINAL = new Set(['PAID', 'BLOCKED', 'REJECTED', 'ONCHAIN_REJECTED', 'PAYING', 'AWAITING_REVIEW']);

export type ProcessOptions = {
  /** Demo-only: send the on-chain call even when rules say BLOCK / the payee is not approved. */
  forceOnchain?: boolean;
  /** Demo-only: pin the payee token instead of following the ENS preference. */
  forceTokenOut?: Address;
};

const tokenSymbol = (t: string) => (t.toLowerCase() === USDC.toLowerCase() ? 'USDC' : t.toLowerCase() === LINK.toLowerCase() ? 'LINK' : t);
const unique = <T>(xs: T[]) => [...new Set(xs.map((x) => (typeof x === 'string' ? x.toLowerCase() : x)))] as T[];

function persist(inv: Invoice) {
  inv.updatedAt = new Date().toISOString();
  getStore().saveInvoice(inv);
}

function sanitize(value: unknown): unknown {
  try {
    return JSON.parse(JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));
  } catch {
    return String(value);
  }
}

function parsePaid(receipt: { logs: readonly { address: string; data: Hex; topics: Hex[] }[] }): bigint | undefined {
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== ROUTER.toLowerCase()) continue;
    try {
      const decoded = decodeEventLog({ abi: ROUTER_ABI, eventName: 'Paid', data: log.data, topics: log.topics as [Hex, ...Hex[]] });
      if (decoded.eventName === 'Paid') return (decoded.args as { amountOut: bigint }).amountOut;
    } catch {
      // not a Paid log
    }
  }
  return undefined;
}

/** Main use case: analyze an invoice and, if allowed, pay it through the governed treasury. */
export async function processInvoice(id: string, opts: ProcessOptions = {}): Promise<Invoice> {
  const inv = getInvoice(id);
  if (TERMINAL.has(inv.status)) {
    throw new DomainError('INVALID_STATE', `invoice ${id} is ${inv.status}`);
  }
  if (inv.status === 'ERROR') inv.status = 'READY';
  const isReady = inv.status === 'READY';
  if (!isReady) {
    inv.status = 'ANALYZED';
    persist(inv);
  }

  const ens = await resolveEnsName(inv.ensName);
  record(
    'ens.resolved',
    {
      payee: ens.address ?? null,
      preferences: ens.preferences.entries,
      preference: ens.preferences.status,
      source: ens.source,
    },
    { invoiceId: inv.id },
  );

  if (!ens.address) {
    if (!isReady) {
      inv.status = 'BLOCKED';
      inv.verdict = 'BLOCK';
      inv.failure = { code: 'NO_ADDRESS', message: `${inv.ensName} does not resolve to an address` };
      persist(inv);
      record('invoice.blocked', { code: 'NO_ADDRESS' }, { invoiceId: inv.id });
    }
    return inv;
  }
  inv.payee = ens.address;

  const preferences = ens.preferences.entries;
  const candidates = unique<Address>([USDC, ...preferences.flatMap((p) => (p.token ? [p.token as Address] : []))]);
  const accepted = new Map<string, boolean>();
  for (const token of candidates) {
    accepted.set(token.toLowerCase(), await readAcceptsToken(ens.address, token));
  }
  const hasAcceptedToken = candidates.some((t) => accepted.get(t.toLowerCase()) === true);

  const [payeeState, caps, alreadyPaid, spentToday] = await Promise.all([
    readPayee(ens.address),
    readCaps(USDC),
    readInvoicePaid(inv.invoiceId),
    readSpentToday(USDC),
  ]);
  const dueDateValid = !inv.dueDate || !Number.isNaN(Date.parse(inv.dueDate));
  const previousPayments = getStore().invoicesForPayee(ens.address).filter((i) => i.status === 'PAID').length;

  const llm = await analyzeInvoice({
    ensName: inv.ensName,
    payee: ens.address,
    amount: formatUnits(inv.amount, 6),
    token: 'USDC',
    description: inv.description,
    dueDate: inv.dueDate,
    payeeKnown: payeeState.approved,
    previousPaymentsToPayee: previousPayments,
    limits: {
      perPayment: formatUnits(caps.maxPerPayment, 6),
      daily: formatUnits(caps.dailyCap, 6),
      spentToday: formatUnits(spentToday, 6),
    },
    ensSignals: {
      hasPreference: preferences.length > 0,
      preferredToken: preferences.find((p) => p.token)?.token ? tokenSymbol(preferences.find((p) => p.token)!.token!) : undefined,
    },
  });
  const llmVerdict: Verdict | undefined = llm.analysis?.suggestedVerdict;
  record(
    llm.analysis ? 'llm.analysis' : 'llm.unavailable',
    llm.analysis
      ? { ...llm.analysis, model: llm.model, latencyMs: llm.latencyMs }
      : { reason: llm.unavailableReason, model: llm.model, latencyMs: llm.latencyMs },
    { invoiceId: inv.id },
  );

  const rules = ruleVerdict({
    amount: inv.amount,
    maxPerPayment: caps.maxPerPayment > 0n ? caps.maxPerPayment : undefined,
    hasAddress: true,
    alreadyPaid,
    payeeApproved: payeeState.approved,
    hasAcceptedToken,
    dueDateValid,
  });
  const final = combine(llmVerdict, rules);
  inv.verdict = final;
  persist(inv);
  record('verdict', { llm: llmVerdict ?? null, rules, final }, { invoiceId: inv.id });

  if (!isReady) {
    if (final === 'BLOCK' && !opts.forceOnchain) {
      inv.status = 'BLOCKED';
      inv.failure = { code: 'RULES_BLOCK', message: 'Deterministic rules blocked this payment' };
      persist(inv);
      record('invoice.blocked', { code: 'RULES_BLOCK' }, { invoiceId: inv.id });
      return inv;
    }
    if (!payeeState.approved && !opts.forceOnchain) {
      const tokensToApprove = unique<Address>([USDC, ...preferences.flatMap((p) => (p.token ? [p.token as Address] : []))]);
      const review = await requestPayeeReview(inv, ens.address, tokensToApprove);
      inv.status = 'AWAITING_REVIEW';
      persist(inv);
      record('invoice.awaiting_review', { reviewTxId: review.txId }, { invoiceId: inv.id });
      return inv;
    }
  }

  const tokenOut = opts.forceTokenOut ?? chooseToken(preferences, (t) => accepted.get(t.toLowerCase()) === true, USDC);
  if (!tokenOut) {
    inv.status = 'BLOCKED';
    inv.failure = { code: 'TOKEN_NOT_ACCEPTED', message: 'No preferred token is accepted by the approved payee' };
    persist(inv);
    return inv;
  }
  inv.tokenOut = tokenOut;

  let swapTarget: Address = ZERO;
  let swapData: Hex = '0x';
  let minOut = 0n;
  if (tokenOut.toLowerCase() !== USDC.toLowerCase()) {
    try {
      const plan = await quoteAndBuild({ tokenIn: USDC, tokenOut, amountIn: inv.amount, router: ROUTER, slippageBps: config.slippageBps });
      swapTarget = plan.target;
      swapData = plan.data;
      minOut = plan.minOut;
      record(
        'uniswap.quote',
        { quoted: plan.quotedOut.toString(), minOut: plan.minOut.toString(), swapTarget: plan.target, requestId: plan.requestId, route: plan.route },
        { invoiceId: inv.id },
      );
    } catch (e) {
      const err = e instanceof DomainError ? e : new DomainError('UNISWAP_UNAVAILABLE', e instanceof Error ? e.message : String(e));
      inv.status = 'BLOCKED';
      inv.failure = { code: err.code, message: err.message };
      persist(inv);
      record('uniswap.unavailable', { code: err.code, message: err.message }, { invoiceId: inv.id });
      return inv;
    }
  }

  inv.status = 'PAYING';
  persist(inv);

  try {
    const { hash, receipt } = await bx.pay({
      invoiceId: inv.invoiceId,
      payee: ens.address,
      tokenIn: USDC,
      amountIn: inv.amount,
      tokenOut,
      minOut,
      swapTarget,
      swapData,
    });
    inv.txHash = hash;
    persist(inv);
    record('pay.submitted', { tokenIn: USDC, tokenOut, amountIn: inv.amount.toString(), minOut: minOut.toString() }, { invoiceId: inv.id, txHash: hash });

    const amountOut = parsePaid(receipt as never);
    if (amountOut === undefined) throw new Error('internal status COMPLETED but Paid event was not found');

    inv.status = 'PAID';
    inv.failure = undefined;
    persist(inv);
    record('pay.completed', { amountOut: amountOut.toString(), gasUsed: receipt.gasUsed.toString(), tokenOut }, { invoiceId: inv.id, txHash: hash });
    return inv;
  } catch (e) {
    const txHash = (e as { txHash?: Hex }).txHash ?? inv.txHash;
    if (txHash) inv.txHash = txHash;

    const errorName = (e as { errorName?: string }).errorName;
    if (e instanceof InnerTransactionFailedError || errorName) {
      inv.status = 'ONCHAIN_REJECTED';
      inv.failure = {
        code: 'ONCHAIN_REJECTED',
        errorName,
        args: sanitize((e as { args?: unknown }).args),
        message: errorName ? labelForError(errorName) : 'Payment rejected by the governed account',
      };
      persist(inv);
      record('pay.rejected', { errorName, args: inv.failure.args }, { invoiceId: inv.id, txHash });
    } else {
      inv.status = 'ERROR';
      inv.failure = { code: 'INFRA_ERROR', message: e instanceof Error ? e.message : String(e) };
      persist(inv);
      record('pay.error', { message: inv.failure.message }, { invoiceId: inv.id });
    }
    return inv;
  }
}
