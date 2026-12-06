import { describe, it, expect } from 'vitest';
import { buildServer } from '../../src/api/server.js';

describe('RF-01/03/04: REST API contract', () => {
  it('serves config, treasury and validation errors', async () => {
    const app = await buildServer();
    try {
      const config = await app.inject({ method: 'GET', url: '/api/config' });
      expect(config.statusCode).toBe(200);
      const cfg = config.json();
      expect(cfg.chainId).toBe(11155111);
      expect(cfg.tokens.usdc.decimals).toBe(6);

      const health = await app.inject({ method: 'GET', url: '/api/health' });
      expect(health.statusCode).toBe(200);
      expect(health.json().ok).toBe(true);

      const treasury = await app.inject({ method: 'GET', url: '/api/treasury' });
      expect(treasury.statusCode).toBe(200);
      expect(typeof treasury.json().balances.usdc).toBe('string');

      const invalid = await app.inject({ method: 'POST', url: '/api/invoices', payload: { ensName: 'x', amount: '-1', description: '' } });
      expect(invalid.statusCode).toBe(400);
      expect(invalid.json().error.code).toBe('VALIDATION');

      const missing = await app.inject({ method: 'GET', url: '/api/invoices/does-not-exist' });
      expect(missing.statusCode).toBe(404);
      expect(missing.json().error.code).toBe('INVOICE_NOT_FOUND');

      const created = await app.inject({
        method: 'POST',
        url: '/api/invoices',
        payload: { ensName: `api-test-${Date.now()}.pagadorb3ioxm.eth`, amount: '500000', description: 'api contract test' },
      });
      expect(created.statusCode).toBe(201);
      expect(created.json().status).toBe('RECEIVED');
      expect(typeof created.json().amount).toBe('string');

      const detail = await app.inject({ method: 'GET', url: `/api/invoices/${created.json().id}` });
      expect(detail.statusCode).toBe(200);
      expect(detail.json().events.some((e: { kind: string }) => e.kind === 'invoice.received')).toBe(true);

      const reviews = await app.inject({ method: 'GET', url: '/api/reviews' });
      expect(reviews.statusCode).toBe(200);
      expect(Array.isArray(reviews.json().reviews)).toBe(true);

      const audit = await app.inject({ method: 'GET', url: '/api/audit?limit=5' });
      expect(audit.statusCode).toBe(200);
      expect(Array.isArray(audit.json().events)).toBe(true);
    } finally {
      await app.close();
    }
  });
});
