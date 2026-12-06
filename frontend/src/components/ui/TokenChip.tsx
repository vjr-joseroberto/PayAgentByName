import { formatAmount, tokenSymbol } from '../../lib/format';

export function TokenChip({ address, amount, compact = false }: { address?: string; amount?: string; compact?: boolean }) {
  const symbol = tokenSymbol(address);
  const tone = symbol === 'USDC' ? 'text-brand2 border-brand2/30 bg-brand2/10' : 'text-brand border-brand/30 bg-brand/10';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${tone}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {compact ? symbol : amount ? `${formatAmount(amount, address)} ${symbol}` : symbol}
    </span>
  );
}
