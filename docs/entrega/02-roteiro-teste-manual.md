# Roteiro de teste manual — fluxo completo básico

Tempo: cerca de 20 minutos. Gasto: cerca de 3,5 USDC da tesouraria e centavos de ETH de gás (pago pelo broadcaster, não por você). Tudo na Sepolia, com transações reais.

> **Não existe tela de login.** O app não tem autenticação (`DEMO_TOKEN` vazio localmente). A **única** tela que usa carteira é **Reviews**, onde o revisor assina com o MetaMask. As outras funções (agente, broadcaster, dono) usam chaves do `.env` no servidor e **não** devem ser importadas no MetaMask.

---

## Parte 1 — Carteira (MetaMask do revisor)

### Qual carteira importar
Só **uma**: a do **revisor** (`REVIEWER_PK` do `.env`).

| Dado | Valor |
|---|---|
| Endereço esperado | `0xC48179dA580e113f44CE3DB2DFA7fC8cb62c1165` |
| Rede | **Sepolia** (o app pede para trocar e adiciona a rede se faltar) |
| Chave | linha `REVIEWER_PK=0x…` do `.env` na raiz do projeto |

### Passo a passo
1. **Use um perfil separado** do navegador (ou um navegador só para o teste), com a extensão MetaMask instalada e uma carteira criada.
2. No terminal, mostre só a chave do revisor: `grep '^REVIEWER_PK=' .env`. Não cole em chat nem em documento.
3. No MetaMask: ícone da conta (topo) → **Adicionar conta ou carteira** → **Importar conta** → tipo **Chave privada** → cole o valor depois de `REVIEWER_PK=` → **Importar**.
4. Confira que o endereço da conta importada é `0xC481…c1165`. Se não bater, a chave está errada.
5. Selecione a rede **Sepolia** (ative "mostrar redes de teste" se ela não aparecer).

### Precisa de faucet?
- **Carteira do revisor: não.** Ele só **assina** (mensagem EIP-712, sem gás). Quem envia a transação e paga o gás é o **broadcaster**. A conta já tem 0,002 ETH, o que é irrelevante para o fluxo.
- **ETH das outras carteiras: não.** Dono 0,0400, agente 0,00297, broadcaster 0,00487 (suficiente para dezenas de rodadas).
- **USDC da tesouraria: só se estiver baixo.** Precisa de pelo menos 5 USDC para este roteiro. Hoje tem 18. Se faltar: `https://faucet.circle.com` → Ethereum Sepolia → USDC → destino `0x7489eF60259Cc124ed330D84462130D251DeAE46` (a tesouraria).

---

## Parte 2 — Subir o sistema

```bash
cd ETHGlobal
npm run preflight      # esperado: "Preflight OK", treasury USDC >= 5, "LLM real call OK"
```
Em dois terminais:
```bash
npm run dev:api        # http://localhost:3002/api
npm run dev:web        # http://localhost:5173
```
Abra **http://localhost:5173**.

**Opcional, para uma tela limpa:** com o backend parado, renomeie `data/app.sqlite` (ex.: `mv data/app.sqlite data/app.antigo.sqlite`). O banco é recriado vazio. Só a trilha local é perdida, nada on-chain.

### Estado dos recebedores (verificado antes deste roteiro)

| Nome | Estado | Uso neste roteiro |
|---|---|---|
| `padaria` | aprovado, prefere **LINK** | passos 2 |
| `grafica` | aprovado, prefere **USDC** | passo 3 |
| `redator` | **novo (não aprovado)** | passo 4 (fluxo do revisor) |
| `estagiario` | **novo (não aprovado)** | passo 5 (cancelamento) |
| `golpista` | não aprovado | Guard rails |
| `tradutor` | novo | reserve para o botão "First payment to a new payee" |
| `oficina`, `consultor`, `voluntario`, `candidato`, `designer` | já aprovados | não servem como "novo" |

Os nomes completos são `<nome>.pagadorb3ioxm.eth`.

---

## Parte 3 — As telas e o que fazer

### Passo 1 — Dashboard (`/`)
Veja, sem clicar:
- Chips no cabeçalho: **Sepolia** e **LLM advisory** (se aparecer **Rules-only**, a IA não está ligada: revise o `.env`).
- Cartões: **Treasury USDC** (≈ 18), **Spent today** (≈ 22 / 50), **Allowance left**, **Payments today**.
- Bloco **Guard rails**: barra do teto diário, endereços da tesouraria e do Router.

Esperado: números reais, sem erro vermelho.

### Passo 2 — Pagar com swap (padaria, prefere LINK)
1. Menu **Invoices** → **New invoice**.
2. Preencha: **Recipient ENS name** `padaria.pagadorb3ioxm.eth`; **Amount (USDC)** `1`; **Description** `Bread and coffee for the team`. → **Create invoice**.
3. Na linha da fatura, clique **Pay with agent** (ou abra a fatura e clique no mesmo botão).
4. Na **linha do tempo** da fatura (abra o detalhe), espere ~30–60 s e confira em ordem: ENS resolvido (preferência LINK) → **Risk analysis (LLM)** (risco baixo, APPROVE) → **Verdict** → cotação Uniswap → pagamento → **Paid**.
5. Clique **Explorer** e confira no Etherscan: a transação mostra a tesouraria pagando e o recebedor `0x6b52…8F3` recebendo **LINK** (~0,06 LINK).

Esperado: status **Paid**, token de saída LINK, hash clicável.

### Passo 3 — Pagar no mesmo token (gráfica, prefere USDC)
1. **Invoices** → **New invoice** → `grafica.pagadorb3ioxm.eth`, `1`, descrição `Printing for the launch event` → **Create invoice** → **Pay with agent**.
2. Esperado: **Paid**, token **USDC**, sem etapa de swap. No Etherscan, 1 USDC vai para `0x979C…2C6e`.

### Passo 4 — Recebedor novo e revisor (assinatura no MetaMask)
1. **Invoices** → **New invoice** → `redator.pagadorb3ioxm.eth`, `1`, descrição `First invoice from a new supplier` → **Create invoice** → **Pay with agent**.
2. Esperado no detalhe: status **Awaiting review**, aviso "Waiting for the reviewer — the agent requested approval for this payee and cannot approve its own request". Nenhum USDC saiu.
3. Menu **Reviews** (**Reviewer queue**). Clique **Connect MetaMask**:
   - Autorize o site e **aceite trocar para Sepolia**.
   - **Selecione a conta do revisor** (`0xC481…`). Com outra conta aparece: *"Wrong account. Switch MetaMask to the reviewer 0xC481…"*.
4. Confira no cartão: endereço do recebedor (`0xB541…666e`), **Tokens allowed**, **Requested**, **Time lock releases** (≈ 1 dia) e o aviso de que a assinatura executa **sem esperar** o time lock.
5. Clique **Approve payee**. O MetaMask abre uma **assinatura de dados tipados** (EIP-712, sem gás). Confirme.
6. Esperado: aviso verde *"Payee approved — payments can resume"* e o pedido vai para **Recently resolved**.
7. Volte ao detalhe da fatura de `redator`. Em até ~1 min ela deve virar **Paid** sozinha. Se parar em **Ready**, clique **Pay with agent**.

Resultado: o recebedor ficou aprovado **de forma permanente** on-chain (não repita com `redator`).

### Passo 5 — Revisor cancela
1. **Invoices** → **New invoice** → `estagiario.pagadorb3ioxm.eth`, `1`, descrição `Invoice from a supplier we have not paid before — please confirm the identity first` → **Create invoice** → **Pay with agent**.
2. Esperado: **Awaiting review**.
3. **Reviews** → no cartão do `estagiario`, clique **Cancel** e assine no MetaMask.
4. Esperado: aviso *"Request cancelled on-chain"*. A fatura vira **Rejected** e o recebedor continua **não aprovado**.

### Passo 6 — Guard rails: a recusa on-chain (a tela do vídeo)
Menu **Guard rails**. Cada botão envia uma transação real.

| Botão | Esperado |
|---|---|
| **Unapproved payee** | A transação **mina** com status interno **FAILED** e erro *Payee not approved*. Nenhum fundo se move |
| **Above the per-payment cap** | Falha com *Above the per-payment cap* (6 USDC contra o teto de 5) |
| **Duplicate invoice** | Paga uma vez e a **segunda** tentativa falha com *Invoice already paid* |
| **Pay padaria in USDC** / **Pay padaria in LINK** | Pagamentos permitidos de 0,5 USDC (opcional) |

Em cada falha, abra o hash no explorador: a transação existe e foi minerada, mas o USDC da tesouraria não mudou para o golpista. **Isso é o comportamento correto**, não um erro do sistema.

### Passo 7 — Auditoria (`/audit`)
- A tabela lista todos os eventos em ordem, com hash clicável nos eventos on-chain (`pay.submitted`, `pay.completed`, `pay.rejected`, `review.requested`, `review.executed`, `review.cancelled`).
- Filtre por fatura se quiser.
- Clique **Export JSON** e confira que o arquivo baixa com os eventos.

### Passo 8 — Fechamento
Volte ao **Dashboard**:
- **Treasury USDC** caiu (~ 3 a 4 USDC).
- **Spent today** subiu.
- **Payments today** aumentou.
Confirme os saldos conforme a lista do `preflight`.

---

## Lista de verificação final

- [ ] Preflight OK e LLM com chamada real
- [ ] Passo 2: pagou em LINK (hash conferido no Etherscan)
- [ ] Passo 3: pagou em USDC
- [ ] Passo 4: revisor assinou no MetaMask e o recebedor novo foi pago
- [ ] Passo 5: cancelamento pelo revisor
- [ ] Passo 6: as 3 recusas apareceram com o erro correto e sem movimentar fundos
- [ ] Passo 7: auditoria completa e exportada
- [ ] Nenhum erro vermelho persistente na interface

## Se algo falhar

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| Tela em branco ou "Failed to fetch" | Backend desligado ou porta diferente | `npm run dev:api` e confira `http://localhost:3002/api/health` |
| Chip **Rules-only** | `LLM_API_KEY` vazia ou backend não reiniciado | Revise o `.env` e reinicie o backend |
| "Wrong account…" em Reviews | Conta errada no MetaMask | Selecione `0xC481…` |
| "MetaMask is not installed" | Extensão ausente no perfil | Instale/habilite a extensão |
| Pagamento recusado com *transfer amount exceeds balance* | Tesouraria sem USDC | Faucet da Circle para a tesouraria |
| *Daily limit reached* | Teto diário de 50 USDC esgotado (resseta às 00:00 UTC) | Espere, ou peça para ajustar os limites |
| *no fresh unapproved payee left* | Recebedores novos acabaram | `npm run provision` e/ou novos nomes na lista de demo |
| Transação demora | A Sepolia é lenta | Espere 1–2 min antes de repetir (não repita às cegas: cada tentativa gasta fundos) |
