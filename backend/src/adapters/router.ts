import { parseAbi, type Address, type Hex } from 'viem';
import { config } from '../config.js';
import { publicClient } from './chain.js';

export const ROUTER_ABI = parseAbi([
  'function pay(bytes32 invoiceId, address payee, address tokenIn, uint256 amountIn, address tokenOut, uint256 minOut, address swapTarget, bytes swapData) returns (uint256)',
  'function payees(address payee) view returns (bool approved, bytes32 ensNode)',
  'function acceptsToken(address payee, address token) view returns (bool)',
  'function invoicePaid(bytes32 invoiceId) view returns (bool)',
  'function maxPerPayment(address token) view returns (uint256)',
  'function dailyCap(address token) view returns (uint256)',
  'function spentOnDay(address token, uint256 day) view returns (uint256)',
  'function swapTargetAllowed(address target) view returns (bool)',
  'function treasury() view returns (address)',
  'event Paid(bytes32 indexed invoiceId, address indexed payee, address tokenIn, uint256 amountIn, address tokenOut, uint256 amountOut)',
  'event PayeeApproved(address indexed payee, bytes32 indexed ensNode, address[] tokens)',
]);

export const ERC20_ABI = parseAbi([
  'function balanceOf(address owner) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)',
]);

export const ROUTER_ERRORS_ABI = parseAbi([
  'error OnlyTreasury()',
  'error PayeeNotApproved(address payee)',
  'error TokenNotAccepted(address payee, address token)',
  'error InvoiceAlreadyPaid(bytes32 invoiceId)',
  'error LimitNotSet(address token)',
  'error ExceedsPerPaymentCap(uint256 amount, uint256 cap)',
  'error ExceedsDailyCap(uint256 spentAfter, uint256 cap)',
  'error SwapTargetNotAllowed(address target)',
  'error SwapFailed(bytes reason)',
  'error InsufficientOutput(uint256 received, uint256 minOut)',
  'error ZeroAddress()',
]);

const router = config.addresses.router as Address;

export async function readPayee(payee: Address): Promise<{ approved: boolean; ensNode: Hex }> {
  const [approved, ensNode] = await publicClient.readContract({ address: router, abi: ROUTER_ABI, functionName: 'payees', args: [payee] });
  return { approved, ensNode };
}

export async function readAcceptsToken(payee: Address, token: Address): Promise<boolean> {
  return publicClient.readContract({ address: router, abi: ROUTER_ABI, functionName: 'acceptsToken', args: [payee, token] });
}

export async function readInvoicePaid(invoiceId: Hex): Promise<boolean> {
  return publicClient.readContract({ address: router, abi: ROUTER_ABI, functionName: 'invoicePaid', args: [invoiceId] });
}

export async function readCaps(token: Address): Promise<{ maxPerPayment: bigint; dailyCap: bigint }> {
  const [maxPerPayment, dailyCap] = await Promise.all([
    publicClient.readContract({ address: router, abi: ROUTER_ABI, functionName: 'maxPerPayment', args: [token] }),
    publicClient.readContract({ address: router, abi: ROUTER_ABI, functionName: 'dailyCap', args: [token] }),
  ]);
  return { maxPerPayment, dailyCap };
}

export async function readSpentToday(token: Address): Promise<bigint> {
  const block = await publicClient.getBlock({ blockTag: 'latest' });
  const day = block.timestamp / 86_400n;
  return publicClient.readContract({ address: router, abi: ROUTER_ABI, functionName: 'spentOnDay', args: [token, day] });
}

export async function readSwapTargetAllowed(target: Address): Promise<boolean> {
  return publicClient.readContract({ address: router, abi: ROUTER_ABI, functionName: 'swapTargetAllowed', args: [target] });
}

export async function readTokenBalance(token: Address, owner: Address): Promise<bigint> {
  return publicClient.readContract({ address: token, abi: ERC20_ABI, functionName: 'balanceOf', args: [owner] });
}

export async function readAllowance(token: Address, owner: Address, spender: Address): Promise<bigint> {
  return publicClient.readContract({ address: token, abi: ERC20_ABI, functionName: 'allowance', args: [owner, spender] });
}

export async function readRouterTreasury(): Promise<Address> {
  return publicClient.readContract({ address: router, abi: ROUTER_ABI, functionName: 'treasury' });
}
