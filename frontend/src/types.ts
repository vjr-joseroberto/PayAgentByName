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

export type Verdict = 'APPROVE' | 'REVIEW' | 'BLOCK';

export type Failure = { code: string; errorName?: string; args?: unknown; message?: string };

export interface Invoice {
  id: string;
  invoiceId: string;
  ensName: string;
  amount: string;
  description: string;
  dueDate?: string;
  status: InvoiceStatus;
  payee?: string;
  tokenOut?: string;
  verdict?: Verdict;
  txHash?: string;
  explorerUrl?: string;
  failure?: Failure;
  createdAt: string;
  updatedAt: string;
}

export interface AuditEvent {
  id?: number;
  invoiceId?: string | null;
  reviewTxId?: string | null;
  at: string;
  kind: string;
  data: Record<string, unknown>;
  txHash?: string | null;
}

export interface Review {
  txId: string;
  payee: string;
  ensName: string;
  tokens: string[];
  status: 'PENDING' | 'APPROVED' | 'CANCELLED';
  requestTxHash?: string;
  resolveTxHash?: string;
  releaseTime?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppConfig {
  chainId: number;
  explorerBaseUrl: string;
  treasury: string;
  router: string;
  ensParent: string;
  ensResolver: string;
  tokens: {
    usdc: { address: string; symbol: string; decimals: number };
    link: { address: string; symbol: string; decimals: number };
  };
  slippageBps: number;
  llmEnabled: boolean;
  llmModel: string;
}

export interface Treasury {
  chainId: number;
  treasury: string;
  router: string;
  explorerBaseUrl: string;
  tokens: { usdc: string; link: string };
  balances: { usdc: string; link: string; usdcFormatted: string; linkFormatted: string };
  allowance: string;
  allowanceFormatted: string;
  caps: { maxPerPayment: string; dailyCap: string; maxPerPaymentFormatted: string; dailyCapFormatted: string };
  spentToday: string;
  spentTodayFormatted: string;
  roles: Record<'owner' | 'agent' | 'broadcaster' | 'reviewer', { address: string; eth: string }>;
  blockNumber: string;
}

export interface TypedDataResponse {
  domain: { name: string; version: string; chainId: number; verifyingContract: string };
  types: Record<string, ReadonlyArray<{ name: string; type: string }>>;
  primaryType: string;
  message: Record<string, unknown>;
  expectedSigner: string;
}

export type ScenarioName = 'happy-usdc' | 'happy-link-swap' | 'new-payee' | 'scammer' | 'over-cap' | 'duplicate' | 'reviewer-cancels';

export interface DemoResult {
  scenario: ScenarioName;
  invoice?: Invoice;
  reviewTxId?: string;
  duplicate?: { rejected: boolean; errorName?: string; txHash?: string };
}

export interface SubmitReviewResult {
  txHash: string;
  status: 'APPROVED' | 'CANCELLED';
  affectedInvoices: string[];
}

export interface PayeeRow {
  payee: string;
  ensName: string;
  approved: boolean;
  tokens: string[];
}

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
