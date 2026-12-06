import official from '@bloxchain/contracts/official-deployed-addresses.json';

// Bloxchain (catálogo createx-v1.1.0, igual em todas as redes oficiais)
const cat: any = (official as any).catalog ?? {};
export const BLOX = {
  chainId: 11155111,
  network: (official as any).networks.sepolia,
  catalog: cat,
};

// ENSv2 na Sepolia (docs.ens.domains/learn/deployments)
export const ENS = {
  universalResolverV2: '0x24e1d8e068620b647ca097f961a61055f4f42d72',
  ethRegistrar: '0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3',
  ethRegistry: '0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4',
  rootRegistry: '0xb458d6a3a77919449d03e7a6903c26827c1ec43f',
  permissionedResolverImpl: '0x115eb53f0c60696633855f90b138178fb40b2b2c',
  publicResolverV2: '0xdc4a563d00f5c3012b699794eb9e13a561be386f',
  verifiableFactory: '0xda70306c98e97ece36f997a21368e53298572991',
  userRegistryImpl: '0x0822d199699f0a9d378617817a1439663234a126',
  rentPriceOracle: '0x8196665d4ca7488b6474a9ec8e7d2719fb42263a',
  mockUSDC_deployments: '0x240b0316df57887dbbe58b586508b19e633a14aa',
  mockDAI_deployments: '0xf6fac8a58a0be13b9197f27c41b73162fe32572b',
  testUSDC_readiness: '0x16f95d91dba7da3aca778ec053df0ff6c6a8aa8e',
  testDAI_readiness: '0x278053acc97888e63ec81c80fec641bf0bf19664',
} as const;

// Uniswap na Sepolia
export const UNI = {
  universalRouter212: '0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3',
  permit2: '0x000000000022D473030F116dDEE9F6B43aC78BA3', // endereço canônico (verificar)
  v3Factory: '0x0227628f3F023bb0B980b67D528571c95c6DaC1c', // [NV] conferir
  weth: '0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14', // [NV] conferir
  circleUSDC: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238', // citado na doc do ENS
} as const;
