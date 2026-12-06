import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  encodeFunctionData,
  formatUnits,
  keccak256,
  namehash,
  parseAbi,
  toBytes,
  toHex,
  type Address,
  type Hex,
} from 'viem';
import { packetToBytes } from 'viem/ens';
import { privateKeyToAddress } from 'viem/accounts';
import { EngineBlox, TxAction, flowReadiness, GUARD_CONTROLLER_FUNCTION_SELECTORS as GSEL } from '@bloxchain/sdk';
import { config } from '../src/config.js';
import { publicClient, walletFor, addressOf, type Role } from '../src/adapters/chain.js';
import { readPaymentPreference, readAddressRecord, resolveEnsName } from '../src/adapters/ens.js';
import { readAllowance, readAcceptsToken, readCaps, readPayee, readRouterTreasury, readTokenBalance } from '../src/adapters/router.js';
import { encodePreference } from '../src/domain/preference.js';
import * as bx from '../src/adapters/bloxchain.js';
import { APPROVE_CANDIDATES, CANCEL_CANDIDATES } from '../src/app/demo.js';

const USDC = config.addresses.usdc as Address;
const LINK = config.addresses.link as Address;
const ROUTER = config.addresses.router as Address;
const TREASURY = config.addresses.treasury as Address;
const PARENT = config.addresses.ensParent;
const RESOLVER = config.addresses.ensResolver as Address;
const GAS = 80_000_000n;

const SETTERS = parseAbi([
  'function setData(bytes name, string key, bytes value)',
  'function setAddress(bytes name, uint256 coinType, bytes addressBytes)',
]);
const ROUTER_ADMIN = parseAbi(['function setLimits(address token, uint256 maxPerPayment, uint256 dailyCap)', 'function approve(address spender, uint256 amount) returns (bool)']);

const ok = (m: string) => console.log(`✔ ${m}`);
const skip = (m: string) => console.log(`✔ already set: ${m}`);

const payeeFor = (label: string) => privateKeyToAddress(keccak256(toBytes(`poc-payee-${label}`))) as Address;

async function writeEns(functionName: 'setAddress' | 'setData', args: unknown[]) {
  const wallet = walletFor('OWNER');
  const hash = await wallet.writeContract({ address: RESOLVER, abi: SETTERS, functionName, args: args as never, gas: GAS } as never);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`${functionName} reverted: ${hash}`);
  return hash;
}

async function ensureSubname(label: string, preferenceTokens: Address[]) {
  const name = `${label}.${PARENT}`;
  const existing = await readAddressRecord(name);
  const desired = payeeFor(label);
  if (!existing || existing === '0x0000000000000000000000000000000000000000') {
    const hash = await writeEns('setAddress', [toHex(packetToBytes(name)), 60n, desired]);
    ok(`${name} address set to ${desired} (tx ${hash})`);
  } else {
    skip(`${name} address ${existing}`);
  }

  const existingPrefs = await readPaymentPreference(name);
  if (existingPrefs.status !== 'ok') {
    const value = encodePreference(preferenceTokens.map((token) => ({ chainId: 11155111n, token })));
    const hash = await writeEns('setData', [toHex(packetToBytes(name)), 'payment-preference', value]);
    ok(`${name} preference set to [${preferenceTokens.map((t) => (t === USDC ? 'USDC' : 'LINK')).join(', ')}] (tx ${hash})`);
  } else {
    skip(`${name} preference already published`);
  }

  return (await readAddressRecord(name)) ?? desired;
}

async function ensureLimits() {
  const caps = await readCaps(USDC);
  if (caps.maxPerPayment === config.limits.perPayment && caps.dailyCap === config.limits.daily) {
    skip(`Router limits: per ${formatUnits(caps.maxPerPayment, 6)}, daily ${formatUnits(caps.dailyCap, 6)}`);
    return;
  }
  const data = encodeFunctionData({ abi: ROUTER_ADMIN, functionName: 'setLimits', args: [USDC, config.limits.perPayment, config.limits.daily] });
  const { hash } = await bx.oneSignature('OWNER', 'setLimits', ROUTER, bx.argsOf(data as Hex), bx.INNER_GAS);
  ok(`setLimits(per ${formatUnits(config.limits.perPayment, 6)}, daily ${formatUnits(config.limits.daily, 6)}) (tx ${hash})`);
}

async function ensureAllowance() {
  const allowance = await readAllowance(USDC, TREASURY, ROUTER);
  if (allowance >= config.limits.allowance) {
    skip(`allowance ${formatUnits(allowance, 6)} USDC`);
    return;
  }
  const data = encodeFunctionData({ abi: ROUTER_ADMIN, functionName: 'approve', args: [ROUTER, config.limits.allowance] });
  const { hash } = await bx.oneSignature('OWNER', 'approve', USDC, bx.argsOf(data as Hex), bx.INNER_GAS);
  ok(`allowance raised to ${formatUnits(config.limits.allowance, 6)} USDC (tx ${hash})`);
}

async function ensureGraficaApproved(grafica: Address) {
  const state = await readPayee(grafica);
  if (state.approved) {
    skip(`payee grafica ${grafica} approved`);
    return;
  }
  const name = `grafica.${PARENT}`;
  const { txId } = await bx.requestPayeeReview(grafica, namehash(name), [USDC]);
  ok(`grafica review requested (on-chain txId ${txId})`);
  const { typedData, params } = await bx.buildReviewTypedData(txId, 'approve');
  const signature = await walletFor('REVIEWER').signTypedData({
    domain: typedData.domain,
    types: typedData.types,
    primaryType: typedData.primaryType,
    message: typedData.message,
  } as never);
  const { hash } = await bx.submitReviewSignature({ txId, action: 'approve', signature, params });
  ok(`grafica approved by the reviewer (tx ${hash})`);
}

async function checkReadiness() {
  const g = bx.guard('OWNER');
  const readiness = await flowReadiness(g as never, {
    selector: bx.SEL.pay,
    targets: [ROUTER],
    accountAddress: TREASURY,
    roles: [
      { role: keccak256(toBytes('PAYMENT_AGENT')), actions: [TxAction.SIGN_META_REQUEST_AND_APPROVE] },
      { role: EngineBlox.BROADCASTER_ROLE, actions: [TxAction.EXECUTE_META_REQUEST_AND_APPROVE] },
    ],
  } as never);
  if (!readiness.open) throw new Error(`flowReadiness(pay) is closed: ${JSON.stringify(readiness)}`);
  ok('flowReadiness(pay) is open');
}

async function main() {
  console.log(`Provision (reuse) — treasury ${TREASURY}, router ${ROUTER}, parent ${PARENT}`);

  const onchainTreasury = await readRouterTreasury();
  if (onchainTreasury.toLowerCase() !== TREASURY.toLowerCase()) throw new Error('router.treasury() mismatch');

  const usdcBal = await readTokenBalance(USDC, TREASURY);
  if (usdcBal < 5_000_000n) console.log(`! treasury has only ${formatUnits(usdcBal, 6)} USDC (demo needs ~5)`);
  else ok(`treasury USDC balance ${formatUnits(usdcBal, 6)}`);

  await ensureLimits();
  await ensureAllowance();

  const padariaAddr = await ensureSubname('padaria', [LINK]);
  const graficaAddr = await ensureSubname('grafica', [USDC]);
  await ensureSubname('oficina', [USDC]);
  await ensureSubname('golpista', [LINK]);
  for (const label of [...APPROVE_CANDIDATES, ...CANCEL_CANDIDATES]) await ensureSubname(label, [USDC]);

  // Existing padaria must accept both tokens for the swap and same-token scenarios.
  if (!(await readAcceptsToken(padariaAddr, USDC)) || !(await readAcceptsToken(padariaAddr, LINK))) {
    console.log('! padaria is missing USDC/LINK approval; re-run the original setup or approve manually');
  } else {
    ok('padaria accepts USDC and LINK');
  }

  await ensureGraficaApproved(graficaAddr);
  if (!(await readAcceptsToken(graficaAddr, USDC))) throw new Error('grafica does not accept USDC after approval');
  ok('grafica accepts USDC');

  if ((await readPayee(payeeFor('oficina'))).approved) console.log('! oficina is already approved (it should stay new for the review demo)');
  if ((await readPayee(payeeFor('golpista'))).approved) console.log('! golpista is already approved (it should stay unapproved)');

  await checkReadiness();

  const report = {
    mode: 'reuse',
    at: new Date().toISOString(),
    treasury: TREASURY,
    router: ROUTER,
    parent: PARENT,
    resolver: RESOLVER,
    caps: await readCaps(USDC),
    allowance: await readAllowance(USDC, TREASURY, ROUTER),
    subnames: { padaria: padariaAddr, grafica: graficaAddr },
  };
  const out = resolve(config.rootDir, 'deployments', `provision-${new Date().toISOString().slice(0, 10)}.json`);
  mkdirSync(resolve(config.rootDir, 'deployments'), { recursive: true });
  writeFileSync(out, JSON.stringify(report, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
  console.log(`\nProvision OK. Report: ${out}`);
}

main().catch((e) => {
  console.error(`\nProvision failed: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});

// Keep type imports used in annotations from being flagged as unused at runtime.
export type { Role };
