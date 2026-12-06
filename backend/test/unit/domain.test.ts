import { describe, it, expect } from 'vitest';
import { decodePreference, decodePreferenceSafe, encodeEntry, encodePreference, pickAsset } from '../../src/domain/preference.js';
import { combine, ruleVerdict, RANK } from '../../src/domain/verdict.js';
import { chooseToken } from '../../src/domain/tokenChoice.js';
import { minOut, parseAmount } from '../../src/domain/amounts.js';
import { transition } from '../../src/domain/invoice.js';
import { labelForError } from '../../src/domain/errors.js';
import type { Verdict } from '../../src/domain/invoice.js';

// Official ENSIP-31 vectors
const USDC_ETH = '0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const USDC_BASE = '0x0001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const ETH_NATIVE = '0x000100000101' + '00';
const RECORD = '0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb4800010000022105148335' + '89fcd6edb6e08f4c7c32d4f71b54bda0291300010000010100';

describe('RF-11/RF-12: payment-preference codec (ENSIP-31 / ERC-7930)', () => {
  it('encodes the three spec entries', () => {
    expect(encodeEntry({ chainId: 1n, token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' })).toBe(USDC_ETH);
    expect(encodeEntry({ chainId: 8453n, token: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' })).toBe(USDC_BASE);
    expect(encodeEntry({ chainId: 1n })).toBe(ETH_NATIVE);
  });

  it('round-trips the 62-byte concatenated record', () => {
    const rec = encodePreference([
      { chainId: 1n, token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' },
      { chainId: 8453n, token: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' },
      { chainId: 1n },
    ]);
    expect((rec.length - 2) / 2).toBe(62);
    expect(rec).toBe(RECORD);
    const d = decodePreference(rec);
    expect(d).toHaveLength(3);
    expect(d[2]).toEqual({ chainId: 1n });
  });

  it('Sepolia chain id round-trips', () => {
    const e = { chainId: 11155111n, token: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238' as const };
    expect(decodePreference(encodeEntry(e))[0]).toEqual({ chainId: 11155111n, token: e.token.toLowerCase() });
  });

  it('malformed records are ignored whole', () => {
    expect(decodePreferenceSafe('0x')).toEqual({ status: 'empty', entries: [] });
    expect(decodePreferenceSafe(RECORD.slice(0, -2) as `0x${string}`).status).toBe('malformed');
    expect(decodePreferenceSafe(('0x00020000010114' + 'aa'.repeat(20)) as `0x${string}`).status).toBe('malformed');
    expect(() => decodePreference((USDC_ETH + 'ff') as `0x${string}`)).toThrow();
  });

  it('pickAsset uses the oldest entry for the desired asset', () => {
    const prefs = decodePreference(RECORD as `0x${string}`);
    expect(pickAsset(prefs, { token: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' as const })?.chainId).toBe(8453n);
    expect(pickAsset(prefs, { token: '0xdead00000000000000000000000000000000beef' as const })).toBeUndefined();
  });
});

describe('RF-22: deterministic rules only downgrade the LLM verdict', () => {
  const verdicts: Verdict[] = ['APPROVE', 'REVIEW', 'BLOCK'];
  it('combine never upgrades (property over all pairs)', () => {
    for (const llm of verdicts) {
      for (const rules of verdicts) {
        const out = combine(llm, rules);
        expect(RANK[out]).toBeLessThanOrEqual(RANK[llm]);
        expect(RANK[out]).toBeLessThanOrEqual(RANK[rules]);
      }
    }
    expect(combine(undefined, 'REVIEW')).toBe('REVIEW');
    expect(combine('BLOCK', 'APPROVE')).toBe('BLOCK');
    expect(combine('APPROVE', 'REVIEW')).toBe('REVIEW');
  });

  it('rule table covers cap, address, duplicate and review cases', () => {
    const base = { amount: 1_000_000n, maxPerPayment: 5_000_000n, hasAddress: true, alreadyPaid: false, payeeApproved: true, hasAcceptedToken: true, dueDateValid: true };
    expect(ruleVerdict(base)).toBe('APPROVE');
    expect(ruleVerdict({ ...base, amount: 6_000_000n })).toBe('BLOCK');
    expect(ruleVerdict({ ...base, hasAddress: false })).toBe('BLOCK');
    expect(ruleVerdict({ ...base, alreadyPaid: true })).toBe('BLOCK');
    expect(ruleVerdict({ ...base, payeeApproved: false })).toBe('REVIEW');
    expect(ruleVerdict({ ...base, hasAcceptedToken: false })).toBe('REVIEW');
    expect(ruleVerdict({ ...base, amount: 0n })).toBe('BLOCK');
  });
});

describe('RF-20: token choice', () => {
  const usdc = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238' as const;
  const link = '0x779877A7B0D9E8603169DdbD7836e478b4624789' as const;
  const prefs = [
    { chainId: 8453n, token: link },
    { chainId: 11155111n, token: link },
    { chainId: 11155111n, token: usdc },
  ];
  it('first Sepolia preference accepted wins; otherwise treasury token', () => {
    expect(chooseToken(prefs, (t) => t === link, usdc)).toBe(link);
    expect(chooseToken(prefs, (t) => t === usdc, usdc)).toBe(usdc);
    expect(chooseToken(prefs, () => false, usdc)).toBeUndefined();
    expect(chooseToken([], (t) => t === usdc, usdc)).toBe(usdc);
  });
});

describe('RF-32: minOut and amount parsing', () => {
  it('applies the slippage with floor rounding and rejects <= 0', () => {
    expect(minOut(1_000_000n, 300)).toBe(970_000n);
    expect(minOut(10n, 3_000)).toBe(7n);
    expect(() => minOut(1n, 10_000)).toThrow();
    expect(() => minOut(0n, 300)).toThrow();
  });
  it('parses positive integer strings only', () => {
    expect(parseAmount('1500000')).toBe(1_500_000n);
    expect(() => parseAmount('0')).toThrow();
    expect(() => parseAmount('-1')).toThrow();
    expect(() => parseAmount('1.5')).toThrow();
  });
});

describe('RF-04: invoice state machine', () => {
  it('accepts valid transitions', () => {
    expect(transition('RECEIVED', 'ANALYZE')).toBe('ANALYZED');
    expect(transition('ANALYZED', 'READY')).toBe('READY');
    expect(transition('ANALYZED', 'AWAIT_REVIEW')).toBe('AWAITING_REVIEW');
    expect(transition('AWAITING_REVIEW', 'REVIEW_APPROVED')).toBe('READY');
    expect(transition('AWAITING_REVIEW', 'REVIEW_CANCELLED')).toBe('REJECTED');
    expect(transition('READY', 'START_PAY')).toBe('PAYING');
    expect(transition('PAYING', 'PAID')).toBe('PAID');
    expect(transition('PAYING', 'ONCHAIN_REJECTED')).toBe('ONCHAIN_REJECTED');
    expect(transition('PAYING', 'FAIL')).toBe('ERROR');
    expect(transition('ERROR', 'RETRY')).toBe('READY');
  });
  it('rejects invalid transitions', () => {
    expect(() => transition('PAID', 'START_PAY')).toThrow();
    expect(() => transition('RECEIVED', 'PAID')).toThrow();
    expect(() => transition('BLOCKED', 'READY')).toThrow();
  });
});

describe('RF-33: on-chain error labels', () => {
  it('maps router errors and falls back for unknown ones', () => {
    expect(labelForError('PayeeNotApproved')).toBe('Payee not approved');
    expect(labelForError('ExceedsDailyCap')).toBe('Daily limit reached');
    expect(labelForError('SomethingElse')).toBe('Payment rejected by the governed account');
  });
});
