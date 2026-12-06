import { describe, it, expect } from 'vitest';
import { encodeEntry, encodePreference, decodePreference, pickAsset } from './codec';

// Vetores oficiais do ENSIP-31 (docs.ens.domains/ensip/31)
const USDC_ETH = '0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const USDC_BASE = '0x0001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const ETH_NATIVE = '0x000100000101' + '00';
const RECORD = '0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb4800010000022105148335' + '89fcd6edb6e08f4c7c32d4f71b54bda0291300010000010100';

describe('P4 — codec ENSIP-31 (ERC-7930 v1)', () => {
  it('codifica as 3 entradas do exemplo da spec', () => {
    expect(encodeEntry({ chainId: 1n, token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' })).toBe(USDC_ETH);
    expect(encodeEntry({ chainId: 8453n, token: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' })).toBe(USDC_BASE);
    expect(encodeEntry({ chainId: 1n })).toBe(ETH_NATIVE);
  });

  it('o registro concatenado tem 62 bytes e decodifica de volta', () => {
    const rec = encodePreference([
      { chainId: 1n, token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' },
      { chainId: 8453n, token: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' },
      { chainId: 1n },
    ]);
    expect((rec.length - 2) / 2).toBe(62);
    expect(rec).toBe(RECORD.replace(/\s/g, ''));
    const d = decodePreference(rec);
    expect(d).toHaveLength(3);
    expect(d[0]).toEqual({ chainId: 1n, token: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' });
    expect(d[2]).toEqual({ chainId: 1n });
  });

  it('chain id grande (Sepolia 11155111) faz round-trip', () => {
    const e = { chainId: 11155111n, token: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238' as const };
    const hex = encodeEntry(e);
    expect(hex.startsWith('0x000100000' + '3aa36a7')).toBe(true);
    expect(decodePreference(hex)[0]).toEqual({ chainId: 11155111n, token: e.token.toLowerCase() });
  });

  it('registro vazio = sem preferência', () => {
    expect(decodePreference('0x')).toEqual([]);
  });

  it('registro malformado é ignorado inteiro (spec: MUST ignore)', () => {
    expect(() => decodePreference(RECORD.slice(0, -2))).toThrow();               // truncado
    expect(() => decodePreference('0x00020000010114' + 'aa'.repeat(20))).toThrow(); // versão != 1
    expect(() => decodePreference(USDC_ETH + 'ff')).toThrow();                    // lixo no fim
  });

  it('pickAsset usa a entrada mais antiga do ativo desejado', () => {
    const prefs = decodePreference(RECORD);
    expect(pickAsset(prefs, { token: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' })?.chainId).toBe(8453n);
    expect(pickAsset(prefs, { token: '0xdead00000000000000000000000000000000beef' })).toBeUndefined();
  });
});
