# Infra — 02 · Provisionamento on-chain

Script: `backend/scripts/provision.ts` (reusa os adapters). Comando: `npm run provision -- [--mode fresh|reuse] [--only <etapa>] [--dry-run]`. **Idempotente:** cada etapa lê o estado on-chain e só age se faltar algo (provado nas POCs com `getSupportedRoles`, `getFunctionWhitelistTargets`, `getActiveRolePermissions`).

## 1. Modos

| Modo | Quando usar | O que faz |
|---|---|---|
| `reuse` (padrão) | As POCs já deixaram a Sepolia pronta (tesouraria, Router, nome ENS) | Verifica tudo e completa o que faltar; **não** faz mint nem deploy |
| `fresh` | Contratos mudaram (endurecimentos) ou queremos tudo novo | Mint da tesouraria (índice novo), deploy do Router, lotes, ENS novo |

> Se o `PaymentRouter` mudar em F1, rode `provision --mode reuse --router <novo>`: ele reaproveita a tesouraria, **adiciona** o novo Router na whitelist dos seletores, re-aprova os recebedores e refaz limites/allowance. O Router antigo fica sem uso.

## 2. Etapas (em ordem; cada uma com verificação)

| # | Etapa | Ação (executor) | Verificação |
|---|---|---|---|
| 1 | Saldos | Conferir ETH dos 4 papéis | ≥ mínimos (senão para e informa) |
| 2 | Tesouraria | `BasicFactory.cloneBloxDeterministic` (dono; gás ~77M) — só `fresh` | `isClone`, `owner()`, `getBroadcasters()`, `getTimeLockPeriodSec() == 86400` |
| 3 | Router | `contracts/scripts/deploy.ts` — só se mudou | `treasury()` correto; `swapTargetAllowed` dos 4 alvos |
| 4 | Guard batch | `REGISTER_FUNCTION` ×4 + `ADD_TARGET_TO_WHITELIST` ×4 (dono assina, broadcaster executa) | `getFunctionSchema`, `getFunctionWhitelistTargets` |
| 5 | Role batch | Criar `PAYMENT_AGENT`, `PAYMENT_REVIEWER`; carteiras; grants nas funções | `hasRole`, `getActiveRolePermissions` |
| 6 | Grants de handler | Agente: `executeWithTimeLock`, `requestAndApproveExecution`; Revisor: aprovação/cancelamento meta | permissão por papel |
| 7 | Limites | `setLimits(TREASURY_TOKEN, per, daily)` por One signature do dono | `maxPerPayment`, `dailyCap` |
| 8 | Allowance | `approve(Router, ALLOWANCE)` do token pela tesouraria (dono assina) | `allowance` |
| 9 | Fundos | Transferir USDC do dono para a tesouraria até o alvo (padrão 10 USDC) | `balanceOf(tesouraria)` |
| 10 | ENS | Resolver próprio, registro do nome, `setResolver`, subnomes e preferências (script `seed:ens`) | `resolve` e `payment-preference` por nome |
| 11 | Recebedores | Aprovar os recebedores de exemplo (Delayed release + revisor) — só os "bons" | `payees(addr).approved` |
| 12 | Prontidão | `flowReadiness` para `pay` + handlers | `open === true` |

Cada etapa imprime `✔ já estava`, `✔ feito (tx …)` ou `✖ falhou (motivo)`. Falhou → o script para (não segue com estado parcial silencioso).

## 3. Parâmetros de gás

| Operação | Gás observado | Limite usado |
|---|---|---|
| Mint da tesouraria | 76,6M | 100M |
| Guard batch (8 ações) | 18,0M | 80M |
| Role batch (13 ações) | 23,4M | 80M |
| Pedido `executeWithTimeLock` | alto (≈ 20–40M) | 80M (interno 40M) |
| `pay` completo (Bloxchain+Router) | 2,5M (mesmo token) | 80M (interno 60M com swap) |
| Registro ENS | 0,68M | 80M |
| Resolver ENS | 0,79M | 80M |

## 4. Dados de exemplo (Q12)

| Item | Valor |
|---|---|
| Faturas seed | 6: (1) padaria 1 USDC→LINK, (2) gráfica 2 USDC→USDC, (3) recebedor novo, (4) golpista, (5) acima do teto (6 USDC), (6) duplicada |
| Recebedores aprovados | `padaria` (USDC, LINK), `grafica` (USDC) |
| Recebedor **não** aprovado | `golpista` |

## 5. Segurança do provisionamento

- Só o **dono** assina configuração; essa chave não fica no processo do backend em runtime (usar só o script).
- `--dry-run` imprime as ações que faria e os lotes codificados, sem enviar.
- Lotes de config são **permanentes** em parte (grants de schemas nativos podem ser irrevogáveis e 27/30 schemas são irrevogáveis): revisar o `--dry-run` antes de rodar em `fresh`.

## 6. Critérios de saída de F2

- [ ] `npm run provision` em `reuse` termina com tudo `já estava` ou `feito`
- [ ] Rodar duas vezes seguidas: segunda execução só mostra `já estava`
- [ ] `flowReadiness` aberto; handlers conferidos
- [ ] Tesouraria com ≥ 6 USDC e allowance ≥ 6 USDC
- [ ] `padaria.<pai>.eth` resolve endereço e preferência `[LINK]`
- [ ] Relatório salvo em `deployments/provision-<data>.json` (sem segredos)
