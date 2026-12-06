# Roadmap F0–F10 (resumo executável)

Fonte completa: `docs/README.md` seção 3. Ordem: estrutura e `.env` → baixo nível (contratos/on-chain) → domínio → adapters → agente → API → front → E2E → entregáveis → **deploy por último**.
Níveis: **N0** necessário para submeter · **N1** melhora da demo · **N2** só se sobrar tempo. Tamanhos: P ≤1h, M 1–2h, G 2–4h.

| Fase | Nome | Nível | Tam. | Ler antes |
|---|---|---|---|---|
| F0 | Fundação: componentes, `.env`, preflight | N0 | M | `docs/infra/ambiente-env.md`, `docs/base/03` |
| F1 | Contratos (`PaymentRouter`) | N0 | M | `docs/contratos/*` |
| F2 | Provisionamento on-chain | N0 | G | `docs/infra/provisionamento-onchain.md`, `docs/integracoes/bloxchain.md`, `ens.md` |
| F3 | Domínio puro | N0 | M | `docs/backend/02`, `docs/base/02` |
| F4 | Adapters | N0 | G | `docs/integracoes/*`, `docs/backend/01,04` |
| F5 | Agente e auditoria | N0 | M | `docs/backend/02,03` |
| F6 | API e fluxo do revisor | N0 | G | `docs/backend/03`, `docs/frontend/03` |
| F7 | Frontend | N0 (polimento N1) | G | `docs/frontend/*` |
| F8 | E2E completo e demo | N0 | M | `docs/entrega/01` |
| F9 | Entregáveis | N0 | M | `docs/entrega/01` |
| F10 | Deploy (última) | N0 mínimo / N2 completo | M | `docs/infra/deploy.md` |

Estimativa N0 ≈ 15–30 h, não medida. Prazo real não verificado: confirmar com o usuário e, se apertar, cortar nesta ordem: polimento F7 → auditoria exportável → cenário 5 → LLM real (manter fallback).

---

## F0 — Fundação
**Entregas:** `.gitignore`, `.env.example`, `.env` (chaves copiadas de `POC/.env` + variáveis novas), `README.md` mínimo; `contracts/` (Hardhat, CommonJS), `backend/` (Node 22, TS, ESM), `frontend/` (Vite+React+TS+Tailwind), cada um com `package.json`, `tsconfig`, scripts e **um teste real de fumaça**; `backend/scripts/preflight.ts`.
**Testes:** `config` carrega e falha listando variável faltante; `hardhat compile`; `vite build`.
**Validações:** `npm install` ok nos 3; `npm run preflight` verde (Anthropic opcional); `git status` sem segredos.
**Commit:** `chore: scaffold contracts, backend and frontend with env and preflight`

## F1 — Contratos
**Entregas:** `PaymentRouter` (de `POC/p7-payment-router`) + endurecimentos (`minOut>0` com swap; `approvePayee` rejeita `0`/tesouraria/próprio contrato e exige tokens; `Paid` com `amountOut`; `revokePayee(payee,tokens[])`), testes U-01…U-14, F-01…F-05 (fork), invariantes INV-1…7, `scripts/deploy.ts`, `deployments/sepolia.json`.
**Testes:** `npm test`; `FORK=1 npm run test:fork`; `npm run test:inv`.
**Validações:** tudo verde; compile sem avisos; Router na Sepolia com `treasury()` correto e alvos de swap conferidos on-chain.
**Commit:** `feat(contracts): payment router with caps, payee allowlist and swap balance guard`
**Atalho:** se endurecimentos forem cortados, reutilizar o Router da POC (modo `reuse`) e declarar a limitação.

## F2 — Provisionamento on-chain
**Entregas:** `backend/scripts/provision.ts` (`--mode reuse|fresh`, `--only`, `--dry-run`), `seed:ens`, relatório `deployments/provision-<data>.json`.
**Etapas idempotentes:** saldos → tesouraria → Router → guard batch (4 funções + whitelist) → role batch (`PAYMENT_AGENT`, `PAYMENT_REVIEWER`) → grants de handler → `setLimits` → allowance → fundos USDC → ENS (resolver, nome, subnomes, preferências) → aprovar recebedores bons → `flowReadiness`.
**Testes (reais):** ler papéis/whitelists/limites/allowance/saldo; 2ª execução só `já estava`; `pay` de teste por One signature; agente sem grant em `setLimits` é recusado; agente não aprova o próprio pedido.
**Commit:** `feat(infra): idempotent on-chain provisioning for treasury, roles, limits and ENS`

## F3 — Domínio puro
**Entregas:** `domain/` (`invoice`, `verdict`, `tokenChoice`, `amounts`, `preference`, `errors`). `preference` = copiar `POC/p4-ens-payment-preference/codec.ts`.
**Testes (unitários TDD):** transições de estado, `combine` nunca eleva (propriedade), escolha de token, `minOut = quoted*(10000-bps)/10000`, vetores ENSIP-31, rótulos de erro.
**Validações:** `test:unit` 100% verde <10 s, `domain/` sem importar `adapters/`; RF-04, 11, 12, 20, 22, 32, 34 cobertos.
**Commit:** `feat(backend): pure domain for invoices, verdicts, token choice and preferences`

## F4 — Adapters (um commit por adapter)
`adapters/chain|ens|uniswap|bloxchain|router|llm|store`.
**Testes (reais):** ENS real (endereço, preferência, ausente, malformado, escrita por não-dono reverte); cotação Uniswap real (sem chave=401, par sem liquidez); Bloxchain: One signature, Delayed release `PENDING`, meta-aprovação, meta-cancelamento; LLM real (JSON válido, injeção não eleva veredito, timeout→fallback); SQLite real.
**Validações:** `test:int` verde por adapter; LLM real **ou** bloqueio registrado + fallback verde; nenhum `vi.mock`.
**Commits:** `feat(adapters): ens resolver with payment preference`, `…: bloxchain executor with inner status assertion`, etc.

## F5 — Agente e auditoria
**Entregas:** `app/processInvoice`, `app/audit`, `app/treasury`.
**Testes (E2E real):** cenário 1 (mesmo token), 2 (swap USDC→LINK), 4 (rejeição on-chain: golpista, acima do teto, duplicada, desvio de saída).
**Validações:** `PAID` só com `COMPLETED` + evento `Paid`; `ONCHAIN_REJECTED` traz `errorName`; todo evento com tx tem `tx_hash`.
**Commit:** `feat(app): invoice agent with audit trail and on-chain rejection handling`

## F6 — API e revisor
**Entregas:** `api/` (Fastify + zod), `app/reviews` (pedido, typed data, submissão), `POST /demo/scenarios/*`.
**Testes (reais):** `fastify.inject` na app real; cenários 3 e 5 (aprovar/cancelar) com `signTypedData` do viem usando `REVIEWER_PK` (mesmo formato do MetaMask); 400 de validação, 409 de estado inválido.
**Commit:** `feat(api): rest api and reviewer signature flow`

## F7 — Frontend
**Antes de codar:** carregar skill de front-end (+ `dataviz`). Seguir `docs/frontend/02-design-system.md`.
**Entregas:** 6 telas (Painel, Faturas, Detalhe com Timeline, Revisão com MetaMask, Guard rails, Auditoria), design system, estados de carga/vazio/erro.
**Testes:** unitários (`format`, `errors`, `explorer`), contrato de API **real**, `vite build`, checklist manual 1–10 + capturas em `docs/entrega/capturas/`.
**Commits:** `feat(frontend): design system and layout` · `…: dashboard, invoices and timeline` · `…: reviewer signing flow` · `…: guard rails and audit screens`

## F8 — E2E completo e demo
**Entregas:** `npm run seed`, `npm run demo:check` (5 cenários em sequência), limites/fundos ajustados para a gravação.
**Testes:** `npm run test:e2e` com todos os cenários na Sepolia + checklist manual no navegador.
**Commit:** `test(e2e): full demo scenarios on sepolia and demo tooling`

## F9 — Entregáveis
**Entregas:** `README.md`, `FEEDBACK.md`, capturas, texto de feedback Uniswap, endereços/hashes, vídeo (2–4 min, inglês, com ação permitida e rejeitada). Rodar `/code-review` antes.
**Validações:** checklist de `docs/entrega/01`; nenhuma chave no histórico (`git log -p | grep -i _PK`).
**Commit:** `docs: readme, feedback and submission material`

## F10 — Deploy (última)
**Entregas:** link público (opção A: túnel `cloudflared`; B se sobrar tempo), `DEMO_TOKEN` nas rotas que gastam, smoke test. **Nunca** enviar `OWNER_PK` ao servidor. Confirmar com o usuário antes de expor URL pública. Se a trilha ENS exige link ao vivo, fazer a opção A **antes** de gravar o vídeo.
**Commit:** `chore(deploy): public demo link and smoke test`

---

## Cenários da demo (E2E)
1. Pagamento no mesmo token (USDC→USDC, `grafica`).
2. Pagamento com swap (USDC→LINK, `padaria`).
3. Recebedor novo → pedido pendente → revisor aprova no MetaMask.
4. Rejeição on-chain (golpista; acima do teto; duplicada; desvio de saída do swap).
5. Cancelamento pelo revisor.

## Escopo por nível
- **N0:** F0–F9 + link ao vivo mínimo; LLM com fallback; 5 cenários; vídeo e `FEEDBACK.md`.
- **N1:** loop automático; SSE na timeline; `revokePayee` por governança; pré-checagem de tetos; text record como plano B; polimento visual.
- **N2:** Playwright; reconciliação por eventos; deploy robusto; Base Sepolia.
