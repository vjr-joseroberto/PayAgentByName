import { describe, it, expect } from 'vitest';
import { api } from './api';

// Contract test against the REAL backend (VITE_API_URL). Fails if it is down (never skipped).
describe('backend API contract', () => {
  it('serves config, treasury and invoices in the expected shape', async () => {
    const config = await api.config();
    expect(config.chainId).toBe(11155111);
    expect(config.tokens.usdc.decimals).toBe(6);
    expect(config.tokens.link.decimals).toBe(18);
    expect(config.explorerBaseUrl).toContain('sepolia');

    const treasury = await api.treasury();
    expect(typeof treasury.balances.usdc).toBe('string');
    expect(typeof treasury.caps.dailyCap).toBe('string');

    const invoices = await api.invoices();
    expect(Array.isArray(invoices)).toBe(true);
    if (invoices.length) {
      expect(typeof invoices[0].amount).toBe('string');
      expect(typeof invoices[0].status).toBe('string');
    }

    const events = await api.audit({ limit: 5 });
    expect(Array.isArray(events)).toBe(true);
  });
});
