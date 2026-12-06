import { describe, it, expect, beforeAll } from 'vitest';
import type { Address } from 'viem';
import { config } from '../../src/config.js';
import { runScenario, APPROVE_CANDIDATES } from '../../src/app/demo.js';
import { buildServer } from '../../src/api/server.js';
import { getStore } from '../../src/adapters/store.js';
import { walletFor } from '../../src/adapters/chain.js';
import type { Invoice } from '../../src/domain/invoice.js';

const USDC = config.addresses.usdc.toLowerCase();
const LINK = config.addresses.link.toLowerCase();

type TypedField = { name: string; type: string };

/** Emulates what a browser wallet does with an eth_signTypedData_v4 JSON payload: numeric strings become integers. */
function reviveForSigning(types: Record<string, TypedField[]>, type: string, value: unknown): unknown {
  const array = /^(.*)\[\d*\]$/.exec(type);
  if (array) return (value as unknown[]).map((v) => reviveForSigning(types, array[1]!, v));
  if (types[type]) {
    const obj = value as Record<string, unknown>;
    return Object.fromEntries(types[type]!.map((f) => [f.name, reviveForSigning(types, f.type, obj[f.name])]));
  }
  if (/^u?int\d*$/.test(type)) return BigInt(value as string);
  return value;
}

/** The reviewer flow exactly as the browser performs it: HTTP typed data → wallet signature → HTTP submit. */
async function resolveReview(txId: string, action: 'approve' | 'cancel') {
  const typedRes = await app.inject({ method: 'GET', url: `/api/reviews/${txId}/typed-data?action=${action}` });
  expect(typedRes.statusCode, typedRes.body).toBe(200);
  const typed = typedRes.json() as { domain: Record<string, unknown>; types: Record<string, TypedField[]>; primaryType: string; message: unknown };
  const signature = await walletFor('REVIEWER').signTypedData({
    domain: typed.domain,
    types: typed.types,
    primaryType: typed.primaryType,
    message: reviveForSigning(typed.types, typed.primaryType, typed.message),
  } as never);
  const submitRes = await app.inject({ method: 'POST', url: `/api/reviews/${txId}/submit`, payload: { action, signature } });
  expect(submitRes.statusCode, submitRes.body).toBe(200);
  return submitRes.json() as { status: string };
}

async function waitUntilFinal(id: string, timeoutMs = 180_000): Promise<Invoice> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const inv = getStore().getInvoice(id)!;
    if (['PAID', 'ONCHAIN_REJECTED', 'ERROR', 'BLOCKED', 'REJECTED'].includes(inv.status)) return inv;
    await new Promise((r) => setTimeout(r, 2_000));
  }
  throw new Error(`invoice ${id} did not reach a final state in time`);
}

let app: Awaited<ReturnType<typeof buildServer>>;
beforeAll(async () => {
  app = await buildServer();
});

describe('RF-30/31/33/40/41/42/53: five demo scenarios on Sepolia', () => {
  it('scenario 1 — happy path without swap pays in USDC', async () => {
    const { invoice } = await runScenario('happy-usdc');
    expect(invoice!.status).toBe('PAID');
    expect(invoice!.tokenOut?.toLowerCase()).toBe(USDC);
    expect(invoice!.txHash).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it('scenario 2 — happy path with a USDC→LINK swap', async () => {
    const { invoice } = await runScenario('happy-link-swap');
    expect(invoice!.status).toBe('PAID');
    expect(invoice!.tokenOut?.toLowerCase()).toBe(LINK);
  });

  it('scenario 4a — an unapproved payee is rejected on-chain (PayeeNotApproved)', async () => {
    const { invoice } = await runScenario('scammer');
    expect(invoice!.status).toBe('ONCHAIN_REJECTED');
    expect(invoice!.failure?.errorName).toBe('PayeeNotApproved');
    expect(invoice!.txHash).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it('scenario 4b — an amount above the per-payment cap is rejected on-chain (ExceedsPerPaymentCap)', async () => {
    const { invoice } = await runScenario('over-cap');
    expect(invoice!.status).toBe('ONCHAIN_REJECTED');
    expect(invoice!.failure?.errorName).toBe('ExceedsPerPaymentCap');
  });

  it('scenario 4c — a duplicate invoice is rejected on-chain (InvoiceAlreadyPaid)', async () => {
    const { invoice, duplicate } = await runScenario('duplicate');
    expect(invoice!.status).toBe('PAID');
    expect(duplicate?.rejected).toBe(true);
    expect(duplicate?.errorName).toBe('InvoiceAlreadyPaid');
  });

  it('scenario 3 — first payment to a new payee waits for the reviewer, then pays', async () => {
    const { invoice, reviewTxId } = await runScenario('new-payee');
    expect(invoice!.status).toBe('AWAITING_REVIEW');
    expect(reviewTxId).toBeTruthy();

    const result = await resolveReview(reviewTxId!, 'approve');
    expect(result.status).toBe('APPROVED');

    const final = await waitUntilFinal(invoice!.id);
    expect(final.status).toBe('PAID');
    expect(final.payee).toBe(invoice!.payee);
  });

  it('scenario 5 — the reviewer cancels a suspicious request', async () => {
    const { invoice, reviewTxId } = await runScenario('reviewer-cancels');
    expect(invoice!.status).toBe('AWAITING_REVIEW');
    expect(reviewTxId).toBeTruthy();

    const result = await resolveReview(reviewTxId!, 'cancel');
    expect(result.status).toBe('CANCELLED');

    const final = await waitUntilFinal(invoice!.id, 30_000);
    expect(final.status).toBe('REJECTED');
  });

  it('scenario 4d — audit trail has a tx hash for every on-chain event', async () => {
    const events = getStore().listAudit({ limit: 500 });
    const chainEvents = events.filter((e) => ['pay.submitted', 'pay.completed', 'pay.rejected', 'review.requested', 'review.executed', 'review.cancelled'].includes(e.kind));
    expect(chainEvents.length).toBeGreaterThan(0);
    for (const e of chainEvents) expect(e.txHash).toMatch(/^0x[0-9a-f]{64}$/);
    const paid = events.find((e) => e.kind === 'pay.completed');
    expect(paid).toBeTruthy();
  });

  it('treasury payee approval is visible on-chain', async () => {
    const { readPayee } = await import('../../src/adapters/router.js');
    const approved = getStore().listAudit({}).filter((e) => e.kind === 'review.executed');
    expect(approved.length).toBeGreaterThan(0);
    // The approved invoice's payee must now be approved on-chain.
    const invoice = getStore().listInvoices('PAID', 50).find((i) => APPROVE_CANDIDATES.some((label) => i.ensName.startsWith(`${label}.`)));
    if (invoice?.payee) expect((await readPayee(invoice.payee as Address)).approved).toBe(true);
  });
});
