import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, ArrowUpRight, Clock, Play, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../../lib/api';
import { useInvoice } from '../../hooks/queries';
import { Address, Button, Card, CardHeader, EnsName, ErrorState, Skeleton, StatusBadge, Timeline, TokenChip, TxLink, VerdictBadge, useToast } from '../../components/ui';
import { USDC_ADDRESS, formatAmount, formatDateTime, relativeTime } from '../../lib/format';
import { labelForError } from '../../lib/errors';

export function InvoiceDetail() {
  const { id } = useParams();
  const invoice = useInvoice(id);
  const toast = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [showTechnical, setShowTechnical] = useState(false);

  if (invoice.isLoading) return <div className="space-y-4"><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  if (invoice.isError) return <ErrorState message={invoice.error.message} onRetry={() => invoice.refetch()} />;
  const { invoice: inv, events } = invoice.data!;

  const pay = async () => {
    setBusy(true);
    try {
      const result = await api.processInvoice(inv.id);
      if (result.status === 'PAID') toast.push('Paid on Sepolia', 'ok');
      else if (result.status === 'ONCHAIN_REJECTED') toast.push(labelForError(result.failure?.errorName), 'bad');
      else if (result.status === 'AWAITING_REVIEW') toast.push('Waiting for the reviewer signature', 'info');
      else toast.push(result.status, 'info');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['invoice', inv.id] }),
        queryClient.invalidateQueries({ queryKey: ['invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['treasury'] }),
      ]);
    } catch (e) {
      toast.push(e instanceof Error ? e.message : String(e), 'bad');
    } finally {
      setBusy(false);
    }
  };

  const canPay = ['RECEIVED', 'READY', 'ERROR'].includes(inv.status);
  const failureLabel = inv.failure ? labelForError(inv.failure.errorName ?? inv.failure.code) : undefined;

  return (
    <div className="space-y-5">
      <Link to="/invoices" className="inline-flex items-center gap-1 text-xs font-semibold text-text1 hover:text-text0">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to invoices
      </Link>

      <Card className="p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={inv.status} pulse={inv.status === 'PAYING'} />
              <VerdictBadge verdict={inv.verdict} />
              <span className="text-xs text-text1">{relativeTime(inv.createdAt)}</span>
            </div>
            <EnsName name={inv.ensName} size="lg" />
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="font-display text-3xl font-semibold num">{formatAmount(inv.amount, USDC_ADDRESS)}</span>
              <span className="text-sm text-text1">USDC</span>
              {inv.tokenOut && inv.tokenOut.toLowerCase() !== USDC_ADDRESS.toLowerCase() ? <span className="text-xs text-text1">→ paid in</span> : null}
              {inv.tokenOut && inv.tokenOut.toLowerCase() !== USDC_ADDRESS.toLowerCase() ? <TokenChip address={inv.tokenOut} /> : null}
              {inv.dueDate ? <span className="text-xs text-text1">due {inv.dueDate}</span> : null}
            </div>
            <p className="max-w-2xl text-sm text-text1">{inv.description || 'No description'}</p>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-text1">
              <span className="inline-flex items-center gap-1">Payee <Address address={inv.payee} /></span>
              <span className="inline-flex items-center gap-1">Invoice hash <span className="font-mono">{inv.invoiceId.slice(0, 18)}…</span></span>
              {inv.txHash ? <span className="inline-flex items-center gap-1">Tx <TxLink hash={inv.txHash} /></span> : null}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {canPay ? (
              <Button loading={busy} onClick={() => void pay()} icon={<Play className="h-4 w-4" />}>
                Pay with agent
              </Button>
            ) : null}
            {inv.status === 'AWAITING_REVIEW' ? (
              <Link to="/reviews"><Button variant="secondary" icon={<ShieldCheck className="h-4 w-4" />}>Open reviews</Button></Link>
            ) : null}
            {inv.txHash ? (
              <a href={inv.explorerUrl} target="_blank" rel="noreferrer">
                <Button variant="secondary" icon={<ArrowUpRight className="h-4 w-4" />}>Explorer</Button>
              </a>
            ) : null}
          </div>
        </div>

        {inv.status === 'PAID' ? (
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-ok/30 bg-ok/10 p-4 text-sm text-ok">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">Paid on-chain</p>
              <p className="text-ok/80">The internal status is COMPLETED and the Router emitted Paid.</p>
            </div>
          </div>
        ) : null}

        {inv.status === 'ONCHAIN_REJECTED' ? (
          <div className="mt-5 animate-shake rounded-xl border border-warn/40 bg-warn/10 p-4 text-sm text-warn" onAnimationEnd={() => setShowTechnical(false)}>
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">Blocked on-chain. The treasury refused this payment.</p>
                <p className="mt-0.5 text-warn/80">{failureLabel}</p>
                {inv.failure?.errorName ? (
                  <button onClick={() => setShowTechnical((v) => !v)} className="mt-1 text-xs underline decoration-dotted">
                    {showTechnical ? 'Hide' : 'Show'} technical details
                  </button>
                ) : null}
                {showTechnical ? (
                  <pre className="mt-2 overflow-x-auto rounded-lg bg-black/30 p-3 text-[11px] text-warn/80">
                    {inv.failure?.errorName}
                    {inv.failure?.args ? `\n${JSON.stringify(inv.failure.args, null, 2)}` : ''}
                  </pre>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        {inv.status === 'BLOCKED' || inv.status === 'REJECTED' ? (
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-bad/30 bg-bad/10 p-4 text-sm text-bad">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">{inv.status === 'BLOCKED' ? 'Blocked before paying' : 'Cancelled by the reviewer'}</p>
              <p className="text-bad/80">{failureLabel ?? 'The reviewer cancelled this request, so the invoice did not proceed.'}</p>
            </div>
          </div>
        ) : null}

        {inv.status === 'AWAITING_REVIEW' ? (
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-warn/30 bg-warn/10 p-4 text-sm text-warn">
            <Clock className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">Waiting for the reviewer</p>
              <p className="text-warn/80">The agent requested approval for this payee and cannot approve its own request.</p>
            </div>
          </div>
        ) : null}

        {inv.status === 'PAYING' ? (
          <div className="mt-5 rounded-xl border border-brand/30 bg-brand/10 p-4 text-sm text-brand">
            <div className="flex items-center gap-2 font-semibold">
              <span className="h-2 w-2 animate-pulseDot rounded-full bg-brand" /> Signing → submitting → mining → inner status
            </div>
          </div>
        ) : null}
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Timeline" subtitle="Every step is an immutable audit event; on-chain steps carry a transaction hash." />
          <Timeline events={events} />
        </Card>
        <Card>
          <CardHeader title="Invoice facts" />
          <dl className="space-y-3 text-sm">
            <div className="flex items-start justify-between gap-3"><dt className="text-text1">Internal id</dt><dd className="font-mono text-xs">{inv.id}</dd></div>
            <div className="flex items-start justify-between gap-3"><dt className="text-text1">Invoice hash</dt><dd className="break-all font-mono text-[11px]">{inv.invoiceId}</dd></div>
            <div className="flex items-start justify-between gap-3"><dt className="text-text1">Created</dt><dd className="text-right text-xs">{formatDateTime(inv.createdAt)}</dd></div>
            <div className="flex items-start justify-between gap-3"><dt className="text-text1">Updated</dt><dd className="text-right text-xs">{formatDateTime(inv.updatedAt)}</dd></div>
            <div className="flex items-start justify-between gap-3"><dt className="text-text1">Payee</dt><dd><Address address={inv.payee} /></dd></div>
            <div className="flex items-start justify-between gap-3"><dt className="text-text1">Token out</dt><dd><TokenChip address={inv.tokenOut} compact /></dd></div>
          </dl>
        </Card>
      </div>
    </div>
  );
}
