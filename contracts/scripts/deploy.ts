import { ethers } from 'hardhat';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Alvos de swap permitidos no construtor (os mesmos da POC, validados on-chain).
const TARGETS = [
  '0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E', // SwapRouter02 (fork tests)
  '0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3', // Universal Router 2.1.2
  '0x02E5be68D46DAc0B524905bfF209cf47EE6dB2a9', // proxy sem Permit2 (legado, devolvido pela API)
  '0x0000000085E102724e78eCd2F45DC9cA239Affad', // proxy sem Permit2 (doc atual)
];

const OUT = resolve(__dirname, '..', '..', 'deployments', 'sepolia.json');

async function main() {
  const treasury = process.env.TREASURY_ADDRESS;
  if (!treasury) throw new Error('TREASURY_ADDRESS ausente no .env da raiz');

  const previous = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
  const factory = await ethers.getContractFactory('PaymentRouter');
  const router = await factory.deploy(treasury, TARGETS);
  const receipt = await router.deploymentTransaction()!.wait();
  const address = await router.getAddress();
  const onchainTreasury = await router.treasury();

  const record = {
    ...previous,
    mode: 'fresh',
    treasury,
    paymentRouter: address,
    swapTargets: TARGETS,
    deployTx: receipt!.hash,
    block: receipt!.blockNumber,
    gasUsed: receipt!.gasUsed.toString(),
    deployedAt: new Date().toISOString(),
  };
  mkdirSync(resolve(__dirname, '..', '..', 'deployments'), { recursive: true });
  writeFileSync(OUT, JSON.stringify(record, null, 2));
  console.log('PaymentRouter', address, '| treasury()', onchainTreasury, '| gas', receipt!.gasUsed.toString());
  if (onchainTreasury.toLowerCase() !== treasury.toLowerCase()) throw new Error('treasury() não confere');
}

main().catch((e) => { console.error(e); process.exit(1); });
