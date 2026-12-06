# Integração — Bloxchain (conta governada)

Código de referência **testado em transações reais**: `POC/p1-bloxchain-mint`, `POC/p2-bloxchain-governance` (`lib.ts`, `p2a-setup`, `p2a2-handlers`, `p2b-flows`, `p2c-pay`). Adapter alvo: `backend/src/adapters/bloxchain.ts`.

Pacotes: `@bloxchain/sdk` 2.0.2 (**ESM-only**), `@bloxchain/contracts` 2.0 (`official-deployed-addresses.json`). Documentação oficial: repositório `PracticalParticle/Bloxchain-Protocol`, pasta `docs/` (guard-controller, runtime-rbac, integrator-checklist, five-things-the-revert-will-teach-you).

## 1. Modelo mental

A tesouraria é um `BasicAccount` (clone mintado pela `BasicFactory`). Ela guarda **papéis** (RBAC) e um **guard** que valida `(alvo, seletor)`. Toda ação passa por uma máquina de estados com 9 ações (`TxAction`):

| `TxAction` | Valor | Quem usa no MVP |
|---|---|---|
| `EXECUTE_TIME_DELAY_REQUEST` | 0 | **Agente**: pede aprovação de recebedor |
| `EXECUTE_TIME_DELAY_APPROVE` | 1 | ninguém (o time lock direto não é usado) |
| `EXECUTE_TIME_DELAY_CANCEL` | 2 | ninguém |
| `SIGN_META_REQUEST_AND_APPROVE` | 3 | **Agente** (`pay`), **Dono** (`setLimits`, `approve`) |
| `SIGN_META_APPROVE` | 4 | **Revisor** |
| `SIGN_META_CANCEL` | 5 | **Revisor** |
| `EXECUTE_META_REQUEST_AND_APPROVE` | 6 | **Broadcaster** |
| `EXECUTE_META_APPROVE` | 7 | **Broadcaster** |
| `EXECUTE_META_CANCEL` | 8 | **Broadcaster** |

Regra estrutural: um mesmo papel **não pode** ter, no mesmo seletor, uma ação `SIGN_*` e uma `EXECUTE_META_*` (`ConflictingMetaTxPermissions`). Por isso o par assinatura/envio são papéis distintos.

## 2. Papéis e grants do MVP

Papéis nativos: `OWNER_ROLE`, `BROADCASTER_ROLE`, `RECOVERY_ROLE` (protegidos: **não** aceitam `ADD_WALLET`/`REVOKE_WALLET` por lote). Papéis de runtime criados no setup: `PAYMENT_AGENT` e `PAYMENT_REVIEWER` (`roleHash = keccak256(toBytes(nome))`).

### Funções registradas (`REGISTER_FUNCTION`) e whitelist

| Seletor (assinatura) | Nome da operação | Alvo whitelisted | Ações suportadas |
|---|---|---|---|
| `pay(bytes32,address,address,uint256,address,uint256,address,bytes)` | `ROUTER_PAY` | Router | 3, 6 |
| `approvePayee(address,bytes32,address[])` | `ROUTER_APPROVE_PAYEE` | Router | 0, 1, 2, 4, 5, 7, 8 |
| `setLimits(address,uint256,uint256)` | `ROUTER_SET_LIMITS` | Router | 3, 6 |
| `approve(address,uint256)` | `TOKEN_APPROVE` | Circle USDC | 3, 6 |

`operationType = keccak256(toBytes(nomeDaOperação))`.

### Grants (`ADD_FUNCTION_TO_ROLE`)

| Papel | `pay` | `approvePayee` | `setLimits` | `approve` |
|---|---|---|---|---|
| `PAYMENT_AGENT` | 3 | 0 | — | — |
| `PAYMENT_REVIEWER` | — | 4, 5 | — | — |
| `BROADCASTER_ROLE` | 6 | 7, 8 | 6 | 6 |
| `OWNER_ROLE` | — | — | 3 | 3 |

### Grants nos **handlers nativos** (descoberta importante)
Cada ação também exige permissão no seletor do handler. O `flowReadiness` **não** enxerga isso. Sem eles: `NoPermission(<carteira>)`.

| Papel | Handler (seletor) | Ação |
|---|---|---|
| `PAYMENT_AGENT` | `executeWithTimeLock` (`0xe85b3c5e`) | 0 |
| `PAYMENT_AGENT` | `requestAndApproveExecution` (`0xde0df793`) | 3 |
| `PAYMENT_REVIEWER` | aprovação meta (`0x532abced`) | 4 |
| `PAYMENT_REVIEWER` | cancelamento meta (`0x4420bbdc`) | 5 |

`handlerForSelectors` deve vir de `resolveHandlerForSelectors(guardController, seletor)` (para handlers nativos é o próprio seletor).
Dono e broadcaster já trazem os grants de handler por padrão.

## 3. Os três fluxos

### 3.1 One signature (pagamento)
```ts
const g = new GuardController(publicClient, walletFor(AGENT), treasury, chain);
const params = await g.createMetaTxParams(treasury, GSEL.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
  TxAction.SIGN_META_REQUEST_AND_APPROVE, await metaTxDeadlineFor(publicClient, 900n), 0n, agent);
const unsigned = await g.generateUnsignedMetaTransactionForNew(agent, router, 0n, INNER_GAS,
  keccak256(toBytes('ROUTER_PAY')), SEL.pay, argsWithoutSelector, params);
const signed = await new MetaTransactionSigner(publicClient, walletFor(AGENT), treasury, chain)
  .signMetaTransactionWithWallet(unsigned);                       // digest EIP-712, nunca EIP-191
const b = new GuardController(publicClient, walletFor(BROADCASTER), treasury, chain);
const res = await b.requestAndApproveExecution(signed, { from: broadcaster, gas: OUTER_GAS });
await b.waitForTransactionAndAssertInner(res, { abi: ROUTER_ERRORS });
```
`argsWithoutSelector = '0x' + calldata.slice(10)`.

### 3.2 Delayed release (pedido de aprovação de recebedor)
```ts
const res = await gAgent.executeWithTimeLock(router, 0n, SEL.approvePayee, args, INNER_GAS,
  keccak256(toBytes('ROUTER_APPROVE_PAYEE')), { from: agent, gas: OUTER_GAS });
const txId = txIdFromReceipt(await gAgent.waitForTransactionAndAssertInner(res), { address: treasury });
// getTransaction(txId).status === 1 (PENDING); releaseTime = agora + timeLockPeriod (1 dia)
```

### 3.3 Aprovação/cancelamento por assinatura do revisor
```ts
const params = await gReviewer.createMetaTxParams(treasury, GSEL.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR,
  TxAction.SIGN_META_APPROVE, await metaTxDeadlineFor(publicClient, 900n), 0n, reviewer);
const unsigned = await gReviewer.generateUnsignedMetaTransactionForExisting(txId, params);
// navegador: signTypedData(buildMetaTxTypedData(unsigned, treasury))
await gBroadcaster.approveTimeLockExecutionWithMetaTx(signed, { from: broadcaster, gas: OUTER_GAS });
```
Cancelamento: `CANCEL_TIMELOCK_EXECUTION_META_SELECTOR` + `SIGN_META_CANCEL` + `cancelTimeLockExecutionWithMetaTx`.

**Comprovado on-chain:** a meta-aprovação executa **86.400 s antes** do `releaseTime`.

## 4. Provisionamento (lotes de configuração)

1. **Guard batch** (`GuardConfigActionType`): `REGISTER_FUNCTION` ×4 e `ADD_TARGET_TO_WHITELIST` ×4. Encoders: `encodeRegisterFunction`, `encodeAddTargetToWhitelist`; lote: `guardConfigBatchExecutionParams(publicClient, GuardControllerDefinitions, ações)`.
2. **Role batch** (`RoleConfigActionType`): `CREATE_ROLE` (antes de qualquer outra ação do mesmo papel), `ADD_WALLET`, `ADD_FUNCTION_TO_ROLE`. Encoders: `encodeCreateRole`, `encodeAddWallet`, `encodeAddFunctionToRole`; lote: `roleConfigBatchExecutionParams`.
3. Dono assina o lote (`SIGN_META_REQUEST_AND_APPROVE` no handler `GUARD_CONFIG_BATCH_META_SELECTOR` / `ROLE_CONFIG_BATCH_META_SELECTOR`); broadcaster executa.
4. Verificar com `getFunctionSchema`, `getFunctionWhitelistTargets`, `getActiveRolePermissions`, `hasRole` e `flowReadiness`.

Endereços das bibliotecas de definição vêm de `getOfficialAddress(resolveOfficialNetwork(official, 11155111), 'GuardControllerDefinitions' | 'RuntimeRBACDefinitions')`.

## 5. Armadilhas (todas encontradas nas POCs)

| # | Armadilha | Regra |
|---|---|---|
| 1 | Falha interna **minera como sucesso** (`TxStatus.FAILED`) | Sempre `waitForTransactionAndAssertInner`; mapear para `ONCHAIN_REJECTED` |
| 2 | Gás: 8M deu out-of-gas no lote de config | Lotes 60–80M; mint ~77M; `gasLimit` interno 40M |
| 3 | `createMetaTxParams` e leituras de permissão exigem um papel como remetente | Construir a classe com carteira que tenha papel, ou usar `readAs` |
| 4 | Deadline: `createMetaTxParams` do contrato usa **duração**; `MetaTransactionBuilder` usa **timestamp absoluto** | Use sempre `metaTxDeadlineFor(publicClient, ttl)` com a API da conta |
| 5 | Signatário precisa ser EOA | Nada de contas inteligentes para agente/revisor |
| 6 | Aprovação meta ignora o time lock | Revisor é ponto crítico; documentar |
| 7 | Whitelist valida só `(alvo, seletor)` | Tetos ficam no Router |
| 8 | Grant ausente no handler → `NoPermission` | Ver seção 2 |
| 9 | Remover grant = REMOVE+ADD no mesmo lote; grants de schemas nativos podem ser irrevogáveis | Planejar papéis antes |
| 10 | `getFunctionSchema` reverte para seletor não registrado | Tratar como "não registrado" |
| 11 | RPC público falha em `estimateGas` pesado | Leitura/simulação via Tenderly; envio via `SEND_RPC_URL` |
| 12 | Simulação do mint reverte depois que o clone já existe | Testar `isClone` antes |

## 6. Testes de integração obrigatórios (F4)

| Teste | Esperado |
|---|---|
| Papéis e whitelists conferem após `provision` | leituras on-chain iguais ao desejado |
| `pay` One signature (mesmo token) | saldo do recebedor +X; Router zero; registro interno `COMPLETED` |
| `pay` por agente **sem grant** (ex.: `setLimits`) | recusado antes de gastar |
| `executeWithTimeLock` pelo agente | `PENDING`, nada executado |
| Agente tenta aprovar o próprio pedido | reverte (`NoPermission`) |
| Meta-aprovação do revisor antes do `releaseTime` | executa; `payees(addr).approved == true` |
| Meta-cancelamento | `CANCELLED`; recebedor segue não aprovado |
| `pay` para golpista | tx minera, registro `FAILED`, `PayeeNotApproved` decodificado |

## 7. Conteúdo para o `FEEDBACK.md` (requisito da trilha)

Anotar durante o desenvolvimento: documentação de gás desatualizada (16M vs 77M), grant duplo por handler que o `flowReadiness` não cobre, falha interna minerando como sucesso, `hasActionPermission` ausente no SDK 2.0.2, `createMetaTxParams` role-gated, README apontando para `docs/` fora do pacote npm.
