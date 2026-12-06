import { createPublicClient, createWalletClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { config } from '../config.js';

export const chain = sepolia;

export const publicClient = createPublicClient({
  chain,
  transport: http(config.sepoliaRpcUrl, { retryCount: 8, retryDelay: 2_000, timeout: 120_000 }),
});

export type Role = 'OWNER' | 'AGENT' | 'BROADCASTER' | 'REVIEWER';

export function accountFor(role: Role) {
  return privateKeyToAccount(config.keys[role] as `0x${string}`);
}

export function walletFor(role: Role) {
  return createWalletClient({
    account: accountFor(role),
    chain,
    transport: http(config.sendRpcUrl, { retryCount: 8, retryDelay: 2_000, timeout: 120_000 }),
  });
}

export const addressOf = (role: Role) => accountFor(role).address;

export const TX_OPTIONS = { retryCount: 8, retryDelay: 2_000, timeout: 120_000 } as const;
