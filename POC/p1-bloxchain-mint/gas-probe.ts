// Sonda: em qual gás a simulação do mint passa neste RPC? (descobre o teto de eth_call)
import { encodeFunctionData } from 'viem';
import { basicFactoryAbi } from '@bloxchain/sdk/abi/BasicFactory';
import { publicClient, account } from '../shared/clients';

const owner = account('OWNER').address;
const data = encodeFunctionData({
  abi: basicFactoryAbi,
  functionName: 'cloneBloxDeterministic',
  args: [owner, account('BROADCASTER').address, owner, 86_400n, 0n, ('0x' + '00'.repeat(32)) as `0x${string}`],
});
for (const gas of [16_000_000n, 30_000_000n, 49_000_000n, 60_000_000n, 80_000_000n, 100_000_000n, 150_000_000n]) {
  try {
    await publicClient.call({ account: owner, to: '0xd0B7fb73518a6F02A06213c909EcB9F410C48Da8', data, gas });
    console.log(String(gas).padStart(11), 'OK');
  } catch (e: any) {
    console.log(String(gas).padStart(11), 'FALHA:', (e.details ?? e.shortMessage ?? '').slice(0, 80));
  }
}
