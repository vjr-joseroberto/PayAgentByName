# Contratos — 03 · Testes (TDD) e validação

Regra de ouro: **escreva o teste, veja falhar, implemente, veja passar, só então commite.**

## 1. Camadas de teste

| Camada | Comando | Usa | Prova |
|---|---|---|---|
| Unitário | `npm test` | EVM local do Hardhat + `TestToken` | Lógica de autorização, tetos, duplicidade, dia UTC |
| Fork | `FORK=1 npm run test:fork` | Fork da Sepolia com **Uniswap real** | Swap honesto e ataque de desvio |
| Invariantes | `npm run test:inv` | EVM local, sequências aleatórias com semente fixa | INV-2, INV-5, INV-6 |
| Sepolia real | feito no backend (`test:int`) | Transações reais via Bloxchain | Integração completa |

> **Sobre "sem mocks":** o `TestToken` do teste unitário é um ERC-20 real executado numa EVM real; ele só existe para isolar a **lógica pura** do Router (autorização, tetos, duplicidade). Tudo que envolve Uniswap, ENS e Bloxchain roda no fork e na Sepolia. Não existe `Mock` de DEX em lugar nenhum.

## 2. Casos obrigatórios (nome do teste = ID)

### Unitário
| ID | Caso |
|---|---|
| U-01 | Só a tesouraria chama `approvePayee`, `revokePayee`, `setLimits`, `pay` |
| U-02 | Pagamento no mesmo token paga o recebedor e emite `Paid` |
| U-03 | Recebedor não aprovado é recusado |
| U-04 | Token que o recebedor não aceita é recusado |
| U-05 | Fatura duplicada é recusada |
| U-06 | Acima do teto por pagamento é recusado |
| U-07 | Acima do teto diário é recusado; no dia seguinte (`time.increase`) libera |
| U-08 | Limite não configurado reverte `LimitNotSet` |
| U-09 | Allowance menor que o valor faz a transferência reverter (teto global) |
| U-10 | `revokePayee` bloqueia novos pagamentos |
| U-11 | Alvo de swap fora da allowlist é recusado |
| U-12 | `approvePayee` recusa `0`, `treasury`, `router` e lista vazia de tokens |
| U-13 | Swap com `minOut == 0` é recusado |
| U-14 | Reentrância via token malicioso não duplica pagamento |

### Fork (Sepolia, Uniswap real)
| ID | Caso |
|---|---|
| F-01 | Swap honesto WETH→USDC: recebedor recebe, Router com saldo zero, sobra volta |
| F-02 | **Ataque:** calldata com `recipient = atacante` reverte `InsufficientOutput`; atacante e recebedor com saldo inalterado |
| F-03 | `minOut` irreal reverte |
| F-04 | Teto por pagamento vale para swaps |
| F-05 | Approval residual do Router ao alvo é zero após o swap |

### Invariantes
| ID | Caso |
|---|---|
| I-01 | Sequência aleatória de 200 operações: saldo do Router sempre zero ao fim de cada `pay` |
| I-02 | Gasto diário nunca excede `dailyCap` |

## 3. Procedimento TDD por mudança

1. Escreva o teste que descreve o comportamento novo (nome com o ID).
2. `npm test` → **vermelho** (confirme que falha pelo motivo certo).
3. Implemente o mínimo no `.sol`.
4. `npm test` → verde; `FORK=1 npm run test:fork` → verde.
5. `npx hardhat compile` sem warnings.
6. Commit (ver `agent.md`).

## 4. Critérios de saída da fase de contratos (F1)

- [ ] `npm test`: todos os U-xx verdes
- [ ] `FORK=1 npm run test:fork`: F-01…F-05 verdes
- [ ] `npm run test:inv`: verde
- [ ] Deploy na Sepolia com `deployments/sepolia.json` gravado
- [ ] `treasury()` lido on-chain == endereço da tesouraria
- [ ] Gás de `pay` registrado no README do componente (referência POC: ~2,46M pelo caminho completo Bloxchain)

## 5. Armadilhas de teste

- Fork sem `blockNumber` fixo é lento e pode variar; para teste determinístico fixe o bloco recente.
- Pools de testnet mudam de liquidez; os testes F-xx devem usar valores pequenos (≤ 0,01 WETH).
- O fork usa o RPC de leitura (Tenderly). Chamadas pesadas em RPC público falham.
