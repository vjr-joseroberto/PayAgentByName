import type { HTMLAttributes, ReactNode } from 'react';

export function Card({ className = '', children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...props} className={`card animate-rise p-5 ${className}`}>
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="font-display text-lg font-semibold tracking-tight">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-sm text-text1">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-white/5 ${className}`} />;
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-card border border-dashed border-line px-6 py-12 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-full border border-line bg-bg2 text-xl">◇</div>
      <div>
        <p className="font-display text-base font-semibold">{title}</p>
        <p className="mt-1 max-w-sm text-sm text-text1">{body}</p>
      </div>
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-card border border-bad/30 bg-bad/10 p-5 text-sm text-bad">
      <p className="font-semibold">Something went wrong</p>
      <p className="mt-1 text-bad/80">{message}</p>
      {onRetry ? (
        <button onClick={onRetry} className="mt-3 rounded-btn border border-bad/40 px-3 py-2 font-semibold hover:bg-bad/20">
          Try again
        </button>
      ) : null}
    </div>
  );
}
