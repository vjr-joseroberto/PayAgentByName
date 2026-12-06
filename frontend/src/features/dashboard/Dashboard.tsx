import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ArrowUpRight, Coins, Gauge, Plus, ShieldCheck, Sparkles, Wallet } from 'lucide-react';
import { api } from '../../lib/api';
import { USDC_ADDRESS, formatAmount, relativeTime } from '../../lib/format';
import { labelForError, STATUS_LABEL } from '../../lib/errors';
import { useConfig, useInvoices, useTreasury } from '../../hooks/queries';
import { Button, Card, EmptyState, ErrorState, Modal, Skeleton, StatusBadge, TokenChip, UsageBar, useToast } from '../../components/ui';
import { shortAddress } from '../../lib/format';
import type { DemoResult, ScenarioName } from '../../types';

const SCENARIOS: { name: ScenarioName; label: string; hint: string; blocked?: boolean }[] = [
  { name: 'happy-usdc', label: 'Pay in USDC', hint: 'Same-token payment to an approved payee' },
  { name: 'happy-link-swap', label: 'Pay with a swap', hint: 'Payee prefers LINK — Uniswap swap' },
  { name: 'new-payee', label: 'First payment to a new payee', hint: 'Waits for the reviewer signature' },
  { name: 'scammer', label: 'Unapproved payee', hint: 'Rejected on-chain: PayeeNotApproved', blocked: true },
  { name: 'over-cap', label: 'Above the per-payment cap', hint: 'Rejected on-chain: ExceedsPerPaymentCap', blocked: true },
  { name: 'duplicate', label: 'Duplicate invoice', hint: 'Rejected on-chain: InvoiceAlreadyPaid', blocked: true },
  { name: 'reviewer-cancels', label: 'Reviewer cancels', hint: 'Suspicious request is cancelled', blocked: true },
];

function Stat({ label, value, sub, icon: Icon }: { label: string; value: string; sub?: string; icon: typeof Coins }) {
  return (
    <Card className="flex flex-col gap-2">
      <div className="flex items-center justify-between text-text1">
        <span className="text-xs font-medium uppercase tracking-wide">{label}</span>
        <Icon className="h-4 w-4" />
      </div>
      <span className="font-display text-2xl font-semibold tracking-tight num">{value}</span>
      {sub ? <span className="text-xs text-text1">{sub}</span> : null}
    </Card>
  );
}

export function Dashboard() {
  const treasury = useTreasury();
  const invoices = useInvoices();
  const config = useConfig();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [demoOpen, setDemoOpen] = useState(false);
  const [running, setRunning] = useState<ScenarioName>();
  const [lastResult, setLastResult] = useState<DemoResult>();

  const run = async (name: ScenarioName) => {
    setRunning(name);
    setLastResult(undefined);
    try {
      const result = await api.runScenario(name);
      setLastResult(result);
      const inv = result.invoice;
      if (inv?.status === 'PAID') toast.push(`Paid · ${inv.ensName}`, 'ok');
      else if (inv?.status === 'ONCHAIN_REJECTED') toast.push(`${labelForError(inv.failure?.errorName)} · ${inv.ensName}`, 'bad');
      else if (inv?.status === 'AWAITING_REVIEW') toast.push('Waiting for the reviewer signature', 'info');
      else if (inv) toast.push(`${STATUS_LABEL[inv.status] ?? inv.status} · ${inv.ensName}`, 'info');
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['invoices'] }), queryClient.invalidateQueries({ queryKey: ['treasury'] })]);
    } catch (e) {
      toast.push(e instanceof Error ? e.message : String(e), 'bad');
    } finally {
      setRunning(undefined);
    }
  };

  const t = treasury.data;
  const spent = t ? Number(t.spentTodayFormatted) : 0;
  const cap = t ? Number(t.caps.dailyCapFormatted) : 0;
  const paidToday = invoices.data?.filter((i) => i.status === 'PAID' && new Date(i.updatedAt).toDateString() === new Date().toDateString()) ?? [];

  return (
    <div className="space-y-6">
      <section className="card relative overflow-hidden p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-brand/20 blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <span className="chip mb-3">Bloxchain · ENS · Uniswap · Sepolia</span>
            <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
              Pay anyone by ENS name.
              <span className="block bg-gradient-to-r from-brand2 to-brand bg-clip-text text-transparent">The agent proposes, the chain decides.</span>
            </h1>
            <p className="mt-3 max-w-xl text-sm text-text1">
              The AI agent reads the invoice, resolves the recipient on ENS, picks the token they published and swaps on Uniswap when needed.
              The governed treasury and the <span className="font-mono">PaymentRouter</span> refuse anything that is not allowed.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/invoices?new=1">
              <Button icon={<Plus className="h-4 w-4" />}>New invoice</Button>
            </Link>
            <Button variant="secondary" icon={<Sparkles className="h-4 w-4" />} onClick={() => setDemoOpen(true)}>
              Run demo scenario
            </Button>
          </div>
        </div>
      </section>

      {treasury.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : treasury.isError ? (
        <ErrorState message={treasury.error.message} onRetry={() => treasury.refetch()} />
      ) : t ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Treasury USDC" value={t.balances.usdcFormatted} sub={`LINK ${Number(t.balances.linkFormatted).toFixed(3)}`} icon={Wallet} />
            <Stat label="Spent today" value={`${t.spentTodayFormatted} / ${t.caps.dailyCapFormatted}`} sub="Router daily cap" icon={Gauge} />
            <Stat label="Allowance left" value={`${t.allowanceFormatted} USDC`} sub={`per payment ${t.caps.maxPerPaymentFormatted}`} icon={Coins} />
            <Stat label="Payments today" value={String(paidToday.length)} sub={`${invoices.data?.length ?? 0} invoices total`} icon={ShieldCheck} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold">Latest invoices</h2>
                <Link to="/invoices" className="inline-flex items-center gap-1 text-xs font-semibold text-brand2 hover:underline">
                  View all <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {invoices.isLoading ? (
                <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
              ) : !invoices.data?.length ? (
                <EmptyState title="No invoices yet" body="Create an invoice or run a demo scenario to see the agent in action." action={<Link to="/invoices?new=1"><Button variant="secondary">New invoice</Button></Link>} />
              ) : (
                <ul className="divide-y divide-line/60">
                  {invoices.data.slice(0, 5).map((inv) => (
                    <li key={inv.id}>
                      <Link to={`/invoices/${inv.id}`} className="flex flex-wrap items-center justify-between gap-3 py-3 transition hover:opacity-90">
                        <div className="min-w-0">
                          <p className="truncate font-mono text-sm">{inv.ensName}</p>
                          <p className="text-xs text-text1">{relativeTime(inv.createdAt)} · {inv.description || 'No description'}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="num text-sm">{formatAmount(inv.amount, USDC_ADDRESS)} USDC</span>
                          {inv.tokenOut && inv.tokenOut.toLowerCase() !== USDC_ADDRESS.toLowerCase() ? <TokenChip address={inv.tokenOut} compact /> : null}
                          <StatusBadge status={inv.status} pulse={inv.status === 'PAYING'} />
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {(invoices.data ?? []).some((i) => i.status === 'ONCHAIN_REJECTED' || i.status === 'REJECTED') ? (
                <p className="mt-3 rounded-lg border border-line bg-bg2/40 px-3 py-2 text-[11px] text-text1">
                  “Rejected on-chain” and “Cancelled” rows are intentional Guard rails demos: the transaction mined but the governed account refused it. Open one to see the decoded error and the tx hash.
                </p>
              ) : null}
            </Card>

            <Card>
              <h2 className="font-display text-lg font-semibold">Guard rails</h2>
              <p className="mt-1 text-sm text-text1">The contract is the authority. Caps, payee allowlist and duplicate protection live on-chain.</p>
              <div className="mt-4 space-y-4">
                <UsageBar spent={spent} cap={cap} label="Daily cap throughput" />
                <div className="rounded-xl border border-line bg-bg2/50 p-3 text-xs text-text1">
                  <p className="flex items-center justify-between"><span>Treasury</span><span className="font-mono">{shortAddress(t.treasury)}</span></p>
                  <p className="mt-1 flex items-center justify-between"><span>Router</span><span className="font-mono">{shortAddress(t.router)}</span></p>
                  <p className="mt-1 flex items-center justify-between"><span>LLM</span><span>{config.data?.llmEnabled ? 'advisory (real)' : 'rules-only'}</span></p>
                </div>
                <Link to="/guardrails" className="inline-flex items-center gap-1 text-xs font-semibold text-brand2 hover:underline">
                  See allowed vs blocked <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </Card>
          </div>
        </>
      ) : null}

      <Modal open={demoOpen} title="Run a demo scenario" onClose={() => setDemoOpen(false)}>
        <p className="text-sm text-text1">Each scenario creates a real invoice and runs it on Sepolia. Blocked scenarios intentionally send a payment the governed account must refuse.</p>
        <div className="mt-4 space-y-2">
          {SCENARIOS.map((s) => (
            <div key={s.name} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-bg2/40 p-3">
              <div className="min-w-0">
                <p className={`text-sm font-semibold ${s.blocked ? 'text-warn' : 'text-text0'}`}>{s.label}</p>
                <p className="text-xs text-text1">{s.hint}</p>
              </div>
              <Button
                variant={s.blocked ? 'danger' : 'secondary'}
                loading={running === s.name}
                disabled={Boolean(running)}
                onClick={() => void run(s.name)}
                className="shrink-0"
              >
                Run
              </Button>
            </div>
          ))}
        </div>
        {lastResult?.invoice ? (
          <div className="mt-4 rounded-xl border border-line bg-bg2/50 p-3 text-sm">
            <p className="font-semibold">
              {lastResult.invoice.ensName} · <StatusBadge status={lastResult.invoice.status} />
            </p>
            {lastResult.invoice.failure ? <p className="mt-1 text-xs text-text1">{labelForError(lastResult.invoice.failure.errorName ?? lastResult.invoice.failure.code)}</p> : null}
            <Link to={`/invoices/${lastResult.invoice.id}`} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand2 hover:underline">
              Open invoice <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
