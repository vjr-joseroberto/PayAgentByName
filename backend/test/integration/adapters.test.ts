import { describe, it, expect } from 'vitest';
import type { Address } from 'viem';
import { config } from '../../src/config.js';
import { resolveEnsName } from '../../src/adapters/ens.js';
import { quoteAndBuild } from '../../src/adapters/uniswap.js';
import { readAcceptsToken, readAllowance, readCaps, readPayee } from '../../src/adapters/router.js';
import { analyzeInvoice } from '../../src/adapters/llm.js';
import { minOut } from '../../src/domain/amounts.js';

const PARENT = config.addresses.ensParent;
const USDC = config.addresses.usdc as Address;
const LINK = config.addresses.link as Address;
const TREASURY = config.addresses.treasury as Address;
const ROUTER = config.addresses.router as Address;

describe('RF-10/11/12: ENS adapter against Sepolia', () => {
  it('resolves padaria and its payment-preference [LINK]', async () => {
    const r = await resolveEnsName(`padaria.${PARENT}`);
    expect(r.address?.toLowerCase()).toBe('0x6b52387d3816c151f17f2d4222dea7d0bc1bb8f3');
    expect(r.preferences.status).toBe('ok');
    expect(r.preferences.entries.some((e) => e.chainId === 11155111n && e.token?.toLowerCase() === LINK.toLowerCase())).toBe(true);
  });

  it('a name that does not resolve has no address and no preference', async () => {
    const r = await resolveEnsName(`does-not-exist-${Date.now()}.${PARENT}`);
    expect(r.address).toBeUndefined();
    expect(r.preferences.status).toBe('empty');
  });
});

describe('RF-31/32: Uniswap adapter against the real API', () => {
  it('quotes USDC→LINK with a CLASSIC route and an allowlisted target', async () => {
    const plan = await quoteAndBuild({ tokenIn: USDC, tokenOut: LINK, amountIn: 1_000_000n, router: ROUTER, slippageBps: config.slippageBps });
    expect(plan.route).toBe('CLASSIC');
    expect(plan.quotedOut).toBeGreaterThan(0n);
    expect(plan.minOut).toBe(minOut(plan.quotedOut, config.slippageBps));
    expect(plan.minOut).toBeGreaterThan(0n);
    expect(plan.target.toLowerCase()).toMatch(/^0x[0-9a-f]{40}$/);
    expect(plan.data.startsWith('0x')).toBe(true);
  });
});

describe('Router state on Sepolia', () => {
  it('reads payee approvals, caps and allowance', async () => {
    const padaria = '0x6b52387d3816c151f17f2d4222dea7d0bc1bb8f3' as Address;
    expect((await readPayee(padaria)).approved).toBe(true);
    expect(await readAcceptsToken(padaria, USDC)).toBe(true);
    expect(await readAcceptsToken(padaria, LINK)).toBe(true);
    const caps = await readCaps(USDC);
    expect(caps.maxPerPayment).toBe(config.limits.perPayment);
    expect(caps.dailyCap).toBe(config.limits.daily);
    expect(await readAllowance(USDC, TREASURY, ROUTER)).toBeGreaterThanOrEqual(4_000_000n);
  });
});

describe('RF-23: LLM fallback', () => {
  it('runs rules-only when ANTHROPIC_API_KEY is absent, and validates real JSON when present', async () => {
    const result = await analyzeInvoice({
      ensName: `padaria.${PARENT}`,
      payee: '0x6b52387d3816c151f17f2d4222dea7d0bc1bb8f3',
      amount: '0.50',
      token: 'USDC',
      description: 'Bread and coffee',
      dueDate: '2026-12-10',
      payeeKnown: true,
      previousPaymentsToPayee: 1,
      limits: { perPayment: '5', daily: '50', spentToday: '0' },
      ensSignals: { hasPreference: true, preferredToken: 'LINK' },
    });
    if (!config.anthropicApiKey) {
      expect(result.analysis).toBeUndefined();
      expect(result.unavailableReason).toBe('no_key');
    } else {
      expect(result.analysis).toBeDefined();
      expect(['low', 'medium', 'high']).toContain(result.analysis!.risk);
    }
  });
});
