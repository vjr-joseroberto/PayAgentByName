import {
  GuardController,
  MetaTransactionSigner,
  TxAction,
  GUARD_CONTROLLER_FUNCTION_SELECTORS as GSEL,
  metaTxDeadlineFor,
  txIdFromReceipt,
  type MetaTxParams,
} from '@bloxchain/sdk';
import { encodeFunctionData, keccak256, parseAbi, recoverTypedDataAddress, toBytes, toFunctionSelector, type Address, type Hex } from 'viem';
import { config } from '../config.js';
import { chain, publicClient, walletFor, addressOf, type Role } from './chain.js';
import { ROUTER_ABI, ROUTER_ERRORS_ABI } from './router.js';

export const TREASURY = config.addresses.treasury as Address;
export const ROUTER = config.addresses.router as Address;

const GAS = 80_000_000n;
export const INNER_GAS = 40_000_000n;
export const PAY_INNER_GAS = 60_000_000n;

export const SIG = {
  pay: 'pay(bytes32,address,address,uint256,address,uint256,address,bytes)',
  approvePayee: 'approvePayee(address,bytes32,address[])',
  setLimits: 'setLimits(address,uint256,uint256)',
  approve: 'approve(address,uint256)',
} as const;

export const SEL = Object.fromEntries(
  Object.entries(SIG).map(([k, v]) => [k, toFunctionSelector(v)]),
) as Record<keyof typeof SIG, Hex>;

const OPNAME = { pay: 'ROUTER_PAY', approvePayee: 'ROUTER_APPROVE_PAYEE', setLimits: 'ROUTER_SET_LIMITS', approve: 'TOKEN_APPROVE' } as const;
const opType = (k: keyof typeof SIG) => keccak256(toBytes(OPNAME[k]));

export const argsOf = (calldata: Hex): Hex => `0x${calldata.slice(10)}` as Hex;

export const guard = (role: Role) => new GuardController(publicClient, walletFor(role), TREASURY, chain);

const APPROVE_PAYEE_ABI = parseAbi(['function approvePayee(address payee, bytes32 ensNode, address[] tokens)']);

export type OneSignatureResult = { hash: Hex; receipt: Awaited<ReturnType<GuardController['waitForTransactionAndAssertInner']>> };

/** One-signature path: `signerRole` signs, the broadcaster submits `requestAndApproveExecution`. */
export async function oneSignature(
  signerRole: Role,
  key: keyof typeof SIG,
  target: Address,
  argsWithoutSelector: Hex,
  gasLimit: bigint = INNER_GAS,
  errorAbi = ROUTER_ERRORS_ABI,
): Promise<OneSignatureResult> {
  const g = guard(signerRole);
  const signerAddress = addressOf(signerRole);
  const params = await g.createMetaTxParams(
    TREASURY,
    GSEL.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
    TxAction.SIGN_META_REQUEST_AND_APPROVE,
    await metaTxDeadlineFor(publicClient, 900n),
    0n,
    signerAddress,
  );
  const unsigned = await g.generateUnsignedMetaTransactionForNew(
    signerAddress,
    target,
    0n,
    gasLimit,
    opType(key),
    SEL[key],
    argsWithoutSelector,
    params,
  );
  const signer = new MetaTransactionSigner(publicClient, walletFor(signerRole), TREASURY, chain);
  const signed = await signer.signMetaTransactionWithWallet(unsigned);

  const broadcaster = guard('BROADCASTER');
  const res = await broadcaster.requestAndApproveExecution(signed, { from: addressOf('BROADCASTER'), gas: GAS });
  try {
    const receipt = await broadcaster.waitForTransactionAndAssertInner(res, { abi: errorAbi as never });
    return { hash: res.hash as Hex, receipt };
  } catch (e) {
    (e as { txHash?: Hex }).txHash = res.hash as Hex;
    throw e;
  }
}

/** `pay` by the agent (One signature). Errors from the inner Router call surface as InnerTransactionFailedError. */
export function pay(args: {
  invoiceId: Hex;
  payee: Address;
  tokenIn: Address;
  amountIn: bigint;
  tokenOut: Address;
  minOut: bigint;
  swapTarget: Address;
  swapData: Hex;
}): Promise<OneSignatureResult> {
  const data = argsOf(
    encodeFunctionData({
      abi: ROUTER_ABI,
      functionName: 'pay',
      args: [args.invoiceId, args.payee, args.tokenIn, args.amountIn, args.tokenOut, args.minOut, args.swapTarget, args.swapData],
    }),
  );
  return oneSignature('AGENT', 'pay', ROUTER, data, PAY_INNER_GAS, ROUTER_ERRORS_ABI);
}

/** Agent requests a payee approval (Delayed release). Returns the on-chain txId. */
export async function requestPayeeReview(payee: Address, ensNode: Hex, tokens: Address[]): Promise<{ txId: bigint; hash: Hex }> {
  const data = argsOf(encodeFunctionData({ abi: APPROVE_PAYEE_ABI, functionName: 'approvePayee', args: [payee, ensNode, tokens] }));
  const g = guard('AGENT');
  const res = await g.executeWithTimeLock(ROUTER, 0n, SEL.approvePayee, data, INNER_GAS, opType('approvePayee'), {
    from: addressOf('AGENT'),
    gas: GAS,
  });
  let receipt: Awaited<ReturnType<GuardController['waitForTransactionAndAssertInner']>>;
  try {
    receipt = await g.waitForTransactionAndAssertInner(res);
  } catch (e) {
    (e as { txHash?: Hex }).txHash = res.hash as Hex;
    throw e;
  }
  const txId = txIdFromReceipt(receipt, { address: TREASURY });
  if (txId === undefined) throw new Error('could not read txId from receipt');
  return { txId, hash: res.hash as Hex };
}

export type SerializedMetaTxParams = {
  chainId: string;
  nonce: string;
  handlerContract: Address;
  handlerSelector: Hex;
  action: number;
  deadline: string;
  maxGasPrice: string;
  signer: Address;
};

export function serializeParams(p: MetaTxParams): SerializedMetaTxParams {
  return {
    chainId: p.chainId.toString(),
    nonce: p.nonce.toString(),
    handlerContract: p.handlerContract,
    handlerSelector: p.handlerSelector,
    action: Number(p.action),
    deadline: p.deadline.toString(),
    maxGasPrice: p.maxGasPrice.toString(),
    signer: p.signer,
  };
}

export function reviveParams(p: SerializedMetaTxParams): MetaTxParams {
  return {
    chainId: BigInt(p.chainId),
    nonce: BigInt(p.nonce),
    handlerContract: p.handlerContract,
    handlerSelector: p.handlerSelector,
    action: Number(p.action) as TxAction,
    deadline: BigInt(p.deadline),
    maxGasPrice: BigInt(p.maxGasPrice),
    signer: p.signer,
  };
}

export type ReviewAction = 'approve' | 'cancel';

export type ReviewTypedData = {
  domain: { name: string; version: string; chainId: number; verifyingContract: Address };
  types: Record<string, ReadonlyArray<{ name: string; type: string }>>;
  primaryType: string;
  message: Record<string, unknown>;
  expectedSigner: Address;
};

/** Build the EIP-712 payload the reviewer signs in MetaMask. */
export async function buildReviewTypedData(txId: bigint, action: ReviewAction): Promise<{ typedData: ReviewTypedData; params: SerializedMetaTxParams }> {
  const reviewer = guard('REVIEWER');
  const isApprove = action === 'approve';
  const handler = isApprove ? GSEL.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR : GSEL.CANCEL_TIMELOCK_EXECUTION_META_SELECTOR;
  const txAction = isApprove ? TxAction.SIGN_META_APPROVE : TxAction.SIGN_META_CANCEL;
  const params = await reviewer.createMetaTxParams(
    TREASURY,
    handler,
    txAction,
    await metaTxDeadlineFor(publicClient, 900n),
    0n,
    addressOf('REVIEWER'),
  );
  const unsigned = await reviewer.generateUnsignedMetaTransactionForExisting(txId, params);
  const signer = new MetaTransactionSigner(publicClient, undefined, TREASURY, chain);
  const typed = await signer.buildTypedData(unsigned);
  // Browser wallets (and viem) derive EIP712Domain themselves; the signed `types` must not include it.
  const { EIP712Domain: _domainType, ...signableTypes } = typed.types;
  return {
    typedData: {
      domain: typed.domain,
      types: signableTypes,
      primaryType: typed.primaryType,
      message: typed.message,
      expectedSigner: addressOf('REVIEWER'),
    },
    params: serializeParams(params),
  };
}

/** Verify the browser signature and let the broadcaster submit the meta-approval/cancellation. */
export async function submitReviewSignature(args: {
  txId: bigint;
  action: ReviewAction;
  signature: Hex;
  params: SerializedMetaTxParams;
}): Promise<{ hash: Hex; receipt: Awaited<ReturnType<GuardController['waitForTransactionAndAssertInner']>> }> {
  const reviewer = guard('REVIEWER');
  const unsigned = await reviewer.generateUnsignedMetaTransactionForExisting(args.txId, reviveParams(args.params));
  const signer = new MetaTransactionSigner(publicClient, undefined, TREASURY, chain);
  const typed = await signer.buildTypedData(unsigned);

  const { EIP712Domain: _domainType, ...signableTypes } = typed.types;
  const recovered = await recoverTypedDataAddress({
    domain: typed.domain,
    types: signableTypes,
    primaryType: typed.primaryType,
    message: typed.message,
    signature: args.signature,
  } as never);
  if (recovered.toLowerCase() !== addressOf('REVIEWER').toLowerCase()) {
    throw new Error(`signature signer ${recovered} is not the reviewer`);
  }

  const signed = await signer.createSignedMetaTransactionWithSignature(unsigned, args.signature);
  const broadcaster = guard('BROADCASTER');
  const res =
    args.action === 'approve'
      ? await broadcaster.approveTimeLockExecutionWithMetaTx(signed, { from: addressOf('BROADCASTER'), gas: GAS })
      : await broadcaster.cancelTimeLockExecutionWithMetaTx(signed, { from: addressOf('BROADCASTER'), gas: GAS });
  try {
    const receipt = await broadcaster.waitForTransactionAndAssertInner(res);
    return { hash: res.hash as Hex, receipt };
  } catch (e) {
    (e as { txHash?: Hex }).txHash = res.hash as Hex;
    throw e;
  }
}

export async function readTransaction(txId: bigint) {
  return guard('OWNER').getTransaction(txId);
}
