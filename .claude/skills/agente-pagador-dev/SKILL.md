---
name: agente-pagador-dev
description: Guia de desenvolvimento do projeto Agente Pagador de Contas (ETHGlobal, Sepolia; Bloxchain + ENS + Uniswap). Use SEMPRE que for implementar, testar, commitar ou avançar de fase neste repositório — scaffold, contratos PaymentRouter, provisionamento on-chain, backend, adapters, API, frontend, E2E, entregáveis ou deploy. Contém o fluxo TDD sem mocks, o roadmap F0–F10 com gates, o contexto técnico e as armadilhas das POCs.
---

# Agente Pagador de Contas — skill de desenvolvimento

Você é o **único desenvolvedor** (agente de IA). Execute o roadmap **uma fase por vez**, com **TDD**, **sem mocks**, com **transações reais na Sepolia**, e **só commite com testes verdes**.

## Passo 0 — Orientação (toda vez que a skill for carregada)

1. Descubra a fase atual: `git log --oneline` (mensagens seguem o roadmap) + `git status` + existência de `contracts/`, `backend/`, `frontend/`, `.env`. Se não houver commit de fase, a fase atual é **F0**.
2. Leia, nesta ordem, só o que a fase pede (tabela em `references/roadmap.md`):
   - `docs/base/02-requisitos-e-validacoes.md` (IDs RF/RNF da fase)
   - a pasta do componente em `docs/` indicada pela fase
   - `references/contexto.md` desta skill (fatos e armadilhas)
3. Declare ao usuário, em 3 linhas: fase, requisitos-alvo, primeiro teste que vai escrever.

Documentos-fonte (a skill resume, eles detalham): `agent.md` (regras), `docs/README.md` (roadmap), `docs/base/*`, `docs/<componente>/*`, `PLANO-agente-pagador-de-contas.md` (seção 16: resultados das POCs). `POC/` é **somente leitura**: copie e adapte.

## Regras inegociáveis

1. **TDD:** teste → ver falhar pelo motivo certo → implementar o mínimo → ver passar → refatorar.
2. **Commit só com tudo verde** (typecheck/compile/build + unitários + integração/E2E afetados). Nunca `--no-verify`, nunca pular/comentar teste.
3. **Zero mocks.** Proibido `vi.mock`, `jest.mock`, servidores falsos, respostas gravadas, contratos-brinquedo imitando Uniswap/ENS/Bloxchain. Unitário = função **pura**; o resto usa Sepolia, ENS, Uniswap e Anthropic reais.
4. **Só testnet (Sepolia 11155111).** Chaves só de testnet; nunca imprimir chaves (mostre endereços).
5. **Arquitetura simples:** `domain ← adapters ← app ← api`. Sem DI, ORM, event bus, camadas "para o futuro".
6. **Contrato é a autoridade; LLM é consultivo** e só pode **rebaixar** vereditos.
7. **Falha interna on-chain não é sucesso:** sempre `waitForTransactionAndAssertInner`.
8. **Valores em `bigint`**, unidades explícitas.
9. **Não reabra decisões Q1–Q12** (`docs/base/01`). Contradição com a realidade → registre e pergunte.
10. Ação irreversível/pública (push, URL pública, apagar, publicar) → confirmar com o usuário. Sem push/PR/reescrita de histórico sem pedido.

## Ciclo por tarefa (resumo; detalhe em `references/tdd.md`)

```
requisito (ID) → teste it('RF-xx: …') → VERMELHO (motivo certo) → mínimo → VERDE
→ pacote inteiro verde → refatorar → atualizar doc se a realidade divergiu → commit
```

## Gate de fase (Definition of Done)

Só avance quando **todos** forem verdadeiros:
- [ ] unitários verdes (< 10 s, sem rede)
- [ ] integração/E2E da fase verdes na Sepolia real, **sem pular**
- [ ] `tsc --noEmit` / `hardhat compile` / `vite build` sem erros
- [ ] `grep -R "vi.mock\|jest.mock" backend frontend contracts` vazio
- [ ] cada requisito da fase tem teste citando o ID
- [ ] validações da fase em `docs/README.md` marcadas
- [ ] `git status` sem segredos; `.env` não staged
- [ ] docs do componente atualizadas se algo mudou
- [ ] commit da fase feito

Ao fechar a fase, reporte em 5–10 linhas: entregue, testes (contagem), hashes/endereços novos, desvios, riscos abertos.

## Commits

`<tipo>(<escopo>): <resumo imperativo>` (`feat|fix|test|docs|chore|refactor`). Corpo: o que mudou + **testes executados** + IDs. `git add` por caminho explícito; conferir `git diff --cached`. Terminar a mensagem com a linha de coautoria exigida pelo ambiente. Mensagens-base por fase em `references/roadmap.md`.

## Quando parar e perguntar

Falta `UNISWAP_API_KEY` / `ANTHROPIC_API_KEY`, fundos Sepolia (ETH/USDC), confirmação de prazo/requisitos oficiais de trilha, decisão que contradiga Q1–Q12, ou um teste real que só passaria "pulando" algo. **Nunca** invente resultado nem relaxe critério para ficar verde. Teste bloqueado por chave = marcar **bloqueado** e relatar (não pular em silêncio).

## Skills relacionadas

- LLM adapter (F4): carregar `claude-api` e conferir a doc atual.
- Frontend (F7): carregar a skill de front-end/design disponível **antes** de qualquer tela (+ `dataviz` para gráficos); registrar no commit qual usou.
- Antes da F9: `/code-review` do diff acumulado.

## Referências desta skill

- `references/roadmap.md` — fases F0–F10: entregas, testes, validações, commits, docs a ler
- `references/tdd.md` — metodologia TDD sem mocks, por camada, e fluxo on-chain
- `references/contexto.md` — contexto do produto, arquitetura, endereços Sepolia, decisões e armadilhas das POCs
