import { ArrowUpRight, Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { addressUrl, explorerBase, txUrl } from '../../lib/explorer';
import { shortAddress, shortHash } from '../../lib/format';

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        } catch {
          /* ignore */
        }
      }}
      className="rounded p-1 text-text1 hover:text-text0"
      aria-label="Copy"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

export function Address({ address, base }: { address?: string; base?: string }) {
  if (!address) return <span className="text-text1">—</span>;
  const href = addressUrl(address, explorerBase(base));
  return (
    <span className="inline-flex items-center gap-1 font-mono text-xs text-text1">
      <a href={href} target="_blank" rel="noreferrer" className="hover:text-brand2" title={address}>
        {shortAddress(address)}
      </a>
      <CopyButton value={address} />
    </span>
  );
}

export function TxLink({ hash, base, label }: { hash?: string; base?: string; label?: string }) {
  if (!hash) return <span className="text-text1">—</span>;
  return (
    <a
      href={txUrl(hash, explorerBase(base))}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 font-mono text-xs text-brand2 hover:underline"
      title={hash}
    >
      {label ?? shortHash(hash)}
      <ArrowUpRight className="h-3 w-3" />
    </a>
  );
}
