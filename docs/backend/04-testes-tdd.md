# Backend — 04 · Testes (TDD) e validação

## 1. Pirâmide (sem mocks)

| Camada | Pasta | Rede? | O que prova | Velocidade |
|---|---|---|---|---|
| **Unitário** | `test/unit` | Não | Regras puras do `domain` (veredito, token, minOut, preferência, estados) | < 10 s |
| **Integração** | `test/integration` | **Sim** (Sepolia, ENS, Uniswap, Anthropic reais) | Cada adapter funciona contra o serviço real | minutos |
| **E2E** | `test/e2e` | **Sim** | Os 5 cenários completos até o recibo | minutos |

> "Sem mocks" aqui é literal: não existe `vi.mock`, servidor falso, contrato de brinquedo nem resposta gravada. O que parece mock é função pura testada com dados reais de exemplo (ex.: bytes de `payment-preference` copiados dos vetores oficiais da spec).

## 2. Ordem TDD por módulo

| Fase | Módulo | 1º teste a escrever |
|---|---|---|
| F3 | `preference.ts` | Vetores oficiais ENSIP-31 (62 bytes) e erros de formato (copiar de `POC/p4-ens-payment-preference/codec.test.ts`) |
| F3 | `tokenChoice.ts` | Tabela de casos (preferência na Base ignorada, 1ª aceita, fallback, nenhuma) |
| F3 | `verdict.ts` | Tabela + propriedade `combine` nunca eleva |
| F3 | `invoice.ts` | Tabela de transições válidas e inválidas |
| F3 | `amounts.ts` | `minOut` com 3%, arredondamento para baixo, recusa `minOut == 0` |
| F4 | `ens.ts` | Resolver `padaria.<nome>.eth` real; nome inexistente → vazio; preferência malformada → `[]` |
| F4 | `uniswap.ts` | Cotação real USDC→LINK com `swapper = recipient = Router`; alvo na allowlist; chave inválida → 401 |
| F4 | `router.ts` | Ler `payees`, `acceptsToken`, `invoicePaid`, tetos, allowance; decodificar cada erro |
| F4 | `bloxchain.ts` | `pay` One signature real; pedido pendente real; meta-aprovação real **antes** do `releaseTime`; cancelamento real; agente sem grant é recusado |
| F4 | `llm.ts` | Chamada real devolve JSON válido; resposta inválida descartada; timeout cai no fallback |
| F4 | `store.ts` | CRUD em arquivo SQLite temporário real; auditoria só insere |
| F5 | `processInvoice` | E2E: cenários 1 e 2 |
| F6 | `reviews` | E2E: recebedor novo → revisor assina (chave do revisor via `walletClient`) → paga |
| F6 | API | `fastify.inject` real contra a app real (sem rede mockada) |

## 3. Convenções

- Nome do teste começa com o ID do requisito: `it('RF-22: regras só rebaixam o LLM', …)`.
- `vitest.config.ts`: `testTimeout` 300 000 ms nas integrações, `fileParallelism: false` (nonce do broadcaster), `pool: forks`.
- Unitários **não** importam `adapters/` nem `config.ts` (uma regra de lint/teste de import verifica isso).
- Todo teste on-chain termina com leitura de estado (saldo, `payees`, `invoicePaid`) e **status interno**.
- Testes que gastam fundos usam **ids únicos** (`Date.now().toString(36)`).

## 4. Orçamento de fundos (a Sepolia é finita)

| Recurso | Uso por execução completa de `test:e2e` | Limite configurado |
|---|---|---|
| USDC (Circle) da tesouraria | ~6 USDC | teto diário 8 USDC; allowance 10 USDC |
| ETH do agente/broadcaster/revisor/dono | < 0,0005 ETH | saldos atuais 0,002–0,04 ETH |
| Chamadas Anthropic | ~10 chamadas pequenas | definir `LLM_MAX_CALLS_PER_RUN` |

Consequência: **rodar `test:e2e` mais de uma vez por dia bate no teto diário** (comportamento correto do Router). Opções: aumentar o teto via `provision --limits` (script do dono) ou usar `ONLY=scenario` para rodar um cenário. Documente no README.

## 5. Flakiness (RPC e API)

- Retry nos clientes (8 × 2 s). Nunca retry de **transação** sem checar `invoicePaid`/estado.
- 429 do Tenderly em envio: já tratado pelo uso de `SEND_RPC_URL`.
- Pools de testnet mudam: cotações variam; os testes comparam `recebido ≥ minOut` e `recebido ≈ cotado` (tolerância), nunca valor absoluto.
- Se a Uniswap API ficar indisponível: o teste `integration/uniswap` falha explicitamente (não pula).

## 6. Critérios de saída por fase

| Fase | Obrigatório |
|---|---|
| F3 | `npm run test:unit` 100% verde, cobertura das tabelas acima; `tsc --noEmit` limpo |
| F4 | `npm run test:int` verde para cada adapter; nenhum teste pulado sem motivo registrado |
| F5 | E2E cenários 1, 2 e 4 (rejeição on-chain) verdes na Sepolia |
| F6 | E2E cenários 3 e 5 + testes da API verdes |

## 7. Verificações automáticas antes do commit

```
npm run build        # tsc --noEmit
npm run test:unit
npm run test:int -- <adapter alterado>
git diff --check
grep -R "vi.mock\|jest.mock" test/ && exit 1     # proíbe mocks
```
