import { describe, it, expect } from 'vitest';
import { UNISWAP_API_KEY } from '../shared/env';
import { account } from '../shared/clients';
import { UNI } from '../shared/addresses';

const BASE = 'https://trade-api.gateway.uniswap.org/v1';
const LINK = '0x779877A7B0D9E8603169DdbD7836e478b4624789';
const PROXY_NEW = '0x0000000085E102724e78eCd2F45DC9cA239Affad'; // doc atual
const PROXY_LEGACY = '0x02E5be68D46DAc0B524905bfF209cf47EE6dB2a9'; // o que a API realmente devolve na Sepolia (2026-12-05)
const swapper = account('OWNER').address;

async function api(path: string, body?: unknown, extra: Record<string, string> = {}) {
  const res = await fetch(BASE + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-api-key': UNISWAP_API_KEY, 'content-type': 'application/json', accept: 'application/json', ...extra },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: any; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, headers: res.headers };
}

describe('P5b — Uniswap Trading API na Sepolia', () => {
  it('sem chave a API recusa (401)', async () => {
    const res = await fetch(BASE + '/quote', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        tokenIn: UNI.circleUSDC, tokenOut: LINK, tokenInChainId: 11155111, tokenOutChainId: 11155111,
        type: 'EXACT_INPUT', amount: '1000000', swapper,
      }),
    });
    expect(res.status).toBe(401);
    expect((await res.json()).errorCode).toBe('Unauthorized');
  });

  const withKey = it.runIf(!!UNISWAP_API_KEY);

  withKey('cotação CLASSIC USDC→LINK na Sepolia (com recipient)', async () => {
    const r = await api('/quote', {
      tokenIn: UNI.circleUSDC, tokenOut: LINK, tokenInChainId: 11155111, tokenOutChainId: 11155111,
      type: 'EXACT_INPUT', amount: '1000000', swapper, recipient: swapper, slippageTolerance: 1,
    });
    console.log('quote', r.status, JSON.stringify(r.json).slice(0, 1500));
    expect(r.status).toBe(200);
    expect(r.json.routing).toBe('CLASSIC');
  });

  withKey('fluxo sem Permit2 (proxy) devolve approve para o proxy e swap para o proxy', async () => {
    const hdr = { 'x-permit2-disabled': 'true' };
    const ap = await api('/check_approval', { token: UNI.circleUSDC, amount: '1000000', walletAddress: swapper, chainId: 11155111 }, hdr);
    console.log('check_approval', ap.status, JSON.stringify(ap.json).slice(0, 600));
    const q = await api('/quote', {
      tokenIn: UNI.circleUSDC, tokenOut: LINK, tokenInChainId: 11155111, tokenOutChainId: 11155111,
      type: 'EXACT_INPUT', amount: '1000000', swapper, recipient: swapper, slippageTolerance: 1,
    }, hdr);
    expect(q.status).toBe(200);
    expect(q.json.permitData ?? null).toBeNull();
    const sw = await api('/swap', { quote: q.json.quote }, hdr);
    console.log('swap', sw.status, JSON.stringify(sw.json).slice(0, 900));
    expect(sw.status).toBe(200);
    expect([PROXY_NEW, PROXY_LEGACY].map((a) => a.toLowerCase())).toContain(String(sw.json.swap?.to).toLowerCase());
  });
});
