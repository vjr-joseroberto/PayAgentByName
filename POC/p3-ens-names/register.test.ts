import { describe, it, expect } from 'vitest';
import { createPublicClient, createWalletClient, http, parseAbi, parseEventLogs, encodeFunctionData, decodeFunctionResult, namehash, toHex, stringToHex, type Hex } from 'viem';
import { packetToBytes } from 'viem/ens';
import { sepolia } from 'viem/chains';
import { addEnsContracts } from '@ensdomains/ensjs';
import { commitName, registerName } from '@ensdomains/ensjs/wallet';
import { deployVerifiableProxy, setResolver } from '@ensdomains/ensjs/wallet/v2';
import { permissionedResolverInitializeSnippet } from '@ensdomains/ensjs-abi/v2/permissionedResolver';
import { getAvailable, getRegisterPrice } from '@ensdomains/ensjs/public';
import { verifiableFactoryDeployProxySnippet } from '@ensdomains/ensjs-abi/v2/verifiableFactory';
import { randomSecret } from '@ensdomains/ensjs/utils';
import { RPC_URL, SEND_RPC_URL } from '../shared/env';
import { account } from '../shared/clients';
import { readState, writeState } from '../shared/state';
import { ENS } from '../shared/addresses';

const ensChain = addEnsContracts(sepolia);
const owner = account('OWNER');
const pub = createPublicClient({ chain: ensChain, transport: http(RPC_URL, { retryCount: 8, retryDelay: 2000 }) });
const wallet = createWalletClient({ account: owner, chain: ensChain, transport: http(SEND_RPC_URL, { retryCount: 8, retryDelay: 2000, timeout: 120_000 }) });
const MOCK_USDC = '0x240b0316Df57887DBBE58b586508b19e633a14aa' as const;
const GAS = 80_000_000n;
const erc20 = parseAbi(['function mint(address,uint256)', 'function approve(address,uint256) returns (bool)', 'function balanceOf(address) view returns (uint256)', 'function allowance(address,address) view returns (uint256)']);
const wait = (h: Hex) => pub.waitForTransactionReceipt({ hash: h });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('P3 — ENSv2 na Sepolia: resolver próprio + registro commit-reveal (transações reais)', () => {
  const st = () => readState() as any;

  it('implanta um PermissionedResolver próprio (dono recebe todos os papéis)', async () => {
    if (st().ensResolver) return;
    const hash = await deployVerifiableProxy(wallet as any, { factoryAddress: ENS.verifiableFactory as Hex, implAddress: ENS.permissionedResolverImpl as Hex, gas: GAS,
      callData: encodeFunctionData({ abi: permissionedResolverInitializeSnippet as any, functionName: 'initialize', args: [[{ account: owner.address, roleBitmap: BigInt('0x1111111111111111111111111111111111111111111111111111111111111111') }], []] }) } as any);
    const rc = await wait(hash);
    const logs = parseEventLogs({ abi: verifiableFactoryDeployProxySnippet as any, logs: rc.logs, eventName: 'ProxyDeployed' }) as any[];
    const proxy = logs[0]?.args?.proxyAddress as Hex;
    console.log('resolver próprio', proxy, 'gas', rc.gasUsed);
    expect(proxy).toBeTruthy();
    writeState({ ensResolver: proxy });
  });

  it('registra <label>.eth pagando em MockUSDC (mint livre) apontando para o resolver', async () => {
    if (st().ensName) return;
    const label = 'pagador' + Date.now().toString(36).slice(-6);
    expect(await getAvailable(pub as any, { name: `${label}.eth` })).toBe(true);
    const duration = 31_536_000;
    const price = await getRegisterPrice(pub as any, { label, duration: BigInt(duration), paymentToken: MOCK_USDC });
    const total = price.base + price.premium;
    console.log('preço', total, 'MockUSDC (6 dec)');
    if ((await pub.readContract({ address: MOCK_USDC, abi: erc20, functionName: 'balanceOf', args: [owner.address] })) < total * 2n)
      await wait(await wallet.writeContract({ address: MOCK_USDC, abi: erc20, functionName: 'mint', args: [owner.address, total * 5n], gas: GAS } as any));
    await wait(await wallet.writeContract({ address: MOCK_USDC, abi: erc20, functionName: 'approve', args: [ENS.ethRegistrar as Hex, total * 2n], gas: GAS } as any));
    const secret = randomSecret();
    const params = { label, owner: owner.address, duration, secret, resolverAddress: st().ensResolver as Hex };
    const c = await commitName(wallet as any, { ...params, gas: GAS } as any);
    await wait(c);
    console.log('commit ok, aguardando idade mínima…');
    let regHash: Hex | undefined;
    for (let i = 0; i < 12 && !regHash; i++) {
      await sleep(15_000);
      try { regHash = await registerName(wallet as any, { ...params, paymentToken: MOCK_USDC, gas: GAS } as any); }
      catch (e: any) { console.log('   ainda não:', String(e.shortMessage ?? e.message).slice(0, 90)); }
    }
    expect(regHash).toBeTruthy();
    const rc = await wait(regHash!);
    expect(rc.status).toBe('success');
    console.log('registrado', `${label}.eth`, 'gas', rc.gasUsed);
    writeState({ ensName: `${label}.eth` });
  });

  it('aponta o nome já registrado para o resolver próprio (setResolver no registry .eth)', async () => {
    if (st().ensResolverLinked) return;
    const name = st().ensName as string;
    const hash = await setResolver(wallet as any, { label: name.replace('.eth', ''), registryAddress: ENS.ethRegistry as Hex, resolverAddress: st().ensResolver as Hex, gas: GAS } as any);
    expect((await wait(hash)).status).toBe('success');
    writeState({ ensResolverLinked: true });
  });

  it('resolve o nome pelo UniversalResolver (dono e resolver conferem)', async () => {
    const name = st().ensName as string;
    expect(await getAvailable(pub as any, { name })).toBe(false);
    const ur = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes, address)']);
    const addrCall = encodeFunctionData({ abi: parseAbi(['function addr(bytes32) view returns (address)']), functionName: 'addr', args: [namehash(name)] });
    const [, resolver] = await pub.readContract({ address: pub.chain.contracts.ensUniversalResolver.address, abi: ur, functionName: 'resolve', args: [toHex(packetToBytes(name)), addrCall] }).catch((e: any) => { console.log('resolve revert', String(e.shortMessage).slice(0, 160)); return [null, null] as any; });
    console.log('UR devolveu resolver', resolver, 'esperado', st().ensResolver);
    expect(String(resolver).toLowerCase()).toBe(String(st().ensResolver).toLowerCase());
  });
});
