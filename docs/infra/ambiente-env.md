# Infra — 01 · Ambiente, `.env` e carteiras

## 1. Pré-requisitos da máquina

| Item | Versão testada |
|---|---|
| Node | 22.23.3 (≥ 22.13 por causa do `node:sqlite`) |
| npm | 10.9 |
| Navegador | Chrome/Brave/Firefox com MetaMask |
| Git | qualquer recente |

Não há Foundry/`forge` instalado; os contratos usam Hardhat 2.

## 2. Arquivos de ambiente

- `.env` na **raiz** do repositório (gitignored). Todos os pacotes leem dali.
- `.env.example` versionado, com todas as chaves e valores neutros.
- O front usa só `VITE_API_URL` (em `frontend/.env`, também gitignored; `frontend/.env.example` versionado).

### Variáveis

```bash
# ── Rede ──────────────────────────────────────────────
SEPOLIA_RPC_URL=https://sepolia.gateway.tenderly.co        # leitura/simulação/estimativa
SEND_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com   # envio de transações
CHAIN_ID=11155111
EXPLORER_BASE_URL=https://sepolia.etherscan.io

# ── Carteiras (chaves SÓ de testnet) ──────────────────
OWNER_PK=0x...          # configura papéis, limites e allowance (só scripts)
AGENT_PK=0x...          # assina pagamentos (runtime do backend)
BROADCASTER_PK=0x...    # submete meta-transações (runtime do backend)
REVIEWER_PK=0x...       # usado em testes; na demo o revisor usa o MetaMask

# ── Endereços on-chain (preenchidos pelo provisionamento) ─
TREASURY_ADDRESS=0x7489eF60259Cc124ed330D84462130D251DeAE46
PAYMENT_ROUTER_ADDRESS=0xdf7fb9aC9251796F84b1cB2f6Fb51A1494ECB8D5
ENS_PARENT_NAME=pagadorb3ioxm.eth
ENS_RESOLVER_ADDRESS=0x1A8421366d947c3eF57D7d8784BDc2DA63734c94
TREASURY_TOKEN=0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238      # Circle USDC
PREFERRED_TOKEN=0x779877A7B0D9E8603169DdbD7836e478b4624789     # LINK

# ── Limites do Router (unidades do token) ─────────────
LIMIT_PER_PAYMENT=5000000     # 5 USDC
LIMIT_DAILY=8000000           # 8 USDC
ALLOWANCE=10000000            # 10 USDC

# ── APIs externas ─────────────────────────────────────
UNISWAP_API_KEY=
LLM_PROVIDER=openai            # anthropic | openai (formato da API)
LLM_BASE_URL=https://api.deepseek.com
LLM_API_KEY=                   # ANTHROPIC_API_KEY continua valendo como alias
LLM_JSON_MODE=true
LLM_EXTRA_BODY={"thinking":{"type":"disabled"}}
LLM_MODEL=claude-sonnet-5-5
LLM_TIMEOUT_MS=15000
LLM_MAX_CALLS_PER_RUN=20

# ── App ───────────────────────────────────────────────
PORT=3001
SLIPPAGE_BPS=300
DB_PATH=./data/app.sqlite
CORS_ORIGIN=http://localhost:5173
```

`config.ts` valida o conjunto e **falha cedo** listando o que falta. `UNISWAP_API_KEY` é obrigatória; `LLM_API_KEY` é opcional (modo "rules-only").

## 3. Carteiras do MVP (endereços públicos das POCs)

| Papel | Endereço | Fundos mínimos |
|---|---|---|
| Dono | `0xD3F086F7446caE4d881C9b853e39ef31084757cF` | ETH ≥ 0,01; USDC para financiar a tesouraria |
| Agente | `0x47Ac90F6bEeA4726E30D891241E6D31fB090183d` | ETH ≥ 0,002 |
| Broadcaster | `0x8396fc70f67A48B9e25c9a8D196Fc8936afec300` | ETH ≥ 0,004 |
| Revisor | `0xC48179dA580e113f44CE3DB2DFA7fC8cb62c1165` | ETH ≥ 0,002 |
| Tesouraria (Bloxchain) | `0x7489eF60259Cc124ed330D84462130D251DeAE46` | USDC (e allowance ao Router) |

As chaves **existem** em `POC/.env` (gitignored). Em F0, copiar os valores para o `.env` da raiz. Gás é irrisório (~0,0004 gwei na Sepolia), mas os limites de gás são altos (60–80M), então mantenha saldo para pelo menos algumas dezenas de transações.

## 4. Onde conseguir fundos (testnet)

| Recurso | Fonte | Observação |
|---|---|---|
| ETH Sepolia | Faucets (Google Cloud Web3, Chainlink, Alchemy/Infura/QuickNode, PoW faucet) | Mude de faucet se uma negar; peça só ao dono e redistribua por script |
| Circle USDC | `faucet.circle.com` (Ethereum Sepolia) | ~10 USDC por pedido |
| MockUSDC do ENS | `mint` livre pelo próprio contrato | Para pagar o registro do nome |
| LINK | Não precisa: é só token de **saída** do swap | A tesouraria nunca o mantém |

## 5. Chaves de API

| Serviço | Onde | Quando |
|---|---|---|
| Uniswap | `developers.uniswap.org/dashboard` | F4 (adapter) |
| LLM (qualquer provedor compatível) | Anthropic, DeepSeek, OpenAI… | F4 (adapter LLM) |

## 6. Segredos — regras

- `.env`, `frontend/.env`, `POC/.env`, `*.sqlite`, `deployments/*.local.json` no `.gitignore`.
- Nunca imprimir chaves em log ou relatório; no `preflight`, mostrar só os **endereços** derivados.
- Chaves de **testnet apenas**. O MetaMask do revisor deve ser um perfil separado.
- O backend não expõe nenhum endpoint que devolva chave privada.

## 7. `npm run preflight` (F0)

Confere e imprime uma tabela:
1. Node ≥ 22.13.
2. `.env` completo (variáveis obrigatórias).
3. RPC de leitura responde `chainId 11155111`; RPC de envio responde.
4. Endereço derivado de cada `*_PK` e saldo de ETH (aviso abaixo do mínimo).
5. Código existe em `TREASURY_ADDRESS` e `PAYMENT_ROUTER_ADDRESS`; `router.treasury() == TREASURY_ADDRESS`.
6. Saldo de USDC da tesouraria e allowance ao Router.
7. `UNISWAP_API_KEY`: um `POST /quote` real devolve 200.
8. `LLM_API_KEY`: ausente → "rules-only"; presente → chamada mínima real.
Código de saída ≠ 0 se algo **obrigatório** falhar.
