import { createWalletClient, custom, type Address, type Hex } from 'viem';
import { sepolia } from 'viem/chains';
import type { TypedDataResponse } from '../types';

export const SEPOLIA_CHAIN_ID = 11155111;
export const SEPOLIA_HEX = '0xaa36a7';

export class WalletError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WalletError';
  }
}

function provider() {
  if (!window.ethereum) throw new WalletError('MetaMask is not installed');
  return window.ethereum;
}

export async function activeAccount(): Promise<Address | undefined> {
  if (!window.ethereum) return undefined;
  try {
    const accounts = (await window.ethereum.request({ method: 'eth_accounts' })) as string[];
    return (accounts[0] as Address | undefined) ?? undefined;
  } catch {
    return undefined;
  }
}

export async function connectWallet(): Promise<Address> {
  const p = provider();
  const accounts = (await p.request({ method: 'eth_requestAccounts' })) as string[];
  if (!accounts[0]) throw new WalletError('No account authorized in MetaMask');
  await ensureSepolia();
  return accounts[0] as Address;
}

export async function currentChainId(): Promise<number | undefined> {
  if (!window.ethereum) return undefined;
  const hex = (await window.ethereum.request({ method: 'eth_chainId' })) as string;
  return Number.parseInt(hex, 16);
}

export async function ensureSepolia(): Promise<void> {
  const p = provider();
  try {
    await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: SEPOLIA_HEX }] });
  } catch (e) {
    const code = (e as { code?: number }).code;
    if (code === 4902) {
      await p.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: SEPOLIA_HEX,
            chainName: 'Sepolia',
            nativeCurrency: { name: 'Sepolia ETH', symbol: 'ETH', decimals: 18 },
            rpcUrls: ['https://ethereum-sepolia-rpc.publicnode.com'],
            blockExplorerUrls: ['https://sepolia.etherscan.io'],
          },
        ],
      });
    } else if (code !== 4001) {
      throw e;
    }
  }
}

/** Sign the EIP-712 payload produced by the backend (the wallet adds EIP712Domain itself). */
export async function signReviewTypedData(account: Address, typed: TypedDataResponse): Promise<Hex> {
  const client = createWalletClient({ account, chain: sepolia, transport: custom(provider() as never) });
  return client.signTypedData({
    account,
    domain: typed.domain,
    types: typed.types,
    primaryType: typed.primaryType,
    message: typed.message,
  } as never);
}

export function sameAddress(a?: string, b?: string): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}
