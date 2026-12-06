import { describe, it, expect } from 'vitest';
import { parseAbi } from 'viem';
import { publicClient } from '../shared/clients';
import { readState } from '../shared/state';
import { payInvoice, chooseToken, TREASURY_TOKEN } from './agent';
import { treasury } from '../p2-bloxchain-governance/lib';

const LINK = '0x779877A7B0D9E8603169DdbD7836e478b4624789' as const;
const erc20 = parseAbi(['function balanceOf(address) view returns (uint256)']);
const bal = (t: `0x${string}`, a: `0x${string}`) => publicClient.readContract({ address: t, abi: erc20, functionName: 'balanceOf', args: [a] });
const RUN = Date.now().toString(36);

describe('chooseToken (regra pura)', () => {
  it('usa a primeira preferência aceita na Sepolia; senão o token da tesouraria; senão nada', () => {
    const prefs = [{ chainId: 8453n, token: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913' as const }, { chainId: 11155111n, token: LINK }];
    expect(chooseToken(prefs, () => true)).toBe(LINK);
    expect(chooseToken(prefs, (t) => t === TREASURY_TOKEN)).toBe(TREASURY_TOKEN);
    expect(chooseToken([], () => false)).toBeUndefined();
  });
});

describe('P8 — agente ponta a ponta (ENS → preferência → Uniswap → One signature → Router)', () => {
  it('fatura para padaria.<nome>.eth: resolve no ENS, paga em LINK por swap real', async () => {
    const name = `padaria.${(readState() as any).ensName}`;
    const payee = '0x6b52387D3816c151F17F2d4222DEA7D0BC1bb8F3';
    const before = await bal(LINK, payee);
    const out = await payInvoice({ id: `inv-${RUN}-1`, ensName: name, amount: 1_000_000n });
    console.log('   resultado', out);
    expect(out.status).toBe('PAID');
    expect((await bal(LINK, payee)) - before).toBeGreaterThan(0n);
    expect(await bal(LINK, '0xdf7fb9aC9251796F84b1cB2f6Fb51A1494ECB8D5')).toBe(0n);
  });

  it('nome que não resolve → não paga', async () => {
    const out = await payInvoice({ id: `inv-${RUN}-2`, ensName: `inexistente.${(readState() as any).ensName}`, amount: 1_000_000n });
    console.log('   resultado', out);
    expect(out.status).toBe('NO_ADDRESS');
  });

  it('recebedor ENS válido porém NÃO aprovado → pede revisão, não paga', async () => {
    // subnome com endereço próprio mas sem approvePayee
    const { createWalletClient, http, parseAbi: pa, toHex, keccak256, toBytes } = await import('viem');
    const { packetToBytes } = await import('viem/ens');
    const { privateKeyToAddress } = await import('viem/accounts');
    const { account } = await import('../shared/clients');
    const { SEND_RPC_URL } = await import('../shared/env');
    const { sepolia } = await import('viem/chains');
    const st = readState() as any;
    const sub = `golpista.${st.ensName}`;
    const stranger = privateKeyToAddress(keccak256(toBytes('poc-attacker')));
    const w = createWalletClient({ account: account('OWNER'), chain: sepolia, transport: http(SEND_RPC_URL, { retryCount: 6, retryDelay: 2000 }) });
    const h = await w.writeContract({ address: st.ensResolver, abi: pa(['function setAddress(bytes name, uint256 coinType, bytes addressBytes)']), functionName: 'setAddress', args: [toHex(packetToBytes(sub)), 60n, stranger], gas: 60_000_000n });
    await publicClient.waitForTransactionReceipt({ hash: h });
    const before = await bal(TREASURY_TOKEN, treasury());
    const out = await payInvoice({ id: `inv-${RUN}-3`, ensName: sub, amount: 1_000_000n });
    console.log('   resultado', out);
    expect(out.status).toBe('NEEDS_APPROVAL');
    expect(await bal(TREASURY_TOKEN, treasury())).toBe(before);
  });
});
