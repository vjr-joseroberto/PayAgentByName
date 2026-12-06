import { formatUnits } from 'viem';

export const USDC_ADDRESS = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238';
export const LINK_ADDRESS = '0x779877A7B0D9E8603169DdbD7836e478b4624789';

export const TOKEN_META: Record<string, { symbol: string; decimals: number }> = {
  '0x1c7d4b196cb0c7b01d743fbc6116a902379c7238': { symbol: 'USDC', decimals: 6 },
  '0x779877a7b0d9e8603169ddbd7836e478b4624789': { symbol: 'LINK', decimals: 18 },
};

export function tokenMeta(address?: string): { symbol: string; decimals: number } {
  if (!address) return { symbol: '—', decimals: 0 };
  return TOKEN_META[address.toLowerCase()] ?? { symbol: 'TOKEN', decimals: 18 };
}

/** Format base units as a human string with floor rounding. */
export function formatAmount(amount: string, address?: string): string {
  try {
    const meta = tokenMeta(address);
    const value = formatUnits(BigInt(amount), meta.decimals);
    const [whole, fraction = ''] = value.split('.');
    const trimmed = fraction.replace(/0+$/, '');
    return trimmed ? `${whole}.${trimmed.slice(0, 6)}` : whole;
  } catch {
    return '0';
  }
}

export function tokenSymbol(address?: string): string {
  return tokenMeta(address).symbol;
}

export function shortAddress(address?: string, size = 4): string {
  if (!address) return '—';
  return `${address.slice(0, 2 + size)}…${address.slice(-size)}`;
}

export function shortHash(hash?: string): string {
  return shortAddress(hash, 6);
}

export function relativeTime(iso?: string): string {
  if (!iso) return '—';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '—';
  const diff = Date.now() - then;
  const abs = Math.abs(diff);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const fmt = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ${diff >= 0 ? 'ago' : 'from now'}`;
  if (abs < minute) return 'just now';
  if (abs < hour) return fmt(Math.floor(abs / minute), 'minute');
  if (abs < day) return fmt(Math.floor(abs / hour), 'hour');
  if (abs < 30 * day) return fmt(Math.floor(abs / day), 'day');
  return new Date(iso).toLocaleDateString();
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
}

export function percent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** Parse a human token amount ("1.5") into base units, rejecting malformed input. */
export function parseTokenAmount(input: string, decimals = 6): bigint {
  const value = input.trim();
  if (!/^\d+(\.\d{0,6})?$/.test(value)) throw new Error('Enter a positive amount with up to 6 decimals');
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt((fraction + '0'.repeat(decimals)).slice(0, decimals) || '0');
}
