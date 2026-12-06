import { formatUnits } from 'viem';
import { config } from '../src/config.js';
import { publicClient, addressOf } from '../src/adapters/chain.js';
import { readPaymentPreference, resolveEnsName } from '../src/adapters/ens.js';
import { readAllowance, readCaps, readRouterTreasury, readSpentToday, readTokenBalance } from '../src/adapters/router.js';
import { quoteAndBuild } from '../src/adapters/uniswap.js';
import { analyzeInvoice } from '../src/adapters/llm.js';
import type { Address } from 'viem';

const ok = (m: string) => console.log(`✔ ${m}`);
const warn = (m: string) => console.log(`! ${m}`);
const fail = (m: string) => {
  console.error(`✖ ${m}`);
  failures.push(m);
};
const failures: string[] = [];

async function main() {
  console.log(`Node ${process.version} | chain ${config.chainId} | ${config.explorerBaseUrl}`);

  const block = await publicClient.getBlock({ blockTag: 'latest' });
  ok(`RPC reading at block ${block.number}`);

  for (const role of ['OWNER', 'AGENT', 'BROADCASTER', 'REVIEWER'] as const) {
    const address = addressOf(role);
    const balance = await publicClient.getBalance({ address });
    const line = `${role.padEnd(11)} ${address}  ${formatUnits(balance, 18)} ETH`;
    if (balance === 0n) fail(line);
    else ok(line);
  }

  const treasury = config.addresses.treasury as Address;
  const router = config.addresses.router as Address;
  const usdc = config.addresses.usdc as Address;
  const link = config.addresses.link as Address;

  for (const [label, address] of [
    ['treasury', treasury],
    ['router', router],
  ] as const) {
    const code = await publicClient.getCode({ address });
    if (!code || code === '0x') fail(`${label} has no code at ${address}`);
    else ok(`${label} has code (${(code.length - 2) / 2} bytes) at ${address}`);
  }

  const onchainTreasury = await readRouterTreasury();
  if (onchainTreasury.toLowerCase() !== treasury.toLowerCase()) fail(`router.treasury() = ${onchainTreasury}, expected ${treasury}`);
  else ok('router.treasury() matches TREASURY_ADDRESS');

  const [usdcBal, linkBal, allowance, caps, spent] = await Promise.all([
    readTokenBalance(usdc, treasury),
    readTokenBalance(link, treasury),
    readAllowance(usdc, treasury, router),
    readCaps(usdc),
    readSpentToday(usdc),
  ]);
  ok(`treasury USDC ${formatUnits(usdcBal, 6)} | LINK ${formatUnits(linkBal, 18)}`);
  ok(`allowance ${formatUnits(allowance, 6)} USDC | per-payment cap ${formatUnits(caps.maxPerPayment, 6)} | daily cap ${formatUnits(caps.dailyCap, 6)} | spent today ${formatUnits(spent, 6)}`);
  if (caps.dailyCap - spent < 4_000_000n) warn('daily cap has less than 4 USDC left today (run `npm run provision` to reset limits)');
  if (usdcBal < 4_000_000n) warn('treasury has less than 4 USDC (demo needs ~5)');

  const parent = await resolveEnsName(config.addresses.ensParent);
  if (!parent.preferences || parent.preferences.status === 'malformed') warn(`parent name ${config.addresses.ensParent} has no usable record`);

  for (const label of ['padaria', 'grafica', 'oficina', 'golpista']) {
    const name = `${label}.${config.addresses.ensParent}`;
    const r = await resolveEnsName(name);
    const prefs = r.preferences.status === 'ok' ? r.preferences.entries.map((p) => p.token ?? 'native').join(',') : r.preferences.status;
    if (!r.address) warn(`${name}: no address (run provision)`);
    else ok(`${name} → ${r.address} | preference: ${prefs}`);
  }

  const quote = await quoteAndBuild({ tokenIn: usdc, tokenOut: link, amountIn: 1_000_000n, router, slippageBps: config.slippageBps });
  ok(`Uniswap quote USDC→LINK: ${formatUnits(quote.quotedOut, 18)} LINK, minOut ${formatUnits(quote.minOut, 18)}, target ${quote.target}`);

  if (!config.llm.apiKey) {
    warn('LLM_API_KEY absent → rules-only fallback (LLM tests blocked, not skipped silently)');
  } else {
    const r = await analyzeInvoice({
      ensName: `padaria.${config.addresses.ensParent}`,
      amount: '0.50',
      token: 'USDC',
      description: 'Bread and coffee',
      payeeKnown: true,
      previousPaymentsToPayee: 1,
      limits: { perPayment: '5', daily: '50', spentToday: '0' },
      ensSignals: { hasPreference: true, preferredToken: 'LINK' },
    });
    const where = `${config.llm.provider} @ ${config.llm.baseUrl} model ${config.llm.model}`;
    if (r.analysis) ok(`LLM real call OK in ${r.latencyMs} ms (${where}) → ${r.analysis.suggestedVerdict}/${r.analysis.risk}`);
    else fail(`LLM key is set but the call failed (${where}): ${r.unavailableReason}`);
  }

  if (failures.length) {
    console.error(`\n${failures.length} required check(s) failed.`);
    process.exit(1);
  }
  console.log('\nPreflight OK.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
