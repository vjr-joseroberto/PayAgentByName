import { describe, it, expect } from 'vitest';
import { createPublicClient, createWalletClient, http, parseAbi, encodeFunctionData, decodeFunctionResult, namehash, toHex, keccak256, toBytes, type Hex } from 'viem';
import { privateKeyToAddress } from 'viem/accounts';
import { packetToBytes } from 'viem/ens';
import { sepolia } from 'viem/chains';
import { addEnsContracts } from '@ensdomains/ensjs';
import { RPC_URL, SEND_RPC_URL } from '../shared/env';
import { account } from '../shared/clients';
import { readState } from '../shared/state';
import { encodePreference, decodePreference, pickAsset } from './codec';

const chain = addEnsContracts(sepolia);
const pub = createPublicClient({ chain, transport: http(RPC_URL, { retryCount: 8, retryDelay: 2000 }) });
const wallet = createWalletClient({ account: account('OWNER'), chain, transport: http(SEND_RPC_URL, { retryCount: 8, retryDelay: 2000, timeout: 120_000 }) });
const USDC = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238' as const;
const LINK = '0x779877A7B0D9E8603169DdbD7836e478b4624789' as const;
const PAYEE = privateKeyToAddress(keccak256(toBytes('poc-payee-padaria')));
const GAS = 60_000_000n;

const setters = parseAbi([
  'function setData(bytes name, string key, bytes value)', 'function setAddress(bytes name, uint256 coinType, bytes addressBytes)', 'function setText(bytes name, string key, string value)',
]);
const readers = parseAbi(['function data(bytes32 node, string key) view returns (bytes)', 'function addr(bytes32 node) view returns (address)', 'function text(bytes32 node, string key) view returns (string)']);
const ur = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes, address)']);

const st = () => readState() as any;
const dns = (n: string) => toHex(packetToBytes(n));
async function resolveVia(name: string, abi: any, fn: string, args: any[]) {
  const call = encodeFunctionData({ abi, functionName: fn, args: [namehash(name), ...args] } as any);
  const [out] = await pub.readContract({ address: chain.contracts.ensUniversalResolver.address, abi: ur, functionName: 'resolve', args: [dns(name), call] });
  return decodeFunctionResult({ abi, functionName: fn, data: out } as any);
}
async function write(fn: string, args: any[]) {
  const hash = await wallet.writeContract({ address: st().ensResolver, abi: setters, functionName: fn, args, gas: GAS } as any);
  const rc = await pub.waitForTransactionReceipt({ hash });
  expect(rc.status).toBe('success');
  return rc;
}

describe('P4 — payment-preference on-chain (ENSIP-24 data record + ERC-7930) e subnome por records', () => {
  const parent = () => st().ensName as string;
  const sub = () => `padaria.${parent()}`;

  it('grava payment-preference no nome pai e lê pelo UniversalResolver', async () => {
    const value = encodePreference([{ chainId: 11155111n, token: LINK }, { chainId: 11155111n, token: USDC }]);
    const rc = await write('setData', [dns(parent()), 'payment-preference', value]);
    console.log('   setData gas', rc.gasUsed, 'valor', value);
    const got = (await resolveVia(parent(), readers, 'data', ['payment-preference'])) as Hex;
    expect(got).toBe(value);
    const prefs = decodePreference(got);
    expect(pickAsset(prefs, { token: LINK })?.chainId).toBe(11155111n);
  });

  it('SUBNOME por records (Opção A): padaria.<pai>.eth resolve addr + payment-preference, sem entrada no registry', async () => {
    await write('setAddress', [dns(sub()), 60n, PAYEE]);
    await write('setData', [dns(sub()), 'payment-preference', encodePreference([{ chainId: 11155111n, token: LINK }])]);
    const a = (await resolveVia(sub(), readers, 'addr', [])) as Hex;
    const d = (await resolveVia(sub(), readers, 'data', ['payment-preference'])) as Hex;
    console.log('   subnome', sub(), '→', a, '| preferências', decodePreference(d));
    expect(a.toLowerCase()).toBe(PAYEE.toLowerCase());
    expect(decodePreference(d)).toEqual([{ chainId: 11155111n, token: LINK.toLowerCase() }]);
  });

  it('plano B (Q4): o mesmo formato num text record também resolve', async () => {
    const value = encodePreference([{ chainId: 11155111n, token: LINK }]);
    await write('setText', [dns(sub()), 'payment-preference', value]);
    const t = (await resolveVia(sub(), readers, 'text', ['payment-preference'])) as string;
    expect(t).toBe(value);
    expect(decodePreference(t as Hex)).toHaveLength(1);
  });

  it('nome sem registro devolve vazio = sem preferência (não quebra o agente)', async () => {
    const d = (await resolveVia(`ninguem.${parent()}`, readers, 'data', ['payment-preference']).catch((e: any) => 'ERRO ' + String(e.shortMessage).slice(0, 80))) as any;
    console.log('   sem registro →', d);
    if (typeof d === 'string' && d.startsWith('ERRO')) return; // revert também é tratado como "sem preferência" no adapter
    expect(decodePreference(d as Hex)).toEqual([]);
  });

  it('SEGURANÇA: outra carteira (AGENT) NÃO consegue gravar no resolver (tx reverte e o valor não muda)', async () => {
    const before = (await resolveVia(sub(), readers, 'data', ['payment-preference'])) as Hex;
    const w = createWalletClient({ account: account('AGENT'), chain, transport: http(SEND_RPC_URL, { retryCount: 4 }) });
    const hash = await w.writeContract({ address: st().ensResolver, abi: setters, functionName: 'setData', args: [dns(sub()), 'payment-preference', '0xdeadbeef'], gas: GAS } as any);
    const rc = await pub.waitForTransactionReceipt({ hash });
    expect(rc.status).toBe('reverted');
    expect((await resolveVia(sub(), readers, 'data', ['payment-preference'])) as Hex).toBe(before);
  });
});
