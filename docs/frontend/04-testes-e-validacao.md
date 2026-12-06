# Frontend — 04 · Testes e validação

Sem mocks de backend ou de carteira. O que é lógica pura recebe teste unitário; o que depende do navegador e da carteira recebe checklist manual guiado e, se sobrar tempo, Playwright contra o sistema real.

## 1. Níveis

| Nível | Ferramenta | O que cobre | Fase |
|---|---|---|---|
| Unitário | Vitest | `format.ts`, `errors.ts`, `explorer.ts`, mapeamento status → badge | F7 (N0) |
| Tipos | `tsc --noEmit` | Contratos entre `api.ts` e `types.ts` | F7 (N0) |
| Build | `vite build` | Bundle sem erros nem avisos de import | F7 (N0) |
| Integração com o backend real | Vitest em ambiente node chamando `api.ts` contra o backend **real** local | Formato das respostas igual aos tipos | F7 (N0) |
| Manual guiado | Checklist abaixo + capturas | Fluxo com MetaMask e visual | F7/F8 (N0) |
| Automatizado de navegador | Playwright (carteira com chave de teste injetada via `viem`, não MetaMask) | Fluxo feliz e recusa | N2 |

## 2. Testes unitários (TDD)

Escrever antes de implementar:

| Módulo | Casos |
|---|---|
| `format.ts` | USDC `1500000n → "1.50"`; LINK 18 casas com arredondamento para baixo; endereço `0x1234…abcd`; data relativa |
| `errors.ts` | Cada erro do Router → rótulo; erro desconhecido → rótulo genérico + nome técnico |
| `explorer.ts` | `tx(hash)` e `address(addr)` com a base `https://sepolia.etherscan.io` |
| `wallet.ts` (parte pura) | Normalização do typed data para o formato do viem; recusa de `chainId` diferente de 11155111 |

## 3. Teste de contrato de API (real)

`test/api-contract.test.ts` sobe contra o backend local já rodando (`VITE_API_URL`) e valida com `zod`/tipos que:
- `/config`, `/treasury`, `/invoices`, `/reviews`, `/audit` respondem no formato esperado;
- bigints vêm como string;
- erros têm `{error:{code,message}}`.
O teste **falha** se o backend não estiver de pé (nunca pula).

## 4. Checklist manual (executar em cada entrega de tela e no final)

Pré-requisitos: backend rodando, MetaMask com perfil "Revisor" (conta REVIEWER) na Sepolia.

1. Abrir `/` → saldos reais batem com o explorador.
2. Criar fatura para `padaria.<nome>.eth` de 1 USDC → aparece em `RECEIVED`.
3. `Pagar com agente` → linha do tempo acende: ENS → risco → cotação → pagamento → **Pago**; abrir o hash no explorador.
4. Criar fatura para recebedor **novo** → fica `AWAITING_REVIEW` → `/reviews` mostra o pedido.
5. Aprovar no MetaMask → status vira aprovado; fatura volta a `READY`/`PAID`.
6. Repetir com **Cancelar** → fatura `REJECTED`.
7. `/guardrails` → executar os 4 cenários recusados; cada um mostra `FAILED` e o erro correto.
8. `/audit` → todos os eventos com hash; exportar JSON.
9. Redimensionar para 390 px; navegar só com teclado.
10. `prefers-reduced-motion` ligado: sem shake/pulso.

Registrar o resultado (data, quem executou, capturas) em `docs/entrega/capturas/` e no commit de F7.

## 5. Validação de assinatura (garantia técnica)

O risco do fluxo do revisor é a assinatura do navegador não bater com o digest que o contrato espera. Mitigação em duas pontas:
- **Backend (integração, F6):** teste que gera o typed data, assina com `REVIEWER_PK` via `signTypedData` do viem (mesmo formato que o MetaMask produz) e submete — prova que o contrato aceita.
- **Front (manual, F7):** repetir com o MetaMask real. Se falhar só no navegador, comparar `domain`/`types` enviados com os do teste do backend.

## 6. Critérios de saída de F7

- [ ] `npm run test` (unitário + contrato de API) verde
- [ ] `npm run build` sem erros
- [ ] Checklist manual 1–10 executado e registrado
- [ ] Capturas arquivadas
- [ ] Registro da skill de front-end usada
