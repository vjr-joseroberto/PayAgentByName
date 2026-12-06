import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { api } from '../../lib/api';
import { Button, Card, StatusBadge, TxLink, useToast } from '../../components/ui';
import { labelForError } from '../../lib/errors';
import type { DemoResult, ScenarioName } from '../../types';

type Scenario = { name: ScenarioName; label: string; hint: string };

const ALLOWED: Scenario[] = [
  { name: 'happy-usdc', label: 'Pay padaria in USDC', hint: 'Approved payee, same token, within caps' },
  { name: 'happy-link-swap', label: 'Pay padaria in LINK', hint: 'ENS preference → Uniswap swap guarded by the Router' },
  { name: 'new-payee', label: 'First payment to a new payee', hint: 'Delayed release request; the reviewer must sign' },
];

const BLOCKED: Scenario[] = [
  { name: 'scammer', label: 'Unapproved payee', hint: 'Tx mines, inner status FAILED · PayeeNotApproved' },
  { name: 'over-cap', label: 'Above the per-payment cap', hint: 'Tx mines, inner status FAILED · ExceedsPerPaymentCap' },
  { name: 'duplicate', label: 'Duplicate invoice', hint: 'Second pay with the same invoiceId · InvoiceAlreadyPaid' },
  { name: 'reviewer-cancels', label: 'Reviewer cancels', hint: 'Suspicious request stays unapproved' },
];

const ROLES = [
  { role: 'Agent', can: 'Signs pay (One signature); requests payee approval', cannot: 'Approve its own request, change limits, move funds directly' },
  { role: 'Reviewer', can: 'Signs approve/cancel for a new payee', cannot: 'Change caps or spend outside the Router rules' },
  { role: 'Broadcaster', can: 'Submits already-signed meta-transactions', cannot: 'Create or alter an operation' },
  { role: 'Owner', can: 'Configures roles, limits and allowance in setup scripts', cannot: 'Bypass the Router caps at runtime' },
  { role: 'PaymentRouter', can: 'Enforces payee, token, caps and duplicate protection', cannot: 'Be bypassed by the agent or the LLM' },
];

export function Guardrails() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [running, setRunning] = useState<ScenarioName>();
  const [results, setResults] = useState<Partial<Record<ScenarioName, DemoResult>>>({});

  const run = async (name: ScenarioName) => {
    setRunning(name);
    try {
      const result = await api.runScenario(name);
      setResults((r) => ({ ...r, [name]: result }));
      const inv = result.invoice;
      if (inv?.status === 'PAID') toast.push(`Paid · ${inv.ensName}`, 'ok');
      else if (inv?.status === 'ONCHAIN_REJECTED') toast.push(`${labelForError(inv.failure?.errorName)} · ${inv.ensName}`, 'bad');
      else if (inv?.status === 'AWAITING_REVIEW') toast.push('Review requested — open the Reviews page', 'info');
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['invoices'] }), queryClient.invalidateQueries({ queryKey: ['treasury'] }), queryClient.invalidateQueries({ queryKey: ['reviews'] })]);
    } catch (e) {
      toast.push(e instanceof Error ? e.message : String(e), 'bad');
    } finally {
      setRunning(undefined);
    }
  };

  const column = (title: string, subtitle: string, items: Scenario[], kind: 'allowed' | 'blocked') => (
    <Card className={kind === 'blocked' ? 'border-warn/20' : 'border-ok/20'}>
      <div className="mb-4 flex items-center gap-2">
        {kind === 'allowed' ? <ShieldCheck className="h-5 w-5 text-ok" /> : <ShieldAlert className="h-5 w-5 text-warn" />}
        <div>
          <h2 className="font-display text-lg font-semibold">{title}</h2>
          <p className="text-xs text-text1">{subtitle}</p>
        </div>
      </div>
      <div className="space-y-3">
        {items.map((s) => {
          const result = results[s.name]?.invoice;
          return (
            <div key={s.name} className="rounded-xl border border-line bg-bg2/40 p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{s.label}</p>
                  <p className="text-xs text-text1">{s.hint}</p>
                </div>
                <Button
                  variant={kind === 'blocked' ? 'danger' : 'secondary'}
                  loading={running === s.name}
                  disabled={Boolean(running)}
                  onClick={() => void run(s.name)}
                  className="shrink-0 min-h-[36px] px-3 text-xs"
                >
                  Run
                </Button>
              </div>
              {result ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line/60 pt-3 text-xs">
                  {result.status === 'PAID' ? <CheckCircle2 className="h-4 w-4 text-ok" /> : <XCircle className={`h-4 w-4 ${result.status === 'AWAITING_REVIEW' ? 'text-warn' : 'text-bad'}`} />}
                  <StatusBadge status={result.status} />
                  {result.failure ? <span className="text-text1">{labelForError(result.failure.errorName ?? result.failure.code)}</span> : null}
                  {result.failure?.errorName ? <span className="font-mono text-[11px] text-text1">{result.failure.errorName}</span> : null}
                  {result.txHash ? <TxLink hash={result.txHash} /> : null}
                  <Link to={`/invoices/${result.id}`} className="font-semibold text-brand2 hover:underline">Open invoice →</Link>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </Card>
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Guard rails</h1>
        <p className="mt-1 max-w-2xl text-sm text-text1">
          Each button sends a real transaction on Sepolia. The blocked column mines a transaction whose <span className="font-mono">PayeeNotApproved</span>, <span className="font-mono">ExceedsPerPaymentCap</span> or <span className="font-mono">InvoiceAlreadyPaid</span> inner status makes it FAILED — no funds move.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {column('Allowed by the governed account', 'These payments satisfy the Router rules.', ALLOWED, 'allowed')}
        {column('Blocked on-chain', 'The transaction mines but the internal status is FAILED.', BLOCKED, 'blocked')}
      </div>

      <Card>
        <h2 className="font-display text-lg font-semibold">What each role can do</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-line text-xs uppercase tracking-wide text-text1">
              <tr><th className="py-2 pr-4 font-medium">Role</th><th className="py-2 pr-4 font-medium">Can</th><th className="py-2 font-medium">Cannot</th></tr>
            </thead>
            <tbody>
              {ROLES.map((r) => (
                <tr key={r.role} className="border-b border-line/60 last:border-0">
                  <td className="py-2.5 pr-4 font-semibold">{r.role}</td>
                  <td className="py-2.5 pr-4 text-text1">{r.can}</td>
                  <td className="py-2.5 text-text1">{r.cannot}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
