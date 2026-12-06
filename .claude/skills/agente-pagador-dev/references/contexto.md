# Contexto necessário

## 1. O produto

**Agente Pagador de Contas** (ETHGlobal "Agentic Markets"; trilhas Bloxchain + ENS + Uniswap; Sepolia). Um agente de IA paga faturas para **nomes ENS**, **no token que o recebedor prefere** (registro ENSIP-24 `payment-preference`, valor ENSIP-31), fazendo swap via **Uniswap**. A tesouraria é uma **conta governada Bloxchain**; o nosso contrato **`PaymentRouter`** aplica as regras on-chain. Mensagem do vídeo: *"O agente propõe, a chain decide."*

Prazo provável 06/12/2026 14h Brasília (**não verificado**; hoje 2026-12-05). Requisitos oficiais das trilhas não verificados (páginas deram 403): confirmar com o usuário.

## 2. Arquitetura

```
frontend (Vite+React+TS+Tailwind+viem)  ──HTTP──▶  backend (Node 22, TS ESM, Fastify+zod, SQLite node:sqlite)
                                                       domain ← adapters ← app ← api
adapters: chain · ens · uniswap · bloxchain · router · llm · store
on-chain: Bloxchain BasicAccount (tesouraria) ─▶ PaymentRouter ─▶ proxy Uniswap ─▶ pools v4
contracts/ = Hardhat 2 CommonJS isolado (o SDK do Bloxchain é ESM-only, por isso pastas separadas)
```

**Quem assina o quê:** Dono = configuração/limites/allowance (só scripts, nunca no runtime do servidor); Agente = assina `pay` (One signature) e pede aprovação de recebedor (Delayed release); Broadcaster = submete meta-transações; Revisor = assina aprovar/cancelar no **MetaMask** (EIP-712). Aprovação meta executa **sem esperar o time lock** (provado on-chain).

**Princípios:** contrato é autoridade; LLM consultivo (`combine` = mais restritivo; só rebaixa); `PAID` só com `COMPLETED` + evento `Paid`; recusa on-chain = resultado válido (`ONCHAIN_REJECTED`).

## 3. Estados da fatura (resumo)

`RECEIVED → READY → PAYING → PAID`; desvios: `BLOCKED` (regras/LLM/sem endereço), `AWAITING_REVIEW` (recebedor novo), `ONCHAIN_REJECTED`, `REJECTED` (revisor cancelou), `FAILED` (infra). Detalhe: `docs/backend/02`.

## 4. Decisões fechadas (Q1–Q12) — não reabrir
Sepolia apenas; sem mocks; escolha do token = 1ª preferência na Sepolia que o recebedor aceita, senão token da tesouraria; `minOut` = cotação×(1−3%); subnomes por records (Opção A); LLM consultivo com fallback; nomes de exemplo `padaria`, `grafica`, `golpista`; detalhes em `docs/base/01`.

## 5. Endereços reais já existentes (Sepolia)

| Item | Valor |
|---|---|
| Tesouraria (Bloxchain) | `0x7489eF60259Cc124ed330D84462130D251DeAE46` |
| PaymentRouter (POC) | `0xdf7fb9aC9251796F84b1cB2f6Fb51A1494ECB8D5` |
| ENS pai / resolver | `pagadorb3ioxm.eth` / `0x1A8421366d947c3eF57D7d8784BDc2DA63734c94` |
| `padaria.pagadorb3ioxm.eth` | `0x6b52387D3816c151F17F2d4222DEA7D0BC1bb8F3` (preferência LINK) |
| Dono / Agente / Broadcaster / Revisor | `0xD3F086F7…757cF` / `0x47Ac90F6…0183d` / `0x8396fc70…ec300` / `0xC48179dA…c1165` |
| Circle USDC (token da tesouraria) | `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238` |
| LINK | `0x779877A7B0D9E8603169DdbD7836e478b4624789` |
| Proxy Uniswap devolvido pela API (legado) | `0x02E5be68D46DAc0B524905bfF209cf47EE6dB2a9` |
| UniversalResolver (ensjs) | `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe` |
| MockUSDC (paga registro ENS) | `0x240b0316Df57887DBBE58b586508b19e633a14aa` |
| Libs de definição Bloxchain | Guard `0xC3978841885f8C6f7B408B7264C63842d66D0b2C`, RBAC `0xeBF95EA80E5A5576f49b1458bAbbe5694E01C895` |

Limites já configurados: 5 USDC/pagamento, 8 USDC/dia, allowance 10 USDC. Papéis: `PAYMENT_AGENT`=keccak256("PAYMENT_AGENT"), `PAYMENT_REVIEWER`=keccak256("PAYMENT_REVIEWER"). Chaves em `POC/.env` (gitignored) — **nunca** imprimir.

Seletores registrados: `pay(...)=0xb572890c`, `approvePayee(address,bytes32,address[])=0x280cc312`, `setLimits=0xa08d5654`, `approve=0x095ea7b3`. Handlers nativos: `executeWithTimeLock 0xe85b3c5e`, `requestAndApproveExecution 0xde0df793`, aprovação meta `0x532abced`, cancelamento meta `0x4420bbdc`.

## 6. Armadilhas já pagas nas POCs

1. **Dois RPCs:** leitura/simulação Tenderly (`SEPOLIA_RPC_URL`); **envio** `SEND_RPC_URL` (publicnode). Tenderly dá 429 em `eth_sendRawTransaction`.
2. **Gás alto:** mint ~77M, guard batch 18M, role batch 23M, `pay` ~2,5M; usar 60–100M de limite. 8M = out of gas.
3. **Grant duplo:** cada ação exige permissão no seletor da função **e** no handler nativo; `flowReadiness` só vê o primeiro (→ `NoPermission`).
4. **Falha interna minera como sucesso:** `waitForTransactionAndAssertInner`.
5. **Meta-aprovação ignora o time lock** → revisor é ponto crítico.
6. **Whitelist valida `(alvo, seletor)`, não valor** → tetos no Router.
7. **Papel não pode ter `SIGN_*` e `EXECUTE_META_*` no mesmo seletor** (`ConflictingMetaTxPermissions`).
8. **Deadline:** `createMetaTxParams` do contrato = **duração**; use `metaTxDeadlineFor`. Leituras de permissão exigem papel (`readAs`).
9. **Uniswap:** só fluxo **sem Permit2** (`x-permit2-disabled: true`), `swapper = recipient = Router`; API devolve proxy legado; allowlist com ambos; sem chave = 401.
10. **ENS:** initializer do `PermissionedResolver` é `initialize(grants, calls)`; setters recebem **nome DNS**; registrador aceita **MockUSDC**; subnomes por records resolvem sem registry; leitura via `UniversalResolver.resolve(dnsName, data)`.
11. **`@bloxchain/sdk` é ESM-only:** `backend` com `"type":"module"`; Hardhat isolado em `contracts/`.
12. **Teto diário (8 USDC):** E2E repetido no mesmo dia pode dar `ExceedsDailyCap` — é o controle funcionando.
13. **`createMetaTxParams`/escrita com `gas` explícito:** não simula; confira `receipt.status` e releia estado.
14. **LLM não validado nas POCs** (faltou chave): adapter com fallback obrigatório; teste real bloqueado sem `ANTHROPIC_API_KEY`.

## 7. Variáveis do `.env` (nomes)

`SEPOLIA_RPC_URL`, `SEND_RPC_URL`, `CHAIN_ID`, `EXPLORER_BASE_URL`, `OWNER_PK`, `AGENT_PK`, `BROADCASTER_PK`, `REVIEWER_PK`, `TREASURY_ADDRESS`, `PAYMENT_ROUTER_ADDRESS`, `ENS_PARENT_NAME`, `ENS_RESOLVER_ADDRESS`, `TREASURY_TOKEN`, `PREFERRED_TOKEN`, `LIMIT_PER_PAYMENT`, `LIMIT_DAILY`, `ALLOWANCE`, `UNISWAP_API_KEY`, `ANTHROPIC_API_KEY`, `LLM_MODEL`, `LLM_TIMEOUT_MS`, `LLM_MAX_CALLS_PER_RUN`, `PORT`, `SLIPPAGE_BPS`, `DB_PATH`, `CORS_ORIGIN`; front: `VITE_API_URL`. Lista completa e valores neutros: `docs/infra/ambiente-env.md`.

## 8. Mapa de documentos

| Assunto | Arquivo |
|---|---|
| Contexto, fluxo, objetivos | `docs/base/01-contexto-fluxo-objetivos.md` |
| Requisitos e validações (IDs) | `docs/base/02-requisitos-e-validacoes.md` |
| Arquitetura | `docs/base/03-arquitetura-alto-nivel.md` |
| Router: interface, invariantes, segurança, testes | `docs/contratos/01–03` |
| Backend: módulos, domínio, API/auditoria, testes | `docs/backend/01–04` |
| Frontend: telas, design system, assinatura, testes | `docs/frontend/01–04` |
| Bloxchain / ENS / Uniswap / LLM | `docs/integracoes/*.md` |
| `.env`, provisionamento, deploy | `docs/infra/*.md` |
| Submissão, vídeo, `FEEDBACK.md` | `docs/entrega/01-checklist-e-video.md` |
| Resultados das POCs | `PLANO-agente-pagador-de-contas.md` §16 e `POC/` |
