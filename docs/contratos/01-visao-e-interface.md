# Contratos — 01 · Visão, interface e invariantes

Pasta de código: `contracts/` (projeto Hardhat próprio, **CommonJS**, separado do backend ESM). Ponto de partida: `POC/p7-payment-router/` (contrato validado em 5 fork tests e 11 unitários, e em transações reais).

## 1. Papel no sistema

`PaymentRouter` é o **único** contrato que a tesouraria (conta Bloxchain) chama para pagar. O Bloxchain decide **quem pode pedir** a chamada; o Router decide **o que pode ser pago**. Ele é a autoridade final: o backend e o LLM são só consultivos.

```mermaid
flowchart LR
    BX[Conta Bloxchain<br/>msg.sender = tesouraria] -->|pay / approvePayee / setLimits| RT[PaymentRouter]
    RT -->|transferFrom tesouraria| TK[Token]
    RT -->|call swapData| SW[Proxy de swap Uniswap]
    SW --> UR[Universal Router / pools]
    RT -->|transfer| P[Recebedor]
```

## 2. Estado

| Variável | Tipo | Significado |
|---|---|---|
| `treasury` | `address immutable` | Única conta autorizada a chamar |
| `payees` | `mapping(address => Payee{approved, ensNode})` | Recebedores aprovados e o nó ENS (auditoria) |
| `acceptsToken` | `mapping(payee => mapping(token => bool))` | Tokens que cada recebedor aceita |
| `maxPerPayment` / `dailyCap` | `mapping(tokenIn => uint256)` | Tetos por token de entrada |
| `spentOnDay` | `mapping(tokenIn => mapping(day => uint256))` | Gasto acumulado do dia UTC (`block.timestamp / 1 days`) |
| `invoicePaid` | `mapping(bytes32 => bool)` | Anti-duplicidade |
| `swapTargetAllowed` | `mapping(address => bool)` | Alvos de swap permitidos (definidos no construtor) |

## 3. Interface

```solidity
constructor(address treasury_, address[] memory swapTargets)

// governança (só tesouraria)
function approvePayee(address payee, bytes32 ensNode, address[] calldata tokens) external
function revokePayee(address payee) external
function setLimits(address token, uint256 maxPerPayment_, uint256 dailyCap_) external

// pagamento (só tesouraria)
function pay(
    bytes32 invoiceId, address payee,
    address tokenIn, uint256 amountIn,
    address tokenOut, uint256 minOut,
    address swapTarget, bytes calldata swapData
) external returns (uint256 amountOut)
```

### Eventos
`PayeeApproved(payee, ensNode, tokens)`, `PayeeRevoked(payee)`, `LimitsSet(token, maxPerPayment, dailyCap)`, `Paid(invoiceId, payee, tokenIn, amountIn, tokenOut, amountOut)`.

### Erros (usados pelo backend para mensagens legíveis)
`OnlyTreasury`, `PayeeNotApproved(payee)`, `TokenNotAccepted(payee, token)`, `InvoiceAlreadyPaid(invoiceId)`, `LimitNotSet(token)`, `ExceedsPerPaymentCap(amount, cap)`, `ExceedsDailyCap(spentAfter, cap)`, `SwapTargetNotAllowed(target)`, `SwapFailed(reason)`, `InsufficientOutput(received, minOut)`, `ZeroAddress`.

## 4. Fluxo de `pay`

1. `onlyTreasury` + `nonReentrant`.
2. Recebedor aprovado? Recebedor aceita `tokenOut`? Fatura inédita? (marca como paga **antes** de mover fundos).
3. Tetos: por pagamento e diário em `tokenIn` (revertem se o limite não foi configurado).
4. **Sem swap** (`tokenIn == tokenOut`): `safeTransferFrom(treasury → payee)`.
5. **Com swap:** alvo precisa estar na allowlist → puxa `amountIn` da tesouraria → mede saldo de `tokenOut` antes → `forceApprove(swapTarget, amountIn)` → `call(swapData)` → zera approval → mede **delta** de `tokenOut` → exige `delta ≥ minOut` → transfere `delta` ao recebedor → devolve sobra de `tokenIn` à tesouraria.

### Por que a guarda de saldo
O calldata vem da API da Uniswap e **não é confiável**. Se alguém trocar o destinatário do swap, o Router recebe `0`, `InsufficientOutput` reverte e o `tokenIn` não sai da tesouraria (a transação inteira reverte). Provado on-chain na POC P6.

## 5. Invariantes (viram testes)

| ID | Invariante |
|---|---|
| INV-1 | Só `treasury` executa qualquer função de escrita |
| INV-2 | Após todo `pay`, o Router tem saldo **zero** de `tokenIn` e `tokenOut` |
| INV-3 | Um `invoiceId` paga no máximo uma vez |
| INV-4 | O recebedor só recebe tokens que ele aceita |
| INV-5 | Gasto diário em um token nunca passa de `dailyCap` |
| INV-6 | O recebedor recebe exatamente o delta medido, nunca mais do que o Router recebeu |
| INV-7 | Nenhum approval residual do Router para o `swapTarget` após o `pay` |

## 6. Endurecimentos do MVP (além da POC)

Pequenos, testados e que justificam **redeploy** (a POC já está na Sepolia, mas os ajustes valem):

| Mudança | Motivo |
|---|---|
| `pay` com swap exige `minOut > 0` | Na POC `minOut = 0` desligaria a proteção de slippage |
| `approvePayee` rejeita `payee ∈ {0, treasury, address(this)}` | Evita pagar a si mesmo e confusões de contabilidade |
| `approvePayee` exige `tokens.length > 0` | Recebedor sem tokens é um estado inútil |
| `Paid` inclui `amountOut` medido | Auditoria direta do que chegou ao recebedor |
| `revokePayee(payee, tokens[])` também zera `acceptsToken` dos tokens informados | Evita token "fantasma" aceito após revogação. Atenção: `revokePayee` **não está registrado no guard** do Bloxchain; expô-lo por governança é item N1 (hoje a revogação seria feita redeployando ou registrando a função) |

> Se qualquer mudança for rejeitada por tempo, **reutilize o Router da POC** (`reuse` mode) e registre a limitação no README. Mudar o contrato obriga a rodar de novo o provisionamento (whitelist do novo endereço e re-aprovação dos recebedores).

## 7. Limitações conhecidas (declare no README)

- Tokens com taxa na transferência (fee-on-transfer) e rebasing **não são suportados**.
- ETH nativo não é suportado como `tokenOut` (usar WETH).
- Os tetos são em **unidades do `tokenIn`**; o dia é UTC.
- `swapTargetAllowed` é fixo no construtor (trocar alvo = redeploy).
- A allowance ERC-20 da tesouraria ao Router é o **teto global** de gasto.
