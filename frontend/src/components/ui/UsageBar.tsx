import { percent } from '../../lib/format';

export function UsageBar({ spent, cap, label }: { spent: number; cap: number; label?: string }) {
  const pct = percent(cap > 0 ? (spent / cap) * 100 : 0);
  const tone = pct > 90 ? 'bg-bad' : pct > 70 ? 'bg-warn' : 'bg-ok';
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
        <span className="text-text1">{label ?? 'Daily cap usage'}</span>
        <span className="num font-semibold text-text0">{pct}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-white/[0.08]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full transition-all ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
