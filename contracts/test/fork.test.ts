import { expect } from 'chai';
import { ethers, network } from 'hardhat';

// Contratos REAIS na Sepolia (fork). Nenhum mock de DEX.
const WETH = '0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14';
const USDC = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238'; // Circle
const SWAP_ROUTER02 = '0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E';
const id = (s: string) => ethers.id(s);

const swapIface = new ethers.Interface([
  'function exactInputSingle((address tokenIn,address tokenOut,uint24 fee,address recipient,uint256 amountIn,uint256 amountOutMinimum,uint160 sqrtPriceLimitX96)) payable returns (uint256)',
]);
const swapData = (recipient: string, amountIn: bigint, minOut: bigint) =>
  swapIface.encodeFunctionData('exactInputSingle', [[WETH, USDC, 500, recipient, amountIn, minOut, 0]]);

describe('PaymentRouter — guarda de swap (fork Sepolia, Uniswap real)', function () {
  this.timeout(300_000);
  before(function () {
    if (!process.env.FORK) this.skip();
  });

  async function setup() {
    const [treasury, payee, attacker] = await ethers.getSigners();
    expect(network.config.chainId).to.equal(11155111);
    expect((await ethers.provider.getCode(SWAP_ROUTER02)).length).to.be.greaterThan(10, 'SwapRouter02 sem código na Sepolia');

    const weth = await ethers.getContractAt(['function deposit() payable', 'function approve(address,uint256) returns (bool)', 'function balanceOf(address) view returns (uint256)'], WETH);
    const usdc = await ethers.getContractAt(['function balanceOf(address) view returns (uint256)'], USDC);
    await weth.connect(treasury).deposit({ value: ethers.parseEther('1') });

    const router = await (await ethers.getContractFactory('PaymentRouter')).deploy(treasury.address, [SWAP_ROUTER02]);
    await weth.connect(treasury).approve(await router.getAddress(), ethers.parseEther('0.5'));
    await router.connect(treasury).setLimits(WETH, ethers.parseEther('0.1'), ethers.parseEther('0.3'));
    await router.connect(treasury).approvePayee(payee.address, id('grafica.eth'), [USDC]);
    return { treasury, payee, attacker, weth, usdc, router, routerAddr: await router.getAddress() };
  }

  it('F-01 swap honesto: recebedor recebe USDC; router não retém nada; sobra volta à tesouraria', async () => {
    const c = await setup();
    const amountIn = ethers.parseEther('0.01');
    const before = await c.usdc.balanceOf(c.payee.address);
    const wethBefore = await c.weth.balanceOf(c.treasury.address);
    const tx = await c.router.connect(c.treasury).pay(id('f1'), c.payee.address, WETH, amountIn, USDC, 1n, SWAP_ROUTER02, swapData(c.routerAddr, amountIn, 1n));
    const r = await tx.wait();
    const received = (await c.usdc.balanceOf(c.payee.address)) - before;
    console.log('      USDC recebido (6 dec):', received.toString(), '| gas:', r!.gasUsed.toString());
    expect(received).to.be.greaterThan(0n);
    expect(await c.usdc.balanceOf(c.routerAddr)).to.equal(0n);
    expect(await c.weth.balanceOf(c.routerAddr)).to.equal(0n);
    expect(wethBefore - (await c.weth.balanceOf(c.treasury.address))).to.equal(amountIn);
  });

  it('F-02 calldata MALICIOSO (saída para o atacante): reverte e o atacante não recebe nada', async () => {
    const c = await setup();
    const amountIn = ethers.parseEther('0.01');
    const atkBefore = await c.usdc.balanceOf(c.attacker.address);
    const payeeBefore = await c.usdc.balanceOf(c.payee.address);
    await expect(
      c.router.connect(c.treasury).pay(id('f2'), c.payee.address, WETH, amountIn, USDC, 1n, SWAP_ROUTER02, swapData(c.attacker.address, amountIn, 1n)),
    ).to.be.revertedWithCustomError(c.router, 'InsufficientOutput');
    expect(await c.usdc.balanceOf(c.attacker.address)).to.equal(atkBefore);
    expect(await c.usdc.balanceOf(c.payee.address)).to.equal(payeeBefore);
    expect(await c.usdc.balanceOf(c.routerAddr)).to.equal(0n);
  });

  it('F-03 minOut irreal: reverte (proteção de slippage)', async () => {
    const c = await setup();
    const amountIn = ethers.parseEther('0.01');
    await expect(
      c.router.connect(c.treasury).pay(id('f3'), c.payee.address, WETH, amountIn, USDC, 10n ** 15n, SWAP_ROUTER02, swapData(c.routerAddr, amountIn, 1n)),
    ).to.be.revertedWithCustomError(c.router, 'InsufficientOutput');
  });

  it('F-05 alvo de swap fora da lista é recusado', async () => {
    const c = await setup();
    await expect(
      c.router.connect(c.treasury).pay(id('f4'), c.payee.address, WETH, ethers.parseEther('0.01'), USDC, 1n, c.attacker.address, '0x'),
    ).to.be.revertedWithCustomError(c.router, 'SwapTargetNotAllowed');
  });

  it('F-04 teto por pagamento vale também para swaps', async () => {
    const c = await setup();
    const amountIn = ethers.parseEther('0.2');
    await expect(
      c.router.connect(c.treasury).pay(id('f5'), c.payee.address, WETH, amountIn, USDC, 1n, SWAP_ROUTER02, swapData(c.routerAddr, amountIn, 1n)),
    ).to.be.revertedWithCustomError(c.router, 'ExceedsPerPaymentCap');
  });
});
