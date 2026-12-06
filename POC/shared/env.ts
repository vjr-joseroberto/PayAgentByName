import { config } from 'dotenv';
import { resolve } from 'node:path';

config({ path: resolve(import.meta.dirname, '..', '.env') });

export const RPC_URL = process.env.SEPOLIA_RPC_URL || 'https://sepolia.gateway.tenderly.co';
export const UNISWAP_API_KEY = process.env.UNISWAP_API_KEY || '';

export type Role = 'OWNER' | 'AGENT' | 'BROADCASTER' | 'REVIEWER';

export function privateKey(role: Role): `0x${string}` {
  const v = process.env[`${role}_PK`];
  if (!v) throw new Error(`Falta ${role}_PK no POC/.env (rode: npx tsx p0-env/generate-keys.ts)`);
  return v as `0x${string}`;
}

// RPC só para ENVIAR transações (o gateway Tenderly limita eth_sendRawTransaction com 429)
export const SEND_RPC_URL = process.env.SEND_RPC_URL || 'https://ethereum-sepolia-rpc.publicnode.com';
