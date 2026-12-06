import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

  // Protect spend routes when deployed publicly (F10). No-op locally when DEMO_TOKEN is empty.
  app.addHook('preHandler', async (req, reply) => {
    if (!config.demoToken) return;
    const isSpend = req.method === 'POST' && (req.url.startsWith('/api/demo/') || /^\/api\/invoices\/[^/]+\/process/.test(req.url));
    if (!isSpend) return;
    if (req.headers['x-demo-token'] !== config.demoToken) {
      return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'missing or invalid x-demo-token' } });
    }
  });

  // JSON API under /api so the SPA can share the origin (and a single tunnel in F10).
  await app.register(
    async (api) => {
      await api.register(systemRoutes);
      await api.register(invoiceRoutes);
      await api.register(reviewRoutes);
      await api.register(auditRoutes);
      await api.register(demoRoutes);
      api.get('/', async () => ({ service: 'payagentbyname-api', status: 'ok' }));
    },
    { prefix: '/api' },
  );

  // Serve the built SPA when present (npm --prefix frontend run build).
  const dist = resolve(config.rootDir, 'frontend', 'dist');
  if (existsSync(resolve(dist, 'index.html'))) {
    const indexHtml = readFileSync(resolve(dist, 'index.html'), 'utf8');
    await app.register(fastifyStatic, { root: resolve(dist, 'assets'), prefix: '/assets/' });
    app.get('/', async (_req, reply) => reply.type('text/html').send(indexHtml));
    app.setNotFoundHandler(async (req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api') && !req.url.startsWith('/assets')) {
        return reply.type('text/html').send(indexHtml);
      }
      return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'route not found' } });
    });
  } else {
    app.setNotFoundHandler(async (_req, reply) => reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'route not found' } }));
  }

  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = await buildServer();
  await app.listen({ port: config.port, host: '0.0.0.0' });
}
