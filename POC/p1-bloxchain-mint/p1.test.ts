import { describe, it, expect } from 'vitest';
import { encodeFunctionData, parseEther } from 'viem';
import official from '@bloxchain/contracts/official-deployed-addresses.json';
import {
  BasicFactory,
  resolveOfficialNetwork,
  assertNetworkIsOfficial,
  getOfficialBasicMint,
  basicFactorySendGasLimit,
} from '@bloxchain/sdk';
import { basicFactoryAbi } from '@bloxchain/sdk/abi/BasicFactory';
import { publicClient, walletFor, account, chain } from '../shared/clients';
import { writeState } from '../shared/state';

const network = resolveOfficialNetwork(official as any, chain.id);
const { factory: factoryAddress, account: implAddress } = getOfficialBasicMint(network) as any;
const sendGas = basicFactorySendGasLimit(network);

const owner = account('OWNER').address;
const broadcaster = account('BROADCASTER').address;
const recovery = account('OWNER').address; // recovery = dono na demo (TESTNET)
const params = { initialOwner: owner, broadcaster, recovery, timeLockPeriodSec: 86_400n, index: 0n };

describe('P1 — mint da conta Bloxchain (oficial, Sepolia)', () => {
  it('rede é oficial e a fábrica tem código', async () => {
    assertNetworkIsOfficial(network);
    const code = await publicClient.getCode({ address: factoryAddress });
    expect(code && code !== '0x').toBe(true);
    console.log('factory', factoryAddress, 'impl', implAddress, 'sendGas', sendGas);
  });

  it('predictClone devolve endereço determinístico', async () => {
    const f = new BasicFactory(publicClient, undefined, factoryAddress, chain, sendGas);
    const predicted = await f.predictClone({ deployer: owner, initialOwner: owner, index: 0n });
    const offline = BasicFactory.computeCloneAddress(factoryAddress, await f.implementation(), {
      deployer: owner, initialOwner: owner, index: 0n,
    });
    console.log('predicted', predicted);
    expect(predicted.toLowerCase()).toBe(offline.toLowerCase());
  });

  it('simulação (eth_call) do mint passa com gás da rede, sem gastar fundos', async (ctx) => {
    // após o mint real o endereço determinístico já existe e a simulação reverte (esperado); nesse caso valida-se o clone
    const existing = (await publicClient.getCode({ address: '0x7489eF60259Cc124ed330D84462130D251DeAE46' })) ?? '0x';
    if (existing !== '0x') return ctx.skip();
    const data = encodeFunctionData({
      abi: basicFactoryAbi,
      functionName: 'cloneBloxDeterministic',
      args: [owner, broadcaster, recovery, 86_400n, 0n, '0x' + '00'.repeat(32)],
    });
    // eth_call em RPC público é instável acima de ~95M de gás; usamos o estimateGas real (+10%).
    const est = await publicClient.estimateGas({ account: owner, to: factoryAddress, data });
    console.log('estimateGas do mint', est);
    expect(est).toBeGreaterThan(60_000_000n);
    expect(est).toBeLessThan(sendGas);
    const res = await publicClient.call({ account: owner, to: factoryAddress, data, gas: (est * 110n) / 100n });
    expect(res).toBeDefined();
    console.log('simulação OK, retorno', res.data);
  });

  const funded = async () => (await publicClient.getBalance({ address: owner })) >= parseEther('0.0005');

  it('MINT REAL: cria a tesouraria e confere owner/broadcaster/recovery/timelock', async (ctx) => {
    if (!(await funded())) return ctx.skip();
    const w = walletFor('OWNER');
    const f = new BasicFactory(publicClient, w, factoryAddress, chain, sendGas);
    const predicted = await f.predictClone({ deployer: owner, initialOwner: owner, index: 0n });
    const already = await f.isClone(predicted);
    let treasury = predicted;
    if (!already) {
      const tx = await f.cloneBloxDeterministic(params, { from: owner, simulationMode: 'warn-only' });
      console.log('mint tx', tx.hash);
      const rcpt = await tx.wait();
      expect(rcpt.status).toBe('success');
      console.log('gasUsed do mint', rcpt.gasUsed);
      treasury = (f.cloneAddressFromReceipt(rcpt) ?? predicted) as `0x${string}`;
      writeState({ mintTx: tx.hash, mintGasUsed: rcpt.gasUsed.toString() });
    }
    expect(await f.isClone(treasury)).toBe(true);
    expect(await f.isAccount(treasury)).toBe(true);

    const abi = [
      { type: 'function', name: 'owner', inputs: [], outputs: [{ type: 'address' }], stateMutability: 'view' },
      { type: 'function', name: 'getTimeLockPeriodSec', inputs: [], outputs: [{ type: 'uint256' }], stateMutability: 'view' },
      { type: 'function', name: 'getRecovery', inputs: [], outputs: [{ type: 'address' }], stateMutability: 'view' },
      { type: 'function', name: 'getBroadcasters', inputs: [], outputs: [{ type: 'address[]' }], stateMutability: 'view' },
    ] as const;
    const read = (fn: any) => publicClient.readContract({ address: treasury, abi, functionName: fn } as any);
    expect(((await read('owner')) as string).toLowerCase()).toBe(owner.toLowerCase());
    expect(await read('getTimeLockPeriodSec')).toBe(86_400n);
    expect(((await read('getRecovery')) as string).toLowerCase()).toBe(recovery.toLowerCase());
    const b = (await read('getBroadcasters')) as string[];
    expect(b.map((x) => x.toLowerCase())).toContain(broadcaster.toLowerCase());
    writeState({ treasury });
    console.log('TESOURARIA', treasury);
  });
});
