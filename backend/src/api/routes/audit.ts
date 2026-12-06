import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getStore } from '../../adapters/store.js';
import { mapError } from './system.js';

export async function auditRoutes(app: FastifyInstance) {
  app.get('/audit', async (req, reply) => {
    try {
      const q = z
        .object({ invoiceId: z.string().optional(), reviewTxId: z.string().optional(), limit: z.coerce.number().int().positive().max(1000).default(200) })
        .parse(req.query);
      return { events: getStore().listAudit(q) };
    } catch (e) {
      return mapError(reply, e);
    }
  });
}
