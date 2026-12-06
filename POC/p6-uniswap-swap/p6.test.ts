import { describe, it, expect } from 'vitest';
import { encodeFunctionData, parseAbi, keccak256, toBytes, formatUnits } from 'viem';
import { privateKeyToAddress } from 'viem/accounts';
import { InnerTransactionFailedError } from '@bloxchain/sdk';
import { publicClient } from '../shared/clients';
import { UNISWAP_API_KEY } from '../shared/env';
import { treasury, routerAddr, oneSignature, argsOf, approvePayeeFlow } from '../p2-bloxchain-governance/lib';

const BASE = 'https://trade-api.gateway.uniswap.org/v1';
const USDC = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238' as const;
const LINK = '0x779877A7B0D9E8603169DdbD7836e478b4624789' as const;
const erc20 = parseAbi(['function balanceOf(address) view returns (uint256)', 'function allowance(address,address) view returns (uint256)']);
const routerAbi = parseAbi([
  'function pay(bytes32,address,address,uint256,address,uint256,address,bytes) returns (uint256)',
  'function acceptsToken(address,address) view returns (bool)', 'function swapTargetAllowed(address) view returns (bool)',
]);
const routerErrors = parseAbi(['error SwapFailed(bytes reason)', 'error InsufficientOutput(uint256 received, uint256 minOut)', 'error SwapTargetNotAllowed(address target)']);
const PAYEE = privateKeyToAddress(keccak256(toBytes('poc-payee-padaria')));
const bal = (t: `0x${string}`, a: `0x${string}`) => publicClient.readContract({ address: t, abi: erc20, functionName: 'balanceOf', args: [a] });

async function api(path: string, body: unknown) {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'x-api-key': UNISWAP_API_KEY, 'content-type': 'application/json', 'x-permit2-disabled': 'true' }, body: JSON.stringify(body) });
  return { status: r.status, json: (await r.json()) as any };
}

describe.runIf(!!UNISWAP_API_KEY)('P6 — swap USDC→LINK real: API Uniswap + PaymentRouter + guarda de saldo', () => {
  it('recebedor passa a aceitar LINK (Delayed release + revisor)', async () => {
    if (await publicClient.readContract({ address: routerAddr(), abi: routerAbi, functionName: 'acceptsToken', args: [PAYEE, LINK] })) return;
    await approvePayeeFlow(PAYEE, keccak256(toBytes('padaria.pagador.eth')), [USDC, LINK]);
    expect(await publicClient.readContract({ address: routerAddr(), abi: routerAbi, functionName: 'acceptsToken', args: [PAYEE, LINK] })).toBe(true);
  });

  it('cotação + calldata da API com swapper=recipient=Router; paga o recebedor em LINK', async () => {
    const amount = 1_000_000n; // 1 USDC
    const q = await api('/quote', {
      tokenIn: USDC, tokenOut: LINK, tokenInChainId: 11155111, tokenOutChainId: 11155111, type: 'EXACT_INPUT',
      amount: amount.toString(), swapper: routerAddr(), recipient: routerAddr(), slippageTolerance: 3,
    });
    console.log('quote', q.status, q.json.routing, 'saída', q.json.quote?.output?.amount, q.json.quote?.gasUseEstimate, q.json.errorCode ?? '', q.json.detail ?? '');
    expect(q.status).toBe(200);
    const sw = await api('/swap', { quote: q.json.quote });
    console.log('swap', sw.status, 'to', sw.json.swap?.to, 'bytes', sw.json.swap?.data?.length, sw.json.errorCode ?? '', sw.json.detail ?? '');
    expect(sw.status).toBe(200);
    const target = sw.json.swap.to as `0x${string}`;
    expect(await publicClient.readContract({ address: routerAddr(), abi: routerAbi, functionName: 'swapTargetAllowed', args: [target] })).toBe(true);

    const quoted = BigInt(q.json.quote.output.amount);
    const minOut = (quoted * 95n) / 100n;
    const invoice = keccak256(toBytes('p6-' + Date.now()));
    const data = argsOf(encodeFunctionData({ abi: routerAbi, functionName: 'pay', args: [invoice, PAYEE, USDC, amount, LINK, minOut, target, sw.json.swap.data] }));

    // simulação como se fosse a tesouraria (eth_call), antes de gastar
    const sim = await publicClient.call({ account: treasury(), to: routerAddr(), data: ('0x' + encodeFunctionData({ abi: routerAbi, functionName: 'pay', args: [invoice, PAYEE, USDC, amount, LINK, minOut, target, sw.json.swap.data] }).slice(2)) as `0x${string}`, gas: 60_000_000n }).then(() => 'ok', (e) => 'REVERT ' + String(e.shortMessage ?? e.message).slice(0, 300));
    console.log('simulação Router.pay', sim);

    const [linkBefore, usdcBefore] = [await bal(LINK, PAYEE), await bal(USDC, treasury())];
    const { b, res } = await oneSignature('AGENT', 'pay', routerAddr(), data, 60_000_000n);
    let ok = true;
    try { await b.waitForTransactionAndAssertInner(res, { abi: routerErrors as any }); } catch (e: any) { ok = false; console.log('FALHA INTERNA', e.errorName, JSON.stringify(e.args, (_, v) => (typeof v === 'bigint' ? v.toString() : v))); }
    const got = (await bal(LINK, PAYEE)) - linkBefore;
    console.log('LINK recebido pelo recebedor', formatUnits(got, 18), '| cotado', formatUnits(quoted, 18), '| USDC gasto', (usdcBefore - (await bal(USDC, treasury()))).toString());
    console.log('saldo residual no Router: USDC', (await bal(USDC, routerAddr())).toString(), 'LINK', (await bal(LINK, routerAddr())).toString());
    expect(ok).toBe(true);
    expect(got).toBeGreaterThanOrEqual(minOut);
    expect(await bal(LINK, routerAddr())).toBe(0n);
    expect(await bal(USDC, routerAddr())).toBe(0n);
  });

  it('ATAQUE: calldata da API com saída desviada para o atacante → guarda do Router recusa on-chain', async () => {
    const attacker = privateKeyToAddress(keccak256(toBytes('poc-attacker')));
    const amount = 1_000_000n;
    const q = await api('/quote', {
      tokenIn: USDC, tokenOut: LINK, tokenInChainId: 11155111, tokenOutChainId: 11155111, type: 'EXACT_INPUT',
      amount: amount.toString(), swapper: routerAddr(), recipient: attacker, slippageTolerance: 3,
    });
    expect(q.status).toBe(200);
    const sw = await api('/swap', { quote: q.json.quote });
    expect(sw.status).toBe(200);
    const quoted = BigInt(q.json.quote.output.amount);
    const invoice = keccak256(toBytes('p6-attack-' + Date.now()));
    const data = argsOf(encodeFunctionData({ abi: routerAbi, functionName: 'pay', args: [invoice, PAYEE, USDC, amount, LINK, (quoted * 95n) / 100n, sw.json.swap.to, sw.json.swap.data] }));
    const [atkBefore, payeeBefore, usdcBefore] = [await bal(LINK, attacker), await bal(LINK, PAYEE), await bal(USDC, treasury())];
    const { b, res } = await oneSignature('AGENT', 'pay', routerAddr(), data, 60_000_000n);
    try {
      await b.waitForTransactionAndAssertInner(res, { abi: routerErrors as any });
      throw new Error('o ataque NÃO foi barrado');
    } catch (e: any) {
      expect(e).toBeInstanceOf(InnerTransactionFailedError);
      console.log('   barrado pelo Router:', e.errorName, JSON.stringify(e.args, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
      expect(e.errorName).toBe('InsufficientOutput');
    }
    expect(await bal(LINK, attacker)).toBe(atkBefore);
    expect(await bal(LINK, PAYEE)).toBe(payeeBefore);
    expect(await bal(USDC, treasury())).toBe(usdcBefore); // revert atômico: USDC não saiu
  });
});
