import { describe, it, expect } from 'vitest';
import { encodeFunctionData, parseAbi, keccak256, toBytes, zeroAddress } from 'viem';
import { privateKeyToAddress } from 'viem/accounts';
import { InnerTransactionFailedError, readInnerOutcomes } from '@bloxchain/sdk';
import { publicClient } from '../shared/clients';
import { treasury, routerAddr, oneSignature, argsOf } from './lib';

const USDC = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238' as const;
const erc20 = parseAbi(['function balanceOf(address) view returns (uint256)']);
const routerAbi = parseAbi(['function pay(bytes32,address,address,uint256,address,uint256,address,bytes) returns (uint256)']);
const routerErrors = parseAbi([
  'error OnlyTreasury()', 'error PayeeNotApproved(address payee)', 'error TokenNotAccepted(address payee, address token)',
  'error InvoiceAlreadyPaid(bytes32 invoiceId)', 'error LimitNotSet(address token)', 'error ExceedsPerPaymentCap(uint256 amount, uint256 cap)',
  'error ExceedsDailyCap(uint256 spentAfter, uint256 cap)', 'error SwapTargetNotAllowed(address target)', 'error InsufficientOutput(uint256 received, uint256 minOut)',
]);
const PAYEE = privateKeyToAddress(keccak256(toBytes('poc-payee-padaria')));
const PAYEE2 = privateKeyToAddress(keccak256(toBytes('poc-payee-golpista')));
const T = 1_000_000n;
const RUN = Date.now().toString(36);
const inv = (n: string) => keccak256(toBytes(`${RUN}-${n}`));
const bal = (a: `0x${string}`) => publicClient.readContract({ address: USDC, abi: erc20, functionName: 'balanceOf', args: [a] });

async function agentPays(invoice: `0x${string}`, payee: `0x${string}`, amount: bigint) {
  const data = argsOf(encodeFunctionData({ abi: routerAbi, functionName: 'pay', args: [invoice, payee, USDC, amount, USDC, 0n, zeroAddress, '0x'] }));
  const { b, res } = await oneSignature('AGENT', 'pay', routerAddr(), data);
  return { b, res };
}
async function expectInnerFail(p: ReturnType<typeof agentPays>, name: string) {
  const { b, res } = await p;
  try {
    await b.waitForTransactionAndAssertInner(res, { abi: routerErrors as any });
  } catch (e: any) {
    expect(e).toBeInstanceOf(InnerTransactionFailedError);
    console.log('   recusa interna:', e.errorName, JSON.stringify(e.args, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
    expect(e.errorName).toBe(name);
    return;
  }
  throw new Error(`esperava falha interna ${name}, mas passou`);
}

describe('P2c — pagamento "One signature" (agente assina, broadcaster envia)', () => {
  it('paga 2 USDC ao recebedor aprovado (mesmo token, sem swap)', async () => {
    const [tBefore, pBefore] = [await bal(treasury()), await bal(PAYEE)];
    const { b, res } = await agentPays(inv('f1'), PAYEE, 2n * T);
    const receipt = await b.waitForTransactionAndAssertInner(res);
    console.log('   gasUsed do pagamento', receipt.gasUsed);
    expect(readInnerOutcomes(receipt, { address: treasury() }).some((o) => o.statusName === 'COMPLETED')).toBe(true);
    expect((await bal(PAYEE)) - pBefore).toBe(2n * T);
    expect(tBefore - (await bal(treasury()))).toBe(2n * T);
    expect(await bal(routerAddr())).toBe(0n);
  });

  it('RECUSA recebedor não aprovado (golpista) — a tx minera mas o registro interno fica FAILED', async () => {
    const before = await bal(PAYEE2);
    await expectInnerFail(agentPays(inv('f2'), PAYEE2, 1n * T), 'PayeeNotApproved');
    expect(await bal(PAYEE2)).toBe(before);
  });

  it('RECUSA valor acima do teto por pagamento (6 USDC > 5)', async () => {
    await expectInnerFail(agentPays(inv('f3'), PAYEE, 6n * T), 'ExceedsPerPaymentCap');
  });

  it('RECUSA fatura duplicada (mesmo invoiceId)', async () => {
    const id = inv('f4');
    const first = await agentPays(id, PAYEE, 1n * T);
    await first.b.waitForTransactionAndAssertInner(first.res);
    await expectInnerFail(agentPays(id, PAYEE, 1n * T), 'InvoiceAlreadyPaid');
  });
});
