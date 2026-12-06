# 02 — Requisitos e validações

Prioridade: **N0** = mínimo para submeter nas 3 trilhas; **N1** = melhora clara da demo; **N2** = só se sobrar tempo.
Cada requisito tem um **critério de aceite verificável** e um **tipo de teste** (U = unitário puro, I = integração real, E = ponta a ponta na Sepolia, M = manual no navegador).

## 1. Requisitos funcionais

### 1.1 Faturas
| ID | Requisito | Aceite | Teste | Nível |
|---|---|---|---|---|
| RF-01 | Criar fatura (nome ENS, valor, descrição, vencimento) por formulário | Fatura persiste com id e estado `RECEIVED` | U+I | N0 |
| RF-02 | Carregar faturas de exemplo (seed) | `npm run seed` cria 6 faturas cobrindo os cenários da demo | I | N0 |
| RF-03 | Listar e detalhar faturas com linha do tempo | Detalhe mostra cada etapa e hash de tx | I+M | N0 |
| RF-04 | Rejeitar fatura inválida (valor ≤ 0, nome vazio, nome não normalizável) | Erro 400 com motivo | U | N0 |

### 1.2 Resolução e preferência (ENS)
| ID | Requisito | Aceite | Teste | Nível |
|---|---|---|---|---|
| RF-10 | Resolver nome ENS → endereço (inclui subnomes por records) | `padaria.<nome>.eth` devolve o endereço correto | I | N0 |
| RF-11 | Ler `payment-preference` (data record) e decodificar ERC-7930 | Lista de `{chainId, token}` na ordem publicada | U+I | N0 |
| RF-12 | Registro malformado ou ausente vira "sem preferência" | Agente paga no token da tesouraria, sem erro | U+I | N0 |
| RF-13 | Nome que não resolve bloqueia o pagamento | Estado `BLOCKED`, motivo `NO_ADDRESS` | I | N0 |
| RF-14 | Fallback para text record com o mesmo formato | Lê o text se o data record estiver vazio | I | N1 |

### 1.3 Decisão do agente
| ID | Requisito | Aceite | Teste | Nível |
|---|---|---|---|---|
| RF-20 | Escolher o token: 1ª preferência na Sepolia que o recebedor aceita; senão o token da tesouraria | Tabela de casos passa | U | N0 |
| RF-21 | Análise de risco por LLM com JSON validado por schema | Resposta inválida é descartada e vira "sem opinião" | U+I | N0 |
| RF-22 | Regras determinísticas só rebaixam o veredito do LLM | `APPROVE→REVIEW→BLOCK` nunca o inverso (propriedade testada) | U | N0 |
| RF-23 | Fallback sem LLM se a API falhar ou estourar o tempo | Fluxo segue só com regras, registrando `llm: unavailable` | I | N0 |
| RF-24 | Pré-checagem off-chain dos tetos para evitar tx que vai falhar | Fatura acima do teto vira `BLOCKED` antes de gastar gás | U | N1 |

### 1.4 Pagamento
| ID | Requisito | Aceite | Teste | Nível |
|---|---|---|---|---|
| RF-30 | Pagar no mesmo token (sem swap) por One signature | Recebedor recebe o valor; Router fica com saldo zero | E | N0 |
| RF-31 | Pagar com swap Uniswap (USDC→LINK) | Recebedor recebe ≥ `minOut`; Router com saldo zero | E | N0 |
| RF-32 | `minOut` = cotação × (1 − tolerância) | Tolerância configurável (padrão 3%) | U | N0 |
| RF-33 | Mostrar recusa on-chain com o erro decodificado | UI mostra `PayeeNotApproved`, `ExceedsPerPaymentCap`, `InvoiceAlreadyPaid`, `InsufficientOutput` | E+M | N0 |
| RF-34 | `invoiceId` determinístico a partir do id da fatura | Mesma fatura nunca paga duas vezes | U+E | N0 |
| RF-35 | Processamento automático em loop | Agente processa faturas `READY` sozinho | I | N1 |

### 1.5 Revisão de recebedor
| ID | Requisito | Aceite | Teste | Nível |
|---|---|---|---|---|
| RF-40 | Recebedor novo gera pedido pendente (Delayed release) pelo agente | Status on-chain `PENDING`, nada executa | E | N0 |
| RF-41 | Revisor assina **aprovar** no MetaMask | `payees(endereço).approved == true` após o broadcaster submeter | E+M | N0 |
| RF-42 | Revisor assina **cancelar** | Registro on-chain `CANCELLED`; recebedor segue não aprovado | E+M | N0 |
| RF-43 | O agente não aprova o próprio pedido | Tentativa reverte por falta de grant | E | N0 |
| RF-44 | Revisor vê endereço, nome ENS e tokens antes de assinar | Tela de revisão exibe os três | M | N0 |

### 1.6 Tesouraria e auditoria
| ID | Requisito | Aceite | Teste | Nível |
|---|---|---|---|---|
| RF-50 | Mostrar saldo da tesouraria, limites e allowance | Leitura on-chain no painel | I+M | N0 |
| RF-51 | Trilha de auditoria: cada etapa gera evento com data, dados e hash | `GET /audit` lista em ordem; todo evento de tx tem hash | I | N0 |
| RF-52 | Links para o explorador (Sepolia Etherscan) | Cada hash abre a tx | M | N0 |
| RF-53 | Cenário "golpista" disparado por botão (demo de rejeição) | Cria fatura para recebedor não aprovado e mostra a recusa | E+M | N0 |

## 2. Requisitos não funcionais

| ID | Requisito | Critério |
|---|---|---|
| RNF-01 | **Sem mocks**: testes de integração/E2E usam Sepolia, ENS, Uniswap e Anthropic reais | Revisão de PR/commit: nenhum `vi.mock`, nenhum servidor falso |
| RNF-02 | Testes unitários são **puros** (sem rede) e rodam em < 10 s | `npm run test:unit` |
| RNF-03 | Segredos fora do git | `.env` no `.gitignore`; `.env.example` completo |
| RNF-04 | Toda tx de governança confere o **status interno** | Helper único `assertInner`; teste que falha se faltar |
| RNF-05 | Erros on-chain decodificados para nomes legíveis | Cobertura dos erros do Router + `ALL_ERROR_ABI` |
| RNF-06 | Idempotência do provisionamento on-chain | Rodar `npm run provision` duas vezes não repete ações |
| RNF-07 | Tempo de resposta do pagamento | < 60 s do clique ao recibo (limitado pela Sepolia) |
| RNF-08 | Acessibilidade e responsividade do front | Contraste AA, teclado, ≥ 360 px |
| RNF-09 | Arquitetura simples | `domain ← adapters ← app/api`; sem camadas extras |

## 3. Regras de negócio e validações

### 3.1 Validação de entrada (backend, antes de tocar a rede)
- `ensName`: string normalizada (ENSIP-15), termina em `.eth`, ≤ 255 bytes.
- `amount`: inteiro positivo em unidades do token da tesouraria (6 casas do USDC); teto de sanidade do app ≤ teto do Router.
- `id`: único; gera `invoiceId = keccak256(id)`.

### 3.2 Veredito (função pura)
```
verdict = min(llmVerdict ?? APPROVE, ruleVerdict)      // ordem APPROVE > REVIEW > BLOCK
ruleVerdict = BLOCK   se valor > teto por pagamento, ou nome sem endereço, ou fatura duplicada
            = REVIEW  se recebedor não aprovado, ou vencimento inválido, ou sem preferência e token não aceito
            = APPROVE caso contrário
```
`min` garante que nada eleva o veredito.

### 3.3 Autoridade final
Mesmo com `APPROVE`, o **Router** é quem decide. Toda recusa on-chain é um resultado válido e esperado, registrado como `ONCHAIN_REJECTED`.

## 4. Matriz de validação por componente

| Componente | Prova de que está pronto |
|---|---|
| Contratos | 100% dos testes unitários, fork e invariantes passam; deploy na Sepolia; `hardhat compile` sem avisos |
| Provisionamento | `flowReadiness` aberto para `pay`; `setLimits` e allowance lidos on-chain; USDC na tesouraria |
| ENS adapter | Resolve nome real; decodifica preferência real; lida com ausência |
| Uniswap adapter | Cotação + calldata reais; seletor/alvo na allowlist do Router |
| Bloxchain adapter | One signature paga; Delayed release pendente; meta-aprovação executa; cancelamento funciona |
| LLM adapter | JSON válido real; resposta inválida descartada; timeout cai no fallback |
| Backend | Fluxos E2E dos 5 cenários na Sepolia |
| Frontend | Fluxo completo no navegador com MetaMask (checklist manual) + capturas |

## 5. Rastreabilidade

Cada teste cita o ID do requisito no nome (`it('RF-22: regras só rebaixam…')`). O roadmap (`docs/README.md`) só libera uma fase quando todos os requisitos dela têm teste verde.
