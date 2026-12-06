import { bytesToHex, getAddress, hexToBytes, type Hex } from 'viem';

/** Accepted asset: a token on a chain, or the native coin when `token` is absent (ENSIP-31 / ERC-7930 v1). */
export type PreferenceEntry = { chainId: bigint; token?: Hex };

export type PreferenceDecode =
  | { status: 'ok'; entries: PreferenceEntry[] }
  | { status: 'empty'; entries: [] }
  | { status: 'malformed'; entries: []; error: string };

function chainRefBytes(chainId: bigint): Uint8Array {
  let h = chainId.toString(16);
  if (h.length % 2) h = '0' + h;
  return hexToBytes(('0x' + h) as Hex);
}

export function encodeEntry(e: PreferenceEntry): Hex {
  const ref = chainRefBytes(e.chainId);
  const addr = e.token ? hexToBytes(getAddress(e.token)) : new Uint8Array(0);
  const out = new Uint8Array(2 + 2 + 1 + ref.length + 1 + addr.length);
  out.set([0x00, 0x01, 0x00, 0x00, ref.length], 0); // version 1, chainType 0x0000 (eip155)
  out.set(ref, 5);
  out[5 + ref.length] = addr.length;
  out.set(addr, 6 + ref.length);
  return bytesToHex(out);
}

export const encodePreference = (entries: PreferenceEntry[]): Hex =>
  ('0x' + entries.map((e) => encodeEntry(e).slice(2)).join('')) as Hex;

/** Throws if ANY entry is malformed (the spec says ignore the whole record). */
export function decodePreference(record: Hex): PreferenceEntry[] {
  const b = hexToBytes(record);
  const out: PreferenceEntry[] = [];
  let i = 0;
  while (i < b.length) {
    if (b.length - i < 6) throw new Error('truncated entry');
    if (b[i] !== 0x00 || b[i + 1] !== 0x01) throw new Error('unsupported ERC-7930 version');
    if (b[i + 2] !== 0x00 || b[i + 3] !== 0x00) throw new Error('unsupported non-EVM chain type');
    const refLen = b[i + 4];
    if (refLen === 0 || b.length - i < 6 + refLen) throw new Error('invalid chain reference');
    const ref = b.slice(i + 5, i + 5 + refLen);
    const chainId = BigInt(bytesToHex(ref));
    const addrLen = b[i + 5 + refLen];
    const start = i + 6 + refLen;
    if (addrLen !== 0 && addrLen !== 20) throw new Error('EVM address must be 20 bytes or 0');
    if (b.length < start + addrLen) throw new Error('truncated entry');
    out.push(addrLen === 0 ? { chainId } : { chainId, token: bytesToHex(b.slice(start, start + addrLen)) });
    i = start + addrLen;
  }
  return out;
}

/** Oldest entry for the desired asset (spec: order is a chain preference for the same asset). */
export function pickAsset(prefs: PreferenceEntry[], want: { token?: Hex }): PreferenceEntry | undefined {
  return prefs.find((p) => (p.token?.toLowerCase() ?? undefined) === (want.token?.toLowerCase() ?? undefined));
}

/** Never throws: malformed or missing records become "no preference" (RF-12). */
export function decodePreferenceSafe(record: Hex | undefined | null): PreferenceDecode {
  if (!record || record === '0x') return { status: 'empty', entries: [] };
  try {
    const entries = decodePreference(record);
    if (entries.length === 0) return { status: 'empty', entries: [] };
    return { status: 'ok', entries };
  } catch (e) {
    return { status: 'malformed', entries: [], error: e instanceof Error ? e.message : String(e) };
  }
}
