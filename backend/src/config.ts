import { config as loadEnv } from 'dotenv';
import { resolve } from 'node:path';
import { z } from 'zod';

// One .env at the repository root, shared by contracts, backend and scripts.
const ROOT = resolve(import.meta.dirname, '..', '..');
// The repository .env is authoritative (do not inherit an ambient key from the shell).
loadEnv({ path: resolve(ROOT, '.env'), override: true });

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/, 'expected a 20-byte hex address');
const pk = z.string().regex(/^0x[0-9a-fA-F]{64}$/, 'expected a 32-byte hex private key');
const positiveInt = z.string().regex(/^\d+$/).transform((s) => BigInt(s));

const Env = z.object({
  SEPOLIA_RPC_URL: z.string().url(),
  SEND_RPC_URL: z.string().url(),
  CHAIN_ID: z.coerce.number().int().default(11155111),
  EXPLORER_BASE_URL: z.string().url(),

  OWNER_PK: pk,
  AGENT_PK: pk,
  BROADCASTER_PK: pk,
  REVIEWER_PK: pk,

  TREASURY_ADDRESS: address,
  PAYMENT_ROUTER_ADDRESS: address,
  ENS_PARENT_NAME: z.string().min(3),
  ENS_RESOLVER_ADDRESS: address,
  TREASURY_TOKEN: address,
  PREFERRED_TOKEN: address,

  LIMIT_PER_PAYMENT: positiveInt,
  LIMIT_DAILY: positiveInt,
  ALLOWANCE: positiveInt,

  UNISWAP_API_KEY: z.string().min(1),
  ANTHROPIC_API_KEY: z.string().optional().transform((v) => (v && v.trim() ? v.trim() : undefined)),
  LLM_MODEL: z.string().default('claude-sonnet-5-5'),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
  LLM_MAX_CALLS_PER_RUN: z.coerce.number().int().positive().default(20),

  PORT: z.coerce.number().int().positive().default(3002),
  SLIPPAGE_BPS: z.coerce.number().int().min(0).max(5_000).default(300),
  DB_PATH: z.string().default('./data/app.sqlite'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  DEMO_TOKEN: z.string().optional().transform((v) => (v && v.trim() ? v.trim() : undefined)),
});

const parsed = Env.safeParse(process.env);
if (!parsed.success) {
  const missing = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n  ');
  throw new Error(`Invalid or missing environment variables:\n  ${missing}`);
}
const env = parsed.data;

export const config = Object.freeze({
  sepoliaRpcUrl: env.SEPOLIA_RPC_URL,
  sendRpcUrl: env.SEND_RPC_URL,
  chainId: env.CHAIN_ID,
  explorerBaseUrl: env.EXPLORER_BASE_URL,

  keys: Object.freeze({
    OWNER: env.OWNER_PK,
    AGENT: env.AGENT_PK,
    BROADCASTER: env.BROADCASTER_PK,
    REVIEWER: env.REVIEWER_PK,
  }),

  addresses: Object.freeze({
    treasury: env.TREASURY_ADDRESS,
    router: env.PAYMENT_ROUTER_ADDRESS,
    usdc: env.TREASURY_TOKEN,
    link: env.PREFERRED_TOKEN,
    ensParent: env.ENS_PARENT_NAME,
    ensResolver: env.ENS_RESOLVER_ADDRESS,
  }),

  limits: Object.freeze({
    perPayment: env.LIMIT_PER_PAYMENT,
    daily: env.LIMIT_DAILY,
    allowance: env.ALLOWANCE,
  }),

  uniswapApiKey: env.UNISWAP_API_KEY,
  anthropicApiKey: env.ANTHROPIC_API_KEY,
  llmModel: env.LLM_MODEL,
  llmTimeoutMs: env.LLM_TIMEOUT_MS,
  llmMaxCalls: env.LLM_MAX_CALLS_PER_RUN,

  port: env.PORT,
  slippageBps: env.SLIPPAGE_BPS,
  dbPath: resolve(ROOT, env.DB_PATH),
  corsOrigin: env.CORS_ORIGIN,
  demoToken: env.DEMO_TOKEN,

  rootDir: ROOT,
  ensUniversalResolver: '0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe' as const,
} as const);

export type AppConfig = typeof config;
