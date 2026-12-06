import { encodeFunctionData } from 'viem';
import { basicFactoryAbi } from '@bloxchain/sdk/abi/BasicFactory';
import { publicClient, account } from '../shared/clients';
const owner = account('OWNER').address;
const data = encodeFunctionData({ abi: basicFactoryAbi, functionName: 'cloneBloxDeterministic',
  args: [owner, account('BROADCASTER').address, owner, 86_400n, 0n, ('0x' + '00'.repeat(32)) as `0x${string}`] });
for (const gas of [70_000_000n, 77_000_000n, 90_000_000n, 100_000_000n, 100_000_000n, 100_000_000n]) {
  try { await publicClient.call({ account: owner, to: '0xd0B7fb73518a6F02A06213c909EcB9F410C48Da8', data, gas }); console.log(String(gas), 'OK'); }
  catch (e: any) { console.log(String(gas), 'FALHA', (e.details ?? '').slice(0, 60)); }
}
const est = await publicClient.estimateGas({ account: owner, to: '0xd0B7fb73518a6F02A06213c909EcB9F410C48Da8', data }).catch((e: any) => 'estimateGas falhou: ' + (e.details ?? e.shortMessage));
console.log('estimateGas:', est);
