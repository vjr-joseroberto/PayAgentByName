import { expect } from 'chai';
import { ethers } from 'hardhat';
import { time } from '@nomicfoundation/hardhat-network-helpers';

const id = (s: string) => ethers.id(s);
const USDC = (n: number) => BigInt(Math.round(n * 1e6));

async function setup() {
  const [treasury, payee, attacker, other] = await ethers.getSigners();
  const Token = await ethers.getContractFactory('TestToken');
  const usdc = await Token.deploy('USD Coin', 'USDC', 6);
  const dai = await Token.deploy('Dai', 'DAI', 18);
  const Router = await ethers.getContractFactory('PaymentRouter');
  const router = await Router.deploy(treasury.address, [other.address]); // `other` = alvo de swap permitido (só p/ testes de allowlist)
  await usdc.mint(treasury.address, USDC(1000));
  await usdc.connect(treasury).approve(await router.getAddress(), USDC(100)); // allowance = teto global
  await router.connect(treasury).setLimits(await usdc.getAddress(), USDC(50), USDC(80));
  await router.connect(treasury).approvePayee(payee.address, id('padaria.eth'), [await usdc.getAddress()]);
  return { treasury, payee, attacker, other, usdc, dai, router };
}
const pay = (c: any, inv: string, payee: string, token: string, amt: bigint) =>
  c.router.connect(c.treasury).pay(id(inv), payee, token, amt, token, 0, ethers.ZeroAddress, '0x');

describe('PaymentRouter — regras (unitário, EVM local)', () => {
  it('só a tesouraria chama funções de governança e pagamento', async () => {
    const c = await setup();
    const r = c.router.connect(c.attacker);
    const usdc = await c.usdc.getAddress();
    await expect(r.approvePayee(c.attacker.address, id('x'), [usdc])).to.be.revertedWithCustomError(c.router, 'OnlyTreasury');
    await expect(r.revokePayee(c.payee.address)).to.be.revertedWithCustomError(c.router, 'OnlyTreasury');
    await expect(r.setLimits(usdc, 1, 1)).to.be.revertedWithCustomError(c.router, 'OnlyTreasury');
    await expect(r.pay(id('i'), c.payee.address, usdc, 1, usdc, 0, ethers.ZeroAddress, '0x')).to.be.revertedWithCustomError(c.router, 'OnlyTreasury');
  });

  it('paga recebedor aprovado no mesmo token e emite evento', async () => {
    const c = await setup();
    const usdc = await c.usdc.getAddress();
    await expect(pay(c, 'f1', c.payee.address, usdc, USDC(10)))
      .to.emit(c.router, 'Paid').withArgs(id('f1'), c.payee.address, usdc, USDC(10), usdc, USDC(10));
    expect(await c.usdc.balanceOf(c.payee.address)).to.equal(USDC(10));
    expect(await c.usdc.balanceOf(await c.router.getAddress())).to.equal(0n);
  });

  it('recusa recebedor não aprovado (atacante)', async () => {
    const c = await setup();
    await expect(pay(c, 'f1', c.attacker.address, await c.usdc.getAddress(), USDC(1)))
      .to.be.revertedWithCustomError(c.router, 'PayeeNotApproved');
    expect(await c.usdc.balanceOf(c.attacker.address)).to.equal(0n);
  });

  it('recusa token que o recebedor não aceita', async () => {
    const c = await setup();
    const dai = await c.dai.getAddress();
    await expect(c.router.connect(c.treasury).pay(id('f1'), c.payee.address, dai, 1, dai, 0, ethers.ZeroAddress, '0x'))
      .to.be.revertedWithCustomError(c.router, 'TokenNotAccepted');
  });

  it('recusa fatura duplicada', async () => {
    const c = await setup();
    const usdc = await c.usdc.getAddress();
    await pay(c, 'f1', c.payee.address, usdc, USDC(5));
    await expect(pay(c, 'f1', c.payee.address, usdc, USDC(5))).to.be.revertedWithCustomError(c.router, 'InvoiceAlreadyPaid');
  });

  it('recusa valor acima do teto por pagamento', async () => {
    const c = await setup();
    await expect(pay(c, 'f1', c.payee.address, await c.usdc.getAddress(), USDC(51)))
      .to.be.revertedWithCustomError(c.router, 'ExceedsPerPaymentCap');
  });

  it('recusa acima do teto diário e libera no dia seguinte', async () => {
    const c = await setup();
    const usdc = await c.usdc.getAddress();
    await pay(c, 'f1', c.payee.address, usdc, USDC(50));
    await expect(pay(c, 'f2', c.payee.address, usdc, USDC(40))).to.be.revertedWithCustomError(c.router, 'ExceedsDailyCap');
    await time.increase(24 * 3600 + 1);
    await expect(pay(c, 'f3', c.payee.address, usdc, USDC(40))).to.emit(c.router, 'Paid');
  });

  it('recusa quando o limite do token não foi configurado', async () => {
    const c = await setup();
    const dai = await c.dai.getAddress();
    await c.router.connect(c.treasury).approvePayee(c.payee.address, id('padaria.eth'), [dai]);
    await expect(c.router.connect(c.treasury).pay(id('f9'), c.payee.address, dai, 1, dai, 0, ethers.ZeroAddress, '0x'))
      .to.be.revertedWithCustomError(c.router, 'LimitNotSet');
  });

  it('o teto global é a allowance: acima dela a transferência reverte', async () => {
    const c = await setup();
    const usdc = await c.usdc.getAddress();
    await c.router.connect(c.treasury).setLimits(usdc, USDC(200), USDC(500));
    await expect(pay(c, 'f1', c.payee.address, usdc, USDC(150))).to.be.reverted; // allowance = 100
  });

  it('revogar o recebedor bloqueia novos pagamentos', async () => {
    const c = await setup();
    await c.router.connect(c.treasury).revokePayee(c.payee.address);
    await expect(pay(c, 'f1', c.payee.address, await c.usdc.getAddress(), USDC(1))).to.be.revertedWithCustomError(c.router, 'PayeeNotApproved');
  });

  it('swap só em alvo permitido', async () => {
    const c = await setup();
    const usdc = await c.usdc.getAddress();
    const dai = await c.dai.getAddress();
    await c.router.connect(c.treasury).approvePayee(c.payee.address, id('padaria.eth'), [dai]);
    await expect(
      c.router.connect(c.treasury).pay(id('s1'), c.payee.address, usdc, USDC(5), dai, 0, c.attacker.address, '0x'),
    ).to.be.revertedWithCustomError(c.router, 'SwapTargetNotAllowed');
  });
});
