import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { CheckCircle2, Info, XCircle } from 'lucide-react';

type Kind = 'ok' | 'bad' | 'info';
type Toast = { id: number; kind: Kind; message: string };

const ToastContext = createContext<{ push: (message: string, kind?: Kind) => void }>({ push: () => {} });

const ICON = { ok: CheckCircle2, bad: XCircle, info: Info };
const STYLE = {
  ok: 'border-ok/30 bg-ok/10 text-ok',
  bad: 'border-bad/30 bg-bad/10 text-bad',
  info: 'border-brand/30 bg-brand/10 text-brand',
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((message: string, kind: Kind = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);
  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex w-[min(92vw,360px)] flex-col gap-2" aria-live="polite">
        {toasts.map((t) => {
          const Icon = ICON[t.kind];
          return (
            <div key={t.id} className={`animate-rise rounded-btn border px-4 py-3 text-sm shadow-glow ${STYLE[t.kind]}`}>
              <div className="flex items-start gap-2">
                <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="break-words">{t.message}</span>
              </div>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
