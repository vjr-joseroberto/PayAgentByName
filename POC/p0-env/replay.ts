import { ALL_ERROR_ABI, explainError } from '@bloxchain/sdk';
import { decodeErrorResult } from 'viem';
import { publicClient } from '../shared/clients';
const hash = process.argv[2] as `0x${string}`;
const tx = await publicClient.getTransaction({ hash });
const rc = await publicClient.getTransactionReceipt({ hash });
console.log('gas limit', tx.gas, 'gasUsed', rc.gasUsed, 'to', tx.to, 'block', rc.blockNumber, 'logs', rc.logs.length);
try {
  await publicClient.call({ account: tx.from, to: tx.to!, data: tx.input, gas: tx.gas, blockNumber: rc.blockNumber - 1n });
  console.log('replay no bloco anterior: SEM revert (?)');
} catch (e: any) {
  const why = explainError(e, { abi: ALL_ERROR_ABI });
  console.log('REVERT', why.errorName, JSON.stringify(why.args, (_, v) => (typeof v === 'bigint' ? v.toString() : v)), why.raw);
  try { console.log(decodeErrorResult({ abi: ALL_ERROR_ABI as any, data: why.raw as any })); } catch {}
}
