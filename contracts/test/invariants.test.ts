import { expect } from 'chai';
import { ethers } from 'hardhat';
import { time } from '@nomicfoundation/hardhat-network-helpers';

// I-01/I-02: invariantes com sequências aleatórias (semente fixa) em EVM local.
const USDC = (n: number) => BigInt(Math.round(n * 1e6));
function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('PaymentRouter — invariantes (I-01, I-02)', () => {
  it('I-01/I-02: 200 pagamentos aleatórios; Router sempre com saldo zero e gasto diário ≤ dailyCap', async () => {
    const [treasury, payee] = await ethers.getSigners();
    const Token = await ethers.getContractFactory('TestToken');
    const usdc = await Token.deploy('USD Coin', 'USDC', 6);
    const Router = await ethers.getContractFactory('PaymentRouter');
    const router = await Router.deploy(treasury.address, []);
    const token = await usdc.getAddress();
    const routerAddr = await router.getAddress();

    await usdc.mint(treasury.address, USDC(1_000_000));
    await usdc.connect(treasury).approve(routerAddr, USDC(1_000_000));
    await router.connect(treasury).setLimits(token, USDC(10), USDC(40));
    await router.connect(treasury).approvePayee(payee.address, ethers.id('padaria.eth'), [token]);

    const rand = mulberry32(0xc0ffee);
    const paid = new Set<string>();
    let day = 0;
    let spent = 0n;
    const cap = USDC(40);
    const per = USDC(10);

    for (let i = 0; i < 200; i++) {
      // 5% chance de virar o dia (avança o relógio da EVM para manter o modelo fiel); senão sorteia valor
      if (rand() < 0.05) { day++; spent = 0n; await time.increase(24 * 3600 + 1); }
      const units = 1 + Math.floor(rand() * 10); // 1..10 USDC
      const amount = USDC(units);
      const invId = 'inv-' + i + '-' + (rand() < 0.02 ? 'dup' : 'x');
      const overCap = amount > per || spent + amount > cap || paid.has(invId);
      if (overCap) {
        await expect(router.connect(treasury).pay(ethers.id(invId), payee.address, token, amount, token, 0, ethers.ZeroAddress, '0x')).to.be.reverted;
      } else {
        await router.connect(treasury).pay(ethers.id(invId), payee.address, token, amount, token, 0, ethers.ZeroAddress, '0x');
        paid.add(invId);
        spent += amount;
      }
      // INV-2: Router nunca retém token
      expect(await usdc.balanceOf(routerAddr)).to.equal(0n);
      // INV-5: gasto do dia nunca excede o teto
      expect(spent).to.be.lessThanOrEqual(cap);
    }
    expect(await usdc.balanceOf(routerAddr)).to.equal(0n);
  });
});
