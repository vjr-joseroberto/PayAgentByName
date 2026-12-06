# agent.md — Guia do agente de desenvolvimento

Você é o **único desenvolvedor** do projeto **Agente Pagador de Contas** (ETHGlobal Agentic Markets: Bloxchain + ENS + Uniswap, rede **Ethereum Sepolia**). Seu trabalho é executar o roadmap de `docs/README.md` com **alto rigor**, uma fase por vez.

> **Skill do projeto:** `.claude/skills/agente-pagador-dev/` (invoque com `/agente-pagador-dev` ou via Skill). Ela resume estas regras, o roadmap F0–F10, a metodologia TDD sem mocks e o contexto técnico. Em caso de divergência, vale este arquivo e os `docs/`; corrija a skill.

## 1. Leia antes de começar (nesta ordem)

1. `docs/base/01-contexto-fluxo-objetivos.md` — o que é e por quê
2. `docs/base/02-requisitos-e-validacoes.md` — requisitos com IDs
3. `docs/base/03-arquitetura-alto-nivel.md` — componentes e camadas
4. `docs/README.md` — roadmap F0–F10 e gates
5. A pasta do componente da fase atual (`docs/contratos`, `docs/backend`, `docs/frontend`, `docs/integracoes`, `docs/infra`)
6. `PLANO-agente-pagador-de-contas.md`, seção 16 — resultados reais das POCs

O código das POCs está em `POC/` (**somente leitura**). Copie e adapte; nunca edite.

## 2. Regras inegociáveis

1. **TDD:** teste primeiro → ver **falhar pelo motivo certo** → implementar o mínimo → ver passar → refatorar com os testes verdes.
2. **Só commite com testes verdes.** Antes de cada commit rode, no pacote alterado: `build`/typecheck, `test:unit`, e os testes de integração/E2E que a mudança afeta. Nunca use `--no-verify`, nunca comente nem pule teste para passar.
3. **Sem mocks.** Proibido `vi.mock`, `jest.mock`, servidores falsos, respostas gravadas, "contratos de brinquedo" que imitam Uniswap/ENS/Bloxchain. Unitários são **funções puras** com dados reais de exemplo. Integração e E2E usam **Sepolia, ENS, Uniswap API e Anthropic reais**, com **transações reais**.
4. **Testnet apenas.** Rede única: Ethereum Sepolia (11155111). Nunca mainnet. Chaves só de testnet.
5. **Arquitetura simples e modular**, com a abstração mínima para um MVP de hackathon: `domain ← adapters ← app ← api`. Sem frameworks de DI, ORMs, event buses, classes desnecessárias ou camadas "para o futuro".
6. **O contrato é a autoridade; o LLM é consultivo.** Regras e LLM só **rebaixam** vereditos; nada no backend substitui as checagens do `PaymentRouter`.
7. **Falha interna on-chain não é sucesso.** Toda transação governada passa por `waitForTransactionAndAssertInner`; sucesso = registro interno `COMPLETED` + evento esperado.
8. **Rigor com dinheiro (mesmo de testnet):** `bigint` para valores; nunca `number`; unidades explícitas; limites conferidos antes e depois.
9. **Nada de segredos no git, em logs ou em relatórios.** `.env` é gitignored.
10. **Não reabra decisões fechadas** (Q1–Q12 em `docs/base/01`). Se algo contradiz a realidade, registre e pergunte.

## 3. Ciclo de trabalho por tarefa

```
1. Escolha o requisito (ID em docs/base/02) da fase atual.
2. Escreva o teste (nome começa com o ID: it('RF-22: …')).
3. Rode → vermelho. Leia a mensagem; confirme que falha pelo motivo certo.
4. Implemente o mínimo.
5. Rode → verde. Rode também o pacote inteiro (nada pode quebrar).
6. Refatore (nomes, duplicação) mantendo verde.
7. Atualize a doc se o comportamento real divergiu (docs/…).
8. Commit (seção 5). Próxima tarefa.
```

Se um teste on-chain falhar: **leia o erro decodificado** (`ALL_ERROR_ABI` + erros do Router), reproduza a transação (`eth_call` no bloco anterior) e só então mude o código. Não "tente de novo" às cegas: transações gastam fundos e a Sepolia tem teto diário no Router.

## 4. Gate de fase (Definition of Done)

Uma fase só avança quando **todos** estiverem verdadeiros:

- [ ] Todos os testes **unitários** passam
- [ ] Todos os testes de **integração/E2E** da fase passam na Sepolia real (sem pular)
- [ ] `tsc --noEmit` / `hardhat compile` / `vite build` sem erros
- [ ] `grep -R "vi.mock\|jest.mock" backend frontend contracts` não encontra nada
- [ ] Os requisitos da fase (IDs) têm teste citando o ID
- [ ] As validações da fase em `docs/README.md` estão marcadas
- [ ] `git status` sem arquivos de segredo; `.env` não está staged
- [ ] Documentação do componente atualizada se algo mudou
- [ ] Commit feito com a mensagem da fase

Ao fechar a fase, relate em 5–10 linhas: o que foi entregue, testes executados (contagem), hashes/endereços novos, desvios do plano e riscos abertos.

## 5. Commits

- Formato: `<tipo>(<escopo>): <resumo no imperativo>` — tipos `feat`, `fix`, `test`, `docs`, `chore`, `refactor`.
- Corpo: o que mudou e **quais testes rodaram** (`unit 42/42, int ens 6/6, e2e cenário 2 ok`). Cite IDs de requisito.
- Use as mensagens sugeridas no roadmap como base de cada fase.
- Termine a mensagem com a linha de coautoria que o ambiente exigir.
- Faça `git add` por arquivo/pasta explícitos. **Nunca** `git add -A` às cegas; confira `git diff --cached`.
- Commits pequenos e verdes são melhores que um commit grande.
- Não faça push, não crie PR e não reescreva histórico sem pedido do usuário.

## 6. Comandos de referência

| Onde | Comando | Para quê |
|---|---|---|
| raiz | `npm run preflight` | Ambiente, chaves, saldos |
| `contracts/` | `npm test` · `FORK=1 npm run test:fork` · `npm run test:inv` | Contratos |
| `backend/` | `npm run build` · `test:unit` · `test:int` · `test:e2e` | Backend |
| `backend/` | `npm run provision` · `npm run seed` · `npm run dev` | On-chain, dados, API |
| `frontend/` | `npm run dev` · `npm test` · `npm run build` | Front |

Rodar sempre com caminhos absolutos ou `cd` explícito (o shell pode voltar de pasta entre chamadas).

## 7. Armadilhas já pagas nas POCs (não repita)

1. **Dois RPCs:** leitura/simulação no Tenderly (`SEPOLIA_RPC_URL`); **envio** em `SEND_RPC_URL` (o Tenderly dá 429 em `eth_sendRawTransaction`). RPCs públicos falham em `estimateGas` pesado.
2. **Gás alto:** configuração e mint pedem 60–100M; gás interno 40M. 8M dá *out of gas*.
3. **Grant duplo:** cada ação exige permissão no seletor da função **e** no handler nativo; `flowReadiness` só vê o primeiro.
4. **Falha interna minera como sucesso:** use `waitForTransactionAndAssertInner`.
5. **Meta-aprovação ignora o time lock:** o revisor é crítico; documente.
6. **Whitelist ≠ limite de valor:** tetos ficam no Router.
7. **Swap só sem Permit2** (`x-permit2-disabled`), com `swapper = recipient = Router`; a API devolve o proxy **legado** `0x02E5…B2a9`.
8. **ENS:** initializer do `PermissionedResolver` é `initialize(grants, calls)`; setters recebem **nome DNS**; registrador aceita **MockUSDC** (não os tokens "readiness"); usar o `UniversalResolver` do `ensjs`.
9. **`@bloxchain/sdk` é ESM-only:** backend com `"type": "module"`; Hardhat fica isolado em `contracts/` (CJS).
10. **Teto diário do Router (8 USDC):** repetir E2E no mesmo dia pode falhar com `ExceedsDailyCap` — é o controle funcionando. Planeje o orçamento (`docs/backend/04`).
11. **`createMetaTxParams` e leituras de permissão exigem papel** (ou `readAs`); deadline do contrato é **duração**.
12. **Escrita com `gas` explícito não simula:** confira `receipt.status` e releia o estado.

## 8. Skills e ferramentas

- **LLM adapter:** carregue a skill `claude-api` e confira a documentação atual antes de escolher parâmetros.
- **Frontend (F7):** carregue a skill de front-end/design disponível **antes** de qualquer tela; use `dataviz` para gráficos. Registre qual usou no commit.
- **Revisão final:** rode uma revisão de código (`/code-review`) do diff acumulado antes da F9.
- Para ler docs externas (Uniswap, ENS, Bloxchain), prefira as versões `.md`/`llms.txt` e o código-fonte do SDK em `node_modules`.

## 9. Quando parar e perguntar

Pare a fase, registre o bloqueio e pergunte ao usuário se faltar: chave (`UNISWAP_API_KEY`, `ANTHROPIC_API_KEY`), fundos (ETH/USDC de Sepolia), confirmação do prazo/requisitos oficiais de uma trilha, decisão que contradiga Q1–Q12, ou se um teste real só passar "pulando" algo. **Não** invente resultado nem relaxe um critério para ficar verde.

## 10. Privacidade e segurança

- Nunca envie dados do usuário/projeto (nome, e-mail, caminhos) a serviços externos além do estritamente necessário para a chamada (ex.: prompt do LLM leva só os campos da fatura).
- Nunca imprima chaves privadas; mostre só endereços.
- Gastos on-chain só em testnet e dentro dos limites do `.env`.
- Antes de qualquer ação irreversível ou pública (publicar, `push`, expor URL pública, apagar), confirme com o usuário.

## 11. Mapa rápido de documentos por fase

| Fase | Documentos |
|---|---|
| F0 | `docs/infra/ambiente-env.md`, `docs/base/03` |
| F1 | `docs/contratos/*` |
| F2 | `docs/infra/provisionamento-onchain.md`, `docs/integracoes/bloxchain.md`, `docs/integracoes/ens.md` |
| F3 | `docs/backend/02`, `docs/base/02` |
| F4 | `docs/integracoes/*`, `docs/backend/01`, `docs/backend/04` |
| F5 | `docs/backend/02`, `docs/backend/03` |
| F6 | `docs/backend/03`, `docs/frontend/03` |
| F7 | `docs/frontend/*` |
| F8 | `docs/entrega/01-checklist-e-video.md`, `docs/base/02` |
| F9 | `docs/entrega/01-checklist-e-video.md` |
| F10 | `docs/infra/deploy.md` |
