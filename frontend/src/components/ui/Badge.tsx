import { STATUS_LABEL, statusTone, TONE_CLASSES } from '../../lib/errors';
import type { Verdict } from '../../types';

export function StatusBadge({ status, pulse = false }: { status: string; pulse?: boolean }) {
  const tone = statusTone(status);
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${TONE_CLASSES[tone]}`}>
      <span className={`h-1.5 w-1.5 rounded-full bg-current ${pulse ? 'animate-pulseDot' : ''}`} aria-hidden />
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

const VERDICT_TONE: Record<Verdict, string> = {
  APPROVE: TONE_CLASSES.ok,
  REVIEW: TONE_CLASSES.warn,
  BLOCK: TONE_CLASSES.bad,
};

export function VerdictBadge({ verdict }: { verdict?: Verdict }) {
  if (!verdict) return <span className="text-xs text-text1">No verdict</span>;
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${VERDICT_TONE[verdict]}`}>{verdict}</span>;
}
