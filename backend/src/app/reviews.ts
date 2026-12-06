import { keccak256, toBytes } from 'viem';
import { getStore, type Review } from '../adapters/store.js';
import * as bx from '../adapters/bloxchain.js';
import { DomainError } from '../domain/errors.js';
import type { Invoice } from '../domain/invoice.js';
import { record } from './audit.js';
import { toJsonSafe } from '../domain/json.js';

export async function requestPayeeReview(inv: Invoice, payee: `0x${string}`, tokens: `0x${string}`[]): Promise<Review> {
  const existing = getStore()
    .listReviews('PENDING')
    .find((r) => r.payee.toLowerCase() === payee.toLowerCase());
  if (existing) return existing;

  const { txId, hash } = await bx.requestPayeeReview(payee, keccak256(toBytes(inv.ensName)), tokens);
  const tx = await bx.readTransaction(txId).catch(() => undefined);
  const now = new Date().toISOString();
  const review: Review = {
    txId: txId.toString(),
    payee,
    ensName: inv.ensName,
    tokens,
    status: 'PENDING',
    requestTxHash: hash,
    releaseTime: tx ? tx.releaseTime.toString() : null,
    createdAt: now,
    updatedAt: now,
  };
  getStore().insertReview(review);
  record(
    'review.requested',
    { payee, ensName: inv.ensName, tokens, txId: txId.toString(), releaseTime: review.releaseTime },
    { invoiceId: inv.id, reviewTxId: review.txId, txHash: hash },
  );
  return review;
}

export async function listReviews(status?: 'PENDING' | 'APPROVED' | 'CANCELLED'): Promise<Review[]> {
  return getStore().listReviews(status);
}

export async function buildReviewTypedData(txId: string, action: 'approve' | 'cancel') {
  const review = getStore().getReview(txId);
  if (!review) throw new DomainError('REVIEW_NOT_FOUND', `review ${txId} not found`);
  if (review.status !== 'PENDING') throw new DomainError('REVIEW_ALREADY_RESOLVED', `review ${txId} is ${review.status}`);

  const { typedData, params } = await bx.buildReviewTypedData(BigInt(txId), action);
  getStore().updateReview(txId, { paramsJson: JSON.stringify(params) });
  record('review.typed', { action, expectedSigner: typedData.expectedSigner }, { reviewTxId: txId });
  // The signed payload carries bigint fields (txId, gasLimit, deadline…); HTTP needs decimal strings.
  return toJsonSafe(typedData) as typeof typedData;
}

export async function submitReview(txId: string, action: 'approve' | 'cancel', signature: `0x${string}`) {
  const review = getStore().getReview(txId);
  if (!review) throw new DomainError('REVIEW_NOT_FOUND', `review ${txId} not found`);
  if (review.status !== 'PENDING') throw new DomainError('REVIEW_ALREADY_RESOLVED', `review ${txId} is ${review.status}`);
  if (!review.paramsJson) throw new DomainError('INVALID_STATE', 'request typed data before submitting a signature');

  let result: { hash: `0x${string}` };
  try {
    result = await bx.submitReviewSignature({
      txId: BigInt(txId),
      action,
      signature,
      params: JSON.parse(review.paramsJson),
    });
  } catch (e) {
    record('review.failed', { action, message: e instanceof Error ? e.message : String(e) }, { reviewTxId: txId });
    throw e;
  }

  const status = action === 'approve' ? 'APPROVED' : 'CANCELLED';
  getStore().updateReview(txId, { status, resolveTxHash: result.hash });
  record(
    action === 'approve' ? 'review.executed' : 'review.cancelled',
    { action, signer: review.payee },
    { reviewTxId: txId, txHash: result.hash },
  );

  const affected: string[] = [];
  const invoices = getStore()
    .invoicesForPayee(review.payee)
    .filter((i) => i.status === 'AWAITING_REVIEW');

  for (const inv of invoices) {
    inv.status = action === 'approve' ? 'READY' : 'REJECTED';
    inv.updatedAt = new Date().toISOString();
    getStore().saveInvoice(inv);
    affected.push(inv.id);
    record(
      action === 'approve' ? 'invoice.review_approved' : 'invoice.review_cancelled',
      { payee: review.payee },
      { invoiceId: inv.id, txHash: result.hash },
    );
    if (action === 'approve') {
      // Resume the agent in the background; the UI polls the invoice status.
      void import('./processInvoice.js')
        .then(({ processInvoice }) => processInvoice(inv.id))
        .catch((e) => record('pay.error', { message: e instanceof Error ? e.message : String(e) }, { invoiceId: inv.id }));
    }
  }

  return { txHash: result.hash, status, affectedInvoices: affected };
}
