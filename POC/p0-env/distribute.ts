import { parseEther } from 'viem';
import { publicClient, walletFor, account } from '../shared/clients';
const w = walletFor('OWNER');
for (const [r, v] of [['BROADCASTER', '0.005'], ['AGENT', '0.003'], ['REVIEWER', '0.002']] as const) {
  const bal = await publicClient.getBalance({ address: account(r).address });
  if (bal >= parseEther(v) / 2n) { console.log(r, 'já tem saldo'); continue; }
  const hash = await w.sendTransaction({ to: account(r).address, value: parseEther(v) });
  await publicClient.waitForTransactionReceipt({ hash });
  console.log(r, v, 'ETH ->', hash);
}
for (const r of ['OWNER','BROADCASTER','AGENT','REVIEWER'] as const)
  console.log(r, (Number(await publicClient.getBalance({ address: account(r).address })) / 1e18).toFixed(5), 'ETH');
