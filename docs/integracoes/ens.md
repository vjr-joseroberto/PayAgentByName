# Integração — ENS (ENSv2 na Sepolia)

Referência testada: `POC/p3-ens-names` e `POC/p4-ens-payment-preference`. Adapter alvo: `backend/src/adapters/ens.ts` (leitura, runtime) e `backend/scripts/` (escrita, setup).

Pacote: `@ensdomains/ensjs` 5.4 (`addEnsContracts(sepolia)`), `viem` ≥ 2.35. Specs: **ENSIP-24** (data records) e **ENSIP-31** (payment preferences), ambas em *draft*.

## 1. Contratos relevantes (Sepolia)

| Item | Endereço |
|---|---|
| UniversalResolver (o do `ensjs`) | `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe` |
| ETHRegistrar | `0xf633e7FC17e2bbE0D0965D18ec1821dcB754a3d3` |
| ETH Registry | `0xD4eBcbBdF463C9c45784603Db0dDD499BC44A8B4` |
| VerifiableFactory | `0xDa70306C98E97eCe36F997a21368e53298572991` |
| PermissionedResolver (implementação) | `0x115eb53F0c60696633855F90b138178Fb40b2b2C` |
| MockUSDC (pagamento do registro, mint livre) | `0x240b0316Df57887DBBE58b586508b19e633a14aa` |

O registrador aceita MockUSDC, MockDAI e Circle USDC (`isPaymentToken`). Os tokens "readiness" **não** são aceitos. Preço observado: ≈ 8 USDC por ano para o rótulo testado (`pagadorb3ioxm`, 13 caracteres); rótulos mais curtos podem custar mais, então consulte `getRegisterPrice` antes.

## 2. Leitura (runtime do agente)

`UniversalResolver.resolve(bytes dnsName, bytes data) → (bytes, address)`:

```ts
const dns = toHex(packetToBytes(name));                       // 'viem/ens'
const call = encodeFunctionData({ abi, functionName: 'addr', args: [namehash(name)] });
const [out] = await client.readContract({ address: UR, abi: URabi, functionName: 'resolve', args: [dns, call] });
const addr = decodeFunctionResult({ abi, functionName: 'addr', data: out });
// payment-preference: functionName 'data', args: [namehash(name), 'payment-preference']
```
- `addr(bytes32)` para endereço; `data(bytes32,string)` para o registro ENSIP-24; `text(bytes32,string)` para o plano B.
- Subnomes por records resolvem pelo mesmo caminho, **sem entrada no registry**.
- Nome sem registro: `data` devolve `0x` → "sem preferência". Nome sem resolver/endereço: tratar revert como `NO_ADDRESS`.
- Cliente: `createPublicClient({ chain: addEnsContracts(sepolia), … })`; usar o RPC de leitura (Tenderly).

## 3. Formato do `payment-preference` (ENSIP-31)

Registro = concatenação de entradas **ERC-7930 v1**, sem delimitador:
`0x0001 | 0000 | chainRefLen | chainRef | addrLen | address`.
- Token na Sepolia (11155111 = `0xaa36a7`): `0x0001 0000 03 aa36a7 14 <20 bytes>`.
- Nativo: `addrLen = 0`.
- Ordem = preferência de chain **para o mesmo ativo**; a ordem entre ativos diferentes não é preferência (o MVP trata a ordem como prioridade — **documente isso como decisão**).
- Qualquer entrada malformada invalida o registro inteiro (spec: MUST ignore).
- Codec pronto e testado com os vetores oficiais: `POC/p4-ens-payment-preference/codec.ts` (copiar para `backend/src/domain/preference.ts`).

## 4. Escrita (scripts de setup)

### 4.1 Resolver próprio
`deployVerifiableProxy` com `callData` do initializer **do PermissionedResolver** (`permissionedResolverInitializeSnippet`: `initialize(Grant[] grants, bytes[] calls)`), **não** o initializer padrão do helper (que reverte sem motivo, ~52k de gás).
```ts
callData: encodeFunctionData({ abi: permissionedResolverInitializeSnippet, functionName: 'initialize',
  args: [[{ account: owner, roleBitmap: 0x1111…1111n }], []] })
```
O endereço do proxy vem do evento `ProxyDeployed` (campo `proxyAddress`) no recibo — **verificar** que o log foi decodificado (na POC o primeiro parse falhou quando o deploy reverteu).

### 4.2 Registro do nome (commit-reveal)
1. `mint` de MockUSDC para o dono, `approve` ao registrador (preço × 2).
2. `commitName` → aguardar a idade mínima (a POC tentou a cada 15 s; funcionou na 1ª–4ª tentativa).
3. `registerName` com `paymentToken = MockUSDC` e `resolverAddress = <resolver próprio>`.
4. Se o nome nasceu sem resolver: `setResolver({ label, registryAddress: ETH Registry, resolverAddress })`.
Gás observado: registro ~0,68M; resolver ~0,79M; `setData` ~0,59M.

### 4.3 Registros
Os setters do PermissionedResolver recebem o **nome DNS-codificado** (`bytes`), não o `bytes32 node`:
- `setData(bytes name, string key, bytes value)`
- `setAddress(bytes name, uint256 coinType, bytes addressBytes)` (coinType 60 = ETH)
- `setText(bytes name, string key, string value)`
Papéis são por **instância de resolver**; só quem tem o papel grava (outra carteira reverte — provado).

### 4.4 Nomes do MVP (dados de exemplo — Q12)
| Nome | Endereço | `payment-preference` |
|---|---|---|
| `<pai>.eth` | dono | `[LINK, USDC]` |
| `padaria.<pai>.eth` | recebedor A | `[LINK]` |
| `grafica.<pai>.eth` | recebedor B | `[USDC]` (sem swap) |
| `golpista.<pai>.eth` | recebedor C (não aprovado) | `[LINK]` |
O script `seed` cria os subnomes (Opção A) com `setAddress` + `setData`.

## 5. Armadilhas

| # | Armadilha | Regra |
|---|---|---|
| 1 | O endereço do UniversalResolver varia entre as páginas de doc | Usar `chain.contracts.ensUniversalResolver.address` do `ensjs` |
| 2 | Tokens "readiness" não são aceitos pelo registrador | Pagar em MockUSDC |
| 3 | Initializer do resolver errado reverte sem dados | Ver 4.1 |
| 4 | Setters usam nome DNS, não `node` | `toHex(packetToBytes(nome))` |
| 5 | ENSIP-24/31 são drafts | Plano B: text record com o mesmo formato (Q4) |
| 6 | Escrita com `gas` explícito não simula; a falha só aparece no recibo | Conferir `receipt.status` e reler o valor |
| 7 | Normalização | Normalizar nomes (ENSIP-15, `normalize` do viem) antes de resolver |

## 6. Testes de integração obrigatórios (F4)

| Teste | Esperado |
|---|---|
| `padaria.<pai>.eth` | endereço do recebedor A |
| Preferência do `padaria` | `[{11155111, LINK}]` |
| Subnome inexistente | sem endereço → `NO_ADDRESS` |
| Registro malformado (gravar bytes truncados num subnome de teste) | decodifica como `[]` e registra `malformed` |
| Plano B: preferência só em text record | lida pelo adapter |
| Outra carteira tenta `setData` | recibo `reverted`, valor inalterado |

## 7. Requisitos do prêmio ENS a lembrar
Uso real de nomes ENS no fluxo (resolução + preferência), demo funcional com **link ao vivo** (o vídeo sozinho não basta), código público e texto explicando o uso do ENS. A trilha valoriza criatividade, não só leitura de endereço: destacar `payment-preference` e subnomes por records.
