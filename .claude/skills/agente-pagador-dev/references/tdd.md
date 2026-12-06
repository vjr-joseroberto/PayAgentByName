# TDD sem mocks — metodologia e fluxo

## 1. Princípio

Testes provam comportamento **real**. O projeto não usa mocks: o que não é lógica pura roda contra Sepolia, ENS, Uniswap e Anthropic reais, com transações reais. Rigor é maior que velocidade: um teste que passa "pulando" algo é pior que um teste vermelho.

## 2. Ciclo Red → Green → Refactor

1. **Escolha o requisito** (`docs/base/02`, ID `RF-xx`/`RNF-xx`).
2. **Red:** escreva o teste com o ID no nome: `it('RF-22: regras só rebaixam o veredito', …)`. Rode. Leia a falha: deve ser **pelo motivo certo** (função inexistente/valor errado), não erro de import ou de config. Se passar de primeira, o teste não prova nada: reforce.
3. **Green:** o código **mínimo** que passa. Sem generalizar antes da hora.
4. **Pacote inteiro** verde (nada pode quebrar).
5. **Refactor:** nomes, duplicação, mantendo verde.
6. **Docs:** se a realidade divergiu do plano, atualize `docs/…`.
7. **Commit** (somente verde).

## 3. Pirâmide por camada

| Camada | Tipo | Rede? | O que testa | Onde |
|---|---|---|---|---|
| `domain/` | Unitário puro | Não | Regras, estado, `combine`, escolha de token, `minOut`, codec ENSIP-31 | `backend/test/unit` |
| `adapters/` | Integração real | Sim | Cada integração contra o serviço real | `backend/test/integration` |
| `app/` | E2E real | Sim | `processInvoice`, revisões, auditoria com transações | `backend/test/e2e` |
| `api/` | E2E real | Sim | Rotas via `fastify.inject` na app real | `backend/test/e2e` |
| Contratos | Unitário Hardhat + fork + invariantes | Fork (Sepolia real) | Router, ataques, tetos | `contracts/test` |
| Frontend | Unitário puro + contrato de API real + manual | Backend real | `format`, `errors`, `explorer`; formato das respostas; MetaMask | `frontend/test` |

**Unitários:** sem I/O, <10 s total, dados reais de exemplo (strings de preferência reais, valores reais). Sem `Date.now()` solto: receba o tempo por parâmetro.

## 4. Proibido

`vi.mock`, `jest.mock`, `sinon` em integrações, servidor HTTP falso, respostas gravadas/fixtures de API externa no lugar da chamada, contratos que imitam Uniswap/ENS/Bloxchain, "modo teste" que pula a rede, `it.skip`/`xit` para passar, `try/catch` que engole falha do teste, alterar o critério para ficar verde.
**Permitido:** funções puras de apoio, dados de exemplo literais (inputs), fork da Sepolia real (`FORK=1`) para testes de contrato, tokens de teste **só** para casos de ataque em Hardhat (ex.: `TestToken` para fee-on-transfer), SQLite real em arquivo temporário.

## 5. Fluxo para testes on-chain

1. **Simule antes de gastar:** `eth_call`/`simulateContract` pelo RPC de leitura (Tenderly) quando possível.
2. **Envie** pelo RPC de envio (`SEND_RPC_URL`); 60–100M de gás em lotes/mint, interno 40M.
3. **Espere o recibo** e **confira o status interno:** `waitForTransactionAndAssertInner`. Falha interna minera como sucesso.
4. **Releia o estado** (saldos, `payees`, `invoicePaid`, `spentOnDay`) e compare com o esperado; nunca confie só no recibo.
5. **Falhou?** Decodifique o erro (`ALL_ERROR_ABI` + erros do Router), reproduza com `eth_call` no bloco anterior, **depois** mude o código. Não repita às cegas: transação gasta fundos e o Router tem teto diário (8 USDC).
6. **Teste de recusa é teste de primeira classe:** a tx minera, o registro interno é `FAILED` e o erro esperado aparece (ex.: `PayeeNotApproved`, `ExceedsPerPaymentCap`, `InvoiceAlreadyPaid`, `InsufficientOutput`). Verifique que **nenhum fundo se moveu**.
7. **Escrita com `gas` explícito não simula:** confira `receipt.status` e releia o valor.

## 6. Isolamento e repetibilidade

- Dados únicos por execução (ex.: `invoiceId` novo, subnome novo) — `invoicePaid` é permanente.
- Orçamento de fundos e do teto diário no topo de cada arquivo E2E (`docs/backend/04`); reordene ou espaçe para não estourar `ExceedsDailyCap` (se estourar, é o controle funcionando: documente).
- Testes lentos (>60 s) são `e2e`, ficam fora de `test:unit`. Timeouts generosos (Sepolia): 120–300 s.
- Flakiness de rede: retry **no cliente** (viem 8×2 s), nunca retry de asserção.
- Estado da rede em `deployments/` e `.state.json`-like fora do git quando contiver algo local.

## 7. Propriedades que valem teste dedicado

- `combine(a,b)` nunca é mais permissivo que o mais restritivo (testar todas as combinações).
- `invoiceId` determinístico: mesma fatura → mesmo id; ids diferentes → ids diferentes.
- `minOut` monotônico em slippage e nunca > cotação.
- Decodificação de preferência: qualquer entrada malformada → `[]` (spec: MUST ignore); round-trip `encode(decode(x)) == x` para entradas válidas.
- Router: INV-1…7 (`docs/contratos/01`).

## 8. Checklist antes de commitar

```
[ ] build/typecheck/compile sem erro
[ ] test:unit verde          [ ] test:int / test:e2e da fase verdes (sem skip)
[ ] grep vi.mock|jest.mock vazio
[ ] cada requisito da tarefa tem teste com o ID
[ ] git status: sem .env, *.sqlite, chaves; git diff --cached revisado
[ ] mensagem: tipo(escopo): resumo + testes executados + IDs + coautoria
```
