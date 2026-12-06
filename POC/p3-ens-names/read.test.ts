import { describe, it, expect } from 'vitest';
import { createPublicClient, http, parseAbi } from 'viem';
import { sepolia } from 'viem/chains';
import { addEnsContracts } from '@ensdomains/ensjs';
import { getAvailable, getRegisterPrice, isPaymentToken } from '@ensdomains/ensjs/public';
import { RPC_URL } from '../shared/env';
import { ENS } from '../shared/addresses';
import { account } from '../shared/clients';

const client = createPublicClient({ chain: addEnsContracts(sepolia), transport: http(RPC_URL) });
const erc20 = parseAbi([
  'function symbol() view returns (string)', 'function decimals() view returns (uint8)',
  'function balanceOf(address) view returns (uint256)', 'function mint(address,uint256)',
]);
const TOKENS = {
  MockUSDC_ensjs: ENS.mockUSDC_deployments, MockDAI_ensjs: ENS.mockDAI_deployments,
  testUSDC_readiness: ENS.testUSDC_readiness, testDAI_readiness: ENS.testDAI_readiness,
  circleUSDC: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
} as const;
const LABEL = 'pagadorpoc' + Date.now().toString(36).slice(-5);

describe('P3 — ENSv2 leitura on-chain (Sepolia)', () => {
  it('quais tokens o oráculo de preço do registrar aceita para pagamento', async () => {
    const res: Record<string, boolean> = {};
    for (const [n, a] of Object.entries(TOKENS)) res[n] = await isPaymentToken(client, { paymentToken: a as `0x${string}` }).catch(() => false);
    console.log('isPaymentToken', res);
    expect(Object.values(res).some(Boolean)).toBe(true);
  });

  it('nome novo está disponível e tem preço em um token aceito', async () => {
    expect(await getAvailable(client, { name: `${LABEL}.eth` })).toBe(true);
    for (const [n, a] of Object.entries(TOKENS)) {
      const p = await getRegisterPrice(client, { label: LABEL, duration: 31_536_000n, paymentToken: a as `0x${string}` }).catch((e) => `ERRO ${String(e.shortMessage ?? e.message).slice(0, 80)}`);
      console.log('preço 1 ano', n, typeof p === 'string' ? p : { base: p.base.toString(), premium: p.premium.toString() });
    }
  });

  it('o token de pagamento permite mint livre? (simulação eth_call, sem gastar)', async () => {
    const owner = account('OWNER').address;
    for (const [n, a] of Object.entries(TOKENS)) {
      const sym = await client.readContract({ address: a as `0x${string}`, abi: erc20, functionName: 'symbol' }).catch(() => '?');
      const sim = await client.simulateContract({ address: a as `0x${string}`, abi: erc20, functionName: 'mint', args: [owner, 1000n], account: owner }).then(() => 'mint LIVRE', (e) => 'mint bloqueado/inexistente: ' + String(e.shortMessage ?? e.message).slice(0, 60));
      console.log(n.padEnd(20), sym, sim);
    }
  });

  it('UniversalResolver: endereços do ensjs vs. do mapa da doc', async () => {
    const ensjsUR = '0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe';
    for (const a of [ensjsUR, ENS.universalResolverV2]) {
      const code = await client.getCode({ address: a as `0x${string}` });
      console.log('UniversalResolver', a, code && code !== '0x' ? `código ${code.length / 2 - 1} bytes` : 'SEM CÓDIGO');
    }
  });
});
