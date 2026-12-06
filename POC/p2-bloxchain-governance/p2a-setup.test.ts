import { describe, it, expect } from 'vitest';
import {
  GuardController, RuntimeRBAC, GuardConfigActionType, RoleConfigActionType,
  encodeRegisterFunction, encodeAddTargetToWhitelist, guardConfigBatchExecutionParams,
  encodeCreateRole, encodeAddWallet, encodeAddFunctionToRole, roleConfigBatchExecutionParams, flowReadiness, formatFlowReadiness,
} from '@bloxchain/sdk';
import { publicClient } from '../shared/clients';
import {
  GUARD_DEFS, RBAC_DEFS, SEL, SIG, OPNAME, TxAction, EngineBlox, roleHash, bit, gc, rbac, addr, configBatch, routerAddr, treasury,
} from './lib';
import { ENS } from '../shared/addresses';

const USDC = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238' as const;
const AGENT_ROLE = roleHash('PAYMENT_AGENT');
const REVIEWER_ROLE = roleHash('PAYMENT_REVIEWER');
const OWNER = EngineBlox.OWNER_ROLE, BROAD = EngineBlox.BROADCASTER_ROLE;

describe('P2a — governança: schemas, whitelist, papéis e grants', () => {
  it('lê o estado inicial da tesouraria (owner/broadcaster/timelock)', async () => {
    const g = gc('OWNER');
    const roles = await rbac('OWNER').getSupportedRoles();
    console.log('papéis iniciais', roles.length);
    expect(roles).toContain(OWNER);
    expect(roles).toContain(BROAD);
  });

  it('registra as 4 funções e whitelista alvos (guard batch) — idempotente', async () => {
    const g = gc('OWNER');
    const supported = (await g.getSupportedFunctions()).map((s: string) => s.toLowerCase());
    const A = TxAction;
    const defs: [keyof typeof SIG, TxAction[]][] = [
      ['pay', [A.SIGN_META_REQUEST_AND_APPROVE, A.EXECUTE_META_REQUEST_AND_APPROVE]],
      ['approvePayee', [A.EXECUTE_TIME_DELAY_REQUEST, A.EXECUTE_TIME_DELAY_APPROVE, A.EXECUTE_TIME_DELAY_CANCEL, A.SIGN_META_APPROVE, A.SIGN_META_CANCEL, A.EXECUTE_META_APPROVE, A.EXECUTE_META_CANCEL]],
      ['setLimits', [A.SIGN_META_REQUEST_AND_APPROVE, A.EXECUTE_META_REQUEST_AND_APPROVE]],
      ['approve', [A.SIGN_META_REQUEST_AND_APPROVE, A.EXECUTE_META_REQUEST_AND_APPROVE]],
    ];
    const actions: any[] = [];
    for (const [k, acts] of defs) {
      if (!supported.includes(SEL[k].toLowerCase()))
        actions.push({ actionType: GuardConfigActionType.REGISTER_FUNCTION, data: encodeRegisterFunction(publicClient, GUARD_DEFS, SIG[k], OPNAME[k], acts) });
    }
    const targetFor = (k: keyof typeof SIG) => (k === 'approve' ? USDC : routerAddr());
    for (const [k] of defs) {
      const wl = (await g.getFunctionWhitelistTargets(SEL[k]).catch(() => [])).map((a: string) => a.toLowerCase());
      if (!wl.includes(targetFor(k).toLowerCase()))
        actions.push({ actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(publicClient, GUARD_DEFS, SEL[k], targetFor(k)) });
    }
    console.log('ações guard pendentes:', actions.length);
    if (actions.length) {
      const receipt = await configBatch('guard', guardConfigBatchExecutionParams(publicClient, GUARD_DEFS, actions));
      console.log('guard batch gas', receipt.gasUsed);
    }
    for (const [k] of defs) {
      const s = await g.getFunctionSchema(SEL[k]);
      expect(s.functionSignature).toBe(SIG[k]);
      expect((await g.getFunctionWhitelistTargets(SEL[k])).map((a: string) => a.toLowerCase())).toContain(targetFor(k).toLowerCase());
    }
  });

  it('cria papéis AGENT e REVIEWER e concede só as ações necessárias (role batch) — idempotente', async () => {
    const r = rbac('OWNER');
    const existing = await r.getSupportedRoles();
    const actions: any[] = [];
    const mk = (role: `0x${string}`, sel: keyof typeof SIG, ...acts: TxAction[]) => ({
      actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
      data: encodeAddFunctionToRole(publicClient, RBAC_DEFS, role, { functionSelector: SEL[sel], grantedActionsBitmap: bit(...acts) }),
    });
    if (!existing.includes(AGENT_ROLE)) {
      actions.push({ actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(publicClient, RBAC_DEFS, 'PAYMENT_AGENT', 1n) });
      actions.push({ actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(publicClient, RBAC_DEFS, AGENT_ROLE, addr('AGENT')) });
      actions.push(mk(AGENT_ROLE, 'pay', TxAction.SIGN_META_REQUEST_AND_APPROVE));
      actions.push(mk(AGENT_ROLE, 'approvePayee', TxAction.EXECUTE_TIME_DELAY_REQUEST));
    }
    if (!existing.includes(REVIEWER_ROLE)) {
      actions.push({ actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(publicClient, RBAC_DEFS, 'PAYMENT_REVIEWER', 1n) });
      actions.push({ actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(publicClient, RBAC_DEFS, REVIEWER_ROLE, addr('REVIEWER')) });
      actions.push(mk(REVIEWER_ROLE, 'approvePayee', TxAction.SIGN_META_APPROVE, TxAction.SIGN_META_CANCEL));
    }
    // dono assina setLimits/approve; broadcaster executa tudo
    const ownerPerms = await r.getActiveRolePermissions(OWNER);
    const has = (perms: any[], sel: string) => perms.some((p) => p.functionSelector.toLowerCase() === sel.toLowerCase());
    if (!has(ownerPerms, SEL.setLimits)) actions.push(mk(OWNER, 'setLimits', TxAction.SIGN_META_REQUEST_AND_APPROVE));
    if (!has(ownerPerms, SEL.approve)) actions.push(mk(OWNER, 'approve', TxAction.SIGN_META_REQUEST_AND_APPROVE));
    const bPerms = await r.getActiveRolePermissions(BROAD);
    if (!has(bPerms, SEL.pay)) actions.push(mk(BROAD, 'pay', TxAction.EXECUTE_META_REQUEST_AND_APPROVE));
    if (!has(bPerms, SEL.approvePayee)) actions.push(mk(BROAD, 'approvePayee', TxAction.EXECUTE_META_APPROVE, TxAction.EXECUTE_META_CANCEL));
    if (!has(bPerms, SEL.setLimits)) actions.push(mk(BROAD, 'setLimits', TxAction.EXECUTE_META_REQUEST_AND_APPROVE));
    if (!has(bPerms, SEL.approve)) actions.push(mk(BROAD, 'approve', TxAction.EXECUTE_META_REQUEST_AND_APPROVE));
    console.log('ações role pendentes:', actions.length);
    if (actions.length) {
      const receipt = await configBatch('role', roleConfigBatchExecutionParams(publicClient, RBAC_DEFS, actions));
      console.log('role batch gas', receipt.gasUsed);
    }
    expect(await r.hasRole(AGENT_ROLE, addr('AGENT'))).toBe(true);
    expect(await r.hasRole(REVIEWER_ROLE, addr('REVIEWER'))).toBe(true);
    expect(await r.hasRole(AGENT_ROLE, addr('OWNER'))).toBe(false);
  });

  it('flowReadiness: fluxo "pay" aberto (agente assina, broadcaster executa)', async () => {
    const g = gc('OWNER');
    const rd = await flowReadiness(g as any, {
      selector: SEL.pay, targets: [routerAddr()], accountAddress: treasury(),
      roles: [
        { role: AGENT_ROLE, actions: [TxAction.SIGN_META_REQUEST_AND_APPROVE] },
        { role: BROAD, actions: [TxAction.EXECUTE_META_REQUEST_AND_APPROVE] },
      ],
    } as any);
    console.log(formatFlowReadiness(rd));
    expect(rd.open).toBe(true);
  });
});
