import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Filter } from 'lucide-react';
import { useAudit } from '../../hooks/queries';
import { Button, Card, EmptyState, ErrorState, Skeleton, TxLink } from '../../components/ui';
import { describeEvent } from '../../components/ui/Timeline';
import { formatDateTime } from '../../lib/format';

export function Audit() {
  const [invoiceId, setInvoiceId] = useState('');
  const audit = useAudit(invoiceId || undefined);
  const events = useMemo(() => audit.data ?? [], [audit.data]);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(events, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `payagentbyname-audit-${new Date().toISOString().slice(0, 19)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const withTx = events.filter((e) => e.txHash).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Audit trail</h1>
          <p className="mt-1 text-sm text-text1">{events.length} events · {withTx} with a transaction hash · append-only</p>
        </div>
        <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={exportJson} disabled={!events.length}>Export JSON</Button>
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="invoice-filter" className="inline-flex items-center gap-1.5 text-xs font-semibold text-text1"><Filter className="h-3.5 w-3.5" /> Filter by invoice</label>
          <input
            id="invoice-filter"
            value={invoiceId}
            onChange={(e) => setInvoiceId(e.target.value)}
            placeholder="inv-…"
            className="min-h-[40px] w-full max-w-xs rounded-btn border border-line bg-bg2/70 px-3 font-mono text-xs outline-none focus:border-brand2/60"
          />
          {invoiceId ? <Button variant="ghost" className="min-h-[36px] px-2 text-xs" onClick={() => setInvoiceId('')}>Clear</Button> : null}
        </div>
      </Card>

      {audit.isLoading ? (
        <Card className="space-y-2">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-10" />)}</Card>
      ) : audit.isError ? (
        <ErrorState message={audit.error.message} onRetry={() => audit.refetch()} />
      ) : !events.length ? (
        <EmptyState title="No audit events" body="Events appear here as soon as an invoice is created or processed." />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-line text-xs uppercase tracking-wide text-text1">
                <tr>
                  <th className="px-4 py-3 font-medium">When</th>
                  <th className="px-4 py-3 font-medium">Event</th>
                  <th className="px-4 py-3 font-medium">Detail</th>
                  <th className="px-4 py-3 font-medium">Invoice</th>
                  <th className="px-4 py-3 font-medium">Transaction</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => {
                  const { title, detail } = describeEvent(e);
                  return (
                    <tr key={e.id} className="table-row align-top">
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-text1">{formatDateTime(e.at)}</td>
                      <td className="px-4 py-2.5 font-mono text-xs">{e.kind}</td>
                      <td className="max-w-[360px] px-4 py-2.5 text-xs text-text1">
                        <p className="font-medium text-text0">{title}</p>
                        {detail ? <p className="break-words font-mono text-[11px]">{detail}</p> : null}
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        {e.invoiceId ? <Link to={`/invoices/${e.invoiceId}`} className="font-mono text-brand2 hover:underline">{e.invoiceId}</Link> : '—'}
                        {e.reviewTxId ? <p className="font-mono text-[11px] text-text1">review {e.reviewTxId}</p> : null}
                      </td>
                      <td className="px-4 py-2.5">{e.txHash ? <TxLink hash={e.txHash} /> : <span className="text-text1">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
