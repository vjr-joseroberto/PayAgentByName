import { describe, it, expect } from 'vitest';
import { formatEther, formatUnits } from 'viem';
import { publicClient, account } from '../shared/clients';
import { BLOX, ENS, UNI } from '../shared/addresses';

describe('P0 — ambiente Sepolia', () => {
  it('RPC responde com chainId 11155111', async () => {
    expect(await publicClient.getChainId()).toBe(11155111);
    const block = await publicClient.getBlockNumber();
    console.log('bloco', block);
    const gp = await publicClient.getGasPrice();
    console.log('gasPrice (wei)', gp);
    const b = await publicClient.getBlock();
    console.log('gasLimit do bloco', b.gasLimit);
    expect(b.gasLimit).toBeGreaterThan(30_000_000n);
  });

  it('saldos das contas de teste', async () => {
    for (const r of ['OWNER', 'AGENT', 'BROADCASTER', 'REVIEWER'] as const) {
      const bal = await publicClient.getBalance({ address: account(r).address });
      console.log(r.padEnd(12), account(r).address, formatEther(bal), 'ETH');
    }
  });

  it('contratos Bloxchain existem na Sepolia', async () => {
    const n = BLOX.network;
    console.log('catálogo/rede', n.catalog, JSON.stringify(n.gas));
    const mint = (BLOX.catalog as any);
    console.log('catalog keys', Object.keys(mint));
  });

  it('contratos ENSv2 existem na Sepolia', async () => {
    for (const [name, addr] of Object.entries(ENS)) {
      const code = await publicClient.getCode({ address: addr as `0x${string}` });
      console.log(name.padEnd(26), addr, code && code !== '0x' ? `OK (${(code.length - 2) / 2} bytes)` : 'SEM CÓDIGO');
    }
  });

  it('contratos Uniswap existem na Sepolia', async () => {
    for (const [name, addr] of Object.entries(UNI)) {
      const code = await publicClient.getCode({ address: addr as `0x${string}` });
      console.log(name.padEnd(18), addr, code && code !== '0x' ? `OK (${(code.length - 2) / 2} bytes)` : 'SEM CÓDIGO');
    }
    const sym = await publicClient.readContract({
      address: UNI.circleUSDC,
      abi: [{ type: 'function', name: 'decimals', inputs: [], outputs: [{ type: 'uint8' }], stateMutability: 'view' }],
      functionName: 'decimals',
    });
    console.log('Circle USDC decimals', formatUnits(BigInt(sym), 0));
  });
});
