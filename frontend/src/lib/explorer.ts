const DEFAULT_BASE = 'https://sepolia.etherscan.io';

export function txUrl(hash: string, base = DEFAULT_BASE): string {
  return `${explorerBase(base)}/tx/${hash}`;
}

export function addressUrl(address: string, base = DEFAULT_BASE): string {
  return `${explorerBase(base)}/address/${address}`;
}

export function explorerBase(base?: string): string {
  return base && base.startsWith('http') ? base.replace(/\/$/, '') : DEFAULT_BASE;
}
