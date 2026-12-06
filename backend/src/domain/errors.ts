export type DomainErrorCode =
  | 'NO_ADDRESS'
  | 'TOKEN_NOT_ACCEPTED'
  | 'ONCHAIN_REJECTED'
  | 'UNISWAP_UNAVAILABLE'
  | 'UNISWAP_NO_ROUTE'
  | 'UNISWAP_TARGET_NOT_ALLOWED'
  | 'UNISWAP_UNAUTHORIZED'
  | 'REVIEW_NOT_FOUND'
  | 'REVIEW_ALREADY_RESOLVED'
  | 'INVOICE_NOT_FOUND'
  | 'INVALID_STATE'
  | 'INFRA_ERROR'
  | 'LLM_UNAVAILABLE';

export class DomainError extends Error {
  constructor(readonly code: DomainErrorCode, message: string, readonly details?: unknown) {
    super(message);
    this.name = 'DomainError';
  }
}

const LABELS: Record<string, string> = {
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
};

/** Map a contract error name to a human label (RF-33 / RNF-05). */
export function labelForError(name: string): string {
  return LABELS[name] ?? 'Payment rejected by the governed account';
}

export function isKnownRouterError(name: string | undefined): name is keyof typeof LABELS {
  return !!name && name in LABELS;
}
