// Utilitário: decodifica um seletor/dados de revert com as ABIs de erro do Bloxchain.
import { ALL_ERROR_ABI } from '@bloxchain/sdk';
import { decodeErrorResult, toFunctionSelector } from 'viem';
import { formatAbiItem } from 'viem/utils';

const data = (process.argv[2] ?? '0x0364eed2') as `0x${string}`;
try {
  console.log(decodeErrorResult({ abi: ALL_ERROR_ABI as any, data }));
} catch (e: any) {
  console.log('não decodificou via ABI:', e.shortMessage);
}
for (const e of ALL_ERROR_ABI as any[]) {
  const sig = formatAbiItem(e).replace(/^error /, '');
  if (toFunctionSelector(`function ${sig}`) === data.slice(0, 10)) console.log('MATCH', sig);
}
console.log('total de erros conhecidos', (ALL_ERROR_ABI as any[]).length);
