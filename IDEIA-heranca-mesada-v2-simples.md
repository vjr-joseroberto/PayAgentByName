# LegacyStream v2 — herança em mesada, paga no ativo herdado

> Hackathon **ETHGlobal Agentic Markets** (online, 3–10/12/2026). Prazo provável de submissão: **6/12 às 14h (Brasília)**, a confirmar no formulário.
> Trilhas: **Tachi + ENS + Hedera**.
> Esta é uma versão curta do documento `IDEIA-heranca-mesada.md`. É um **desenho, não código testado**.
> **[NV]** marca o que não consegui verificar: a página oficial do evento bloqueia acesso automatizado, e as docs da Tachi e da Hedera não foram abertas.

## 1. A ideia

O dono deixa uma herança em **Bitcoin, em USDC ou nos dois**. Ela não é entregue de uma vez: é paga em **mesada**, no **mesmo ativo que foi herdado**. Um **agente** vigia se o dono está ativo e, quando o prazo vence, faz os pagamentos aos herdeiros, que são identificados por **nomes ENS**. Os contratos impõem todos os limites, então o agente não consegue desviar nada.

## 2. Configuração da herança

O dono escolhe o modo na criação:

| Modo | Cofres criados | Mesada paga em |
|---|---|---|
| **Só Bitcoin** | Cofre BTC (Signet, via Tachi) | BTC |
| **Só USDC** | Cofre USDC (Hedera) | USDC |
| **Os dois** | Os dois cofres | BTC e USDC, cada um no seu cofre |

Para cada cofre o dono define: valor da mesada **por período em unidades do ativo** (por exemplo, 0,01 BTC e/ou 500 USDC), duração do período, herdeiros e pesos.

**Sem conversão entre ativos.** Cada ativo é pago como foi herdado. Isso elimina o swap e a leitura de preço. A diversificação vem de a herança ter duas pernas independentes. O custo é que o valor em dólar da parcela em BTC oscila, o que é inerente ao Bitcoin e deve ser dito no README.

## 3. Fluxo

1. **Configurar:** o dono resolve os nomes ENS dos herdeiros, escolhe o modo, o valor da mesada e os prazos, e deposita nos cofres.
2. **Viver:** o dono assina um check-in periódico (assinatura offline, sem gas). Cada check-in vira uma mensagem no **HCS da Hedera**, com timestamp de consenso.
3. **Avisar:** passado o intervalo sem check-in, o agente avisa o dono. Se ele responder, volta ao normal.
4. **Atestar:** vencida a carência, o agente publica no HCS que a ausência foi confirmada e registra a atestação nos cofres.
5. **Pagar:** a cada período, o agente chama o pagamento em cada cofre. O contrato só paga aos herdeiros, no valor definido, se o período tiver passado.
6. **Reverter:** se o dono voltar nos primeiros períodos, um check-in devolve tudo ao estado normal. O que já foi pago permanece pago.

**Saída de emergência:** se o agente sumir, depois de um prazo bem mais longo qualquer pessoa, inclusive o herdeiro, pode chamar o pagamento. O agente não consegue travar a herança.

```mermaid
stateDiagram-v2
    [*] --> ACTIVE: depósito + check-in
    ACTIVE --> ACTIVE: check-in
    ACTIVE --> WARNING: intervalo vencido
    WARNING --> ACTIVE: check-in
    WARNING --> STREAMING: carência vencida + atestação
    STREAMING --> STREAMING: pagamento do período
    STREAMING --> ACTIVE: check-in na janela de reversão
    STREAMING --> COMPLETED: saldo zerado
```

## 4. O agente: o que faz e o que não pode fazer

**Faz:** vigia o check-in, avisa, atesta a ausência, **executa os pagamentos** de cada período, retransmite check-ins e registra tudo no HCS.

**Não pode** (os contratos garantem):
- pagar para qualquer endereço fora da lista de herdeiros;
- pagar acima do valor do período ou antes do período chegar;
- impedir o pagamento para sempre (a saída de emergência existe).

Se a chave do agente vazar, o pior caso é ele pagar *no prazo certo* o que já estava programado, ou deixar de pagar.

**Limite honesto:** com pagamento no mesmo ativo, o agente toma poucas decisões inteligentes. Seu valor está na **vigília e na execução confiável**, e não em otimização. Por isso este projeto **não mira o prêmio Hedera Smartest DeFi** (US$ 7.000), que pede decisão e execução em DeFi. Veja a seção 6.

## 5. Tecnologias e o que justifica cada trilha

| Trilha | Onde entra | O que justifica |
|---|---|---|
| **Tachi** (Bitcoin Signet) | Cofre de BTC em Solidity, com mesada e prazos | A trilha pede deploy na Signet e aceita "DeFi com guardrails" **[NV]**. Herança em Bitcoin é um caso natural. |
| **ENS** (Sepolia) | Herdeiros e guardiões como nomes. Preferências em text records. O front e o agente resolvem os nomes **ao vivo**. | O ENS faz trabalho real: define quem recebe, e a demo não usa endereço fixo. O agente re-resolve e alerta se o nome mudou. |
| **Hedera** | Veja a seção 6 | HCS como fonte única de prova de vida e auditoria, cofre USDC e pagamentos programados |

**Limitação do ENS:** os contratos na Signet e na Hedera **não leem o ENS**. O dono confirma por assinatura os endereços resolvidos na configuração, e o agente só alerta se o nome mudar depois.

## 6. Como incluir melhor a Hedera

Na versão anterior a Hedera era a "terceira trilha". Aqui ela vira o **plano de controle** do sistema, o que torna a participação justificável:

1. **HCS como relógio único de vida (o ponto mais forte).** Os check-ins vão para um tópico do HCS, com timestamp de consenso público. Os dois cofres se baseiam nessa mesma prova, em vez de cada rede ter um relógio próprio. O agente atesta ao cofre da Tachi qual foi o último check-in do HCS. A Tachi não consegue verificar isso sozinha, então o README deve dizer que essa ponte depende da atestação do agente.
2. **HCS como trilha de auditoria.** Cada aviso, atestação e pagamento é registrado e pode ser lido por qualquer pessoa no mirror node. É um dos bônus que a Hedera cita. **[NV: fonte de terceiros]**
3. **Cofre USDC na Hedera.** O contrato roda no EVM da Hedera. **[NV: se existe USDC de teste. Se não, usar um token de teste e declarar.]** Com tokens da Hedera (HTS), o herdeiro precisa **associar o token** à própria conta antes de receber, e isso deve ser tratado no fluxo. **[NV: detalhes]**
4. **Scheduled Transactions (reforço opcional).** Quando a herança é desbloqueada, o agente agenda a próxima parcela como transação agendada. Fica como reforço, porque os limites de expiração não foram verificados **[NV]**. O pagamento normal pelo contrato continua funcionando sem isso.
5. **Guardiões com assinatura nativa (opcional).** Transações agendadas na Hedera juntam assinaturas de várias contas. Os guardiões poderiam assinar a autorização do desbloqueio, sem lógica de votação própria. **[NV]**
6. **Identidade do agente (opcional).** A Hedera cita identidade (HCS-14 ou ERC-8004) entre os bônus. **[NV]** Se sobrar tempo, o agente ganha uma identidade registrada.

**Itens 1 a 3 são o núcleo.** Os itens 4 a 6 só entram se sobrar tempo.

## 7. Arquitetura

```mermaid
flowchart TB
  subgraph FRONT["FRONT-END — React / Next.js + viem + ensjs"]
    F1["Configuração: modo, herdeiros, mesada"]
    F2["Check-in (assinatura EIP-712)"]
    F3["Painel: estado, timers, feed do HCS"]
  end

  subgraph BACK["BACK-END — Agente em Node.js / TypeScript"]
    B1["Monitor de vida + avisos"]
    B2["Relayer: check-ins, atestação, pagamentos"]
    B3["Auditor: grava no HCS"]
  end

  subgraph TACHI["BLOCKCHAIN — Bitcoin Signet via TACHI"]
    T1["LegacyVault (BTC) — Solidity"]
  end

  subgraph HED["BLOCKCHAIN — HEDERA testnet"]
    H1["LegacyVault (USDC) — Solidity no EVM"]
    H2["HCS: relógio de vida + auditoria"]
    H3["Scheduled Tx (opcional)"]
    H4["Mirror node (leitura)"]
  end

  subgraph ENSL["BLOCKCHAIN — Ethereum Sepolia"]
    E1["ENS: nomes e text records"]
  end

  F1 -->|"resolve nomes ao vivo"| E1
  F1 -->|"deploy e depósito"| T1
  F1 -->|"deploy e depósito"| H1
  F2 -->|"assinatura offline"| B2
  F3 --> H4
  H4 --- H2
  B1 -->|"lê estado"| T1
  B1 -->|"lê estado"| H1
  B1 -->|"lê último check-in"| H2
  B2 -->|"checkIn / attest / pay"| T1
  B2 -->|"checkIn / attest / pay"| H1
  B2 -.->|"opcional"| H3
  B3 -->|"publica mensagens"| H2
  B1 -->|"re-resolve nomes"| E1
```

### Onde cada tecnologia fica

| Tecnologia | Front-end | Back-end | Blockchain |
|---|---|---|---|
| **Tachi** | Deploy e leitura | Chamadas ao cofre | Cofre de BTC na Signet |
| **ENS** | Resolução e edição de records | Re-resolução e alerta | Nomes e records na Sepolia |
| **Hedera: contrato** | Deploy e leitura | Chamadas ao cofre | Cofre de USDC |
| **Hedera: HCS** | Feed no painel | Publica e lê mensagens | Tópico de vida e auditoria |
| **Hedera: Scheduled Tx** | — | Agenda a parcela (opcional) | Transação agendada |

## 8. O contrato (interface resumida)

Um único contrato `LegacyVault`, implantado em cada rede usada. O que ele guarda e aplica:

- `owner`, `agent`, lista de herdeiros com pesos, `periodLength`, `amountPerPeriod`, `checkInInterval`, `grace`, `emergencyDelay`, `reversalWindow`.
- `checkIn(nonce, sig)`: aceita a assinatura do dono (EIP-712, com `chainId` e endereço do contrato, e nonce crescente). Qualquer um pode retransmitir.
- `attest()`: só o agente, e só após o intervalo e a carência.
- `pay(period)`: paga os herdeiros, pelos pesos, só no valor do período. O agente chama normalmente, e após `emergencyDelay` qualquer um pode chamar.
- `reverse()`: devolve ao estado normal se houver check-in na janela de reversão.

Pontos de atenção: proteção contra reentrada, e verificar se `block.timestamp` é confiável na Signet via Tachi **[NV]**.

## 9. Demo (2 a 4 minutos, sem acelerar o vídeo)

Use períodos reais curtos (30 a 60 segundos):
1. Resolver ao vivo os nomes ENS dos herdeiros e mostrar o modo escolhido (os dois ativos).
2. Mostrar os cofres financiados e um check-in aparecendo no HCS.
3. Parar o check-in: aviso, depois atestação, depois a primeira parcela em **BTC e em USDC**.
4. Provar o limite: o agente tenta pagar um valor acima do período e o contrato recusa.
5. Reversão: o dono volta, faz check-in, e o sistema retorna ao normal.

## 10. Limites a declarar no README

- Protótipo em testnet, sem valor real.
- O sistema detecta **ausência de check-in**, não óbito.
- A ponte entre HCS e o cofre da Tachi depende da atestação do agente.
- A ponte entre ENS e os contratos depende da confirmação assinada do dono.
- O valor em dólar da parcela em BTC oscila, porque não há conversão.

## 11. MVP e prazo

**Dentro:** contrato, deploy nas duas redes, agente (vigília, atestação, pagamento, HCS), resolução ENS ao vivo, painel simples, README e vídeo.
**Fora (se sobrar tempo):** Scheduled Transactions, guardiões, identidade do agente, proporção por herdeiro por ativo.

| Janela (cerca de 21 h) | Entrega |
|---|---|
| Hora 0–1 | **Portão:** contrato mínimo na Signet e na Hedera, e um nome ENS resolvido |
| Hora 1–7 | Contrato e testes |
| Hora 7–12 | Agente e HCS |
| Hora 12–16 | Front-end e ENS |
| Hora 16–20 | Ensaio, README, vídeo e submissão com 1 h de folga |

**Plano B:** se a Tachi falhar no portão, o núcleo cai. Nesse caso o cofre roda só na Hedera, e o terceiro patrocinador precisa ser trocado.

## 12. Prêmios (estimativa minha, não oficial)

| Prêmio | Teto (1º lugar) | Chance se o projeto ficar pronto |
|---|---|---|
| Tachi | ≈ US$ 1.750 | 35–45% |
| ENS | ≈ US$ 2.500 | 15–20% |
| Hedera | **Smartest DeFi (US$ 4.000): 3–5%**, porque este projeto não é um agente de DeFi | baixa |
| Finalista (top 10) | 250–1.000 USDC por pessoa | 5–10% |

O teto teórico é de ≈ US$ 8.250, mas o cenário realista é levar a Tachi e, com sorte, o ENS. **Vale abrir a página `/prizes` para ver se a Hedera tem alguma sub-trilha de pagamentos de agentes, de auditoria ou de tokenização que se encaixe melhor.** Os cerca de US$ 8.000 restantes da Hedera não tiveram a divisão confirmada.

## 13. Pendências

1. Regras oficiais: limite de 3 patrocinadores, prazo exato, depósito para submeter, formato do vídeo.
2. Divisão e critérios dos prêmios de ENS, Tachi e das sub-trilhas da Hedera.
3. Tachi: como o BTC é representado no EVM e se o `block.timestamp` é confiável.
4. USDC (ou token de teste) na Hedera testnet, e o processo de associação de token para os herdeiros.
5. Limites das Scheduled Transactions e viabilidade de guardiões por assinatura.
