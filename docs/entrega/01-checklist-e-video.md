# Entrega — Checklist de submissão e roteiro do vídeo

> Datas e regras do evento vieram de fontes de terceiros e **não foram verificadas** nas páginas oficiais (retornaram 403). Reconfirmar prazo (provável 06/12/2026, 14h de Brasília), depósito (0,0025 ETH reembolsável), formato do vídeo (2–4 min, inglês, sem acelerar) e limite de prêmios por projeto.

## 1. Checklist geral

- [ ] Repositório **público** com README completo (problema, solução, arquitetura, como rodar, limitações)
- [ ] Todos os testes verdes e comandos documentados
- [ ] Endereços e hashes reais na Sepolia listados no README (tesouraria, Router, nome ENS, 1 pagamento feliz, 1 recusa)
- [ ] Vídeo de 2–4 min, em inglês, sem acelerar
- [ ] URL de demo ao vivo (ENS) funcionando
- [ ] `FEEDBACK.md` na raiz (Bloxchain) + **Builder Feedback Form** (`https://forms.gle/DKkTisEkeEeh7nay7`)
- [ ] Texto de feedback da Uniswap (conferir o formato exigido na página do prêmio)
- [ ] Depósito de 0,0025 ETH feito (se exigido)
- [ ] Nenhuma chave privada no histórico do git

## 2. Requisitos por trilha

### Bloxchain (US$ 1.750: 1.000 / 500 / 250)
- [ ] Pacotes `@bloxchain/contracts` e `@bloxchain/sdk` na versão mais recente, com endereços oficiais
- [ ] Conta governada na rede suportada (Sepolia)
- [ ] Vídeo mostra **uma ação permitida e uma rejeitada on-chain**
- [ ] `FEEDBACK.md` + formulário

### ENS (US$ 5.000)
- [ ] Nomes ENS usados de verdade no fluxo (resolução + `payment-preference` + subnomes)
- [ ] Demo funcional com link ao vivo
- [ ] Explicar a criatividade: preferência de token publicada no ENS decide o swap

### Uniswap Foundation (US$ 5.000 — não verificado)
- [ ] Uso real da API na Sepolia, com transações verificáveis
- [ ] Feedback de desenvolvedor
- [ ] Reler a página oficial do prêmio e ajustar

## 3. Roteiro do vídeo (≈ 3 min, inglês)

| Tempo | Cena | Fala (resumo) |
|---|---|---|
| 0:00–0:20 | Painel | "AI agents can pay bills, but an agent with a wallet is a risk. Here the agent proposes and the chain decides." |
| 0:20–0:50 | Criar fatura para `padaria.<pai>.eth` | "We pay by ENS name. The agent reads the address and the payment preference the recipient published on ENS." |
| 0:50–1:25 | Detalhe: linha do tempo → pagamento com swap | "The recipient prefers LINK. The agent quotes on Uniswap, signs once, and our PaymentRouter executes and checks the received balance." Mostrar hash no explorador |
| 1:25–2:00 | Recebedor novo → Revisão no MetaMask | "First payment to a new payee needs a reviewer signature. The agent cannot approve its own request." |
| 2:00–2:40 | **Guard rails: ação rejeitada** | "Scammer payee, over-cap amount, duplicate invoice, and a swap that tries to divert the output — the transaction mines, but the governed account marks it FAILED and no funds move." Mostrar o erro decodificado |
| 2:40–3:00 | Fecho | "Bloxchain roles, ENS preferences, Uniswap execution — built to be safe by default. Repo and live demo below." |

Regras: sem acelerar; gravar a tela em 1080p; áudio claro; mostrar URL e hashes; ensaiar para caber em 3 min.

## 4. Estrutura do `FEEDBACK.md`

1. **O que construímos com o Bloxchain** (2–3 linhas)
2. **O que funcionou bem**
3. **Atritos encontrados** (com evidência): documentação de gás desatualizada (≈16M vs ≈77M), grant duplo por handler invisível ao `flowReadiness`, falha interna minerando como sucesso, ausência de `hasActionPermission` no SDK 2.0.2, `createMetaTxParams` dependente de papel, README apontando para `docs/` fora do pacote npm, ESM-only
4. **Sugestões** (priorizadas)
5. **Contato/link do repositório**

## 5. Estrutura do README do projeto

Problema → Solução em uma imagem → Como funciona (diagrama) → Tecnologias por trilha → Como rodar (`.env`, `provision`, `seed`, `dev`) → Testes → Endereços e hashes → Limitações e riscos → Feedback → Licença.

## 6. Capturas (`docs/entrega/capturas/`)
Painel, detalhe com linha do tempo, revisão, guard rails, auditoria; versões 1440 px e 390 px.
