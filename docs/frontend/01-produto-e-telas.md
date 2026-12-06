# Frontend — 01 · Produto e telas

Pasta de código: `frontend/` (Vite + React + TypeScript). **O front é o que os juízes veem primeiro.** Ele precisa contar a história em 30 segundos: *"um agente paga contas em nomes ENS, no token que cada um prefere, e a conta governada recusa o que não é permitido"*.

> **Skill de front-end:** antes de escrever qualquer tela, o agente de desenvolvimento deve carregar a skill de design/front-end disponível no ambiente (por exemplo `frontend-design`, quando instalada; senão seguir o guia deste documento e do `02-design-system.md`) e a skill `dataviz` para qualquer gráfico. Registrar no commit da fase qual foi usada.

## 1. Princípios

1. **Mostrar prova, não promessa:** cada pagamento exibe hash, status interno e link do explorador.
2. **A recusa é protagonista:** a tela de "guard rails" mostra, lado a lado, uma ação permitida e uma rejeitada on-chain.
3. **Um clique por ação:** processar, aprovar, cancelar.
4. **Estados honestos:** `PAYING` com indicador de progresso real; erros com o nome decodificado do contrato.
5. **Sem jargão desnecessário:** "Recebedor ainda não aprovado" em vez de `PayeeNotApproved`, com o nome técnico em detalhe expansível.

## 2. Mapa de telas

```mermaid
flowchart LR
    D[Painel] --> I[Faturas]
    I --> ID[Detalhe da fatura<br/>linha do tempo]
    D --> R[Revisão]
    D --> G[Guard rails<br/>permitido vs recusado]
    D --> A[Auditoria]
```

### 2.1 Painel (`/`)
- Cabeçalho: logo, rede (chip "Sepolia"), carteira conectada (se houver), status do agente.
- Cartões: **Saldo da tesouraria** (USDC, LINK), **Teto por pagamento / diário** com barra de uso do dia, **Allowance restante**, **Pagamentos hoje**.
- Lista curta "Últimas faturas" com status colorido.
- Chamada principal: botão **"Nova fatura"** e atalho **"Rodar cenário da demo"**.

### 2.2 Faturas (`/invoices`)
- Tabela: nome ENS (com avatar gerado), valor, token preferido do recebedor (chip), status, ação.
- Filtros por status. Botão `Pagar com agente` nas faturas `RECEIVED`/`READY`.
- Modal "Nova fatura": nome ENS (valida e mostra o endereço resolvido em tempo real), valor, descrição, vencimento.

### 2.3 Detalhe da fatura (`/invoices/:id`) — **tela de maior impacto**
Linha do tempo vertical animada, uma etapa por evento de auditoria:
1. Fatura recebida
2. **ENS resolvido:** nome → endereço; preferências (chips de token na ordem)
3. **Análise de risco:** veredito do LLM e das regras (com motivos)
4. **Cotação Uniswap:** `1 USDC → 0,0675 LINK`, `minOut`, rota
5. **Revisão** (se houver)
6. **Pagamento:** hash (link), gás, status interno `COMPLETED`/`FAILED`
7. **Resultado:** `Pago` (verde) ou `Recusado pela conta governada` (âmbar) com o erro e a explicação.

### 2.4 Revisão (`/reviews`) — assina com MetaMask
- Cartão por pedido pendente: nome ENS, **endereço completo**, tokens que será autorizado a receber, tempo desde o pedido, `releaseTime`.
- Aviso fixo: "Sua assinatura aprova imediatamente, sem esperar o time lock."
- Botões **Aprovar** e **Cancelar** → abre o MetaMask com o typed data → envia a assinatura → mostra o resultado e o hash.
- Estado "conectar carteira" e "troque para a conta REVIEWER" quando o endereço não bate.

### 2.5 Guard rails (`/guardrails`) — a tela do vídeo
Duas colunas:
- **Permitido:** botão "Pagar padaria em LINK" → executa e mostra sucesso.
- **Recusado:** botões "Golpista não aprovado", "Valor acima do teto", "Fatura duplicada", "Desvio de saída do swap" → cada um mostra a transação minerada com `FAILED` e o erro do Router.
- Rodapé: tabela "O que cada papel pode fazer" (Agente, Revisor, Broadcaster, Dono).

### 2.6 Auditoria (`/audit`)
Tabela cronológica de todos os eventos, filtrável por fatura, com hash clicável e botão **Exportar JSON**.

## 3. Estados que precisam existir em todas as telas

| Estado | Tratamento |
|---|---|
| Carregando | Esqueleto (skeleton), nunca spinner solto |
| Vazio | Ilustração simples + ação ("Carregar faturas de exemplo") |
| Erro de rede/API | Mensagem + botão tentar de novo |
| Carteira errada | Banner com o endereço esperado |
| Transação em andamento | Barra de progresso por etapa (assinando → enviada → minerada → status interno) |

## 4. Textos principais (inglês na UI; o vídeo e a submissão são em inglês)

- Título: **"Pay anyone by ENS name. The agent proposes, the chain decides."**
- Recusa: **"Blocked on-chain. The treasury refused this payment."**
- Revisão: **"Approve this payee. This signature executes immediately."**
- Rótulos de erro (mapa em `src/lib/errors.ts`): `PayeeNotApproved → "Payee not approved"`, `ExceedsPerPaymentCap → "Above the per-payment cap"`, `ExceedsDailyCap → "Daily limit reached"`, `InvoiceAlreadyPaid → "Invoice already paid"`, `InsufficientOutput → "Swap output diverted or too low"`, `TokenNotAccepted → "Payee does not accept this token"`.

## 5. Critérios de aceite do front

- [ ] As 6 telas existem e navegam
- [ ] Fluxo completo da demo funciona sem recarregar a página
- [ ] Assinatura do revisor via MetaMask aprova e cancela de verdade (Sepolia)
- [ ] Toda transação tem link do explorador
- [ ] Erros do contrato aparecem com rótulo legível e nome técnico
- [ ] Layout validado em 1440 px e 390 px
- [ ] Captura de tela das 6 telas guardada em `docs/entrega/capturas/`
