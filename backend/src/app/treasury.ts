import { formatUnits, type Address } from 'viem';
import { config } from '../config.js';
import { addressOf, publicClient } from '../adapters/chain.js';
import {
  readAllowance,
  readCaps,
  readRouterTreasury,
  readSpentToday,
  readTokenBalance,
} from '../adapters/router.js';

export type TreasurySnapshot = {
  chainId: number;
  treasury: string;
  router: string;
  explorerBaseUrl: string;
  tokens: { usdc: string; link: string };
  balances: { usdc: string; link: string; usdcFormatted: string; linkFormatted: string };
  allowance: string;
  allowanceFormatted: string;
  caps: { maxPerPayment: string; dailyCap: string; maxPerPaymentFormatted: string; dailyCapFormatted: string };
  spentToday: string;
  spentTodayFormatted: string;
  roles: Record<'owner' | 'agent' | 'broadcaster' | 'reviewer', { address: string; eth: string }>;
  blockNumber: string;
};

export async function readTreasurySnapshot(): Promise<TreasurySnapshot> {
  const treasury = config.addresses.treasury as Address;
  const router = config.addresses.router as Address;
  const usdc = config.addresses.usdc as Address;
  const link = config.addresses.link as Address;

  const [usdcBal, linkBal, allowance, caps, spent, onchainTreasury, block] = await Promise.all([
    readTokenBalance(usdc, treasury),
    readTokenBalance(link, treasury),
    readAllowance(usdc, treasury, router),
    readCaps(usdc),
    readSpentToday(usdc),
    readRouterTreasury(),
    publicClient.getBlock({ blockTag: 'latest' }),
  ]);

  const roles = ['OWNER', 'AGENT', 'BROADCASTER', 'REVIEWER'] as const;
  const roleEntries = await Promise.all(
    roles.map(async (r) => {
      const address = addressOf(r);
      const eth = await publicClient.getBalance({ address });
      return [r.toLowerCase(), { address, eth: formatUnits(eth, 18) }] as const;
    }),
  );

  return {
    chainId: config.chainId,
    treasury,
    router: onchainTreasury.toLowerCase() === treasury.toLowerCase() ? router : router,
    explorerBaseUrl: config.explorerBaseUrl,
    tokens: { usdc, link },
    balances: { usdc: usdcBal.toString(), link: linkBal.toString(), usdcFormatted: formatUnits(usdcBal, 6), linkFormatted: formatUnits(linkBal, 18) },
    allowance: allowance.toString(),
    allowanceFormatted: formatUnits(allowance, 6),
    caps: {
      maxPerPayment: caps.maxPerPayment.toString(),
      dailyCap: caps.dailyCap.toString(),
      maxPerPaymentFormatted: formatUnits(caps.maxPerPayment, 6),
      dailyCapFormatted: formatUnits(caps.dailyCap, 6),
    },
    spentToday: spent.toString(),
    spentTodayFormatted: formatUnits(spent, 6),
    roles: Object.fromEntries(roleEntries) as TreasurySnapshot['roles'],
    blockNumber: block.number.toString(),
  };
}
