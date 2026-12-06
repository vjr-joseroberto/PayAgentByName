# Backend — 01 · Estrutura, módulos e dependências

Pasta de código: `backend/`. Node 22 (testado: 22.23.3), TypeScript, **ESM** (`"type": "module"`). O backend contém o **agente**, a **API**, o **broadcaster** e os **scripts** de provisionamento/seed (que reutilizam os mesmos adapters).

## 1. Estrutura

```
backend/
  package.json
  tsconfig.json
  vitest.config.ts
  src/
    config.ts                 # lê e valida o .env (falha cedo, mensagens claras)
    domain/                   # PURO: sem rede, sem I/O
      invoice.ts              # tipos + máquina de estados
      verdict.ts              # veredito (min) e regras determinísticas
      tokenChoice.ts          # escolha de token
      amounts.ts              # minOut, formatação de unidades
      preference.ts           # codec ERC-7930 / ENSIP-31 (vem da POC P4)
      errors.ts               # nomes de erros on-chain -> mensagens
    adapters/                 # I/O real; cada arquivo = uma tecnologia
      chain.ts                # viem: publicClient (leitura) e wallets (envio)
      ens.ts                  # UniversalResolver: addr + payment-preference
      uniswap.ts              # Trading API: quote + swap
      bloxchain.ts            # pay (One signature), pedido de revisão, meta-aprovação
      router.ts               # leituras do PaymentRouter + decode de erros
      llm.ts                  # Anthropic: análise de risco em JSON
      store.ts                # node:sqlite (faturas, auditoria, revisões)
    app/                      # casos de uso (orquestração)
      processInvoice.ts
      reviews.ts
      treasury.ts
      audit.ts
    api/
      server.ts               # Fastify
      routes/                 # invoices, reviews, treasury, audit, demo
  scripts/
    provision.ts              # setup on-chain idempotente (ver docs/infra)
    seed.ts                   # faturas de exemplo
    preflight.ts              # confere ambiente, saldos, chaves
  test/
    unit/                     # domain: puro
    integration/              # adapters: Sepolia, ENS, Uniswap, Anthropic reais
    e2e/                      # cenários completos
  data/                       # sqlite (gitignored)
```

Dependência permitida entre pastas (um sentido só):
`domain` ← `adapters` ← `app` ← `api`. `scripts/` pode importar de `adapters` e `app`.

## 2. Dependências

| Pacote | Versão testada | Uso |
|---|---|---|
| `viem` | ^2.58 | Clientes, ABI, assinatura |
| `@bloxchain/sdk` | ^2.0.2 | Governança (ESM-only) |
| `@bloxchain/contracts` | ^2.0.0 | `official-deployed-addresses.json` |
| `@ensdomains/ensjs` | ^5.4 | `addEnsContracts`, registro e resolver (scripts) |
| `fastify`, `@fastify/cors` | ^5 | API |
| `zod` | ^3 | Validação de entrada e da resposta do LLM |
| (sem SDK) `fetch` nativo | — | LLM provider-agnostic (formatos Anthropic e OpenAI-compatível) |
| `dotenv` | ^18 | `.env` |
| `vitest` | ^3.2 | Testes |
| `tsx` | ^4 | Rodar TS |
| `typescript` | ^5.9 | Tipos |

`node:sqlite` é nativo do Node 22 (emite `ExperimentalWarning`; é aceitável no MVP). Se falhar em alguma máquina, trocar por `better-sqlite3` mantendo a interface de `store.ts`.

## 3. Scripts npm

| Script | O que faz |
|---|---|
| `npm run dev` | API em modo watch (`tsx watch src/api/server.ts`) |
| `npm run build` | `tsc --noEmit` (checagem de tipos) |
| `npm run test:unit` | `vitest run test/unit` (sem rede, < 10 s) |
| `npm run test:int` | `vitest run test/integration` (Sepolia/ENS/Uniswap/LLM reais) |
| `npm run test:e2e` | `vitest run test/e2e` (cenários completos) |
| `npm run preflight` | Valida `.env`, RPC, saldos de ETH/USDC, chave da Uniswap e da Anthropic |
| `npm run provision` | Provisionamento on-chain idempotente |
| `npm run seed` | Cria faturas de exemplo |

## 4. Configuração (`config.ts`)

- Carrega o `.env` da **raiz do repositório** (`../.env`).
- Valida com `zod`; falta de variável obrigatória derruba o processo com a lista do que falta.
- Exporta um objeto imutável: endereços, chaves (só em memória), URLs, limites, tolerância de slippage.
- Nunca imprime chaves em log.

## 5. Dois RPCs (regra aprendida)

| Uso | Variável | Motivo |
|---|---|---|
| Leitura, simulação, estimativa de gás | `SEPOLIA_RPC_URL` (Tenderly) | Estável em chamadas pesadas |
| Envio de transações | `SEND_RPC_URL` (publicnode) | Tenderly devolve 429 em `eth_sendRawTransaction` |

`adapters/chain.ts` é o único lugar que cria clientes. Retry: `retryCount: 8`, `retryDelay: 2000`, `timeout: 120_000`.

## 6. Erros e logs

- Erros de domínio são classes simples com `code` estável (`NO_ADDRESS`, `ONCHAIN_REJECTED`…).
- Falha on-chain é traduzida por `domain/errors.ts` + `ALL_ERROR_ABI` do SDK + os erros do Router.
- Log estruturado (pino do Fastify); campos: `invoiceId`, `step`, `txHash`.
- Nunca engolir um erro de `assertInner`: ele vira estado `ONCHAIN_REJECTED` com `errorName` e `args`.

## 7. Concorrência

MVP: **um processamento por vez** (fila em memória com trava por fatura). Dois `pay` simultâneos competiriam pelo nonce do broadcaster. A trava é uma `Map<invoiceId, Promise>` e um mutex global para envio de transações.
