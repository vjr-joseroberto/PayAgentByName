import { describe, it, expect } from 'vitest';
import { encodeFunctionData, parseAbi, keccak256, toBytes, type Hex } from 'viem';
import { privateKeyToAddress } from 'viem/accounts';
import { txIdFromReceipt, InnerTransactionFailedError } from '@bloxchain/sdk';
import { publicClient, walletFor } from '../shared/clients';
import { writeState, readState } from '../shared/state';
import { SEL, TxAction, GSEL, opType, addr, gc, treasury, routerAddr, oneSignature, argsOf, sign, approvePayeeFlow, INNER_GAS, OUTER_GAS } from './lib';
import { metaTxDeadlineFor } from '@bloxchain/sdk';

const USDC = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238' as const;
const erc20 = parseAbi(['function balanceOf(address) view returns (uint256)', 'function allowance(address,address) view returns (uint256)', 'function transfer(address,uint256) returns (bool)', 'function approve(address,uint256) returns (bool)']);
const routerAbi = parseAbi([
  'function setLimits(address,uint256,uint256)', 'function approvePayee(address,bytes32,address[])',
  'function pay(bytes32,address,address,uint256,address,uint256,address,bytes) returns (uint256)',
  'function maxPerPayment(address) view returns (uint256)', 'function dailyCap(address) view returns (uint256)',
  'function payees(address) view returns (bool approved, bytes32 ensNode)', 'function invoicePaid(bytes32) view returns (bool)',
  'function acceptsToken(address,address) view returns (bool)',
]);
const PAYEE = privateKeyToAddress(keccak256(toBytes('poc-payee-padaria')));
const RUN = Date.now().toString(36);
const PAYEE_RUN = privateKeyToAddress(keccak256(toBytes('poc-payee-p2b-' + RUN))); // novo a cada execução
const PAYEE2 = privateKeyToAddress(keccak256(toBytes('poc-payee-golpista')));
const T = 1_000_000n; // 1 USDC

const read = (fn: string, args: any[]) => publicClient.readContract({ address: routerAddr(), abi: routerAbi, functionName: fn as any, args: args as any }) as Promise<any>;
const bal = (a: `0x${string}`) => publicClient.readContract({ address: USDC, abi: erc20, functionName: 'balanceOf', args: [a] });

describe('P2b — fluxos governados (transações reais)', () => {
  // obs.: os limites 5/8 USDC são deliberadamente baixos; repetir a suíte no mesmo dia pode bater no teto diário (controle funcionando)
  it('o dono ajusta limites no Router via One signature (Router vê msg.sender == tesouraria)', async () => {
    if ((await read('maxPerPayment', [USDC])) === 5n * T) return;
    const data = argsOf(encodeFunctionData({ abi: routerAbi, functionName: 'setLimits', args: [USDC, 5n * T, 8n * T] }));
    const { b, res } = await oneSignature('OWNER', 'setLimits', routerAddr(), data);
    await b.waitForTransactionAndAssertInner(res);
    expect(await read('maxPerPayment', [USDC])).toBe(5n * T);
    expect(await read('dailyCap', [USDC])).toBe(8n * T);
  });

  it('o dono dá allowance de 10 USDC da tesouraria ao Router (teto global = allowance)', async () => {
    if ((await publicClient.readContract({ address: USDC, abi: erc20, functionName: 'allowance', args: [treasury(), routerAddr()] })) >= 10n * T) return;
    const data = argsOf(encodeFunctionData({ abi: erc20, functionName: 'approve', args: [routerAddr(), 10n * T] }));
    const { b, res } = await oneSignature('OWNER', 'approve', USDC, data);
    await b.waitForTransactionAndAssertInner(res);
    expect(await publicClient.readContract({ address: USDC, abi: erc20, functionName: 'allowance', args: [treasury(), routerAddr()] })).toBe(10n * T);
  });

  it('financia a tesouraria com 10 USDC (EOA → conta Bloxchain)', async () => {
    if ((await bal(treasury())) >= 10n * T) return;
    const w = walletFor('OWNER');
    const hash = await w.writeContract({ address: USDC, abi: erc20, functionName: 'transfer', args: [treasury(), 10n * T] });
    await publicClient.waitForTransactionReceipt({ hash });
    expect(await bal(treasury())).toBeGreaterThanOrEqual(10n * T);
  });

  it('SEGURANÇA: o agente NÃO consegue chamar setLimits (sem grant) — recusado antes de gastar', async () => {
    const data = argsOf(encodeFunctionData({ abi: routerAbi, functionName: 'setLimits', args: [USDC, 1_000_000_000n, 1_000_000_000n] }));
    await expect(oneSignature('AGENT', 'setLimits', routerAddr(), data)).rejects.toThrow();
    expect(await read('maxPerPayment', [USDC])).toBe(5n * T);
  });

  it('garante o recebedor "padaria" aprovado para os próximos testes (Delayed release + revisor, só na 1ª vez)', async () => {
    if ((await read('payees', [PAYEE]))[0]) return;
    await approvePayeeFlow(PAYEE, keccak256(toBytes('padaria.pagador.eth')), [USDC]);
    expect((await read('payees', [PAYEE]))[0]).toBe(true);
  });

  let pendingTx: bigint;
  it('agente pede aprovação de recebedor por Delayed release (fica PENDING, nada executa)', async () => {
    const data = argsOf(encodeFunctionData({ abi: routerAbi, functionName: 'approvePayee', args: [PAYEE_RUN, keccak256(toBytes('p2b-' + RUN)), [USDC]] }));
    const g = gc('AGENT');
    const res = await g.executeWithTimeLock(routerAddr(), 0n, SEL.approvePayee, data, INNER_GAS, opType('approvePayee'), { from: addr('AGENT'), gas: OUTER_GAS });
    const receipt = await g.waitForTransactionAndAssertInner(res);
    pendingTx = txIdFromReceipt(receipt, { address: treasury() })!;
    console.log('txId pendente', pendingTx);
    const rec = await gc('OWNER').getTransaction(pendingTx);
    console.log('status', rec.status, 'releaseTime', rec.releaseTime, 'agora', Math.floor(Date.now() / 1000));
    expect(rec.status).toBe(1); // PENDING
    expect((await read('payees', [PAYEE_RUN]))[0]).toBe(false);
    writeState({ pendingApprovePayeeTx: pendingTx.toString() });
  });

  it('SEGURANÇA: o agente não aprova o próprio pedido (sem EXECUTE_TIME_DELAY_APPROVE)', async () => {
    await expect(gc('AGENT').approveTimeLockExecution(pendingTx, { from: addr('AGENT'), gas: OUTER_GAS })).rejects.toThrow();
    expect((await read('payees', [PAYEE_RUN]))[0]).toBe(false);
  });

  it('Q3: revisor aprova por assinatura (meta-tx) ANTES do releaseTime → executa', async () => {
    const rv = gc('REVIEWER');
    const params = await rv.createMetaTxParams(treasury(), GSEL.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR, TxAction.SIGN_META_APPROVE, await metaTxDeadlineFor(publicClient, 900n), 0n, addr('REVIEWER'));
    const unsigned = await rv.generateUnsignedMetaTransactionForExisting(pendingTx, params);
    const signed = await sign('REVIEWER', unsigned);
    const b = gc('BROADCASTER');
    const rec0 = await b.getTransaction(pendingTx);
    const now = (await publicClient.getBlock()).timestamp;
    console.log('antes do release? release', rec0.releaseTime, 'agora', now, '=> faltam', rec0.releaseTime - now, 's');
    expect(now < rec0.releaseTime).toBe(true);
    const res = await b.approveTimeLockExecutionWithMetaTx(signed, { from: addr('BROADCASTER'), gas: OUTER_GAS });
    await b.waitForTransactionAndAssertInner(res);
    const p = await read('payees', [PAYEE_RUN]);
    expect(p[0]).toBe(true);
    expect(await read('acceptsToken', [PAYEE_RUN, USDC])).toBe(true);
  });

  it('Plano B do Q3: revisor CANCELA um pedido pendente por assinatura', async () => {
    const data = argsOf(encodeFunctionData({ abi: routerAbi, functionName: 'approvePayee', args: [PAYEE2, keccak256(toBytes('golpista.eth')), [USDC]] }));
    const g = gc('AGENT');
    const res = await g.executeWithTimeLock(routerAddr(), 0n, SEL.approvePayee, data, INNER_GAS, opType('approvePayee'), { from: addr('AGENT'), gas: OUTER_GAS });
    const id = txIdFromReceipt(await g.waitForTransactionAndAssertInner(res), { address: treasury() })!;
    const rv = gc('REVIEWER');
    const params = await rv.createMetaTxParams(treasury(), GSEL.CANCEL_TIMELOCK_EXECUTION_META_SELECTOR, TxAction.SIGN_META_CANCEL, await metaTxDeadlineFor(publicClient, 900n), 0n, addr('REVIEWER'));
    const signed = await sign('REVIEWER', await rv.generateUnsignedMetaTransactionForExisting(id, params));
    const b = gc('BROADCASTER');
    await b.waitForTransactionAndAssertInner(await b.cancelTimeLockExecutionWithMetaTx(signed, { from: addr('BROADCASTER'), gas: OUTER_GAS }));
    expect((await b.getTransaction(id)).status).toBe(4); // CANCELLED
    expect((await read('payees', [PAYEE2]))[0]).toBe(false);
  });
});
