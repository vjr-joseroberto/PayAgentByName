# Backend — 03 · API e trilha de auditoria

Base: `http://localhost:3001` (configurável). JSON em todas as respostas. Erros: `{ "error": { "code": "...", "message": "...", "details": {} } }` com status HTTP coerente (400 validação, 404, 409 estado inválido, 502 dependência externa).

## 1. Endpoints

### Sistema e tesouraria
| Método | Rota | Descrição |
|---|---|---|
| GET | `/health` | `{ ok, chainId, block }` |
| GET | `/config` | Endereços públicos (tesouraria, router, tokens, ENS), `explorerBaseUrl` |
| GET | `/treasury` | Saldos (ETH dos papéis, USDC/LINK da tesouraria), limites do Router, allowance, gasto do dia |
| GET | `/payees` | Recebedores aprovados conhecidos (do `store` + confirmação on-chain) |

### Faturas
| Método | Rota | Descrição |
|---|---|---|
| POST | `/invoices` | `{ ensName, amount, description, dueDate? }` → 201 com a fatura |
| GET | `/invoices` | Lista com filtro `?status=` |
| GET | `/invoices/:id` | Detalhe + linha do tempo (eventos de auditoria) |
| POST | `/invoices/:id/process` | Dispara o agente; responde 202 e o estado evolui (poll ou SSE) |
| GET | `/invoices/:id/stream` | **N1** SSE com os eventos |

### Revisão
| Método | Rota | Descrição |
|---|---|---|
| GET | `/reviews` | Pedidos pendentes: `{ txId, payee, ensName, tokens, requestedAt, releaseTime, status }` |
| GET | `/reviews/:txId/typed-data?action=approve\|cancel` | Typed data EIP-712 para o revisor assinar |
| POST | `/reviews/:txId/submit` | `{ action, signature }` → o broadcaster submete; devolve `txHash` e status interno |

### Auditoria e demo
| Método | Rota | Descrição |
|---|---|---|
| GET | `/audit?invoiceId=&limit=` | Eventos em ordem cronológica |
| POST | `/demo/scenarios/:name` | Cria faturas dos cenários: `happy-usdc`, `happy-link-swap`, `new-payee`, `scammer`, `over-cap`, `duplicate` |

## 2. Contrato dos corpos (zod)

```ts
CreateInvoice = { ensName: string (normalizável, .eth), amount: string (inteiro > 0 em unidades), description: string (≤ 280), dueDate?: ISO date }
SubmitReview  = { action: 'approve' | 'cancel', signature: Hex (65 bytes) }
```
`amount` trafega como **string** (bigint não serializa em JSON).

## 3. Tabelas (SQLite)

```sql
CREATE TABLE invoices (
  id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL UNIQUE, ens_name TEXT NOT NULL,
  amount TEXT NOT NULL, description TEXT, due_date TEXT, status TEXT NOT NULL,
  payee TEXT, token_out TEXT, verdict TEXT, tx_hash TEXT,
  failure_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_id TEXT, review_tx_id TEXT,
  at TEXT NOT NULL, kind TEXT NOT NULL, data_json TEXT NOT NULL, tx_hash TEXT
);
CREATE TABLE reviews (
  tx_id TEXT PRIMARY KEY, payee TEXT NOT NULL, ens_name TEXT NOT NULL,
  tokens_json TEXT NOT NULL, status TEXT NOT NULL,        -- PENDING | APPROVED | CANCELLED
  request_tx_hash TEXT, resolve_tx_hash TEXT, release_time TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX idx_audit_invoice ON audit_events(invoice_id, id);
```

## 4. Trilha de auditoria

Cada passo relevante grava **um** evento imutável (só `INSERT`):

| `kind` | Quando | `data` principal |
|---|---|---|
| `invoice.received` | Criação | ensName, amount |
| `ens.resolved` | Após resolver | payee, preferências, `preference: ok\|empty\|malformed` |
| `llm.analysis` / `llm.unavailable` | Análise | risk, reasons, modelo, latência |
| `verdict` | Combinação | llm, rules, final |
| `review.requested` | Pedido on-chain | txId, requestTxHash |
| `review.signed` | Assinatura recebida | action, signer |
| `review.executed` / `review.cancelled` | Resultado | txHash |
| `uniswap.quote` | Cotação | quoted, minOut, swapTarget, requestId |
| `pay.submitted` | One signature enviada | txHash |
| `pay.completed` | Registro interno COMPLETED | amountOut, gasUsed |
| `pay.rejected` | Registro interno FAILED | errorName, args |
| `pay.error` | Falha de infraestrutura | mensagem |

Regras:
- Evento com transação **sempre** leva `tx_hash` (a UI monta o link do explorador).
- Sem edição nem remoção. Correção = novo evento.
- Mensagens e `data` sem chaves privadas e sem o corpo completo do calldata (guardar só seu `keccak256` e o alvo).
- O Router também emite `Paid`; o evento on-chain é a segunda fonte da verdade (N2: reconciliar).

## 5. Status da API vs. estado on-chain

A API **não** considera sucesso o simples recibo. `PAID` exige registro interno `COMPLETED` **e** o evento `Paid` do Router no recibo. Caso contrário o estado é `ONCHAIN_REJECTED` com o `errorName` decodificado.

## 6. CORS e exposição

Dev: `@fastify/cors` liberando `http://localhost:5173`. Sem autenticação (MVP local). Em deploy (F10), restringir a origem ao domínio do front e documentar o risco.
