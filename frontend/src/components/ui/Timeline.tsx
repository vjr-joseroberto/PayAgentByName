import type { AuditEvent } from '../../types';
import { labelForError } from '../../lib/errors';
import { LINK_ADDRESS, USDC_ADDRESS, formatAmount, relativeTime, shortAddress } from '../../lib/format';
import { TxLink } from './Address';

type Tone = 'ok' | 'warn' | 'bad' | 'brand' | 'muted';

const DOT: Record<Tone, string> = {
  ok: 'bg-ok shadow-[0_0_0_4px_rgba(52,211,153,0.15)]',
  warn: 'bg-warn shadow-[0_0_0_4px_rgba(251,191,36,0.15)]',
  bad: 'bg-bad shadow-[0_0_0_4px_rgba(248,113,113,0.15)]',
  brand: 'bg-brand shadow-[0_0_0_4px_rgba(124,92,255,0.18)]',
  muted: 'bg-text1',
};

type Described = { title: string; detail?: string; tone: Tone };

export function describeEvent(e: AuditEvent): Described {
  const d = (e.data ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
  switch (e.kind) {
    case 'invoice.received':
      return { title: 'Invoice received', detail: `${formatAmount(str(d.amount), USDC_ADDRESS)} USDC · ${str(d.description)}`, tone: 'muted' };
    case 'ens.resolved': {
      const prefs = Array.isArray(d.preferences) ? (d.preferences as Array<{ token?: string }>) : [];
      const tokens = prefs.map((p) => (p.token ? (p.token.toLowerCase().includes('779877') ? 'LINK' : 'USDC') : 'native')).join(', ');
      return {
        title: 'ENS resolved',
        detail: `${d.payee ? shortAddress(str(d.payee)) : 'no address'} · preference: ${tokens || str(d.preference) || 'none'}${d.source ? ` · ${str(d.source)} record` : ''}`,
        tone: d.payee ? 'brand' : 'bad',
      };
    }
    case 'llm.analysis':
      return { title: 'Risk analysis (LLM)', detail: `${str(d.risk)} risk · suggests ${str(d.suggestedVerdict)}${Array.isArray(d.reasons) && d.reasons.length ? ` · ${(d.reasons as string[]).join('; ')}` : ''}`, tone: 'brand' };
    case 'llm.unavailable':
      return { title: 'Rules-only analysis', detail: `LLM unavailable: ${str(d.reason)}`, tone: 'muted' };
    case 'verdict':
      return { title: 'Verdict', detail: `rules ${str(d.rules)} · LLM ${str(d.llm) || 'none'} → ${str(d.final)}`, tone: d.final === 'BLOCK' ? 'bad' : d.final === 'REVIEW' ? 'warn' : 'ok' };
    case 'review.requested':
      return { title: 'Payee review requested', detail: `on-chain txId ${str(d.txId)} · delayed release`, tone: 'warn' };
    case 'invoice.awaiting_review':
      return { title: 'Awaiting reviewer signature', detail: 'The agent cannot approve its own request.', tone: 'warn' };
    case 'review.executed':
    case 'invoice.review_approved':
      return { title: 'Reviewer approved', detail: d.payee ? str(d.payee) : undefined, tone: 'ok' };
    case 'review.cancelled':
    case 'invoice.review_cancelled':
      return { title: 'Reviewer cancelled', detail: d.payee ? str(d.payee) : undefined, tone: 'bad' };
    case 'uniswap.quote':
      return { title: 'Uniswap quote', detail: `quoted ${formatAmount(str(d.quoted), LINK_ADDRESS)} LINK · minOut ${formatAmount(str(d.minOut), LINK_ADDRESS)} LINK · target ${shortAddress(str(d.swapTarget))}`, tone: 'brand' };
    case 'pay.submitted':
      return { title: 'Payment submitted', detail: `token out ${shortAddress(str(d.tokenOut))}`, tone: 'brand' };
    case 'pay.completed':
      const outToken = str(d.tokenOut) || (Number(str(d.amountOut)) > 1e15 ? LINK_ADDRESS : USDC_ADDRESS);
      return { title: 'Paid', detail: `amount out ${formatAmount(str(d.amountOut), outToken)} ${outToken === LINK_ADDRESS ? 'LINK' : 'USDC'} · gas ${str(d.gasUsed)}`, tone: 'ok' };
    case 'pay.rejected':
      return { title: 'Rejected on-chain', detail: `${str(d.errorName)} — ${labelForError(str(d.errorName))}`, tone: 'bad' };
    case 'pay.error':
      return { title: 'Infrastructure error', detail: str(d.message), tone: 'bad' };
    case 'pay.duplicate_rejected':
      return { title: 'Duplicate rejected on-chain', detail: labelForError(str(d.errorName)), tone: 'bad' };
    case 'pay.duplicate_unexpected':
      return { title: 'Duplicate unexpectedly paid', detail: 'This should not happen', tone: 'bad' };
    case 'invoice.blocked':
      return { title: 'Blocked', detail: labelForError(str(d.code)), tone: 'bad' };
    default:
      return { title: e.kind, detail: undefined, tone: 'muted' };
  }
}

export function Timeline({ events }: { events: AuditEvent[] }) {
  if (events.length === 0) return <p className="text-sm text-text1">No events yet.</p>;
  return (
    <ol className="relative space-y-5 border-l border-line pl-6">
      {events.map((e, i) => {
        const { title, detail, tone } = describeEvent(e);
        return (
          <li key={e.id ?? i} className="relative animate-rise" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
            <span className={`absolute -left-[31px] top-1.5 h-2.5 w-2.5 rounded-full ${DOT[tone]}`} aria-hidden />
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold">{title}</p>
              <span className="text-xs text-text1">{relativeTime(e.at)}</span>
              {e.txHash ? <TxLink hash={e.txHash} /> : null}
            </div>
            {detail ? <p className="mt-0.5 break-words font-mono text-xs text-text1">{detail}</p> : null}
          </li>
        );
      })}
    </ol>
  );
}
