import { BrowserRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { Activity, FileText, GaugeCircle, LayoutDashboard, ScrollText, ShieldCheck, Wallet } from 'lucide-react';
import { useWallet } from './hooks/useWallet';
import { useConfig } from './hooks/queries';
import { shortAddress } from './lib/format';
import { Dashboard } from './features/dashboard/Dashboard';
import { Invoices } from './features/invoices/Invoices';
import { InvoiceDetail } from './features/invoice-detail/InvoiceDetail';
import { Reviews } from './features/reviews/Reviews';
import { Guardrails } from './features/guardrails/Guardrails';
import { Audit } from './features/audit/Audit';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/invoices', label: 'Invoices', icon: FileText },
  { to: '/reviews', label: 'Reviews', icon: ShieldCheck },
  { to: '/guardrails', label: 'Guard rails', icon: GaugeCircle },
  { to: '/audit', label: 'Audit', icon: ScrollText },
];

function Header() {
  const { address, connect, connecting, error } = useWallet();
  const { data: config } = useConfig();

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg0/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center justify-between gap-3">
          <NavLink to="/" className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-brand to-brand2 text-white shadow-glow" aria-hidden>
              <Activity className="h-5 w-5" />
            </span>
            <span>
              <span className="block font-display text-base font-semibold leading-tight tracking-tight">PayAgentByName</span>
              <span className="block text-[11px] text-text1">Pay by ENS. The chain decides.</span>
            </span>
          </NavLink>
          <span className="chip sm:hidden">Sepolia</span>
          <button
            onClick={() => void connect()}
            disabled={connecting}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-btn border border-line bg-bg2/70 px-3 text-xs font-semibold hover:bg-bg2 sm:hidden"
          >
            <Wallet className="h-4 w-4" />
            {address ? shortAddress(address) : connecting ? 'Connecting…' : 'Connect'}
          </button>
        </div>

        <nav className="flex items-center gap-1 overflow-x-auto pb-1 lg:pb-0" aria-label="Main">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `inline-flex shrink-0 items-center gap-1.5 rounded-btn px-3 py-2 text-sm font-medium transition ${
                  isActive ? 'bg-brand/15 text-text0' : 'text-text1 hover:bg-white/5 hover:text-text0'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden items-center gap-3 sm:flex">
          {config?.llmEnabled ? (
            <span className="chip" title={config.llmModel}>LLM advisory</span>
          ) : (
            <span className="chip" title="No LLM_API_KEY">Rules-only</span>
          )}
          <span className="chip">Sepolia · {config?.chainId ?? 11155111}</span>
          <button
            onClick={() => void connect()}
            disabled={connecting}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-btn border border-line bg-bg2/70 px-3 text-xs font-semibold hover:bg-bg2"
          >
            <Wallet className="h-4 w-4" />
            {address ? shortAddress(address) : connecting ? 'Connecting…' : 'Connect wallet'}
          </button>
        </div>
      </div>
      {error ? <p className="mx-auto max-w-7xl px-4 pb-2 text-xs text-bad sm:px-6">{error}</p> : null}
    </header>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen overflow-x-hidden">
        <Header />
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/invoices" element={<Invoices />} />
            <Route path="/invoices/:id" element={<InvoiceDetail />} />
            <Route path="/reviews" element={<Reviews />} />
            <Route path="/guardrails" element={<Guardrails />} />
            <Route path="/audit" element={<Audit />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <footer className="mx-auto max-w-7xl px-4 py-8 text-xs text-text1 sm:px-6">
          PayAgentByName · AI agent pays invoices by ENS name · Bloxchain-governed treasury · Uniswap swaps on Sepolia · Testnet only.
        </footer>
      </div>
    </BrowserRouter>
  );
}
