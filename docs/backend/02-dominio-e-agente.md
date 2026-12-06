# Backend — 02 · Domínio e orquestração do agente

## 1. Modelo

```ts
type Invoice = {
  id: string;                 // gerado pelo app (ex.: inv-<ulid>)
  invoiceId: Hex;             // keccak256(id) — o que vai on-chain
  ensName: string;            // normalizado
  amount: bigint;             // unidades do token da tesouraria (USDC, 6 casas)
  description: string;
  dueDate?: string;
  status: InvoiceStatus;
  payee?: Address;            // resolvido pelo ENS
  tokenOut?: Address;         // escolhido
  verdict?: Verdict;          // APPROVE | REVIEW | BLOCK
  txHash?: Hex;
  failure?: { code: string; errorName?: string; args?: unknown };
  createdAt: string; updatedAt: string;
};
```

## 2. Máquina de estados

```mermaid
stateDiagram-v2
    [*] --> RECEIVED
    RECEIVED --> ANALYZED: ENS resolvido + análise
    ANALYZED --> BLOCKED: veredito BLOCK
    ANALYZED --> AWAITING_REVIEW: recebedor não aprovado
    ANALYZED --> READY: recebedor aprovado e veredito APPROVE
    AWAITING_REVIEW --> READY: revisor aprovou
    AWAITING_REVIEW --> REJECTED: revisor cancelou
    READY --> PAYING: agente assina e broadcaster envia
    PAYING --> PAID: registro interno COMPLETED
    PAYING --> ONCHAIN_REJECTED: registro interno FAILED
    PAYING --> ERROR: falha de infraestrutura (RPC, API)
    ERROR --> READY: nova tentativa manual
    BLOCKED --> [*]
    PAID --> [*]
    ONCHAIN_REJECTED --> [*]
    REJECTED --> [*]
```

Transições inválidas lançam erro (função `transition(from, event)` pura, testada em tabela).

## 3. Veredito (função pura)

```ts
type Verdict = 'APPROVE' | 'REVIEW' | 'BLOCK';
const rank = { APPROVE: 2, REVIEW: 1, BLOCK: 0 };
export const combine = (llm: Verdict | undefined, rules: Verdict): Verdict =>
  rank[llm ?? 'APPROVE'] <= rank[rules] ? (llm ?? 'APPROVE') : rules;   // sempre o mais restritivo
```

**Regras determinísticas** (`domain/verdict.ts`, entradas já resolvidas, sem I/O):

| Condição | Veredito |
|---|---|
| `amount <= 0` ou `amount > maxPerPayment` do token | BLOCK |
| nome sem endereço | BLOCK |
| `invoiceId` já pago (consulta feita fora, resultado passado como booleano) | BLOCK |
| recebedor não aprovado on-chain | REVIEW |
| nenhum token da preferência nem o da tesouraria é aceito | REVIEW |
| `dueDate` inválido | REVIEW |
| caso contrário | APPROVE |

**Propriedade testada:** para qualquer par `(llm, rules)`, `rank(combine) <= min(rank(llm), rank(rules))`.

## 4. Escolha de token (`tokenChoice.ts`)

Entrada: preferências decodificadas, função `accepts(token)`, token da tesouraria.
Saída: `Address | undefined`.
1. Filtrar preferências com `chainId == 11155111` e `token` definido (entradas nativas são ignoradas no MVP).
2. Primeira que o recebedor aceita (ordem da publicação = preferência).
3. Senão o token da tesouraria, se aceito.
4. Senão `undefined` → veredito REVIEW.

Registro malformado: o decoder lança; `ens.ts` captura e devolve `[]` (sem preferência) registrando `preference: malformed`.

## 5. Valores (`amounts.ts`)

- `minOut = quoted * (10_000n - slippageBps) / 10_000n`, `slippageBps` padrão 300.
- `minOut` deve ser > 0 (o contrato exige para swap).
- Conversão de exibição: USDC 6 casas, LINK 18; sempre `bigint` até a borda da UI.

## 6. Caso de uso `processInvoice(id)`

```
1. carregar fatura (RECEIVED)                          → audit: invoice.received
2. ens.resolve(ensName) → payee, preferências          → audit: ens.resolved
   sem endereço → BLOCKED(NO_ADDRESS)
3. router.read: payee aprovado? tokens aceitos? fatura já paga? tetos?
4. llm.analyze(...) (timeout 15 s; falha → undefined)  → audit: llm.analysis | llm.unavailable
5. verdict = combine(llm, rules(...))                  → audit: verdict
   BLOCK → BLOCKED
   recebedor não aprovado → requestPayeeReview() → AWAITING_REVIEW (fim; continua após aprovação)
6. tokenOut = chooseToken(...)
7. se tokenOut ≠ token da tesouraria: uniswap.quote+swap → minOut, swapTarget, swapData   → audit: uniswap.quote
8. bloxchain.pay(...) (One signature)                  → status PAYING, audit: pay.submitted(txHash)
9. waitForTransactionAndAssertInner:
     COMPLETED → PAID, audit: pay.completed
     FAILED(errorName) → ONCHAIN_REJECTED, audit: pay.rejected(errorName,args)
     falha de infra → ERROR, audit: pay.error
```
Idempotência: a etapa 8 só ocorre se o status for `READY`; o `invoiceId` on-chain é a segunda barreira.

### Retomada após revisão
`submitReviewSignature` (ver `docs/backend/03-api-e-auditoria.md`) leva o pedido a `executed`; o `app` então move as faturas daquele recebedor de `AWAITING_REVIEW` para `READY` e chama `processInvoice` outra vez a partir da etapa 3.

## 7. Revisão de recebedor (`app/reviews.ts`)

- `requestPayeeReview(payee, ensName, tokens)`: o **agente** envia `executeWithTimeLock` (alvo = Router, seletor `approvePayee`, gás interno 40M) e guarda `txId` (de `txIdFromReceipt`) em `reviews`.
- `buildReviewTypedData(txId, action)`: o backend cria `createMetaTxParams` (handler = meta-aprovação ou meta-cancelamento, ação `SIGN_META_APPROVE`/`SIGN_META_CANCEL`, `deadline` em **duração**, `signer` = revisor) e `generateUnsignedMetaTransactionForExisting`; devolve o typed data EIP-712 (`buildMetaTxTypedData`).
- `submitReviewSignature(txId, action, signature)`: valida que o signatário recuperado é o REVIEWER; o **broadcaster** submete `approveTimeLockExecutionWithMetaTx` ou `cancelTimeLockExecutionWithMetaTx` e confere o status interno.

## 8. LLM consultivo

Ver `docs/integracoes/llm-anthropic.md`. Em resumo: entrada pequena (nome, valor, descrição, histórico do recebedor), saída `{risk, reasons[], suggestedVerdict}` validada por zod. **Só** `suggestedVerdict` entra em `combine`, e nunca pode elevar.

## 9. Decisões de simplicidade

- Uma tabela por conceito; sem ORM.
- Sem filas externas: loop em memória (N1).
- Sem autenticação no MVP (rede local; documentar no README).
- Funções do `domain` recebem e devolvem dados simples, sem classes.
