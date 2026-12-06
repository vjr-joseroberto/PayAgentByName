# 03 — Arquitetura de alto nível

Resumo curto. O detalhe de cada componente está na sua pasta: `docs/contratos`, `docs/backend`, `docs/frontend`, `docs/integracoes`, `docs/infra`.

## 1. Visão geral

```mermaid
flowchart LR
    subgraph Navegador
        FE[Frontend<br/>Vite + React + viem<br/>MetaMask do revisor]
    end
    subgraph Servidor local
        API[API Fastify]
        APP[app: agente, revisão, auditoria]
        DOM[domain: regras puras]
        AD[adapters: ens, uniswap, bloxchain, llm, store]
        DB[(SQLite)]
    end
    subgraph Sepolia
        BX[Conta Bloxchain<br/>papéis + guard]
        RT[PaymentRouter]
        ENS[ENSv2<br/>resolver + registros]
        UR[Uniswap<br/>proxy + Universal Router + pools]
        TK[USDC / LINK]
    end
    UAPI[Uniswap Trading API]
    LLM[Anthropic API]

    FE <-->|REST| API
    API --> APP --> DOM
    APP --> AD
    AD --> DB
    AD -->|leitura| ENS
    AD -->|cotação, calldata| UAPI
    AD -->|JSON de risco| LLM
    AD -->|meta-tx assinada| BX
    BX -->|msg.sender = tesouraria| RT
    RT -->|swap| UR
    RT -->|transfer| TK
    FE -->|assina EIP-712| FE
```

## 2. Camadas (poucas, de propósito)

```
domain  ←  adapters  ←  app  ←  api
(puro)     (I/O real)   (casos de uso)  (HTTP)
```
- **domain:** tipos, máquina de estados da fatura, escolha de token, veredito. **Sem import de rede.** Testável sem mocks porque é função pura.
- **adapters:** uma pasta/arquivo por tecnologia externa; cada um devolve tipos do domínio.
- **app:** orquestra os casos de uso (`processInvoice`, `requestPayeeReview`, `submitReviewSignature`).
- **api:** rotas finas que validam entrada e chamam `app`.

## 3. Componentes e papéis

| Componente | Tecnologia | Papel | Doc |
|---|---|---|---|
| **Contratos** | Solidity 0.8.28 (Cancun), Hardhat 2, OpenZeppelin 5 | `PaymentRouter`: impõe regras de pagamento e protege o swap | `docs/contratos` |
| **Conta governada** | Bloxchain `BasicAccount` (SDK 2.0.2) | Papéis, guard por seletor, One signature e Delayed release | `docs/integracoes/bloxchain.md` |
| **Backend** | Node 22, TypeScript ESM, Fastify, viem 2.58, `node:sqlite` | Agente, API, auditoria, broadcaster | `docs/backend` |
| **Frontend** | Vite, React 18, TypeScript, viem, Tailwind | Painel, faturas, revisão com MetaMask, "guard rails" | `docs/frontend` |
| **ENS** | `@ensdomains/ensjs` 5.4 + UniversalResolver | Nomes, subnomes, `payment-preference` | `docs/integracoes/ens.md` |
| **Uniswap** | Trading API v1 + proxy sem Permit2 | Cotação e calldata do swap | `docs/integracoes/uniswap.md` |
| **LLM** | Qualquer API compatível (Anthropic ou OpenAI-compatível; testado com DeepSeek) | Análise de risco consultiva em JSON | `docs/integracoes/llm-anthropic.md` |
| **Infra** | `.env`, scripts de provisionamento, deploy opcional | Carteiras, fundos, hospedagem | `docs/infra` |

## 4. Quem assina o quê

| Ação | Quem assina | Quem envia | Caminho Bloxchain |
|---|---|---|---|
| `pay` (rotina) | Agente | Broadcaster | One signature (`requestAndApproveExecution`) |
| Pedido de aprovação de recebedor | Agente (tx direta) | Agente | Delayed release (`executeWithTimeLock`) |
| Aprovar/cancelar recebedor | Revisor (EIP-712, navegador) | Broadcaster | Meta-aprovação / meta-cancelamento |
| `setLimits`, `approve` do token | Dono | Broadcaster | One signature (só scripts de setup) |
| Configuração de papéis/guard | Dono | Broadcaster | Lote de configuração (só provisionamento) |

## 5. Modelo de ameaça (resumo)

| Se for comprometido… | Dano máximo |
|---|---|
| Chave do agente | Pagar recebedores **já aprovados**, em tokens aceitos, até os tetos por pagamento e diário e pela allowance |
| Chave do broadcaster | Nada sozinho: só submete assinaturas válidas |
| Chave do revisor | Aprovar recebedor malicioso **sem esperar o time lock**; ainda limitado pelos tetos |
| API da Uniswap devolvendo calldata malicioso | Nada: o Router confere o saldo recebido e recusa |
| LLM enganado | Nada além de `APPROVE`; o Router decide |
| Backend inteiro | Igual à chave do agente; o dono pode revogar o recebedor e zerar a allowance |

## 6. Dados que persistem

- **On-chain:** papéis, whitelist, recebedores aprovados, limites, faturas pagas (`invoicePaid`).
- **SQLite (backend):** faturas, eventos de auditoria, pedidos de revisão. Reconstruível a partir de eventos do Router em caso de perda (N2).
- **ENS:** endereço e `payment-preference` por nome.

## 7. Endereços já existentes na Sepolia (das POCs)

| Item | Endereço |
|---|---|
| Tesouraria Bloxchain | `0x7489eF60259Cc124ed330D84462130D251DeAE46` |
| PaymentRouter | `0xdf7fb9aC9251796F84b1cB2f6Fb51A1494ECB8D5` |
| Nome ENS | `pagadorb3ioxm.eth` (resolver `0x1A8421366d947c3eF57D7d8784BDc2DA63734c94`) |
| Circle USDC | `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238` |
| LINK | `0x779877A7B0D9E8603169DdbD7836e478b4624789` |
| Proxy de swap sem Permit2 | `0x02E5be68D46DAc0B524905bfF209cf47EE6dB2a9` (legado, é o que a API devolve) |

O MVP pode **reutilizar** esses endereços (modo `reuse`) ou provisionar tudo de novo (modo `fresh`). Ver `docs/infra/provisionamento-onchain.md`.
