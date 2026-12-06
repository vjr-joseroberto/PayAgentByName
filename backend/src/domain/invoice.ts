export type Hex = `0x${string}`;
export type Address = `0x${string}`;

export type InvoiceStatus =
  | 'RECEIVED'
  | 'ANALYZED'
  | 'BLOCKED'
  | 'AWAITING_REVIEW'
  | 'READY'
  | 'REJECTED'
  | 'PAYING'
  | 'PAID'
  | 'ONCHAIN_REJECTED'
  | 'ERROR';

export type InvoiceEvent =
  | 'ANALYZE'
  | 'BLOCK'
  | 'AWAIT_REVIEW'
  | 'REVIEW_APPROVED'
  | 'REVIEW_CANCELLED'
  | 'READY'
  | 'START_PAY'
  | 'PAID'
  | 'ONCHAIN_REJECTED'
  | 'FAIL'
  | 'RETRY';

const TRANSITIONS: Record<InvoiceStatus, Partial<Record<InvoiceEvent, InvoiceStatus>>> = {
  RECEIVED: { ANALYZE: 'ANALYZED' },
  ANALYZED: { BLOCK: 'BLOCKED', AWAIT_REVIEW: 'AWAITING_REVIEW', READY: 'READY' },
  AWAITING_REVIEW: { REVIEW_APPROVED: 'READY', REVIEW_CANCELLED: 'REJECTED' },
  READY: { START_PAY: 'PAYING' },
  PAYING: { PAID: 'PAID', ONCHAIN_REJECTED: 'ONCHAIN_REJECTED', FAIL: 'ERROR' },
  ERROR: { RETRY: 'READY' },
  BLOCKED: {},
  REJECTED: {},
  PAID: {},
  ONCHAIN_REJECTED: {},
};

/** Pure state machine: invalid transitions throw. Covered by a transition table in tests (RF-04). */
export function transition(from: InvoiceStatus, event: InvoiceEvent): InvoiceStatus {
  const to = TRANSITIONS[from][event];
  if (!to) throw new Error(`Invalid transition: ${from} --${event}--> ?`);
  return to;
}

export const TERMINAL_STATUSES: readonly InvoiceStatus[] = ['BLOCKED', 'REJECTED', 'PAID', 'ONCHAIN_REJECTED'];

export type Verdict = 'APPROVE' | 'REVIEW' | 'BLOCK';

export type Failure = { code: string; errorName?: string; args?: unknown; message?: string };

export type Invoice = {
  id: string;
  invoiceId: Hex;
  ensName: string;
  amount: bigint;
  description: string;
  dueDate?: string;
  status: InvoiceStatus;
  payee?: Address;
  tokenOut?: Address;
  verdict?: Verdict;
  txHash?: Hex;
  failure?: Failure;
  createdAt: string;
  updatedAt: string;
};
