import { randomBytes } from 'node:crypto';
import { keccak256, toBytes } from 'viem';
import { normalize } from 'viem/ens';
import { z } from 'zod';
import { getStore } from '../adapters/store.js';
import type { Invoice, InvoiceStatus } from '../domain/invoice.js';
import { parseAmount } from '../domain/amounts.js';
import { DomainError } from '../domain/errors.js';
import { record } from './audit.js';

export const CreateInvoiceSchema = z.object({
  ensName: z.string().min(1).max(255),
  amount: z.string().regex(/^\d+$/, 'amount must be an integer string in base units'),
  description: z.string().max(280).default(''),
  dueDate: z.string().optional(),
});
export type CreateInvoiceInput = z.infer<typeof CreateInvoiceSchema>;

export function createInvoice(input: CreateInvoiceInput): Invoice {
  let ensName: string;
  try {
    ensName = normalize(input.ensName);
  } catch {
    throw new DomainError('INVALID_STATE', `invalid ENS name: ${input.ensName}`);
  }
  if (!ensName.endsWith('.eth') || ensName.length > 255) {
    throw new DomainError('INVALID_STATE', 'ENS name must be normalizable and end in .eth');
  }
  const amount = parseAmount(input.amount, 6);
  if (input.dueDate && Number.isNaN(Date.parse(input.dueDate))) {
    throw new DomainError('INVALID_STATE', 'dueDate must be an ISO date');
  }

  const id = `inv-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();
  const invoice: Invoice = {
    id,
    invoiceId: keccak256(toBytes(id)),
    ensName,
    amount,
    description: input.description,
    dueDate: input.dueDate,
    status: 'RECEIVED',
    createdAt: now,
    updatedAt: now,
  };
  getStore().insertInvoice(invoice);
  record('invoice.received', { ensName, amount: amount.toString(), description: input.description }, { invoiceId: id });
  return invoice;
}

export function getInvoice(id: string): Invoice {
  const inv = getStore().getInvoice(id);
  if (!inv) throw new DomainError('INVOICE_NOT_FOUND', `invoice ${id} not found`);
  return inv;
}

export function listInvoices(status?: InvoiceStatus, limit = 100): Invoice[] {
  return getStore().listInvoices(status, limit);
}
