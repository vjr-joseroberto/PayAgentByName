import { createPublicClient, createWalletClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { RPC_URL, SEND_RPC_URL, privateKey, type Role } from './env';

export const chain = sepolia;
export const publicClient = createPublicClient({ chain, transport: http(RPC_URL, { retryCount: 8, retryDelay: 2000, timeout: 120_000 }) });

export function account(role: Role) {
  return privateKeyToAccount(privateKey(role));
}

export function walletFor(role: Role) {
  return createWalletClient({ account: account(role), chain, transport: http(SEND_RPC_URL, { retryCount: 8, retryDelay: 2000, timeout: 120_000 }) });
}
