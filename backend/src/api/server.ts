import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import { config } from '../config.js';
import { systemRoutes } from './routes/system.js';
import { invoiceRoutes } from './routes/invoices.js';
import { reviewRoutes } from './routes/reviews.js';
import { auditRoutes } from './routes/audit.js';
import { demoRoutes } from './routes/demo.js';

export async function buildServer(): Promise<FastifyInstance> {
  const app = Fastify({ logger: true, bodyLimit: 1_000_000 });

  const origins = [config.corsOrigin, 'http://localhost:5173', 'http://localhost:4173', 'http://127.0.0.1:5173', 'http://127.0.0.1:4173'];
  await app.register(cors, { origin: origins });

  // Protect spend routes when deployed publicly (F10). No-op in local dev if DEMO_TOKEN is empty.
  app.addHook('preHandler', async (req, reply) => {
    if (!config.demoToken) return;
    const isSpend = req.method === 'POST' && (req.url.startsWith('/demo/') || /^\/invoices\/[^/]+\/process/.test(req.url));
    if (!isSpend) return;
    if (req.headers['x-demo-token'] !== config.demoToken) {
      return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'missing or invalid x-demo-token' } });
    }
  });

  await app.register(systemRoutes);
  await app.register(invoiceRoutes);
  await app.register(reviewRoutes);
  await app.register(auditRoutes);
  await app.register(demoRoutes);

  app.get('/', async () => ({ service: 'kinstream-api', status: 'ok' }));

  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = await buildServer();
  await app.listen({ port: config.port, host: '0.0.0.0' });
}
