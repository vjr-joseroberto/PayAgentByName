# Contratos — 02 · Implementação, build e segurança

## 1. Estrutura

```
contracts/
  package.json            # CommonJS (sem "type": "module")
  hardhat.config.ts
  tsconfig.json
  contracts/
    PaymentRouter.sol
    test/TestToken.sol    # só para testes unitários de lógica pura (ver 03-testes-tdd.md)
  test/
    unit.test.ts
    fork.test.ts
    invariants.test.ts
  scripts/
    deploy.ts             # escreve ../deployments/sepolia.json
  deployments/
    sepolia.json          # { treasury, paymentRouter, swapTargets, deployTx, block }
```

## 2. Dependências

| Pacote | Versão (testada nas POCs) | Uso |
|---|---|---|
| `hardhat` | ^2.30 | Compilar, testar, fork |
| `@nomicfoundation/hardhat-toolbox` | ^5 | ethers v6, chai, helpers |
| `@openzeppelin/contracts` | ^5.6 | `SafeERC20`, `ReentrancyGuard` |
| `typescript`, `ts-node`, `@types/mocha`, `@types/node` | 5.x / 22 | Testes em TS |
| `dotenv` | ^18 | Ler o `.env` da raiz |

Solidity **0.8.28**, `evmVersion: cancun`, otimizador 200 runs. Hardhat 2 foi escolhido porque Hardhat 3 e Foundry não estavam disponíveis/validados no ambiente.

### Armadilhas já encontradas
- `tsconfig` precisa de `moduleResolution: node` com `module: commonjs`; sem isso o Hardhat falha com `TS5109`.
- O pacote raiz do backend é ESM; **não** instale Hardhat nele. Mantenha `contracts/` isolado.
- O fork usa o RPC Tenderly (`SEPOLIA_RPC_URL`); o envio de transações reais usa `SEND_RPC_URL` (publicnode), porque o gateway Tenderly devolve 429 em `eth_sendRawTransaction`.

## 3. Configuração Hardhat (resumo)

```ts
networks: {
  hardhat: process.env.FORK ? { forking: { url: RPC }, chainId: 11155111 } : {},
  sepolia: { url: SEND_RPC_URL, chainId: 11155111, accounts: [OWNER_PK] },
}
```

## 4. Deploy

`scripts/deploy.ts`:
1. Lê `TREASURY_ADDRESS` (do provisionamento) e a lista de alvos de swap.
2. Faz o deploy com o dono como pagador de gás (≈ 7,6M de gás na POC).
3. Grava `deployments/sepolia.json` e imprime o endereço.
4. Verifica o código on-chain e o `treasury()` lido do contrato.

Alvos de swap (allowlist do construtor):
| Alvo | Endereço |
|---|---|
| SwapRouter02 | `0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E` (usado só em testes de fork) |
| Universal Router 2.1.2 | `0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3` |
| Proxy sem Permit2 (legado, devolvido pela API) | `0x02E5be68D46DAc0B524905bfF209cf47EE6dB2a9` |
| Proxy sem Permit2 (atual na doc) | `0x0000000085E102724e78eCd2F45DC9cA239Affad` |

## 5. Segurança

| Risco | Mitigação | Teste |
|---|---|---|
| Chamador não autorizado | `onlyTreasury` | INV-1 |
| Reentrância pelo token ou pelo alvo de swap | `nonReentrant` + marcar fatura paga antes de mover fundos | `unit: reentrância` |
| Calldata malicioso (desvia a saída) | Medição do delta de `tokenOut`; `minOut > 0` | fork: ataque de desvio |
| Alvo de swap arbitrário | Allowlist imutável | `SwapTargetNotAllowed` |
| Approval residual | `forceApprove(target, 0)` após a chamada | INV-7 |
| Fatura duplicada | `invoicePaid` | INV-3 |
| Gasto acima do orçamento | Tetos + allowance como teto global | INV-5 |
| Token malicioso do recebedor | Só tokens aprovados pela revisão (`acceptsToken`) | `TokenNotAccepted` |
| Overflow | Solidity 0.8 | — |

### O que o contrato **não** protege
- Aprovação indevida de um recebedor pelo revisor (risco humano/Bloxchain).
- Manipulação de preço dentro da tolerância de slippage (3% padrão). Reduzir a tolerância em demos.
- Liquidez baixa das pools de testnet pode dar `InsufficientOutput` legítimo.

## 6. Estilo e qualidade

- Erros customizados (sem `require` com string), NatSpec nas funções públicas.
- Sem lógica fora do necessário: nada de upgradeability, owner, pausa ou taxas.
- `npx hardhat compile` sem warnings; revisar a saída de `solc` antes de cada commit.
