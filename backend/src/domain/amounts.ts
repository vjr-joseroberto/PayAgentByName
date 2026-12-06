/** minOut = quoted * (1 - slippage), rounded down. Must be > 0 for swaps (RF-32). */
export function minOut(quoted: bigint, slippageBps: number): bigint {
  if (slippageBps < 0 || slippageBps > 10_000) throw new Error(`invalid slippageBps: ${slippageBps}`);
  const out = (quoted * BigInt(10_000 - slippageBps)) / 10_000n;
  if (out <= 0n) throw new Error('minOut must be > 0');
  return out;
}

/** Parse a positive integer amount in token base units from a string (JSON-safe). */
export function parseAmount(input: string, decimals = 6): bigint {
  if (!/^\d+$/.test(input)) throw new Error('amount must be a positive integer string in base units');
  const value = BigInt(input);
  if (value <= 0n) throw new Error('amount must be > 0');
  if (value >= 10n ** BigInt(decimals + 9)) throw new Error('amount is outside the sanity range');
  return value;
}
