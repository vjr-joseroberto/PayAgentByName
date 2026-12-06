# Docs — Guia de pastas, POCs e Roadmap

Projeto: **Agente Pagador de Contas** (ETHGlobal Agentic Markets · Bloxchain + ENS + Uniswap · Sepolia).
Estas pastas descrevem **o que construir e como validar**. Quem executa o roadmap é **um único desenvolvedor (agente de IA)**, guiado pelo `agent.md` da raiz.

## 1. Guia de pastas

### 1.1 Documentação (`docs/`)

| Pasta | Conteúdo | Ler quando |
|---|---|---|
| `docs/base/01-contexto-fluxo-objetivos.md` | Contexto, personas, fluxo de usuário, objetivos, decisões fechadas | Sempre primeiro |
| `docs/base/02-requisitos-e-validacoes.md` | RF/RNF com IDs, níveis N0–N2, critérios de aceite | Antes de cada fase |
| `docs/base/03-arquitetura-alto-nivel.md` | Componentes, camadas, quem assina o quê, ameaças | Antes de F0 |
| `docs/contratos/` | `PaymentRouter`: interface, invariantes, segurança, testes | F1 |
| `docs/backend/` | Estrutura, domínio e agente, API e auditoria, testes | F3–F6 |
| `docs/frontend/` | Produto e telas, design system, implementação e assinatura, testes | F7 |
| `docs/integracoes/` | Bloxchain, ENS, Uniswap, LLM (Anthropic) | F2, F4 |
| `docs/infra/` | `.env` e carteiras, provisionamento on-chain, deploy | F0, F2, F10 |
| `docs/entrega/` | Checklist de submissão, roteiro do vídeo, `FEEDBACK.md`, capturas | F8, F9 |

### 1.2 Código (criado no roadmap)

```
ETHGlobal/
  agent.md                      # regras de trabalho do agente de desenvolvimento
  docs/                         # esta pasta
  POC/                          # provas validadas na Sepolia (REFERÊNCIA, não editar)
  contracts/                    # Hardhat (CommonJS): PaymentRouter + testes + deploy
  backend/                      # Node 22 + TS ESM: domain / adapters / app / api / scripts / test
  frontend/                     # Vite + React + TS + Tailwind
  deployments/                  # endereços e relatórios (sem segredos)
  .env  .env.example  .gitignore
  README.md  FEEDBACK.md        # entregáveis (F9)
```

Dependência entre camadas do backend: `domain ← adapters ← app ← api`.

## 2. POCs: o que existe e o que reaproveitar

Estado final em `PLANO-agente-pagador-de-contas.md` (seção 16). Cada POC passou por testes **na Sepolia real**.

| POC | Pasta | Reaproveitar em | Reuso |
|---|---|---|---|
| P0 ambiente | `POC/p0-env` | `scripts/preflight.ts`, saldos | adaptar |
| P1 mint Bloxchain | `POC/p1-bloxchain-mint` | `adapters/bloxchain.ts` (mint), `provision` | copiar e adaptar |
| P2 governança | `POC/p2-bloxchain-governance` (`lib.ts`, setup, fluxos, pagamento) | `adapters/bloxchain.ts`, `provision` | copiar e adaptar |
| P3 ENS | `POC/p3-ens-names` | `provision` (ENS), `adapters/ens.ts` | copiar e adaptar |
| P4 preferência | `POC/p4-ens-payment-preference` (`codec.ts`) | `domain/preference.ts` | **copiar** (testado com vetores oficiais) |
| P5 Uniswap | `POC/p5-uniswap-quote` | `adapters/uniswap.ts` | adaptar |
| P6 swap | `POC/p6-uniswap-swap` | testes E2E do swap e do ataque | adaptar |
| P7 Router | `POC/p7-payment-router` | `contracts/` | **copiar** + endurecimentos |
| P8 agente | `POC/p8-agent-e2e/agent.ts` | `app/processInvoice.ts` | refatorar em camadas |

> `POC/` nunca é editada. O código novo é **copiado** para as pastas finais e evoluído com testes.

### Resultados que moldam o desenho (resumo)
Aprovação por meta-tx ignora o time lock · grant duplo (função + handler) · falha interna minera como sucesso · gás alto (60–80M) · whitelist não limita valor · só o fluxo sem Permit2 serve a um contrato · registrador ENS aceita MockUSDC · envio de tx por RPC separado. Detalhes em `docs/integracoes/*`.

## 3. Roadmap (1 desenvolvedor: agente de IA)

### Regras do roadmap
1. **Uma fase por vez, na ordem.** A fase só termina quando: todos os testes unitários passam, os testes de integração/E2E da fase passam **na Sepolia real**, o `build` não tem erros e a lista de validações da fase está marcada.
2. **Um commit por fase** (ou mais, um por tarefa verde), **somente com testes verdes**. A mensagem lista os testes executados.
3. **Sem mocks.** Testes unitários são puros; todo o resto usa testnet, ENS, Uniswap e Anthropic reais.
4. Nível: **N0** = necessário para submeter; **N1** = melhora da demo; **N2** = só se sobrar tempo.
5. Dúvida bloqueante (chave, fundos, requisito do prêmio) → parar a fase, registrar o bloqueio e perguntar (ver `agent.md`).

Tamanho relativo: P (≤ 1 h), M (1–2 h), G (2–4 h). Somando as fases N0 (7 fases M + 4 G) dá **≈ 15–30 h** de trabalho de agente, estimativa grosseira que não foi medida. **Se o prazo for 06/12 às 14h (não verificado), N0 inteiro provavelmente não cabe:** confirme o prazo real antes de começar e use o plano de corte da seção 5.

### Visão geral

| Fase | Nome | Nível | Tam. | Depende de |
|---|---|---|---|---|
| F0 | Fundação: componentes, `.env`, preflight | N0 | M | — |
| F1 | Contratos (`PaymentRouter`) | N0 | M | F0 |
| F2 | Provisionamento on-chain | N0 | G | F1 |
| F3 | Domínio puro | N0 | M | F0 |
| F4 | Adapters (ENS, Uniswap, Bloxchain, Router, LLM, store) | N0 | G | F2, F3 |
| F5 | Agente (`processInvoice`) e auditoria | N0 | M | F4 |
| F6 | API e fluxo do revisor | N0 | G | F5 |
| F7 | Frontend | N0 (polimento N1) | G | F6 |
| F8 | E2E dos cenários e demo | N0 | M | F7 |
| F9 | Entregáveis: README, `FEEDBACK.md`, vídeo | N0 | M | F8 |
| F10 | Deploy (última etapa) | N0 mínimo (link ao vivo) / N2 completo | M | F9 |

> F3 pode ser feita em paralelo mental a F1/F2 (não toca a rede), mas o agente de desenvolvimento executa **uma fase por vez**. A ordem acima vai do baixo nível (contratos/on-chain) ao alto (front), como pedido.

---

### F0 — Fundação (N0 · M)
**Objetivo:** todos os componentes existem, compilam e se enxergam; `.env` pronto; ambiente verificado.
**Entregas**
- Commit zero opcional: `docs` + `PLANO` + `POC/` (sem `.env`/`.state.json`).
- Raiz: `.gitignore`, `.env.example`, `.env` (copiado das chaves de `POC/.env` + novas variáveis), `README.md` mínimo.
- `contracts/` (Hardhat, CJS), `backend/` (ESM), `frontend/` (Vite) com `package.json`, `tsconfig`, scripts npm e **um teste real de fumaça** por pacote.
- `backend/scripts/preflight.ts` (ver `docs/infra/ambiente-env.md`).
**Testes:** backend `config` carrega e falha com variável faltando; `npx hardhat compile` ok; `vite build` ok.
**Validações**
- [ ] `npm install` em cada pacote sem erro
- [ ] `npm run preflight` verde (Anthropic opcional)
- [ ] `.env` fora do git (`git status` limpo de segredos)
**Commit:** `chore: scaffold contracts, backend and frontend with env and preflight`

### F1 — Contratos (N0 · M) — `docs/contratos/`
**Entregas:** `contracts/` com `PaymentRouter` (POC P7 + endurecimentos), testes U/F/I, `scripts/deploy.ts`, `deployments/sepolia.json`.
**Testes:** `npm test` (U-01…U-14), `FORK=1 npm run test:fork` (F-01…F-05), `npm run test:inv`.
**Validações**
- [ ] Todos os testes verdes; `compile` sem avisos
- [ ] Router implantado na Sepolia; `treasury()` correto; alvos de swap conferidos on-chain
**Commit:** `feat(contracts): payment router with caps, payee allowlist and swap balance guard`

### F2 — Provisionamento on-chain (N0 · G) — `docs/infra/provisionamento-onchain.md`, `docs/integracoes/bloxchain.md`
**Entregas:** `backend/scripts/provision.ts` (modos `reuse`/`fresh`), `seed:ens`, relatório em `deployments/`.
**Testes (integração real):** após `provision`, ler papéis, whitelists, limites, allowance, saldo; segunda execução sem ações; `flowReadiness` aberto; `pay` de teste por One signature.
**Validações**
- [ ] Critérios de saída de F2 (doc de provisionamento)
- [ ] Recusas verificadas: agente sem grant em `setLimits`; agente não aprova o próprio pedido
**Commit:** `feat(infra): idempotent on-chain provisioning for treasury, roles, limits and ENS`

### F3 — Domínio puro (N0 · M) — `docs/backend/02-dominio-e-agente.md`
**Entregas:** `domain/` (`invoice`, `verdict`, `tokenChoice`, `amounts`, `preference`, `errors`).
**Testes (unitários, TDD):** tabelas de transição, `combine` nunca eleva (propriedade), escolha de token, `minOut`, vetores ENSIP-31, rótulos de erro.
**Validações**
- [ ] `npm run test:unit` 100% verde, < 10 s, sem importar `adapters/`
- [ ] Requisitos RF-04, RF-11, RF-12, RF-20, RF-22, RF-32, RF-34 cobertos
**Commit:** `feat(backend): pure domain for invoices, verdicts, token choice and preferences`

### F4 — Adapters (N0 · G) — `docs/integracoes/*`, `docs/backend/01,04`
**Entregas:** `adapters/chain|ens|uniswap|bloxchain|router|llm|store`.
**Testes (integração real):** ver tabelas em cada doc de integração e em `docs/backend/04-testes-tdd.md` (ENS real, cotação Uniswap real, `pay` real, pedido pendente real, aprovação/cancelamento real, LLM real com fallback, SQLite real).
**Validações**
- [ ] `npm run test:int` verde por adapter; LLM: real **ou** bloqueio registrado + fallback verde
- [ ] Nenhum `vi.mock` no repositório
**Commit(s):** um por adapter, ex.: `feat(adapters): ens resolver with payment preference`, `feat(adapters): bloxchain executor with inner status assertion`…

### F5 — Agente e auditoria (N0 · M) — `docs/backend/02,03`
**Entregas:** `app/processInvoice`, `app/audit`, `app/treasury`; trilha de auditoria completa.
**Testes (E2E real):** cenário 1 (mesmo token), cenário 2 (swap USDC→LINK), cenário 4 (rejeição on-chain: golpista, acima do teto, duplicada, desvio de saída).
**Validações**
- [ ] `PAID` só com `COMPLETED` + evento `Paid`; `ONCHAIN_REJECTED` traz `errorName`
- [ ] Todos os eventos com tx têm `tx_hash`
**Commit:** `feat(app): invoice agent with audit trail and on-chain rejection handling`

### F6 — API e fluxo do revisor (N0 · G) — `docs/backend/03`, `docs/frontend/03`
**Entregas:** `api/` (todas as rotas), `app/reviews` (pedido, typed data, submissão), `POST /demo/scenarios/*`.
**Testes (real):** `fastify.inject` contra a app real; cenários 3 e 5 (aprovar e cancelar) com assinatura do revisor via `signTypedData` do viem usando `REVIEWER_PK`.
**Validações**
- [ ] Contrato aceita a assinatura gerada no formato do MetaMask
- [ ] Validação de entrada (400) e estados inválidos (409) cobertos
**Commit:** `feat(api): rest api and reviewer signature flow`

### F7 — Frontend (N0 · G) — `docs/frontend/`
**Antes de codar:** carregar a skill de front-end disponível (e `dataviz` para gráficos); seguir `02-design-system.md`.
**Entregas:** 6 telas, design system, assinatura com MetaMask, estados de carga/vazio/erro.
**Testes:** unitários (`format`, `errors`, `explorer`), contrato de API real, `vite build`, checklist manual 1–10 com capturas.
**Validações**
- [ ] Critérios de saída de F7 (`docs/frontend/04`)
- [ ] Assinatura real do MetaMask aprova e cancela
**Commits:** `feat(frontend): design system and layout`, `feat(frontend): dashboard, invoices and timeline`, `feat(frontend): reviewer signing flow`, `feat(frontend): guard rails and audit screens`

### F8 — E2E completo e demo (N0 · M) — `docs/entrega/`
**Entregas:** `npm run seed`, `npm run demo:check` (roda os 5 cenários em sequência contra o sistema), ajuste de limites para a gravação, ensaio do vídeo.
**Testes:** `npm run test:e2e` com todos os cenários na Sepolia; checklist manual completo no navegador.
**Validações**
- [ ] Os 5 cenários da demo funcionam do início ao fim
- [ ] Teto diário e USDC suficientes para a gravação (reiniciar limites se preciso)
**Commit:** `test(e2e): full demo scenarios on sepolia and demo tooling`

### F9 — Entregáveis (N0 · M) — `docs/entrega/01-checklist-e-video.md`
**Entregas:** `README.md`, `FEEDBACK.md`, capturas, texto de feedback Uniswap, lista de endereços/hashes, vídeo gravado.
**Validações**
- [ ] Checklist geral e por trilha marcado
- [ ] Nenhuma chave no histórico do git
**Commit:** `docs: readme, feedback and submission material`

### F10 — Deploy (última etapa · N0 mínimo / N2 completo) — `docs/infra/deploy.md`
**Entregas:** link público (opção A: túnel; opção B se houver tempo), proteção `DEMO_TOKEN`, smoke test.
**Validações**
- [ ] Smoke test pós-deploy do doc de deploy
- [ ] URL registrada no README e no formulário
**Commit:** `chore(deploy): public demo link and smoke test`

---

## 4. Escopo por nível (Q9)

| Nível | Conteúdo |
|---|---|
| **N0** | F0–F9 + link ao vivo mínimo da F10; LLM com fallback; 5 cenários; vídeo e `FEEDBACK.md` |
| **N1** | Processamento automático em loop; SSE na linha do tempo; `revokePayee` por governança; pré-checagem de tetos; leitura de text record como plano B; polimento visual extra |
| **N2** | Playwright; reconciliação com eventos do Router; deploy robusto (PaaS/VPS); Base Sepolia como segunda rede |

## 5. Riscos do roadmap e plano de corte

| Risco | Efeito | Corte |
|---|---|---|
| Prazo menor que o estimado | N0 não cabe | Cortar na ordem: polimento F7 → auditoria exportável → cenário 5 → LLM real (manter fallback) |
| Chave Anthropic indisponível | LLM não testado real | Entregar "rules-only" e declarar no README |
| Fundos Sepolia insuficientes | E2E falha | Pedir faucet cedo; o orçamento está em `docs/backend/04` |
| ENS exige link ao vivo e o deploy ficou por último | Não qualifica | Executar a opção A de F10 **antes** do vídeo |
| Mudança no Router força reprovisionar | Retrabalho de F2 | O `provision` é idempotente; ou manter o Router da POC (`reuse`) |
