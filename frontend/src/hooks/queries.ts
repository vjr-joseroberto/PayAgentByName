import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { InvoiceStatus } from '../types';

export const useConfig = () => useQuery({ queryKey: ['config'], queryFn: api.config, staleTime: 5 * 60_000 });

export const useTreasury = () => useQuery({ queryKey: ['treasury'], queryFn: api.treasury, refetchInterval: 15_000 });

export const usePayees = () => useQuery({ queryKey: ['payees'], queryFn: api.payees, staleTime: 30_000 });

export const useInvoices = (status?: InvoiceStatus) =>
  useQuery({ queryKey: ['invoices', status ?? 'all'], queryFn: () => api.invoices(status), refetchInterval: 10_000 });

export const useInvoice = (id?: string) =>
  useQuery({
    queryKey: ['invoice', id],
    queryFn: () => api.invoice(id!),
    enabled: Boolean(id),
    refetchInterval: (query) => {
      const status = query.state.data?.invoice.status;
      return status === 'PAYING' || status === 'AWAITING_REVIEW' || status === 'RECEIVED' || status === 'ANALYZED' ? 2_000 : false;
    },
  });

export const useReviews = (status: 'PENDING' | 'APPROVED' | 'CANCELLED' = 'PENDING') =>
  useQuery({ queryKey: ['reviews', status], queryFn: () => api.reviews(status), refetchInterval: 10_000 });

export const useAudit = (invoiceId?: string) =>
  useQuery({ queryKey: ['audit', invoiceId ?? 'all'], queryFn: () => api.audit({ invoiceId, limit: 500 }), refetchInterval: 5_000 });
