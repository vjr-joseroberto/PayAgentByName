import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { runScenario, SCENARIOS } from '../../app/demo.js';
import { mapError } from './system.js';

const Params = z.object({ name: z.enum(SCENARIOS) });

export async function demoRoutes(app: FastifyInstance) {
  app.post('/demo/scenarios/:name', async (req, reply) => {
    try {
      const { name } = Params.parse(req.params);
      const result = await runScenario(name);
      const invoice = result.invoice ? { ...result.invoice, amount: result.invoice.amount.toString() } : undefined;
      return { ...result, invoice };
    } catch (e) {
      return mapError(reply, e);
    }
  });
}
