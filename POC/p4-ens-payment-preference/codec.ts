import { bytesToHex, getAddress, hexToBytes, type Hex } from 'viem';

/** Ativo aceito: token numa chain, ou moeda nativa se `token` ausente (ENSIP-31 / ERC-7930 v1, chainType EIP-155). */
export type PreferenceEntry = { chainId: bigint; token?: Hex };

function chainRefBytes(chainId: bigint): Uint8Array {
  let h = chainId.toString(16);
  if (h.length % 2) h = '0' + h;
  return hexToBytes(('0x' + h) as Hex);
}

export function encodeEntry(e: PreferenceEntry): Hex {
  const ref = chainRefBytes(e.chainId);
  const addr = e.token ? hexToBytes(getAddress(e.token)) : new Uint8Array(0);
  const out = new Uint8Array(2 + 2 + 1 + ref.length + 1 + addr.length);
  out.set([0x00, 0x01, 0x00, 0x00, ref.length], 0); // versão 1, chainType 0x0000 (eip155), tamanho da chain ref
  out.set(ref, 5);
  out[5 + ref.length] = addr.length;
  out.set(addr, 6 + ref.length);
  return bytesToHex(out);
}

export const encodePreference = (entries: PreferenceEntry[]): Hex =>
  ('0x' + entries.map((e) => encodeEntry(e).slice(2)).join('')) as Hex;

/** Lança erro se QUALQUER entrada estiver malformada (a spec manda ignorar o registro inteiro). */
export function decodePreference(record: Hex): PreferenceEntry[] {
  const b = hexToBytes(record);
  const out: PreferenceEntry[] = [];
  let i = 0;
  while (i < b.length) {
    if (b.length - i < 6) throw new Error('entrada truncada');
    if (b[i] !== 0x00 || b[i + 1] !== 0x01) throw new Error('versão ERC-7930 não suportada');
    if (b[i + 2] !== 0x00 || b[i + 3] !== 0x00) throw new Error('chainType não-EVM não suportado');
    const refLen = b[i + 4];
    if (refLen === 0 || b.length - i < 6 + refLen) throw new Error('chain ref inválida');
    const ref = b.slice(i + 5, i + 5 + refLen);
    const chainId = BigInt(bytesToHex(ref));
    const addrLen = b[i + 5 + refLen];
    const start = i + 6 + refLen;
    if (addrLen !== 0 && addrLen !== 20) throw new Error('endereço EVM deve ter 20 bytes ou 0');
    if (b.length < start + addrLen) throw new Error('entrada truncada');
    out.push(addrLen === 0 ? { chainId } : { chainId, token: bytesToHex(b.slice(start, start + addrLen)) });
    i = start + addrLen;
  }
  return out;
}

/** Entrada mais antiga do ativo desejado (spec: ordem = preferência de chain para o mesmo ativo). */
export function pickAsset(prefs: PreferenceEntry[], want: { token?: Hex }): PreferenceEntry | undefined {
  return prefs.find((p) => (p.token?.toLowerCase() ?? undefined) === (want.token?.toLowerCase() ?? undefined));
}
