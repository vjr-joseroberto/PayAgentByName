export const ERROR_LABELS: Record<string, string> = {
  PayeeNotApproved: 'Payee not approved',
  TokenNotAccepted: 'Payee does not accept this token',
  InvoiceAlreadyPaid: 'Invoice already paid',
  LimitNotSet: 'Payment limit is not configured',
  ExceedsPerPaymentCap: 'Above the per-payment cap',
  ExceedsDailyCap: 'Daily limit reached',
  SwapTargetNotAllowed: 'Swap target is not allowed',
  SwapFailed: 'Swap execution failed',
  InsufficientOutput: 'Swap output diverted or too low',
  ZeroAddress: 'Zero address',
  NO_ADDRESS: 'ENS name does not resolve',
  TOKEN_NOT_ACCEPTED: 'No preferred token accepted',
  RULES_BLOCK: 'Blocked by deterministic rules',
  UNISWAP_UNAVAILABLE: 'Uniswap is unavailable',
  UNISWAP_NO_ROUTE: 'No swap route',
  UNISWAP_TARGET_NOT_ALLOWED: 'Swap target is not allowed',
  UNISWAP_UNAUTHORIZED: 'Uniswap API key rejected',
  INFRA_ERROR: 'Infrastructure error — retry',
};

export function labelForError(name?: string): string {
  if (!name) return 'Payment rejected by the governed account';
  return ERROR_LABELS[name] ?? 'Payment rejected by the governed account';
}

export const STATUS_LABEL: Record<string, string> = {
  RECEIVED: 'Received',
  ANALYZED: 'Analyzed',
  BLOCKED: 'Blocked',
  AWAITING_REVIEW: 'Awaiting review',
  READY: 'Ready',
  REJECTED: 'Cancelled',
  PAYING: 'Paying',
  PAID: 'Paid',
  ONCHAIN_REJECTED: 'Rejected on-chain',
  ERROR: 'Error',
  PENDING: 'Pending',
  APPROVED: 'Approved',
  CANCELLED: 'Cancelled',
};

export type Tone = 'ok' | 'warn' | 'bad' | 'brand' | 'muted';

export function statusTone(status: string): Tone {
  switch (status) {
    case 'PAID':
    case 'APPROVED':
      return 'ok';
    case 'AWAITING_REVIEW':
    case 'READY':
    case 'PAYING':
    case 'PENDING':
    case 'ONCHAIN_REJECTED':
      return 'warn';
    case 'BLOCKED':
    case 'REJECTED':
    case 'ERROR':
    case 'CANCELLED':
      return 'bad';
    case 'ANALYZED':
      return 'brand';
    default:
      return 'muted';
  }
}

export const TONE_CLASSES: Record<Tone, string> = {
  ok: 'border-ok/30 bg-ok/10 text-ok',
  warn: 'border-warn/30 bg-warn/10 text-warn',
  bad: 'border-bad/30 bg-bad/10 text-bad',
  brand: 'border-brand/30 bg-brand/10 text-brand',
  muted: 'border-line bg-bg2/70 text-text1',
};
