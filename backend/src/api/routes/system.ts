import type { FastifyInstance, FastifyReply } from 'fastify';
import { z, ZodError } from 'zod';
import { config } from '../../config.js';
import { DomainError } from '../../domain/errors.js';
import { publicClient } from '../../adapters/chain.js';
import { readTreasurySnapshot } from '../../app/treasury.js';
import { readAcceptsToken, readPayee } from '../../adapters/router.js';
import { getStore } from '../../adapters/store.js';
import type { Address } from 'viem';

const ConfigResponse = {
  chainId: config.chainId,
  explorerBaseUrl: config.explorerBaseUrl,
  treasury: config.addresses.treasury,
  router: config.addresses.router,
  ensParent: config.addresses.ensParent,
  ensResolver: config.addresses.ensResolver,
  tokens: {
    usdc: { address: config.addresses.usdc, symbol: 'USDC', decimals: 6 },
    link: { address: config.addresses.link, symbol: 'LINK', decimals: 18 },
  },
  slippageBps: config.slippageBps,
  llmEnabled: Boolean(config.anthropicApiKey),
  llmModel: config.llmModel,
};

export async function systemRoutes(app: FastifyInstance) {
  app.get('/health', async () => {
    const block = await publicClient.getBlock({ blockTag: 'latest' });
    return { ok: true, chainId: config.chainId, block: block.number.toString() };
  });

  app.get('/config', async () => ConfigResponse);

  app.get('/treasury', async () => readTreasurySnapshot());

  app.get('/payees', async () => {
    const known = new Map<string, string>();
    for (const inv of getStore().listInvoices(undefined, 500)) {
      if (inv.payee) known.set(inv.payee.toLowerCase(), inv.ensName);
    }
    const rows = await Promise.all(
      [...known.entries()].map(async ([payee, ensName]) => {
        const state = await readPayee(payee as Address);
        const [usdc, link] = await Promise.all([
          readAcceptsToken(payee as Address, config.addresses.usdc as Address),
          readAcceptsToken(payee as Address, config.addresses.link as Address),
        ]);
        return { payee, ensName, approved: state.approved, tokens: [usdc ? 'USDC' : null, link ? 'LINK' : null].filter(Boolean) };
      }),
    );
    return rows.sort((a, b) => Number(b.approved) - Number(a.approved));
  });
}

export function mapError(reply: FastifyReply, error: unknown) {
  if (error instanceof ZodError) {
    return reply.status(400).send({ error: { code: 'VALIDATION', message: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') } });
  }
  if (error instanceof DomainError) {
    const status =
      error.code === 'INVOICE_NOT_FOUND' || error.code === 'REVIEW_NOT_FOUND'
        ? 404
        : error.code === 'INVALID_STATE' || error.code === 'REVIEW_ALREADY_RESOLVED'
          ? 409
          : error.code === 'NO_ADDRESS' || error.code === 'TOKEN_NOT_ACCEPTED'
            ? 422
            : 502;
    return reply.status(status).send({ error: { code: error.code, message: error.message, details: error.details ?? null } });
  }
  const message = error instanceof Error ? error.message : String(error);
  return reply.status(500).send({ error: { code: 'INTERNAL', message } });
}

export { z };
