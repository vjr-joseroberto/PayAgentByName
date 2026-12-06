import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Eye, Play, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import { useInvoices } from '../../hooks/queries';
import { Button, Card, EmptyState, ErrorState, EnsName, Modal, Skeleton, StatusBadge, TokenChip, useToast } from '../../components/ui';
import { USDC_ADDRESS, formatAmount, parseTokenAmount, relativeTime } from '../../lib/format';
import { STATUS_LABEL, labelForError } from '../../lib/errors';
import type { InvoiceStatus } from '../../types';

const FILTERS: Array<{ value: '' | InvoiceStatus; label: string }> = [
  { value: '', label: 'All statuses' },
  { value: 'RECEIVED', label: 'Received' },
  { value: 'AWAITING_REVIEW', label: 'Awaiting review' },
  { value: 'READY', label: 'Ready' },
  { value: 'PAID', label: 'Paid' },
  { value: 'ONCHAIN_REJECTED', label: 'Rejected on-chain' },
  { value: 'BLOCKED', label: 'Blocked' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'ERROR', label: 'Error' },
];

export function Invoices() {
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<'' | InvoiceStatus>('');
  const invoices = useInvoices(filter || undefined);
  const [busy, setBusy] = useState<string>();
  const toast = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const newOpen = params.get('new') === '1';
  const openNew = () => setParams({ new: '1' });
  const closeNew = () => {
    params.delete('new');
    setParams(params, { replace: true });
  };

  const pay = async (id: string, ensName: string) => {
    setBusy(id);
    try {
      const inv = await api.processInvoice(id);
      if (inv.status === 'PAID') toast.push(`Paid · ${ensName}`, 'ok');
      else if (inv.status === 'ONCHAIN_REJECTED') toast.push(`${labelForError(inv.failure?.errorName)} · ${ensName}`, 'bad');
      else if (inv.status === 'AWAITING_REVIEW') toast.push('Waiting for the reviewer signature', 'info');
      else toast.push(`${STATUS_LABEL[inv.status] ?? inv.status} · ${ensName}`, 'info');
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['invoices'] }), queryClient.invalidateQueries({ queryKey: ['treasury'] })]);
    } catch (e) {
      toast.push(e instanceof Error ? e.message : String(e), 'bad');
    } finally {
      setBusy(undefined);
    }
  };

  const rows = invoices.data ?? [];
  const totals = useMemo(
    () => ({
      paid: rows.filter((r) => r.status === 'PAID').length,
      pending: rows.filter((r) => r.status === 'AWAITING_REVIEW').length,
      rejected: rows.filter((r) => r.status === 'ONCHAIN_REJECTED').length,
    }),
    [rows],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Invoices</h1>
          <p className="mt-1 text-sm text-text1">
            {totals.paid} paid · {totals.pending} awaiting review · {totals.rejected} rejected on-chain
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="status-filter" className="sr-only">Filter by status</label>
          <select
            id="status-filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value as '' | InvoiceStatus)}
            className="min-h-[44px] rounded-btn border border-line bg-bg2/70 px-3 text-sm text-text0"
          >
            {FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          <Button icon={<Plus className="h-4 w-4" />} onClick={openNew}>New invoice</Button>
        </div>
      </div>

      {invoices.isLoading ? (
        <Card className="space-y-2">
          {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14" />)}
        </Card>
      ) : invoices.isError ? (
        <ErrorState message={invoices.error.message} onRetry={() => invoices.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No invoices match"
          body="Create an invoice for an ENS name, or run the happy-path demo to see a real payment on Sepolia."
          action={<Button onClick={openNew}>Create an invoice</Button>}
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-line text-xs uppercase tracking-wide text-text1">
                <tr>
                  <th className="px-5 py-3 font-medium">Recipient</th>
                  <th className="px-5 py-3 font-medium">Amount</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Verdict</th>
                  <th className="px-5 py-3 font-medium">Created</th>
                  <th className="px-5 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((inv) => {
                  const canPay = ['RECEIVED', 'READY', 'ERROR'].includes(inv.status);
                  return (
                    <tr key={inv.id} className="table-row">
                      <td className="max-w-[260px] px-5 py-3">
                        <EnsName name={inv.ensName} size="sm" />
                        <p className="mt-0.5 truncate text-xs text-text1">{inv.description}</p>
                      </td>
                      <td className="px-5 py-3">
                        <span className="num font-semibold">{formatAmount(inv.amount, USDC_ADDRESS)} USDC</span>
                        {inv.tokenOut && inv.tokenOut.toLowerCase() !== USDC_ADDRESS.toLowerCase() ? <TokenChip address={inv.tokenOut} compact /> : null}
                      </td>
                      <td className="px-5 py-3"><StatusBadge status={inv.status} pulse={inv.status === 'PAYING'} /></td>
                      <td className="px-5 py-3 text-xs text-text1">{inv.verdict ?? '—'}</td>
                      <td className="px-5 py-3 text-xs text-text1">{relativeTime(inv.createdAt)}</td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <Link to={`/invoices/${inv.id}`} className="inline-flex min-h-[36px] items-center gap-1 rounded-btn border border-line px-2.5 text-xs font-semibold text-text1 hover:text-text0">
                            <Eye className="h-3.5 w-3.5" /> View
                          </Link>
                          {canPay ? (
                            <Button
                              variant="primary"
                              loading={busy === inv.id}
                              disabled={Boolean(busy)}
                              onClick={() => void pay(inv.id, inv.ensName)}
                              icon={<Play className="h-3.5 w-3.5" />}
                              className="min-h-[36px] px-2.5 text-xs"
                            >
                              Pay with agent
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <NewInvoiceModal open={newOpen} onClose={closeNew} onCreated={(id) => navigate(`/invoices/${id}`)} />
    </div>
  );
}

function NewInvoiceModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const [ensName, setEnsName] = useState('');
  const [amount, setAmount] = useState('1.00');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();
  const toast = useToast();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (open) {
      setEnsName('');
      setAmount('1.00');
      setDescription('');
      setDueDate('');
      setError(undefined);
    }
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(undefined);
    try {
      const base = parseTokenAmount(amount, 6);
      const inv = await api.createInvoice({ ensName, amount: base.toString(), description, dueDate: dueDate || undefined });
      toast.push(`Invoice created · ${inv.ensName}`, 'ok');
      await queryClient.invalidateQueries({ queryKey: ['invoices'] });
      onClose();
      onCreated(inv.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} title="New invoice" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        <div>
          <label htmlFor="ens" className="mb-1 block text-xs font-semibold text-text1">Recipient ENS name</label>
          <input
            id="ens"
            value={ensName}
            onChange={(e) => setEnsName(e.target.value)}
            placeholder="padaria.pagadorb3ioxm.eth"
            required
            className="min-h-[44px] w-full rounded-btn border border-line bg-bg2/70 px-3 font-mono text-sm outline-none focus:border-brand2/60"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="amount" className="mb-1 block text-xs font-semibold text-text1">Amount (USDC)</label>
            <input
              id="amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              required
              className="min-h-[44px] w-full rounded-btn border border-line bg-bg2/70 px-3 text-sm outline-none focus:border-brand2/60"
            />
          </div>
          <div>
            <label htmlFor="due" className="mb-1 block text-xs font-semibold text-text1">Due date (optional)</label>
            <input
              id="due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="min-h-[44px] w-full rounded-btn border border-line bg-bg2/70 px-3 text-sm outline-none focus:border-brand2/60"
            />
          </div>
        </div>
        <div>
          <label htmlFor="desc" className="mb-1 block text-xs font-semibold text-text1">Description</label>
          <textarea
            id="desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={280}
            rows={3}
            placeholder="Bread and coffee for the event"
            className="w-full rounded-btn border border-line bg-bg2/70 px-3 py-2 text-sm outline-none focus:border-brand2/60"
          />
          <p className="mt-1 text-right text-[11px] text-text1">{description.length}/280</p>
        </div>
        {error ? <p className="rounded-btn border border-bad/30 bg-bad/10 px-3 py-2 text-xs text-bad">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={submitting}>Create invoice</Button>
        </div>
      </form>
    </Modal>
  );
}
