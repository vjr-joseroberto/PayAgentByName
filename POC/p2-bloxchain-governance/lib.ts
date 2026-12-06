import {
  GuardController, RuntimeRBAC, MetaTransactionSigner, TxAction, EngineBlox,
  GUARD_CONTROLLER_FUNCTION_SELECTORS as GSEL, GUARD_CONTROLLER_OPERATION_TYPES as GOP,
  RUNTIME_RBAC_FUNCTION_SELECTORS as RSEL, RUNTIME_RBAC_OPERATION_TYPES as ROP,
  metaTxDeadlineFor, resolveOfficialNetwork, getOfficialAddress,
} from '@bloxchain/sdk';
import official from '@bloxchain/contracts/official-deployed-addresses.json' with { type: 'json' };
import { encodeAbiParameters, keccak256, toBytes, toFunctionSelector, type Address, type Hex } from 'viem';
import { chain, publicClient, walletFor, account } from '../shared/clients';
import { readState } from '../shared/state';
import type { Role } from '../shared/env';

export { TxAction, EngineBlox, GSEL, GOP, RSEL, ROP };

const net = resolveOfficialNetwork(official as any, 11155111);
export const GUARD_DEFS = getOfficialAddress(net, 'GuardControllerDefinitions') as Address;
export const RBAC_DEFS = getOfficialAddress(net, 'RuntimeRBACDefinitions') as Address;

export const treasury = (): Address => {
  const t = readState().treasury as Address | undefined;
  if (!t) throw new Error('treasury ausente: rode o P1');
  return t;
};
export const routerAddr = (): Address => {
  const r = readState().paymentRouter as Address | undefined;
  if (!r) throw new Error('paymentRouter ausente: faça o deploy do P7');
  return r;
};

export const gc = (role: Role) => new GuardController(publicClient, walletFor(role), treasury(), chain);
export const rbac = (role: Role) => new RuntimeRBAC(publicClient, walletFor(role), treasury(), chain);
export const addr = (role: Role) => account(role).address;

// Assinaturas e seletores do PaymentRouter + approve do token
export const SIG = {
  pay: 'pay(bytes32,address,address,uint256,address,uint256,address,bytes)',
  approvePayee: 'approvePayee(address,bytes32,address[])',
  setLimits: 'setLimits(address,uint256,uint256)',
  approve: 'approve(address,uint256)',
} as const;
export const SEL = Object.fromEntries(Object.entries(SIG).map(([k, v]) => [k, toFunctionSelector(v)])) as Record<keyof typeof SIG, Hex>;
export const OPNAME = { pay: 'ROUTER_PAY', approvePayee: 'ROUTER_APPROVE_PAYEE', setLimits: 'ROUTER_SET_LIMITS', approve: 'TOKEN_APPROVE' } as const;
export const opType = (k: keyof typeof SIG) => keccak256(toBytes(OPNAME[k]));
export const roleHash = (name: string) => keccak256(toBytes(name)) as Hex;
export const bit = (...a: TxAction[]) => a.reduce((m, x) => m | (1 << x), 0);

/** Assina com o digest EIP-712 do contrato (nunca EIP-191). */
export async function sign(signerRole: Role, unsigned: any) {
  return new MetaTransactionSigner(publicClient, walletFor(signerRole), treasury(), chain).signMetaTransactionWithWallet(unsigned);
}

export const INNER_GAS = 40_000_000n; // teto de gás repassado à chamada interna (regime de gás alto da Sepolia)
const GAS = 80_000_000n; // Sepolia raised-gas: gravar estado custa muito mais que o normal (8M deu out-of-gas)

/** Lote de configuração (guard ou role): dono assina, broadcaster envia. Confere o status interno. */
export async function configBatch(kind: 'guard' | 'role', executionParams: Hex) {
  const g = gc('OWNER');
  const handler = kind === 'guard' ? GSEL.GUARD_CONFIG_BATCH_META_SELECTOR : RSEL.ROLE_CONFIG_BATCH_META_SELECTOR;
  const exec = kind === 'guard' ? GSEL.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR : RSEL.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR;
  const op = kind === 'guard' ? GOP.CONTROLLER_CONFIG_BATCH : ROP.ROLE_CONFIG_BATCH;
  const params = await g.createMetaTxParams(treasury(), handler, TxAction.SIGN_META_REQUEST_AND_APPROVE, await metaTxDeadlineFor(publicClient, 900n), 0n, addr('OWNER'));
  const unsigned = await g.generateUnsignedMetaTransactionForNew(addr('OWNER'), treasury(), 0n, 3_000_000n, op, exec, executionParams, params);
  const signed = await sign('OWNER', unsigned);
  const b = kind === 'guard' ? gc('BROADCASTER') : rbac('BROADCASTER');
  const res = kind === 'guard'
    ? await (b as GuardController).guardConfigBatchRequestAndApprove(signed, { from: addr('BROADCASTER'), gas: GAS })
    : await (b as RuntimeRBAC).roleConfigBatchRequestAndApprove(signed, { from: addr('BROADCASTER'), gas: GAS });
  return b.waitForTransactionAndAssertInner(res);
}

/** "One signature": assina `signerRole`, envia o broadcaster (requestAndApproveExecution). */
export async function oneSignature(signerRole: Role, key: keyof typeof SIG, target: Address, args: Hex, gasLimit = INNER_GAS) {
  const g = gc(signerRole);
  const params = await g.createMetaTxParams(treasury(), GSEL.REQUEST_AND_APPROVE_EXECUTION_SELECTOR, TxAction.SIGN_META_REQUEST_AND_APPROVE, await metaTxDeadlineFor(publicClient, 900n), 0n, addr(signerRole));
  const unsigned = await g.generateUnsignedMetaTransactionForNew(addr(signerRole), target, 0n, gasLimit, opType(key), SEL[key], args, params);
  const signed = await sign(signerRole, unsigned);
  const b = gc('BROADCASTER');
  const res = await b.requestAndApproveExecution(signed, { from: addr('BROADCASTER'), gas: GAS });
  return { b, res };
}

export const argsOf = (calldata: Hex): Hex => `0x${calldata.slice(10)}` as Hex;
export { encodeAbiParameters };

export const OUTER_GAS = GAS;

/** Agente pede (Delayed release) e revisor aprova por assinatura. Devolve o txId. */
export async function approvePayeeFlow(payee: Address, ensNode: Hex, tokens: Address[]) {
  const { encodeFunctionData, parseAbi } = await import('viem');
  const { txIdFromReceipt } = await import('@bloxchain/sdk');
  const abi = parseAbi(['function approvePayee(address,bytes32,address[])']);
  const data = argsOf(encodeFunctionData({ abi, functionName: 'approvePayee', args: [payee, ensNode, tokens] }));
  const g = gc('AGENT');
  const res = await g.executeWithTimeLock(routerAddr(), 0n, SEL.approvePayee, data, INNER_GAS, opType('approvePayee'), { from: addr('AGENT'), gas: GAS });
  const txId = txIdFromReceipt(await g.waitForTransactionAndAssertInner(res), { address: treasury() })!;
  const rv = gc('REVIEWER');
  const params = await rv.createMetaTxParams(treasury(), GSEL.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR, TxAction.SIGN_META_APPROVE, await metaTxDeadlineFor(publicClient, 900n), 0n, addr('REVIEWER'));
  const signed = await sign('REVIEWER', await rv.generateUnsignedMetaTransactionForExisting(txId, params));
  const b = gc('BROADCASTER');
  await b.waitForTransactionAndAssertInner(await b.approveTimeLockExecutionWithMetaTx(signed, { from: addr('BROADCASTER'), gas: GAS }));
  return txId;
}
