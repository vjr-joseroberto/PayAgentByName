// Compara RPCs públicos da Sepolia para a operação mais pesada (mint Bloxchain ~77M gás).
import { createPublicClient, http, encodeFunctionData } from 'viem';
import { sepolia } from 'viem/chains';
import { basicFactoryAbi } from '@bloxchain/sdk/abi/BasicFactory';
import { account } from '../shared/clients';

const owner = account('OWNER').address;
const data = encodeFunctionData({ abi: basicFactoryAbi, functionName: 'cloneBloxDeterministic',
  args: [owner, account('BROADCASTER').address, owner, 86_400n, 0n, ('0x' + '00'.repeat(32)) as `0x${string}`] });
const FACTORY = '0xd0B7fb73518a6F02A06213c909EcB9F410C48Da8';
const rpcs = [
  'https://ethereum-sepolia-rpc.publicnode.com',
  'https://sepolia.drpc.org',
  'https://1rpc.io/sepolia',
  'https://rpc.sepolia.org',
  'https://eth-sepolia.public.blastapi.io',
  'https://rpc2.sepolia.org',
  'https://sepolia.gateway.tenderly.co',
];
for (const url of rpcs) {
  const c = createPublicClient({ chain: sepolia, transport: http(url, { timeout: 15000, retryCount: 0 }) });
  const res: string[] = [];
  for (const gas of [90_000_000n, 100_000_000n]) {
    try { await c.call({ account: owner, to: FACTORY, data, gas }); res.push(`${gas / 1_000_000n}M OK`); }
    catch (e: any) { res.push(`${gas / 1_000_000n}M falha(${(e.details ?? e.shortMessage ?? '').slice(0, 28)})`); }
  }
  try { const g = await c.estimateGas({ account: owner, to: FACTORY, data }); res.push('estimate=' + g); }
  catch (e: any) { res.push('estimate falha'); }
  console.log(url.padEnd(48), res.join(' | '));
}
