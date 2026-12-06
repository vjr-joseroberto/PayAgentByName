import { describe, it, expect } from 'vitest';
import { addressUrl, explorerBase, txUrl } from './explorer';

describe('explorer', () => {
  it('builds Sepolia Etherscan links', () => {
    expect(txUrl('0xabc')).toBe('https://sepolia.etherscan.io/tx/0xabc');
    expect(addressUrl('0x123')).toBe('https://sepolia.etherscan.io/address/0x123');
  });
  it('accepts a custom base and trims a trailing slash', () => {
    expect(txUrl('0xabc', 'https://example.org/')).toBe('https://example.org/tx/0xabc');
    expect(explorerBase('https://example.org/')).toBe('https://example.org');
    expect(explorerBase('not-a-url')).toBe('https://sepolia.etherscan.io');
  });
});
