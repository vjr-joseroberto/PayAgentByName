import type { PreferenceEntry } from './preference.js';

/** Pick the first Sepolia preference the payee accepts, else the treasury token, else undefined (RF-20). */
export function chooseToken(
  prefs: PreferenceEntry[],
  accepts: (token: `0x${string}`) => boolean,
  treasuryToken: `0x${string}`,
  chainId = 11155111n,
): `0x${string}` | undefined {
  for (const p of prefs) {
    if (p.chainId !== chainId || !p.token) continue;
    if (accepts(p.token)) return p.token;
  }
  return accepts(treasuryToken) ? treasuryToken : undefined;
}
