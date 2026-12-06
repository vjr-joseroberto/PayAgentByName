import { describe, it, expect } from 'vitest';
import { formatUnits, parseAbi } from 'viem';
import { publicClient } from '../shared/clients';
import { UNI } from '../shared/addresses';

const factoryAbi = parseAbi(['function getPool(address,address,uint24) view returns (address)']);
const poolAbi = parseAbi([
  'function liquidity() view returns (uint128)',
  'function slot0() view returns (uint160 sqrtPriceX96,int24 tick,uint16,uint16,uint16,uint8,bool)',
  'function token0() view returns (address)',
]);
const erc20Abi = parseAbi(['function symbol() view returns (string)', 'function decimals() view returns (uint8)']);

// Tokens candidatos na Sepolia (todos precisam ser conferidos on-chain)
const CANDIDATES: Record<string, `0x${string}`> = {
  WETH: UNI.weth,
  USDC_circle: UNI.circleUSDC,
  USDC_ens_test: '0x16f95d91dba7da3aca778ec053df0ff6c6a8aa8e',
  DAI_ens_test: '0x278053acc97888e63ec81c80fec641bf0bf19664',
  DAI_uniswap: '0x3e622317f8C93f7328350cF0B56d9eD4C620C5d6',
  UNI: '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984',
  LINK: '0x779877A7B0D9E8603169DdbD7836e478b4624789',
  USDT_aave: '0xaA8E23Fb1079EA71e0a56F48a2aA51851D8433D0',
};
const FEES = [100, 500, 3000, 10000] as const;
const ZERO = '0x0000000000000000000000000000000000000000';

describe('P5a — liquidez Uniswap V3 na Sepolia (on-chain, sem API)', () => {
  it('tokens candidatos têm código e metadados', async () => {
    for (const [name, addr] of Object.entries(CANDIDATES)) {
      const code = await publicClient.getCode({ address: addr });
      if (!code || code === '0x') { console.log(name.padEnd(15), addr, 'SEM CÓDIGO'); continue; }
      const [sym, dec] = await Promise.all([
        publicClient.readContract({ address: addr, abi: erc20Abi, functionName: 'symbol' }).catch(() => '?'),
        publicClient.readContract({ address: addr, abi: erc20Abi, functionName: 'decimals' }).catch(() => -1),
      ]);
      console.log(name.padEnd(15), addr, `${sym} (${dec} dec)`);
    }
  });

  it('descobre pools com liquidez > 0 entre os candidatos', async () => {
    const names = Object.keys(CANDIDATES);
    const found: string[] = [];
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        for (const fee of FEES) {
          const pool = await publicClient.readContract({
            address: UNI.v3Factory, abi: factoryAbi, functionName: 'getPool',
            args: [CANDIDATES[names[i]], CANDIDATES[names[j]], fee],
          }).catch(() => ZERO);
          if (pool === ZERO) continue;
          const liq = await publicClient.readContract({ address: pool as `0x${string}`, abi: poolAbi, functionName: 'liquidity' }).catch(() => 0n);
          const line = `${names[i]}/${names[j]} fee=${fee} pool=${pool} liquidity=${liq}`;
          console.log(line);
          if (liq > 0n) found.push(line);
        }
      }
    }
    console.log('POOLS COM LIQUIDEZ:', found.length);
    expect(found.length).toBeGreaterThan(0);
  });
});
