import { describe, it, expect } from 'vitest';
import { formatAmount, parseTokenAmount, relativeTime, shortAddress, shortHash, tokenSymbol } from './format';

const USDC = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238';
const LINK = '0x779877A7B0D9E8603169DdbD7836e478b4624789';

describe('format', () => {
  it('formats USDC (6 decimals) and LINK (18 decimals), trimming zeros', () => {
    expect(formatAmount('1500000', USDC)).toBe('1.5');
    expect(formatAmount('1000000', USDC)).toBe('1');
    expect(formatAmount('1000000000000000000', LINK)).toBe('1');
    expect(formatAmount('123456789012345678', LINK)).toBe('0.123456');
    expect(formatAmount('0', USDC)).toBe('0');
  });

  it('resolves token symbols and falls back safely', () => {
    expect(tokenSymbol(USDC)).toBe('USDC');
    expect(tokenSymbol(LINK)).toBe('LINK');
    expect(tokenSymbol(undefined)).toBe('—');
    expect(tokenSymbol('0x0000000000000000000000000000000000000001')).toBe('TOKEN');
  });

  it('shortens addresses and hashes', () => {
    expect(shortAddress('0x1234567890abcdef1234567890abcdef12345678')).toBe('0x1234…5678');
    expect(shortHash('0x' + 'a'.repeat(64))).toBe('0xaaaaaa…aaaaaa');
    expect(shortAddress(undefined)).toBe('—');
  });

  it('formats relative time and rejects invalid input', () => {
    expect(relativeTime(undefined)).toBe('—');
    expect(relativeTime('not-a-date')).toBe('—');
    expect(relativeTime(new Date(Date.now() - 60_000).toISOString())).toContain('ago');
  });

  it('parses human token amounts into base units and rejects malformed input', () => {
    expect(parseTokenAmount('1.5', 6)).toBe(1_500_000n);
    expect(parseTokenAmount('0.000001', 6)).toBe(1n);
    expect(parseTokenAmount('2', 6)).toBe(2_000_000n);
    expect(() => parseTokenAmount('1,5')).toThrow();
    expect(() => parseTokenAmount('-1')).toThrow();
  });
});
