import { ethers } from 'hardhat';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const STATE = resolve(__dirname, '..', '..', '.state.json');
async function main() {
  const state = JSON.parse(readFileSync(STATE, 'utf8'));
  if (!state.treasury) throw new Error('rode o P1 antes (state.treasury ausente)');
  const targets = [
    '0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E', // SwapRouter02
    '0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3', // Universal Router 2.1.2
    '0x02E5be68D46DAc0B524905bfF209cf47EE6dB2a9', // proxy sem Permit2 (legado, o que a API devolve na Sepolia)
    '0x0000000085E102724e78eCd2F45DC9cA239Affad', // proxy sem Permit2 (atual na doc)
  ];
  const f = await ethers.getContractFactory('PaymentRouter');
  const router = await f.deploy(state.treasury, targets);
  const rc = await router.deploymentTransaction()!.wait();
  const addr = await router.getAddress();
  console.log('PaymentRouter', addr, 'treasury', state.treasury, 'gas', rc!.gasUsed.toString());
  state.paymentRouter = addr;
  writeFileSync(STATE, JSON.stringify(state, null, 2));
}
main().catch((e) => { console.error(e); process.exit(1); });
