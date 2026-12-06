import { getStore } from '../adapters/store.js';

export function record(
  kind: string,
  data: unknown,
  opts: { invoiceId?: string; reviewTxId?: string; txHash?: string } = {},
): void {
  getStore().addAudit({
    at: new Date().toISOString(),
    kind,
    data,
    invoiceId: opts.invoiceId,
    reviewTxId: opts.reviewTxId,
    txHash: opts.txHash,
  });
}
