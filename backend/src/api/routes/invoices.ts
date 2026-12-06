import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { CreateInvoiceSchema, createInvoice, getInvoice, listInvoices } from '../../app/invoices.js';
import { processInvoice, type ProcessOptions } from '../../app/processInvoice.js';
import { getStore } from '../../adapters/store.js';
import type { Invoice, InvoiceStatus } from '../../domain/invoice.js';
import { mapError } from './system.js';

const ListQuery = z.object({
  status: z.string().optional(),
  limit: z.coerce.number().int().positive().max(500).default(100),
});

const ProcessBody = z
  .object({
    forceOnchain: z.boolean().optional(),
    forceTokenOut: z.string().regex(/^0x[0-9a-fA-F]{40}$/).optional(),
  })
  .default({});

export function serializeInvoice(inv: Invoice) {
  return {
    ...inv,
    amount: inv.amount.toString(),
    explorerUrl: inv.txHash ? `${process.env.EXPLORER_BASE_URL ?? 'https://sepolia.etherscan.io'}/tx/${inv.txHash}` : undefined,
  };
}

export async function invoiceRoutes(app: FastifyInstance) {
  app.get('/invoices', async (req, reply) => {
    try {
      const q = ListQuery.parse(req.query);
      const invoices = listInvoices(q.status as InvoiceStatus | undefined, q.limit).map(serializeInvoice);
      return { invoices };
    } catch (e) {
      return mapError(reply, e);
    }
  });

  app.post('/invoices', async (req, reply) => {
    try {
      const input = CreateInvoiceSchema.parse(req.body);
      const inv = createInvoice(input);
      return reply.status(201).send(serializeInvoice(inv));
    } catch (e) {
      return mapError(reply, e);
    }
  });

  app.get('/invoices/:id', async (req, reply) => {
    try {
      const { id } = z.object({ id: z.string() }).parse(req.params);
      const inv = getInvoice(id);
      const events = getStore().listAudit({ invoiceId: id });
      return { invoice: serializeInvoice(inv), events };
    } catch (e) {
      return mapError(reply, e);
    }
  });

  app.post('/invoices/:id/process', async (req, reply) => {
    try {
      const { id } = z.object({ id: z.string() }).parse(req.params);
      const opts = ProcessBody.parse(req.body ?? {}) as ProcessOptions;
      const inv = await processInvoice(id, opts);
      return reply.status(200).send(serializeInvoice(inv));
    } catch (e) {
      return mapError(reply, e);
    }
  });
}
