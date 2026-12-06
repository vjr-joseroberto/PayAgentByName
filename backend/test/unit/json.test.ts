import { describe, it, expect } from 'vitest';
import { toJsonSafe } from '../../src/domain/json.js';

describe('RF-41/42: the typed data sent to the browser must survive JSON.stringify', () => {
  it('turns bigint into decimal strings, at any depth and inside arrays', () => {
    const typed = {
      domain: { chainId: 11155111, name: 'Bloxchain' },
      message: { txRecord: { txId: 105n, params: { value: 0n, gasLimit: 40_000_000n, tags: [1n, 2n] } }, data: '0x' },
    };
    const safe = toJsonSafe(typed);
    expect(() => JSON.stringify(typed)).toThrow(/BigInt/); // the original bug
    expect(JSON.parse(JSON.stringify(safe))).toEqual({
      domain: { chainId: 11155111, name: 'Bloxchain' },
      message: { txRecord: { txId: '105', params: { value: '0', gasLimit: '40000000', tags: ['1', '2'] } }, data: '0x' },
    });
  });

  it('keeps strings, numbers, booleans, null and hex bytes untouched and does not mutate the input', () => {
    const input = { a: 'x', b: 7, c: true, d: null, e: '0xdeadbeef', f: { g: 3n } };
    const snapshot = structuredClone(input);
    const out = toJsonSafe(input) as typeof input;
    expect(out.a).toBe('x');
    expect(out.b).toBe(7);
    expect(out.c).toBe(true);
    expect(out.d).toBeNull();
    expect(out.e).toBe('0xdeadbeef');
    expect(input).toEqual(snapshot);
  });
});
