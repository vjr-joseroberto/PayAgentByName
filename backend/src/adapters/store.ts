import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { config } from '../config.js';
import type { Invoice, InvoiceStatus } from '../domain/invoice.js';

export type AuditEvent = {
  id?: number;
  invoiceId?: string | null;
  reviewTxId?: string | null;
  at: string;
  kind: string;
  data: unknown;
  txHash?: string | null;
};

export type ReviewStatus = 'PENDING' | 'APPROVED' | 'CANCELLED';

export type Review = {
  txId: string;
  payee: string;
  ensName: string;
  tokens: string[];
  status: ReviewStatus;
  requestTxHash?: string | null;
  resolveTxHash?: string | null;
  releaseTime?: string | null;
  paramsJson?: string | null;
  createdAt: string;
  updatedAt: string;
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL UNIQUE, ens_name TEXT NOT NULL,
  amount TEXT NOT NULL, description TEXT, due_date TEXT, status TEXT NOT NULL,
  payee TEXT, token_out TEXT, verdict TEXT, tx_hash TEXT,
  failure_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_id TEXT, review_tx_id TEXT,
  at TEXT NOT NULL, kind TEXT NOT NULL, data_json TEXT NOT NULL, tx_hash TEXT
);
CREATE TABLE IF NOT EXISTS reviews (
  tx_id TEXT PRIMARY KEY, payee TEXT NOT NULL, ens_name TEXT NOT NULL,
  tokens_json TEXT NOT NULL, status TEXT NOT NULL,
  request_tx_hash TEXT, resolve_tx_hash TEXT, release_time TEXT, params_json TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_invoice ON audit_events(invoice_id, id);
`;

const bigintReplacer = (_k: string, v: unknown) => (typeof v === 'bigint' ? v.toString() : v);

function rowToInvoice(r: Record<string, unknown>): Invoice {
  return {
    id: String(r.id),
    invoiceId: String(r.invoice_id) as Invoice['invoiceId'],
    ensName: String(r.ens_name),
    amount: BigInt(String(r.amount)),
    description: String(r.description ?? ''),
    dueDate: r.due_date ? String(r.due_date) : undefined,
    status: String(r.status) as InvoiceStatus,
    payee: r.payee ? (String(r.payee) as Invoice['payee']) : undefined,
    tokenOut: r.token_out ? (String(r.token_out) as Invoice['tokenOut']) : undefined,
    verdict: r.verdict ? (String(r.verdict) as Invoice['verdict']) : undefined,
    txHash: r.tx_hash ? (String(r.tx_hash) as Invoice['txHash']) : undefined,
    failure: r.failure_json ? JSON.parse(String(r.failure_json)) : undefined,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function rowToReview(r: Record<string, unknown>): Review {
  return {
    txId: String(r.tx_id),
    payee: String(r.payee),
    ensName: String(r.ens_name),
    tokens: JSON.parse(String(r.tokens_json)),
    status: String(r.status) as ReviewStatus,
    requestTxHash: r.request_tx_hash ? String(r.request_tx_hash) : undefined,
    resolveTxHash: r.resolve_tx_hash ? String(r.resolve_tx_hash) : undefined,
    releaseTime: r.release_time ? String(r.release_time) : undefined,
    paramsJson: r.params_json ? String(r.params_json) : undefined,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export class Store {
  readonly db: DatabaseSync;

  constructor(readonly path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(SCHEMA);
  }

  close() {
    this.db.close();
  }

  insertInvoice(inv: Invoice) {
    this.db
      .prepare(
        `INSERT INTO invoices (id, invoice_id, ens_name, amount, description, due_date, status, payee, token_out, verdict, tx_hash, failure_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        inv.id,
        inv.invoiceId,
        inv.ensName,
        inv.amount.toString(),
        inv.description,
        inv.dueDate ?? null,
        inv.status,
        inv.payee ?? null,
        inv.tokenOut ?? null,
        inv.verdict ?? null,
        inv.txHash ?? null,
        inv.failure ? JSON.stringify(inv.failure, bigintReplacer) : null,
        inv.createdAt,
        inv.updatedAt,
      );
  }

  saveInvoice(inv: Invoice) {
    this.db
      .prepare(
        `UPDATE invoices SET status = ?, payee = ?, token_out = ?, verdict = ?, tx_hash = ?, failure_json = ?, updated_at = ? WHERE id = ?`,
      )
      .run(
        inv.status,
        inv.payee ?? null,
        inv.tokenOut ?? null,
        inv.verdict ?? null,
        inv.txHash ?? null,
        inv.failure ? JSON.stringify(inv.failure, bigintReplacer) : null,
        inv.updatedAt,
        inv.id,
      );
  }

  getInvoice(id: string): Invoice | undefined {
    const row = this.db.prepare('SELECT * FROM invoices WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? rowToInvoice(row) : undefined;
  }

  listInvoices(status?: InvoiceStatus, limit = 100): Invoice[] {
    const rows = status
      ? (this.db.prepare('SELECT * FROM invoices WHERE status = ? ORDER BY created_at DESC LIMIT ?').all(status, limit) as Record<string, unknown>[])
      : (this.db.prepare('SELECT * FROM invoices ORDER BY created_at DESC LIMIT ?').all(limit) as Record<string, unknown>[]);
    return rows.map(rowToInvoice);
  }

  invoicesForPayee(payee: string): Invoice[] {
    const rows = this.db.prepare('SELECT * FROM invoices WHERE lower(payee) = lower(?)').all(payee) as Record<string, unknown>[];
    return rows.map(rowToInvoice);
  }

  addAudit(e: AuditEvent): number {
    const result = this.db
      .prepare('INSERT INTO audit_events (invoice_id, review_tx_id, at, kind, data_json, tx_hash) VALUES (?, ?, ?, ?, ?, ?)')
      .run(e.invoiceId ?? null, e.reviewTxId ?? null, e.at, e.kind, JSON.stringify(e.data, bigintReplacer), e.txHash ?? null);
    return Number(result.lastInsertRowid);
  }

  listAudit(opts: { invoiceId?: string; reviewTxId?: string; limit?: number } = {}): AuditEvent[] {
    const limit = opts.limit ?? 200;
    let rows: Record<string, unknown>[];
    if (opts.invoiceId) {
      rows = this.db.prepare('SELECT * FROM audit_events WHERE invoice_id = ? ORDER BY id ASC LIMIT ?').all(opts.invoiceId, limit) as Record<string, unknown>[];
    } else if (opts.reviewTxId) {
      rows = this.db.prepare('SELECT * FROM audit_events WHERE review_tx_id = ? ORDER BY id ASC LIMIT ?').all(opts.reviewTxId, limit) as Record<string, unknown>[];
    } else {
      rows = this.db.prepare('SELECT * FROM audit_events ORDER BY id ASC LIMIT ?').all(limit) as Record<string, unknown>[];
    }
    return rows.map((r) => ({
      id: Number(r.id),
      invoiceId: r.invoice_id ? String(r.invoice_id) : null,
      reviewTxId: r.review_tx_id ? String(r.review_tx_id) : null,
      at: String(r.at),
      kind: String(r.kind),
      data: JSON.parse(String(r.data_json)),
      txHash: r.tx_hash ? String(r.tx_hash) : null,
    }));
  }

  insertReview(r: Review) {
    this.db
      .prepare(
        `INSERT INTO reviews (tx_id, payee, ens_name, tokens_json, status, request_tx_hash, resolve_tx_hash, release_time, params_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        r.txId,
        r.payee,
        r.ensName,
        JSON.stringify(r.tokens),
        r.status,
        r.requestTxHash ?? null,
        r.resolveTxHash ?? null,
        r.releaseTime ?? null,
        r.paramsJson ?? null,
        r.createdAt,
        r.updatedAt,
      );
  }

  updateReview(txId: string, patch: Partial<Pick<Review, 'status' | 'resolveTxHash' | 'releaseTime' | 'paramsJson'>>) {
    const current = this.getReview(txId);
    if (!current) throw new Error(`review ${txId} not found`);
    this.db
      .prepare('UPDATE reviews SET status = ?, resolve_tx_hash = ?, release_time = ?, params_json = ?, updated_at = ? WHERE tx_id = ?')
      .run(
        patch.status ?? current.status,
        patch.resolveTxHash ?? current.resolveTxHash ?? null,
        patch.releaseTime ?? current.releaseTime ?? null,
        patch.paramsJson ?? current.paramsJson ?? null,
        new Date().toISOString(),
        txId,
      );
  }

  getReview(txId: string): Review | undefined {
    const row = this.db.prepare('SELECT * FROM reviews WHERE tx_id = ?').get(txId) as Record<string, unknown> | undefined;
    return row ? rowToReview(row) : undefined;
  }

  listReviews(status?: ReviewStatus): Review[] {
    const rows = status
      ? (this.db.prepare('SELECT * FROM reviews WHERE status = ? ORDER BY created_at DESC').all(status) as Record<string, unknown>[])
      : (this.db.prepare('SELECT * FROM reviews ORDER BY created_at DESC').all() as Record<string, unknown>[]);
    return rows.map(rowToReview);
  }
}

let singleton: Store | undefined;
export function getStore(): Store {
  if (!singleton) singleton = new Store(config.dbPath);
  return singleton;
}
