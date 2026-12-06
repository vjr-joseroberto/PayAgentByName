# 01 — Contexto, fluxo de usuário e objetivos

> Projeto: **Agente Pagador de Contas** (ETHGlobal "Agentic Markets", rede **Ethereum Sepolia**).
> Este documento é a fonte de verdade do "porquê" e do "o quê" para quem vai construir. As POCs que sustentam tudo aqui estão em `POC/` (resultados na seção 16 do `PLANO-agente-pagador-de-contas.md`).

## 1. Contexto

Empresas pagam contas (fornecedores, serviços) a destinatários que preferem receber em tokens diferentes. Hoje alguém confere a fatura, descobre o endereço, troca de token e assina. Automatizar isso com um agente de IA traz um risco óbvio: **um agente com acesso ao dinheiro pode ser enganado ou comprometido**.

A solução é separar três coisas:

| Quem | Faz | Nunca faz |
|---|---|---|
| **Agente de IA** | Lê a fatura, resolve o destinatário pelo ENS, escolhe o token, cota o swap, assina o pagamento | Decide sozinho o que é permitido; aprova recebedores; muda limites |
| **Governança on-chain (Bloxchain)** | Define quem pode pedir, assinar e executar cada ação | Calcula valores |
| **Contrato `PaymentRouter` (nosso)** | Impõe recebedor aprovado, token aceito, tetos e anti-duplicidade; protege o swap | Confia no calldata do swap |

**Princípio central:** *o contrato é a autoridade; o LLM é consultivo.* As regras só podem **rebaixar** uma decisão do LLM (aprovar → revisar → bloquear), nunca elevar. Mesmo que o agente seja enganado, o contrato recusa.

## 2. Personas

| Persona | Quem é na demo | Chave | Permissões on-chain |
|---|---|---|---|
| **Dono** (owner) | Tesoureiro/administrador | Só em scripts de setup | Assina mudanças de limites e allowance |
| **Agente** | Serviço autônomo no backend | `AGENT_PK` no `.env` | Assina `pay` (One signature); pede aprovação de recebedor (Delayed release). **Não** aprova o próprio pedido |
| **Revisor** | Pessoa de compliance no navegador | MetaMask (conta REVIEWER) | Assina aprovação ou cancelamento de recebedor |
| **Broadcaster** | Serviço do backend | `BROADCASTER_PK` | Apenas submete meta-transações já assinadas |
| **Recebedor** | Fornecedor com nome ENS | — | Publica `payment-preference` no ENS |

## 3. Fluxo de usuário (ponta a ponta)

```mermaid
sequenceDiagram
    autonumber
    actor Fin as Financeiro
    participant UI as Frontend
    participant API as Backend (agente)
    participant ENS as ENS (Sepolia)
    participant LLM as Claude
    participant UNI as Uniswap API
    participant BX as Conta Bloxchain
    participant RT as PaymentRouter
    actor Rev as Revisor (MetaMask)

    Fin->>UI: Cria fatura (padaria.empresa.eth, 5 USDC)
    UI->>API: POST /invoices
    API->>ENS: resolve endereço + payment-preference
    API->>LLM: analisa fatura (JSON estruturado)
    API->>API: regras determinísticas (só rebaixam)
    alt recebedor ainda não aprovado
        API->>BX: Agente pede aprovação (Delayed release)
        UI-->>Rev: Revisão pendente
        Rev->>UI: assina aprovar/cancelar (EIP-712)
        UI->>API: assinatura
        API->>BX: broadcaster submete
        BX->>RT: approvePayee (msg.sender = tesouraria)
    end
    API->>UNI: cotação + calldata (se o token preferido ≠ token da tesouraria)
    API->>BX: Agente assina `pay`, broadcaster submete (One signature)
    BX->>RT: pay(...)
    RT->>RT: confere recebedor, token, tetos, fatura, saldo do swap
    RT-->>UI: Paid ou recusa (erro decodificado)
    API-->>UI: linha do tempo + hash da tx + trilha de auditoria
```

### 3.1 Cenários que a demo precisa mostrar

1. **Caminho feliz sem swap:** fatura em USDC, recebedor aceita USDC.
2. **Caminho feliz com swap:** fatura em USDC, recebedor prefere LINK (lido do ENS). O agente cota na Uniswap e o Router executa o swap.
3. **Primeira vez com um recebedor:** o pagamento fica em "aguardando revisão"; o revisor assina no MetaMask; só então paga.
4. **Ação rejeitada on-chain (obrigatória no vídeo do Bloxchain):** golpista não aprovado, valor acima do teto, fatura duplicada e desvio de saída do swap. A transação minera, mas o registro interno fica `FAILED` e o dinheiro não sai.
5. **Revisor cancela** um pedido suspeito.

## 4. Objetivos

### 4.1 Produto
- Mostrar um agente **útil e seguro** pagando contas reais em testnet, com cada decisão auditável.
- Mostrar que **governança on-chain** (não só regras no backend) limita o agente.

### 4.2 Hackathon (trilhas)
| Trilha | O que entregamos | Evidência |
|---|---|---|
| **Bloxchain** | Conta governada com papéis (owner/reviewer/agent/broadcaster), One signature, Delayed release com aprovação assinada, guard por seletor; ação permitida e rejeitada on-chain | Vídeo, README, `FEEDBACK.md`, formulário |
| **ENS** | Pagamento a nomes ENS; subnomes por records; `payment-preference` (ENSIP-24/31) decide o token; resolver próprio | Demo ao vivo (link), nome registrado |
| **Uniswap** | API da Uniswap na Sepolia alimentando um swap executado pelo Router com guarda de saldo | Transações reais, texto de feedback |

### 4.3 Não-objetivos (MVP)
- Outras redes, mainnet, UniswapX, cross-chain.
- Cadastro/autenticação de usuários, multiempresa, permissões finas no app.
- Leitura automática de PDF/e-mail (faturas entram por dados de exemplo e formulário).
- Substituir revisão humana: o revisor humano é parte do desenho.

## 5. Decisões já fechadas (não reabrir)

| # | Decisão |
|---|---|
| Q1 | `PaymentRouter` próprio; só aceita chamadas de `msg.sender == tesouraria` |
| Q2 | Pagamento de rotina por **One signature** só no seletor `pay` |
| Q3 | Revisão por **Delayed release** + aprovação assinada do revisor; plano B = cancelar |
| Q4 | `payment-preference` como **data record ENSIP-24 + ERC-7930**; plano B = text record |
| Q5 | Subnomes por **records** sob o resolver do nome pai |
| Q6 | Swap com **calldata da API** + guarda de saldo no Router |
| Q7 | Tokens que a API já indexa (**Circle USDC → LINK**) |
| Q8 | Rodar **local**; hospedagem é a última tarefa, opcional (mas o ENS exige link ao vivo) |
| Q10 | Revisor assina no navegador (MetaMask); agente e broadcaster em `.env` |
| Q11 | **LLM real** com JSON estruturado; regras só rebaixam; fallback sem LLM se a API falhar |
| Q12 | Faturas por **dados de exemplo** (seed + formulário) |

## 6. Limites aprendidos nas POCs que afetam o produto

1. A aprovação do revisor por assinatura **ignora o time lock**; o revisor é um ponto crítico.
2. A whitelist do Bloxchain **não limita valor**; os tetos vivem no Router.
3. Uma chamada interna que falha **minera como sucesso**; a UI deve mostrar o status interno, não só o recibo.
4. Gás da Sepolia é alto: use limites de 60–80M nas transações de governança.
5. A demo é restrita a **USDC → LINK** pela liquidez real das pools.
