// Gera chaves de TESTE (Sepolia) para os papéis do projeto e grava em POC/.env.
// Nunca sobrescreve chaves existentes. O .env está no .gitignore.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts';

const envPath = resolve(import.meta.dirname, '..', '.env');
const current = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';
const roles = ['OWNER', 'AGENT', 'BROADCASTER', 'REVIEWER'] as const;

let out = current;
for (const r of roles) {
  if (!new RegExp(`^${r}_PK=`, 'm').test(out)) {
    out += `${out.endsWith('\n') || out === '' ? '' : '\n'}${r}_PK=${generatePrivateKey()}\n`;
  }
}
if (!/^SEPOLIA_RPC_URL=/m.test(out)) out += 'SEPOLIA_RPC_URL=https://sepolia.gateway.tenderly.co\n';
if (!/^UNISWAP_API_KEY=/m.test(out)) out += 'UNISWAP_API_KEY=\n';
writeFileSync(envPath, out, { mode: 0o600 });

for (const line of out.split('\n')) {
  const m = line.match(/^(OWNER|AGENT|BROADCASTER|REVIEWER)_PK=(0x[0-9a-fA-F]{64})$/);
  if (m) console.log(m[1].padEnd(12), privateKeyToAddress(m[2] as `0x${string}`));
}
