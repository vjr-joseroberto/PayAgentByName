import { publicClient, account } from '../shared/clients';
for (const r of ['OWNER', 'AGENT', 'BROADCASTER', 'REVIEWER'] as const)
  console.log(r, (Number(await publicClient.getBalance({ address: account(r).address })) / 1e18).toFixed(6), 'ETH');
