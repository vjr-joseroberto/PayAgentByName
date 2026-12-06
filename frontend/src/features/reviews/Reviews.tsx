import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Clock, ShieldAlert, ShieldCheck, Wallet, X } from 'lucide-react';
import { api } from '../../lib/api';
import { useReviews } from '../../hooks/queries';
import { useWallet } from '../../hooks/useWallet';
import { Address, Button, Card, EmptyState, EnsName, ErrorState, Skeleton, StatusBadge, TokenChip, TxLink, useToast } from '../../components/ui';
import { formatDateTime, relativeTime, shortAddress } from '../../lib/format';
import { sameAddress, signReviewTypedData } from '../../lib/wallet';

export function Reviews() {
  const pending = useReviews('PENDING');
  const resolved = useReviews('APPROVED');
  const cancelled = useReviews('CANCELLED');
  const { address, connect, connecting, error: walletError } = useWallet();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string>();

  const resolve = async (txId: string, action: 'approve' | 'cancel') => {
    setBusy(`${txId}:${action}`);
    try {
      const typed = await api.reviewTypedData(txId, action);
      const account = address ?? (await connect());
      if (!account) throw new Error(walletError ?? 'Connect MetaMask to sign');
      if (!sameAddress(account, typed.expectedSigner)) {
        throw new Error(`Wrong account. Switch MetaMask to the reviewer ${shortAddress(typed.expectedSigner)}.`);
      }
      const signature = await signReviewTypedData(account, typed);
      const result = await api.submitReview(txId, action, signature);
      toast.push(action === 'approve' ? 'Payee approved — payments can resume' : 'Request cancelled on-chain', action === 'approve' ? 'ok' : 'info');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['reviews'] }),
        queryClient.invalidateQueries({ queryKey: ['invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['treasury'] }),
      ]);
      void result;
    } catch (e) {
      toast.push(e instanceof Error ? e.message : String(e), 'bad');
    } finally {
      setBusy(undefined);
    }
  };

  const allResolved = [...(resolved.data ?? []), ...(cancelled.data ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Reviewer queue</h1>
        <p className="mt-1 max-w-2xl text-sm text-text1">
          First payments to a new payee need a human signature. The agent cannot approve its own request, and the signature is an EOA signature verified on-chain.
        </p>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-warn/30 bg-warn/10 p-4 text-sm text-warn">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <p><span className="font-semibold">Your signature executes immediately</span>, without waiting for the Bloxchain time lock. Check the address, ENS name and tokens before signing.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-text1">
        <span className="inline-flex items-center gap-1 rounded-btn border border-line bg-bg2/60 px-2.5 py-1.5"><Wallet className="h-3.5 w-3.5" /> {address ? shortAddress(address) : 'Wallet not connected'}</span>
        {!address ? <Button variant="secondary" loading={connecting} onClick={() => void connect()} className="min-h-[36px] px-2.5 text-xs">Connect MetaMask</Button> : null}
      </div>

      {pending.isLoading ? (
        <div className="space-y-3">{[0, 1].map((i) => <Skeleton key={i} className="h-40" />)}</div>
      ) : pending.isError ? (
        <ErrorState message={pending.error.message} onRetry={() => pending.refetch()} />
      ) : !pending.data?.length ? (
        <EmptyState title="No pending reviews" body="Run the “First payment to a new payee” scenario to create a real Delayed-release request." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {pending.data.map((r) => (
            <Card key={r.txId}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <EnsName name={r.ensName} />
                  <p className="mt-1 text-xs text-text1">on-chain txId {r.txId}</p>
                </div>
                <StatusBadge status={r.status} />
              </div>
              <div className="mt-4 space-y-2 rounded-xl border border-line bg-bg2/50 p-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-text1">Payee address</span>
                  <Address address={r.payee} />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-text1">Tokens allowed</span>
                  <span className="flex flex-wrap justify-end gap-1">{r.tokens.map((t) => <TokenChip key={t} address={t} compact />)}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-text1">Requested</span>
                  <span className="flex items-center gap-1 text-xs"><Clock className="h-3.5 w-3.5" /> {relativeTime(r.createdAt)}</span>
                </div>
                {r.releaseTime ? (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-text1">Time lock releases</span>
                    <span className="text-xs">{formatDateTime(new Date(Number(r.releaseTime) * 1000).toISOString())}</span>
                  </div>
                ) : null}
                {r.requestTxHash ? (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-text1">Request tx</span>
                    <TxLink hash={r.requestTxHash} />
                  </div>
                ) : null}
              </div>
              <div className="mt-4 flex gap-2">
                <Button
                  className="flex-1"
                  loading={busy === `${r.txId}:approve`}
                  disabled={Boolean(busy)}
                  onClick={() => void resolve(r.txId, 'approve')}
                  icon={<Check className="h-4 w-4" />}
                >
                  Approve payee
                </Button>
                <Button
                  variant="danger"
                  className="flex-1"
                  loading={busy === `${r.txId}:cancel`}
                  disabled={Boolean(busy)}
                  onClick={() => void resolve(r.txId, 'cancel')}
                  icon={<X className="h-4 w-4" />}
                >
                  Cancel
                </Button>
              </div>
              <p className="mt-3 text-[11px] text-text1">Approval signs the backend-built EIP-712 payload with MetaMask; the broadcaster submits it and the account verifies it on-chain.</p>
            </Card>
          ))}
        </div>
      )}

      {allResolved.length ? (
        <Card>
          <div className="mb-3 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-text1" />
            <h2 className="font-display text-lg font-semibold">Recently resolved</h2>
          </div>
          <ul className="divide-y divide-line/60">
            {allResolved.slice(0, 8).map((r) => (
              <li key={r.txId} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-mono text-xs">{r.ensName}</p>
                  <p className="text-[11px] text-text1">{relativeTime(r.updatedAt)} · txId {r.txId}</p>
                </div>
                <div className="flex items-center gap-2">
                  {r.resolveTxHash ? <TxLink hash={r.resolveTxHash} /> : null}
                  <StatusBadge status={r.status} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
