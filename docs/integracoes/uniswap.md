# Integração — Uniswap (Trading API + execução pelo Router)

Referência testada: `POC/p5-uniswap-quote`, `POC/p6-uniswap-swap`, `POC/p8-agent-e2e/agent.ts`. Adapter alvo: `backend/src/adapters/uniswap.ts`.

Docs: `developers.uniswap.org` (índice LLM em `/llms.txt`; cada página em `.md` com `Accept: text/markdown`; OpenAPI em `https://trade-api.gateway.uniswap.org/v1/api.json`).

## 1. Escolha de desenho

O agente usa a **Trading API** só para **cotar e obter calldata**. Quem executa é o **`PaymentRouter`**, que chama o proxy da Uniswap e **mede o saldo recebido** (guarda de saldo). Assim a API não precisa ser confiável.

Por que o **fluxo sem Permit2** (`x-permit2-disabled: true`): quem faz o swap é um **contrato** (o Router), que não consegue assinar Permit2. No fluxo sem Permit2 o `/swap` devolve uma chamada ao **proxy** da Uniswap, que puxa os fundos por um `approve` ERC-20 comum — exatamente o que o Router faz (`forceApprove(swapTarget, amountIn)`).

## 2. Autenticação e limites

- Base: `https://trade-api.gateway.uniswap.org/v1`; cabeçalho `x-api-key` (chave do Developer Platform, **só no backend**).
- Sem chave: `401 {"errorCode":"Unauthorized"}` (provado).
- Cabeçalho opcional recomendado para integrações feitas por agentes: `X-Agent-Info` (ver `docs/trading/swapping-api/start-building/agent-attribution`).
- Guardar `requestId` das respostas na auditoria.

## 3. Sequência

```ts
// 1. cotação
POST /quote  (x-permit2-disabled: true)
{ tokenIn: USDC, tokenOut: LINK, tokenInChainId: 11155111, tokenOutChainId: 11155111,
  type: 'EXACT_INPUT', amount: '1000000',
  swapper: ROUTER, recipient: ROUTER, slippageTolerance: 3 }
// → { routing: 'CLASSIC', quote: { output: { amount }, gasUseEstimate, … }, permitData: null }

// 2. calldata
POST /swap   (x-permit2-disabled: true)   { quote: <quote do passo 1> }
// → { swap: { to: <proxy>, data: <calldata> } }
```
- `swapper` **e** `recipient` = endereço do **Router**. (Na POC, trocar `recipient` por um atacante gerou calldata válido que o Router recusou com `InsufficientOutput`.)
- Não chamar `/check_approval`: o Router faz o approve sozinho.
- `minOut = quote.output.amount × (1 − tolerância)`; passe para `pay` junto com `swap.to` e `swap.data`.
- `routing` diferente de `CLASSIC` → tratar como `swap indisponível` (veredito REVIEW). UniswapX não existe em testnet.

## 4. Fatos observados na Sepolia (2026-12-05)

| Item | Valor |
|---|---|
| Rota | `CLASSIC`, pools **v4** (USDC→WETH→LINK) |
| Alvo devolvido em `/swap` | proxy **legado** `0x02E5be68D46DAc0B524905bfF209cf47EE6dB2a9` (a doc atual cita `0x0000000085E1…Affad`) — **ambos** estão na allowlist do Router |
| 1 USDC → LINK | ≈ 0,0676 LINK; recebido = cotado |
| Gás do `/swap` informado | 388k (estimativa da API) |
| Pools V3 com liquidez | 28 pares; Circle USDC/WETH em 4 faixas de fee |

> Os preços de testnet variam; os testes comparam `recebido ≥ minOut` e `recebido ≈ cotado`.

## 5. O que o adapter devolve ao domínio

```ts
type SwapPlan = { target: Address; data: Hex; quotedOut: bigint; minOut: bigint; requestId: string; route: string };
quoteAndBuild(tokenIn, tokenOut, amountIn, router, slippageBps): Promise<SwapPlan>
```
Validações antes de devolver: `status 200`, `routing === 'CLASSIC'`, `swap.to` ∈ allowlist (consultar `router.swapTargetAllowed`), `minOut > 0`. Qualquer falha lança erro tipado (`UNISWAP_UNAVAILABLE`, `UNISWAP_NO_ROUTE`, `UNISWAP_TARGET_NOT_ALLOWED`).

## 6. Armadilhas

| # | Armadilha | Regra |
|---|---|---|
| 1 | Docs divergem sobre `recipient` vs `swapper` | Setar os dois = Router e **medir o saldo** no contrato |
| 2 | `/swap` com Permit2 exige assinatura do `swapper` | Não serve para contrato; usar `x-permit2-disabled` |
| 3 | O proxy devolvido pode ser o legado | Allowlist com os dois |
| 4 | A API valida o corpo antes da chave (400 antes de 401) | Para testar 401 use um corpo válido |
| 5 | Liquidez de testnet é pequena | Valores de até ~5 USDC; slippage 3% |
| 6 | Limite de requisições | Uma cotação por pagamento; sem polling |
| 7 | A chave é segredo | Nunca no front; `.env` do backend |

## 7. Testes de integração obrigatórios (F4)

| Teste | Esperado |
|---|---|
| Sem chave / chave inválida | `401` → erro `UNISWAP_UNAUTHORIZED` |
| Cotação USDC→LINK para o Router | `routing CLASSIC`, saída > 0, `swap.to` na allowlist |
| Par sem liquidez (token inexistente) | erro `UNISWAP_NO_ROUTE` |
| Calldata de ataque (`recipient = atacante`) | **o Router** recusa on-chain (teste E2E, não no adapter) |

## 8. Requisitos do prêmio Uniswap a lembrar
Uso real da API em fluxo funcional, código público, transações verificáveis em testnet e **feedback de desenvolvedor** (texto no repositório). Conferir a página oficial do prêmio antes da entrega: os requisitos exatos da trilha Uniswap Foundation não foram verificados nas POCs.
