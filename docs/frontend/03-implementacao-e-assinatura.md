# Frontend — 03 · Implementação e assinatura com MetaMask

## 1. Stack

| Item | Escolha | Motivo |
|---|---|---|
| Build | Vite 5 + React 18 + TypeScript | Rápido de subir, sem SSR necessário |
| Roteamento | `react-router-dom` 6 | 6 telas |
| Dados | `@tanstack/react-query` 5 | Cache, poll de status, retry |
| Carteira | `viem` (`createWalletClient` com `custom(window.ethereum)`) | Mesmo SDK do backend; sem wagmi para manter simples |
| Estilo | Tailwind 3 + tokens CSS | Ver `02-design-system.md` |
| Ícones | `lucide-react` | Leve |

`@bloxchain/sdk` **não** roda no navegador neste MVP: o typed data é montado no backend (`buildMetaTxTypedData`) e o front só assina. Isso evita expor chaves e a complexidade ESM/Node no bundle.

## 2. Estrutura

```
frontend/
  package.json  vite.config.ts  tailwind.config.ts  index.html
  src/
    main.tsx  App.tsx  routes.tsx
    lib/
      api.ts            # cliente HTTP tipado (fetch) para o backend
      wallet.ts         # conectar, trocar para Sepolia, assinar typed data
      format.ts         # unidades, endereços, datas (puro, testado)
      errors.ts         # nome do contrato -> rótulo legível (puro, testado)
      explorer.ts       # links do Sepolia Etherscan
    components/ui/      # design system (02-design-system.md)
    features/
      dashboard/  invoices/  invoice-detail/  reviews/  guardrails/  audit/
    styles/tokens.css  index.css
    types.ts            # tipos espelhando as respostas da API
```

`VITE_API_URL` (padrão `http://localhost:3001`) é a única variável do front.

## 3. Cliente da API

- `api.ts` expõe funções (`listInvoices`, `createInvoice`, `processInvoice`, `getReviewTypedData`, `submitReview`…) que devolvem tipos de `types.ts`.
- Erros do backend (`{error:{code,message}}`) viram `ApiError` e são mostrados por `Toast`.
- Status de fatura/revisão: `useQuery` com `refetchInterval` de 2 s **apenas** enquanto o estado for transitório (`PAYING`, `AWAITING_REVIEW`); depois para.
- `amount` e demais bigints chegam como string; converter com `BigInt()` só na formatação.

## 4. Fluxo de assinatura do revisor

```mermaid
sequenceDiagram
    actor R as Revisor
    participant UI as Tela de revisão
    participant W as MetaMask
    participant API as Backend
    R->>UI: clica Aprovar
    UI->>API: GET /reviews/:txId/typed-data?action=approve
    API-->>UI: { domain, types, primaryType, message, expectedSigner }
    UI->>UI: confere conta ativa == expectedSigner (senão pede troca)
    UI->>W: eth_signTypedData_v4
    W-->>UI: assinatura (65 bytes)
    UI->>API: POST /reviews/:txId/submit { action, signature }
    API-->>UI: { txHash, innerStatus }
    UI-->>R: sucesso + link; recebedor passa a aprovado
```

Detalhes:
- Garantir `chainId` Sepolia (`wallet_switchEthereumChain`, com `wallet_addEthereumChain` como reserva).
- Usar `walletClient.signTypedData({ account, domain, types, primaryType, message })`. O `types` **não** inclui `EIP712Domain` (o viem adiciona).
- A assinatura é de **EOA** (o contrato não aceita ERC-1271). A conta do MetaMask precisa ser a do revisor: em demo, importe `REVIEWER_PK` no MetaMask de um perfil separado.
- `deadline` do typed data é **duração** na criação (backend) e vira timestamp no contrato; se expirar (15 min), a UI pede para recarregar o typed data.
- Mostrar ao revisor **o que está assinando** (endereço, nome, tokens) a partir de `/reviews`, não do typed data cru (que fica num "ver detalhes técnicos").

## 5. Telas → endpoints

| Tela | Endpoints |
|---|---|
| Painel | `/treasury`, `/invoices?limit=5`, `/config` |
| Faturas | `/invoices`, `POST /invoices`, `POST /invoices/:id/process`, `POST /demo/scenarios/:name` |
| Detalhe | `/invoices/:id` (inclui eventos), poll enquanto transitório |
| Revisão | `/reviews`, `/reviews/:txId/typed-data`, `POST /reviews/:txId/submit` |
| Guard rails | `POST /demo/scenarios/*`, depois `/invoices/:id` |
| Auditoria | `/audit` |

## 6. Padrões

- Componentes de função, hooks próprios (`useTreasury`, `useInvoices`, `useReviews`, `useWallet`).
- Nenhum estado global além do React Query e do hook de carteira.
- Formatação centralizada em `lib/format.ts` (única fonte de casas decimais por token).
- Sem `any`; tipos em `types.ts`.
- Textos da UI em inglês numa constante por feature (facilita revisar o vídeo).

## 7. Ordem de construção (F7)

1. Tokens, tipografia, layout base (cabeçalho, navegação, fundo).
2. `ui/` mínimo: Button, Card, StatusBadge, EnsName, Address, TxLink, Toast.
3. Painel e Faturas (dados reais).
4. Detalhe com `Timeline`.
5. Revisão + `wallet.ts` (assinatura real).
6. Guard rails.
7. Auditoria.
8. Polimento: movimento, vazio/erro/carregando, responsivo, capturas.
