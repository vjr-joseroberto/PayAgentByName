# Agente Pagador de Contas — documentação base, arquitetura e plano de MVP

> Hackathon **ETHGlobal Agentic Markets** (online, 3–10/12/2026). Prazo provável de submissão: **6/12 às 14h (Brasília)** (= 7/12 00:00 em Bangkok), a confirmar no formulário.
> Trilhas-alvo: **Bloxchain (Particle CS)** + **ENS** + **Uniswap Foundation**. Rede única: **Ethereum Sepolia (11155111)**.
> Este documento é um **desenho, não código testado**. **[NV]** marca o que não foi verificado nas fontes. Leituras de documentação feitas em 5/12/2026; confira endereços e assinaturas nas páginas oficiais antes de usar.

---

## 1. Ideia

Um **agente de IA paga faturas** a recebedores identificados por **nome ENS**, **no token que cada um prefere** (declarado no ENS), trocando pela **Uniswap** quando o token da tesouraria for diferente.

A tesouraria é uma **conta governada do Bloxchain**: o agente nunca guarda fundos, não tem chave com poder total e só executa o que a conta e o contrato permitem. Recebedor novo ou ação sensível **fica em espera para revisão humana**.

**Diferencial:** o agente decide (pagar, segurar para revisão ou recusar, com justificativa), e a decisão é sempre limitada por regras na cadeia. O LLM aconselha e o contrato manda.

### Princípios de design
1. **O contrato é a autoridade; o LLM é consultivo.** As regras determinísticas podem rebaixar uma decisão do LLM (pagar → segurar), nunca elevá-la.
2. **Poucas camadas:** `domain` (regras puras) ← `adapters` (E/S externa) ← `app` (casos de uso e servidor). Sem frameworks de injeção, sem abstrações além de pequenas interfaces (portas).
3. **Uma rede, um deploy, um token de teste por papel.**
4. **Tudo que for mock ou não verificado é declarado** no README e na nota de segurança.

---

## 2. Trilhas, prêmios e o que cada uma exige

| Trilha | Prêmio | O que pede (fonte) | Como o projeto cumpre |
|---|---|---|---|
| **Bloxchain** (Particle CS) | US$ 1.750 (1º 1.000, 2º 500, 3º 250) | `@bloxchain/contracts` e `@bloxchain/sdk` atuais e **endereços oficiais**; ao menos uma conta governada em rede suportada; repositório público (setup, arquitetura, links de explorer/tx); **vídeo de 2 a 4 min com ação aceita e ação rejeitada na cadeia**; `FEEDBACK.md` na raiz; formulário preenchido e citado no texto da submissão (página oficial, colada pelo usuário) | Tesouraria = conta Bloxchain com papéis (dono, revisor, agente). Revisão antes de liquidar para recebedor novo. Rejeições na cadeia. |
| **ENS** | US$ 5.000 (1º 2.000, 2º 1.500, 3º 1.000, 4º 500) | Nomes de **agentes** registrados na Sepolia ou Mainnet que resolvam (Mainnet dá pontos extras); ENS deve melhorar a identidade ou descoberta do agente de forma óbvia; demo funcional **sem valores fixos**; **link de demo ao vivo** (vídeo sozinho não qualifica) (página oficial, colada) | Recebedores e preferências lidos ao vivo; agente com nome e records próprios; painel público. |
| **Uniswap Foundation** | US$ 5.000 **[NV: página oficial não lida; valores de notas de terceiros]** | Uso real da API da Uniswap (swap, rota, pagamento), repositório público, `FEEDBACK.md`, formulário de feedback, README apontando onde está a integração **[NV]** | Cotação e swap quando o token preferido do recebedor difere do da tesouraria. |
| Finalistas (top 10) | por pessoa, varia com o tamanho do time | — | Demo clara e painel público. |

**Regras gerais (fontes de terceiros, [NV]):** até 3 prêmios por submissão; depósito de 0,0025 ETH devolvido se submeter no prazo; vídeo de 2 a 4 min em inglês, sem acelerar; repositório público.

---

## 3. Documentação base das tecnologias

### 3.1 Bloxchain (contas governadas)
**Contratos oficiais na Sepolia** (catálogo `createx-v1.1.0`, não misturar com o `createx-v1` arquivado): `BasicFactory` `0xd0b7fb73518a6f02a06213c909ecb9f410c48da8`, `BasicAccount` (template) `0xcd82b509a099b69e612ebc8c20bbe9f900b17402`, `EngineBlox` `0x3500b5a7b73d691b32cec7bb7346dc16e78808a3`. Conferir em `official-deployed-addresses.json` do repositório.

**Redes oficiais:** Ethereum, Base, Optimism, Arbitrum One, Polygon, BNB, Avalanche, Arc, Robinhood, Monad (mainnets) e Sepolia, Base Sepolia, Optimism Sepolia, Arbitrum Sepolia, Arc Testnet, Robinhood Testnet. **Hedera e Tachi não estão na lista.**

**Módulos:** `EngineBlox` (máquina de estados, auditada), `SecureOwnable` (dono, pedido/aprovação/cancelamento, espera), `RuntimeRBAC` (papéis em tempo de execução), `GuardController` (lista de alvos e funções, execução guardada), `BasicAccount` (conta pronta, criada pela fábrica por `cloneBlox`).

**Três caminhos de execução** (doc `sdk-core-patterns`):

| Caminho | Espera aplicada? | Como |
|---|---|---|
| **Delayed release** | **Sim** | `GuardController.executeWithTimeLock(...)`; depois de `releaseTime`, `approveTimeLockExecution(txId)`. Aprovar antes reverte. |
| **Signed approval** | Não | O pedido está na cadeia; o aprovador assina fora da cadeia (`createSignedMetaTransactionForExisting`) e um broadcaster envia. |
| **One signature** | Não | O solicitante assina (`createUnsignedMetaTransactionForNew`) e o broadcaster chama `requestAndApproveExecution`. |

**Permissões:** por **passo** (9 `TxAction`: `EXECUTE_TIME_DELAY_REQUEST/APPROVE/CANCEL`, `SIGN_META_REQUEST_AND_APPROVE/APPROVE/CANCEL`, `EXECUTE_META_REQUEST_AND_APPROVE/APPROVE/CANCEL`) mais um **gate** por seletor. Um agente "só pede" recebe apenas `EXECUTE_TIME_DELAY_REQUEST`. A doc alerta para deixar *One signature* vazio, salvo para uma automação realmente confiável.

**Limites documentados:**
- **Sem restrição de argumentos** (destinatário, valor) e **sem teto de gasto**. A lista barra o contrato alvo e a função, não o que vai no calldata. Há "pagamentos anexados" (`executeWithPayment`, com lista de destinatário e token) **[NV: sem concessão padrão ao dono; semântica a validar]**.
- **Espera mínima de 1 dia** (teto de 90) na conta oficial. `TestAccount` e `CopyBlox` aceitam 1 s, mas **não são oficiais nem auditados** (e a trilha exige os endereços oficiais). A página `team-treasury` cita 1 hora, em conflito com o piso de 1 dia.
- **Gates são permanentes** e 27 de 30 esquemas são concessões irrevogáveis. Erro de configuração não tem volta.
- Deploy da conta gasta ~16,1 M de gás (teto da rede: 16.777.216) e **só funciona por chamada direta de uma EOA** à fábrica.
- Signatários de meta-transação precisam ser **EOAs** (sem ERC-1271). Assina-se o digest EIP-712 bruto, não `personal_sign`. Nonce sequencial por signatário; não há revogação global.
- Leitura de estado: `getPendingTransactions()`, `getTransaction(txId)` (inclui `releaseTime`). Estados: `PENDING`, `COMPLETED`, `FAILED`, `CANCELLED` etc. O único evento documentado é `ComponentEvent`. **Para a fila de revisão, use polling.**
- Beta. `BasicAccount` e `BasicFactory` ficam **fora do escopo da auditoria** (Nethermind NM_0828, só `contracts/core`).
- Pacotes: `npm install @bloxchain/sdk @bloxchain/contracts viem` (Node 18.20+; fixar versões, major 2).
- **Não documentado [NV]:** a aprovação assinada executar antes de `releaseTime`; o nome da função de cancelamento on-chain; processo do `FEEDBACK.md`; gás por rede.

### 3.2 ENS (ENSv2 na Sepolia)
**Endereços Sepolia (página `deployments`):** `UniversalResolverV2` `0x24e1d8e068620b647ca097f961a61055f4f42d72`, `ETHRegistrar` `0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3`, `PermissionedResolverImpl` `0x115eb53f0c60696633855f90b138178fb40b2b2c`, `VerifiableFactory` `0xda70306c98e97ece36f997a21368e53298572991`, `UserRegistryImpl` `0x0822d199699f0a9d378617817a1439663234a126`. O proxy `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe` aparece em duas tabelas (ambiguidade).

**Registro de nomes:** commit-reveal (espera de 60 s ou mais); taxa paga em **stablecoin ERC-20**, com `approve` antes. **Os endereços dos tokens aceitos divergem entre páginas da doc** (`readiness`: Circle USDC `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`, test USDC `0x16f9…aa8e`, test DAI `0x2780…9664`; `deployments`: `MockUSDC` `0x240b…14aa`, `MockDAI` `0xf6fa…2572b`). Confirmar qual o `ETHRegistrar` aceita. CLI de apoio (experimental, fora do npm): `ens-cli`.

**Bibliotecas:** viem ≥ 2.35.0; ENSjs ≥ 4.2.3 (leitura) e ≥ 5.2.5 (escrita v2).

**Convenções de records (todas em draft):**
- **ENSIP-24:** "data records" (`data(bytes32 node, string key) → bytes`). A escrita no Permissioned Resolver é `setData(bytes nameDnsEncoded, string key, bytes value)`, com o papel `ROLE_SET_DATA`. A leitura passa por `resolve(name, data)`; **o `getEnsText` do viem não cobre data records**.
- **ENSIP-31:** chave `payment-preference` (data record), com entradas ERC-7930 concatenadas. Entrada de token = (versão 2 B, namespace 2 B, tamanho da referência de chain 1 B, chain, tamanho do endereço 1 B, endereço). Exemplo, USDC na Ethereum: `0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb48`. A primeira entrada de um ativo é a preferida; registro malformado é ignorado por inteiro. **Não há biblioteca auxiliar**, a decodificação é manual.
- **ENSIP-25/26** (identidade de agente): `agent-registration[<registry>][<agentId>]`, `agent-context`, `agent-endpoint[mcp|a2a|web]`.

**Subnomes:** Opção A, só records (o resolver do pai serve `agente.<pai>.eth` por curinga, sem tokens). Opção B, `UserRegistry` com tokens de propriedade. **Papéis de edição por chave valem para todos os nomes do mesmo resolver**; para dar a um agente permissão sobre um só nome, ele precisa de um resolver próprio.

**Leitura de ENS dentro de um contrato Solidity:** não verificada [NV]. O projeto **não depende disso**.

### 3.3 Uniswap (Developer Platform / Trading API)
- **Base:** `https://trade-api.gateway.uniswap.org/v1`, cabeçalho `x-api-key` (chave gratuita para desenvolvimento no painel `developers.uniswap.org/dashboard`; limites por chave sem números publicados).
- **Fluxo:** `GET /check_approval` (aprovação Permit2) → `POST /quote` (corpo com `tokenIn`, `tokenOut`, `tokenInChainId`, `tokenOutChainId`, `amount`, `type: EXACT_INPUT`, `swapper`) → `POST /swap` (calldata) → o integrador assina e envia. O token nativo é o endereço zero.
- O calldata devolvido é para o **Universal Router** (versão padrão 2.1.2, escolhida pelo cabeçalho `x-universal-router-version`). O destinatário está **dentro do calldata**.
- **Testnets via API:** Sepolia (router 2.1.2 `0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3`), Base Sepolia (`0x8702463e73f74d0b6765aBceb314Ef07aCb92650`), Unichain Sepolia (`0xDf38F24fE153761634Be942F9d859f3DBA857E95`). **UniswapX não existe em testnet**; só pools clássicos (V2/V3/V4).
- **Lacunas [NV]:** endereços de tokens e liquidez nas testnets; endereço do Permit2; schemas de `/swap` e `/check_approval`; conflito `recipient` vs `swapper` na doc; como um **contrato** (e não uma EOA) usa o Permit2 (a doc só cita ERC-1271 para o `/order`).
- A página `developers.uniswap.org/hackathon-feedback` é uma **pesquisa pós-evento**, não regras. Os requisitos do prêmio vêm da página do prêmio no ETHGlobal (não lida).

---

## 4. Fluxo do usuário (MVP)

**Personas:** *Ana* (dona da tesouraria, também revisora na demo), *recebedores* (`padaria`, `grafica`, `oficina`, cada um com um nome ENS), *agente pagador*.

### 4.1 Configuração (uma vez; script mais uma tela)
1. Ana conecta a carteira e cria a tesouraria (mint de uma conta Bloxchain pela fábrica oficial).
2. A configuração aplica: lista de alvos (o `PaymentRouter` e os tokens), papéis (dono, revisor, agente) e a `allowance` do token ao `PaymentRouter` (isso é o **teto global de gasto**).
3. Ana cadastra recebedores iniciais (`padaria.<pai>.eth`, `grafica.<pai>.eth`) e financia a tesouraria com tokens de teste.

### 4.2 Fatura de rotina (recebedor conhecido)
1. Chega uma fatura (nome ENS do recebedor, valor, memo, id).
2. O agente resolve o nome ao vivo e lê a `payment-preference`.
3. Se o token preferido é o da tesouraria, paga direto. Se é outro, pede cotação à Uniswap e faz o swap.
4. O agente registra a decisão e o recibo no feed.

### 4.3 Recebedor novo (revisão antes de liquidar)
1. Chega fatura de `oficina.<pai>.eth`, que não está aprovado.
2. O agente **não paga**. Pede a aprovação do recebedor pelo caminho em espera e explica o motivo.
3. O pedido aparece na **fila de revisão** (`PENDING`, com `releaseTime`).
4. Ana (revisora) aprova (assinatura) ou cancela. Depois de aprovado, o agente paga.

### 4.4 Rejeições exibidas no vídeo
| Tentativa | Quem barra | Erro esperado |
|---|---|---|
| Pagar a recebedor não aprovado | `PaymentRouter` | revert próprio |
| `transfer` direto no token | Bloxchain (alvo/função fora da lista) | `TargetNotWhitelisted` |
| `approve` para outro endereço | Bloxchain (sem permissão) | `NoPermission` |
| Pagar acima do teto, ou fatura duplicada | `PaymentRouter` | revert próprio |

### 4.5 Telas
1. **Setup** (criar conta, papéis, allowance, recebedores). 2. **Faturas** (lista e formulário de nova fatura). 3. **Agente** (feed ao vivo: resolução ENS, cotação, decisão com justificativa, link de tx). 4. **Revisão** (fila com aprovar e cancelar). 5. **Recibos** (histórico com explorer).

---

## 5. Arquitetura

```mermaid
flowchart TB
  subgraph FRONT["FRONT-END — React + Vite + viem (hospedado, link público)"]
    F1["Setup"]
    F2["Faturas"]
    F3["Feed do agente (SSE)"]
    F4["Fila de revisão (assina aprovar/cancelar)"]
  end

  subgraph BACK["BACK-END — Node.js / TypeScript (hospedado)"]
    B1["API HTTP + SSE"]
    B2["Casos de uso: processInvoice, reviewQueue"]
    B3["Domínio: política e decisão (puro)"]
    B4["Adapters: ens, uniswap, bloxchain, llm, chain"]
  end

  subgraph CHAIN["ETHEREUM SEPOLIA"]
    C1["Conta Bloxchain (tesouraria)"]
    C2["PaymentRouter (nosso)"]
    C3["Tokens de teste"]
    C4["ENS: registry, resolver, records"]
    C5["Uniswap: Universal Router, Permit2"]
  end

  subgraph EXT["EXTERNOS"]
    X1["Uniswap Trading API"]
    X2["LLM (Claude API)"]
    X3["RPC Sepolia"]
  end

  F1 & F2 & F3 & F4 --> B1
  B1 --> B2 --> B3
  B2 --> B4
  B4 --> X1 & X2 & X3
  B4 -->|"resolve nomes e preferências"| C4
  B4 -->|"pedido / assinatura / execução"| C1
  C1 -->|"chamada guardada"| C2
  C2 -->|"transferência ou swap"| C3
  C2 --> C5
  F4 -->|"assina meta-tx do revisor"| B1
```

### 5.1 Fluxo de pagamento (rotina)
```mermaid
sequenceDiagram
  participant U as Ana (painel)
  participant A as Agente (backend)
  participant E as ENS
  participant UN as Uniswap API
  participant T as Conta Bloxchain
  participant R as PaymentRouter
  U->>A: nova fatura
  A->>E: resolve nome + payment-preference
  A->>UN: cotação (se token diferente)
  A->>A: domínio decide (regras) + LLM aconselha
  A->>T: pedido assinado pelo agente (One signature) via broadcaster
  T->>R: pay(...)
  R-->>T: confere recebedor, teto, duplicidade; transfere ou troca
  A-->>U: feed com tx e recibo
```

### 5.2 Fluxo de revisão (recebedor novo)
```mermaid
sequenceDiagram
  participant A as Agente
  participant T as Conta Bloxchain
  participant U as Ana (revisora)
  A->>T: executeWithTimeLock(approvePayee) → PENDING (releaseTime)
  U->>T: lê getPendingTransactions
  alt aprova
    U->>T: aprovação assinada (meta-tx) [NV: executa antes do releaseTime]
    T->>T: executa approvePayee
    A->>T: pagamento de rotina
  else cancela
    U->>T: cancelamento assinado
  end
```

---

## 6. Componentes e responsabilidades

### 6.1 Contratos (Foundry)
**`PaymentRouter`** (único contrato nosso; a tesouraria é a conta Bloxchain):

| Função | Quem chama | O que faz |
|---|---|---|
| `approvePayee(payee, ensNode, tokens[])` | só a tesouraria (`msg.sender == treasury`) | registra recebedor e tokens aceitos |
| `revokePayee(payee)` | só a tesouraria | remove |
| `pay(invoiceId, payee, tokenIn, amountIn, tokenOut, minOut, swapData)` | só a tesouraria | reverte se: recebedor não aprovado, `tokenOut` não aceito, `amountIn` acima do teto por pagamento ou por dia, `invoiceId` repetido |

- **Mesmo token:** `transferFrom(tesouraria → recebedor)`.
- **Token diferente:** puxa `tokenIn`, executa o swap (calldata do Universal Router), **confere que o saldo de `tokenOut` do contrato subiu ao menos `minOut`**, envia ao recebedor e devolve a sobra. Isso protege contra calldata que desvie o resultado. **[NV: fluxo do Permit2 para um contrato chamador.]**
- Tetos por token, em unidades do `tokenIn` (`maxPerPayment`, `dailyCap`).
- `reentrancy guard`, `SafeERC20`, eventos `PayeeApproved`, `Paid`.

**Tokens de teste:** `TestUSDC` (6 decimais) e um segundo token (por exemplo `TestDAI`, 18 decimais) com `mint` aberto. Se houver pool na Sepolia, usar tokens que a Uniswap já indexe **[NV]**.

### 6.2 Back-end (Node/TS) — três camadas
```
agent/
  src/
    domain/               # puro, sem E/S, testável
      invoice.ts          # tipos Invoice, Payee, Decision
      policy.ts           # regras: recebedor novo, duplicada, valor atípico, preferência mudou
      decision.ts         # combina regras + parecer do LLM (regras só rebaixam)
    adapters/             # uma pequena interface (porta) + uma implementação cada
      ens.ts              # resolveAddress, readPaymentPreference (decode ERC-7930)
      uniswap.ts          # quote, buildSwap
      bloxchain.ts        # criar conta, pedir, assinar, aprovar, cancelar, listar pendentes
      llm.ts              # parecer estruturado {action, reason}
      chain.ts            # leitura/escrita viem, recibos
    app/
      processInvoice.ts   # caso de uso principal
      reviewQueue.ts      # lista e resolve pedidos em espera
      server.ts           # HTTP + SSE do feed
      config.ts
  test/                   # unitários do domínio; integração com fork/mocks
```
- **Domínio puro:** `decide(invoice, payee, history, llmOpinion) → Decision`. Sem rede, 100% testável.
- **LLM:** devolve JSON `{action: PAY | HOLD | REJECT, reason}`; o domínio **nunca** promove `HOLD/REJECT` a `PAY`.
- **Chaves:** agente, broadcaster e revisor-demo em variáveis de ambiente (testnet).

### 6.3 Front-end (React + Vite + viem)
Cinco telas (seção 4.5). Estado simples (hooks), sem biblioteca de estado. Feed por SSE; fila de revisão por polling do back-end. A assinatura do revisor é feita no navegador (EOA).

### 6.4 Estrutura do repositório
```
/contracts   PaymentRouter.sol, mocks, testes Foundry, script de deploy
/agent       backend (seção 6.2)
/web         frontend
/scripts     setup: mint da conta, configuração de guard e papéis, registro ENS
FEEDBACK.md  (raiz; seções Bloxchain e Uniswap)
README.md    arquitetura, setup, o que é mock, nota de segurança, links de tx
```

---

## 7. Uso de cada tecnologia (resumo)

| Tecnologia | Para que serve no projeto | Não faz |
|---|---|---|
| **Bloxchain** | Governança da tesouraria: papéis, lista de alvos, espera e revisão | Limite de valor, restrição de destinatário |
| **PaymentRouter** (nosso) | Recebedor aprovado, token aceito, tetos, anti-duplicidade, guarda do swap | Identidade |
| **ENS** | Resolver recebedores ao vivo, ler preferência de pagamento, dar nome e records ao agente | Ser lido pelo contrato |
| **Uniswap** | Cotação e rota do swap, execução em pool da Sepolia | Garantir o destinatário (por isso a checagem de saldo) |
| **LLM** | Parecer sobre anomalias (duplicada, valor fora do padrão, preferência alterada) | Autorizar o que as regras recusam |
| **viem** | Chamadas on-chain e leitura de ENS | — |

---

## 8. Tabela de decisões técnicas

| # | Decisão | Opções | Recomendação | Depende de | Status |
|---|---|---|---|---|---|
| D1 | Rede | Sepolia / Base Sepolia | **Sepolia** (ENSv2, Bloxchain e Uniswap suportam) | — | Fechada |
| D2 | Como impor recebedor e teto | Só Bloxchain / `PaymentRouter` / pagamentos anexados | **`PaymentRouter`**; avaliar pagamentos anexados no mesmo token | P2 | Aberta |
| D3 | Caminho de pagamentos de rotina | *One signature* (imediato) / *Delayed* (1 dia) | ***One signature*** só para o seletor `pay` | P2 | Aberta |
| D4 | Caminho de ações sensíveis (recebedor novo) | *Delayed release* + aprovação assinada | **Delayed** com revisor | P2 | Aberta |
| D5 | Quem assina a revisão | Dono / papel de revisor | Papel de **revisor** separado do agente | P2 | Aberta |
| D6 | Leitura de `payment-preference` | Data record (ENSIP-24) / text record próprio | **Data record**; reserva: text record | P4 | Aberta |
| D7 | Subnomes dos recebedores e do agente | Só records (Opção A) / `UserRegistry` (B) | **Opção A** | P3 | Aberta |
| D8 | Escopo de edição do agente no ENS | Sem EAC / EAC com resolver próprio | **Sem EAC no MVP**; EAC como extra | — | Fechada |
| D9 | Execução do swap | Calldata da API com guarda de saldo / API só cota e o contrato monta o swap | **Calldata da API + guarda de saldo**; reserva: cotação via API + execução direta no router | P5, P6 | Aberta |
| D10 | Token do swap | Circle USDC/outros com pool / tokens de teste próprios | O que tiver **pool indexado na API** | P5 | Aberta |
| D11 | LLM | Claude API / outro | **Claude** (`claude-sonnet-5-5`), saída JSON estruturada | — | Fechada |
| D12 | Hospedagem do demo | Front estático + back em serviço PaaS | Front (Vercel/Netlify) + back (Railway/Render/Fly) | — | Aberta |
| D13 | Teste do contrato | Foundry | **Foundry** (fork Sepolia para o swap) | — | Fechada |
| D14 | Chaves | Env vars em testnet | Env vars, **documentar na nota de segurança** | — | Fechada |
| D15 | Mainnet para o ENS (pontos extras) | Registrar um nome na Mainnet / só Sepolia | **Só Sepolia** no MVP | — | Fechada |

---

## 9. POCs de validação (portão, em ordem)

| # | POC | Como validar | Passa se | Plano B | Tempo (estimativa) |
|---|---|---|---|---|---|
| **P1** | **Mint da conta Bloxchain** na Sepolia | `cloneBlox` direto de uma EOA, gás 16.777.216, owner/broadcaster/recovery, `timeLockPeriodSec = 86400` | Conta criada e legível | Sem plano B: bloqueia a trilha. Pedir ajuda no suporte. | 1–2 h |
| **P2** | **Governança: papéis, alvos e caminhos** | Configurar guard (alvo `PaymentRouter` com `pay` e `approvePayee`) e papéis; agente com *One signature* só em `pay` e `EXECUTE_TIME_DELAY_REQUEST` em `approvePayee`; chamada aceita, chamada fora da lista rejeitada, e **aprovação assinada executando antes de `releaseTime`**; testar também pagamentos anexados | Aceito, rejeitado, e o revisor libera sem esperar 1 dia | Se a aprovação não pular a espera: demonstrar `PENDING` + cancelamento. Se o gate não separar por seletor: usar duas contas ou só o caminho em espera | 3–4 h |
| **P3** | **ENS: registrar e resolver** | Registrar o nome pai (descobrir o token certo da taxa), criar `padaria/grafica/oficina/pagador` por records, resolver com viem | `getEnsAddress` retorna o endereço esperado | Subnomes por `UserRegistry` | 1–2 h |
| **P4** | **ENS: `payment-preference`** | Escrever via `setData` e ler via `resolve(name, data(node,key))`; decodificar ERC-7930 | Valor lido bate com o escrito | Text record próprio com o mesmo formato | 2–3 h |
| **P5** | **Uniswap: cotação real na Sepolia** | Chave da API; `POST /quote` entre dois tokens; `check_approval` | Cotação válida com rota | Base Sepolia ou Unichain Sepolia. Se nada rotear: cortar a Uniswap | 1–2 h |
| **P6** | **Uniswap: swap por contrato** | `PaymentRouter` recebe calldata, Permit2 on-chain, executa e confere o saldo (fork) | Swap com `minOut` respeitado, e calldata malicioso revertido | Execução direta no router com cotação da API | 3–5 h |
| **P7** | **Teste do `PaymentRouter` (Foundry)** | Recebedor não aprovado, teto, duplicidade, reentrada, sobra devolvida | Todos os casos passam | — | 2–3 h |
| **P8** | **Agente ponta a ponta (sem swap)** | Fatura → ENS → decisão → pedido assinado → pagamento on-chain | Recibo na Sepolia | — | 3–4 h |
| **P9** | **Hospedagem pública** | Deploy do front e do back; SSE funcionando fora da máquina local | URL pública abre e mostra o feed | Túnel (ngrok) como último recurso | 1–2 h |

**Ordem:** P1 → P2 → P3 em paralelo com P5 → P4 → P7 → P8 → P6 (só se P5 passar) → P9.

---

## 10. Escopo do MVP

### Dentro (núcleo, em camadas)
1. **N0:** conta Bloxchain governada, `PaymentRouter` (mesmo token), agente com regras mais parecer do LLM, ENS ao vivo (nome → endereço), painel público, README, `FEEDBACK.md`, vídeo.
2. **N1:** leitura de `payment-preference` e mapeamento de token preferido.
3. **N2:** swap pela Uniswap (só se P5 e P6 passarem).

### Fora (extras, se sobrar tempo)
Papéis EAC no ENS para o agente editar só seu record, mainnet do ENS, múltiplos revisores, ENSIP-25/26 completos, recibos exportáveis, UniswapX (não existe em testnet).

### Corte em cascata (se o tempo apertar)
1. Cortar N2 (swap) → trilha Uniswap sai; ficam **Bloxchain e ENS**.
2. Cortar N1 → preferência passa a ser um text record simples.
3. Cortar recebedor novo em espera → ficar só com as rejeições (perde parte do apelo do Bloxchain).

---

## 11. Plano por fases

O tempo real restante não foi informado; as horas são **estimativas relativas**. Perfil completo ≈ 18–22 h, perfil reduzido (sem swap) ≈ 12–14 h.

| Fase | Entrega | POCs | Horas |
|---|---|---|---|
| 0 — Portão | Contas e chaves, ETH de Sepolia, chave da API Uniswap, mint da conta, nomes ENS | P1, P3, P5 | 3–4 |
| 1 — Governança | Papéis e caminhos Bloxchain, `PaymentRouter` e testes | P2, P7 | 5–6 |
| 2 — Agente | Domínio, adapters ENS/Bloxchain/chain/LLM, caso de uso, feed | P4, P8 | 4–5 |
| 3 — Swap (opcional) | Adapter Uniswap, guarda de saldo, testes em fork | P6 | 3–5 |
| 4 — Painel e hospedagem | Cinco telas, deploy público | P9 | 3–4 |
| 5 — Entrega | README, nota de segurança, `FEEDBACK.md`, formulários, vídeo, submissão com **folga de 1 hora** | — | 2–3 |

**Teste por camada:** unitários no domínio e no `PaymentRouter`; um script e2e na Sepolia que executa os três fluxos da seção 4 e imprime os links de tx.

---

## 12. Checklist de submissão

- [ ] Repositório público com instruções de setup, arquitetura e **links de explorer/tx** (conta, `PaymentRouter`, pagamentos, rejeições).
- [ ] **Vídeo de 2 a 4 min em inglês**, sem acelerar, com **uma ação aceita e uma rejeitada na cadeia**.
- [ ] **Link de demo ao vivo** funcionando (ENS) e resolução ENS real, sem valores fixos.
- [ ] `FEEDBACK.md` na **raiz** (Bloxchain; seção Uniswap se a trilha exigir) e **formulário do Bloxchain** (`forms.gle/DKkTisEkeEeh7nay7`) preenchido, com a menção na submissão. Formulário da Uniswap conforme a página do prêmio **[NV]**.
- [ ] README: onde cada tecnologia é usada, **o que é mock** (tokens de teste, chaves em env, tesouraria de demo), onde fica a integração Uniswap.
- [ ] Nota de segurança: custódia de chaves, controles de gasto (`allowance`, tetos, revisão), serviços confiáveis (RPC, API Uniswap, LLM), limitações (espera mínima de 1 dia, beta, drafts de ENS).
- [ ] Depósito de 0,0025 ETH, submissão **antes das 14h de Brasília de 6/12**.

---

## 13. Riscos e limites a declarar

| Risco | Impacto | Mitigação |
|---|---|---|
| Aprovação assinada não pula a espera de 1 dia **[NV]** | Perde o ponto alto do "review-before-settle" na demo | Demonstrar `PENDING` e cancelamento; explicar a espera |
| Gates permanentes no Bloxchain | Erro de configuração irreversível | Ensaiar em contas descartáveis; script de setup versionado |
| Liquidez e tokens da Uniswap em testnet **[NV]** | Trilha Uniswap inviável | P5 logo no início; corte em cascata |
| Permit2 com contrato chamador **[NV]** | Swap por contrato pode não funcionar | P6; reserva de execução direta |
| ENSIP-24/31 em draft | Leitura/escrita diferente do esperado | Text record próprio com o mesmo formato |
| Endereços de tokens do ENS divergentes na doc | Registro de nome falha | Testar com os dois conjuntos no P3 |
| Deploy da conta de ~16 M de gás | Falha por gás ou ETH insuficiente | Gás explícito 16.777.216; ETH de Sepolia reservado |
| Beta e fora do escopo da auditoria (`BasicAccount`/`BasicFactory`) | Bugs de terceiros | Declarar no README |
| LLM erra | Decisão ruim | Regras determinísticas só rebaixam; o contrato é a autoridade |

**Limites a declarar no README:** protótipo em testnet sem valor real; tokens de teste; o agente não é a autoridade (o contrato e a revisão são); a espera mínima de 1 dia é do Bloxchain; o destinatário e o teto são impostos pelo nosso `PaymentRouter` (o Bloxchain não restringe argumentos), lacuna registrada no `FEEDBACK.md`.

---

## 14. Chances estimadas (minhas, não oficiais)

| Trilha | Chance de premiar, se pronto | Observação |
|---|---|---|
| Bloxchain | 40–55% | SDK novo; muitos times usarão só um bot com uma chave |
| ENS | 15–25% | Quatro colocações; depende de o ENS parecer essencial à identidade do agente |
| Uniswap | 5–15% | Maior risco técnico e categoria concorrida |

---

## 15. Pendências

1. Tempo real restante até 6/12 às 14h (Brasília) e tamanho do time.
2. **Texto oficial da página do prêmio da Uniswap** (valores, `FEEDBACK.md`, formulário).
3. Regras oficiais: limite de 3 prêmios por submissão, formato do vídeo, depósito.
4. Conferir nas docs oficiais: aprovação assinada vs `releaseTime`, pagamentos anexados, gate por seletor, token aceito pelo `ETHRegistrar`, schemas do `/swap` e `/check_approval`, endereço do Permit2.

---

## 16. Resultados das POCs (executadas na Sepolia em 05/12/2026)

Código em `POC/` (uma pasta por POC, testes primeiro, sem mocks). Endereços reais: tesouraria Bloxchain `0x7489eF60259Cc124ed330D84462130D251DeAE46`; `PaymentRouter` `0xdf7fb9aC9251796F84b1cB2f6Fb51A1494ECB8D5`; nome ENS `pagadorb3ioxm.eth` (resolver próprio `0x1A8421366d947c3eF57D7d8784BDc2DA63734c94`).

| POC | Resultado | Evidência |
|---|---|---|
| P1 mint Bloxchain | Validado | mint real, 76,6M de gás (doc diz ~16M, está desatualizada) |
| P2 governança | Validado | papéis AGENT/REVIEWER, One signature, Delayed release, aprovação e cancelamento por assinatura |
| P3 ENS registro | Validado | commit-reveal pago em MockUSDC (mint livre), resolver próprio, resolve pelo UniversalResolver |
| P4 payment-preference | Validado | data record ENSIP-24 + ERC-7930 (vetores oficiais), subnome por records, text record como plano B |
| P5 Uniswap API | Validado | cotação CLASSIC na Sepolia (rotas v4), 28 pools V3 com liquidez |
| P6 swap | Validado | swap real USDC→LINK pelo Router; ataque de desvio de saída barrado on-chain |
| P7 Router | Validado | 11 testes unitários + 5 em fork contra Uniswap real |
| P8 agente | Parcial | fluxo determinístico validado; camada LLM pendente de chave Anthropic |

Descobertas que mudam o desenho:
1. **Aprovação por meta-tx ignora o time lock** (confirmado on-chain: aprovou com 86.400 s de folga). O time lock só vale no caminho direto, que ninguém tem grant para usar.
2. **Cada ação governada exige grant em dois seletores**: o da função (ex.: `pay`) e o do handler nativo (`executeWithTimeLock`, `requestAndApproveExecution`, aprovação/cancelamento meta). O `flowReadiness` só vê o primeiro.
3. **Chamada interna que falha minera como sucesso**: o registro fica `FAILED`. Usar sempre `waitForTransactionAndAssertInner`.
4. **Gás da Sepolia é alto** (lote de guard 18M, de papéis 23M, pagamento 2,5M); usar limites de 60–80M. Custo em ETH segue desprezível.
5. **A whitelist do Bloxchain não limita valor**; os tetos ficam no `PaymentRouter` (validado: teto por pagamento, diário e duplicidade).
6. **Swap**: o fluxo sem Permit2 (`x-permit2-disabled`) é o único que serve a um contrato (um contrato não assina Permit2); na Sepolia a API devolve o proxy legado `0x02E5…B2a9`.
7. **ENSv2**: o registrador aceita MockUSDC `0x240b…14aa`, MockDAI e Circle USDC; os tokens "readiness" não. O `PermissionedResolver` usa `initialize(grants, calls)`, não o initializer padrão do helper.
8. **RPC**: o gateway Tenderly serve leituras e simulações, mas devolve 429 em `eth_sendRawTransaction`; o envio usa `SEND_RPC_URL` (publicnode).
