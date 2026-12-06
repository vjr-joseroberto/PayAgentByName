import { Check, Copy, User } from 'lucide-react';
import { useState } from 'react';

function gradients(name: string): [string, string] {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) % 360;
  return [`hsl(${hash} 70% 58%)`, `hsl(${(hash + 70) % 360} 75% 45%)`];
}

export function EnsName({ name, size = 'md', showAvatar = true }: { name: string; size?: 'sm' | 'md' | 'lg'; showAvatar?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [a, b] = gradients(name);
  const dims = size === 'lg' ? 'h-10 w-10 text-base' : size === 'sm' ? 'h-6 w-6 text-[10px]' : 'h-8 w-8 text-xs';
  const text = size === 'lg' ? 'text-lg font-semibold' : 'text-sm font-semibold';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(name);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-2 overflow-hidden">
      {showAvatar ? (
        <span
          className={`grid shrink-0 place-items-center rounded-full border border-white/10 font-display font-bold text-white/90 ${dims}`}
          style={{ background: `linear-gradient(135deg, ${a}, ${b})` }}
          aria-hidden
        >
          {name.replace(/\.eth$/, '').charAt(0).toUpperCase() || <User className="h-4 w-4" />}
        </span>
      ) : null}
      <span className={`truncate font-mono ${text}`} title={name}>
        {name}
      </span>
      <button onClick={copy} className="shrink-0 rounded p-1 text-text1 hover:text-text0" aria-label="Copy ENS name">
        {copied ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
    </span>
  );
}
