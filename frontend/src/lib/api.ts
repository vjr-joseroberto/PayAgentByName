import {
  ApiError,
  type AppConfig,
  type AuditEvent,
  type DemoResult,
  type Invoice,
  type InvoiceStatus,
  type PayeeRow,
  type Review,
  type ScenarioName,
  type SubmitReviewResult,
  type Treasury,
  type TypedDataResponse,
} from '../types';

const RAW_BASE = import.meta.env.VITE_API_URL?.trim();
const BASE = (RAW_BASE || (import.meta.env.DEV ? 'http://localhost:3002/api' : '/api')).replace(/\/$/, '');
const DEMO_TOKEN = import.meta.env.VITE_DEMO_TOKEN;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (DEMO_TOKEN) headers['x-demo-token'] = DEMO_TOKEN;
  let res: Response;
  try {
    res = await fetch(BASE + path, { ...init, headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) } });
  } catch {
    throw new ApiError('NETWORK', 'Cannot reach the backend. Is the API running?', 0);
  }
  const text = await res.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = undefined;
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string; message?: string; details?: unknown } } | undefined)?.error;
    throw new ApiError(err?.code ?? `HTTP_${res.status}`, err?.message ?? res.statusText, res.status, err?.details);
  }
  return body as T;
}

const json = (payload: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(payload) });

export const api = {
  baseUrl: BASE,
  health: () => request<{ ok: boolean; chainId: number; block: string }>('/health'),
  config: () => request<AppConfig>('/config'),
  treasury: () => request<Treasury>('/treasury'),
  payees: () => request<PayeeRow[]>('/payees'),

  invoices: async (status?: InvoiceStatus) => {
    const q = status ? `?status=${status}` : '';
    const data = await request<{ invoices: Invoice[] }>(`/invoices${q}`);
    return data.invoices;
  },
  invoice: (id: string) => request<{ invoice: Invoice; events: AuditEvent[] }>(`/invoices/${encodeURIComponent(id)}`),
  createInvoice: (payload: { ensName: string; amount: string; description: string; dueDate?: string }) =>
    request<Invoice>('/invoices', json(payload)),
  processInvoice: (id: string) => request<Invoice>(`/invoices/${encodeURIComponent(id)}/process`, json({})),

  reviews: async (status?: 'PENDING' | 'APPROVED' | 'CANCELLED') => {
    const q = status ? `?status=${status}` : '';
    const data = await request<{ reviews: Review[] }>(`/reviews${q}`);
    return data.reviews;
  },
  reviewTypedData: (txId: string, action: 'approve' | 'cancel') =>
    request<TypedDataResponse>(`/reviews/${encodeURIComponent(txId)}/typed-data?action=${action}`),
  submitReview: (txId: string, action: 'approve' | 'cancel', signature: string) =>
    request<SubmitReviewResult>(`/reviews/${encodeURIComponent(txId)}/submit`, json({ action, signature })),

  audit: async (opts: { invoiceId?: string; limit?: number } = {}) => {
    const params = new URLSearchParams();
    if (opts.invoiceId) params.set('invoiceId', opts.invoiceId);
    if (opts.limit) params.set('limit', String(opts.limit));
    const q = params.toString();
    const data = await request<{ events: AuditEvent[] }>(`/audit${q ? `?${q}` : ''}`);
    return data.events;
  },

  runScenario: (name: ScenarioName) => request<DemoResult>(`/demo/scenarios/${name}`, json({})),
};
