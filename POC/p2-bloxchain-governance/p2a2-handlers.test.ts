import { describe, it, expect } from 'vitest';
import { RoleConfigActionType, encodeAddFunctionToRole, roleConfigBatchExecutionParams, resolveHandlerForSelectors } from '@bloxchain/sdk';
import { publicClient } from '../shared/clients';
import { RBAC_DEFS, GSEL, TxAction, roleHash, bit, rbac, gc, configBatch } from './lib';

const AGENT_ROLE = roleHash('PAYMENT_AGENT');
const REVIEWER_ROLE = roleHash('PAYMENT_REVIEWER');

describe('P2a2 — grants nos handlers nativos (mínimo para agente e revisor)', () => {
  it('concede handlers e confere — idempotente', async () => {
    const r = rbac('OWNER'); const g = gc('OWNER');
    const has = async (role: `0x${string}`, sel: string) => (await r.getActiveRolePermissions(role)).some((p: any) => p.functionSelector.toLowerCase() === sel.toLowerCase());
    const wants: [`0x${string}`, `0x${string}`, TxAction[]][] = [
      [AGENT_ROLE, GSEL.EXECUTE_WITH_TIMELOCK_SELECTOR, [TxAction.EXECUTE_TIME_DELAY_REQUEST]],
      [AGENT_ROLE, GSEL.REQUEST_AND_APPROVE_EXECUTION_SELECTOR, [TxAction.SIGN_META_REQUEST_AND_APPROVE]],
      [REVIEWER_ROLE, GSEL.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR, [TxAction.SIGN_META_APPROVE]],
      [REVIEWER_ROLE, GSEL.CANCEL_TIMELOCK_EXECUTION_META_SELECTOR, [TxAction.SIGN_META_CANCEL]],
    ];
    const actions: any[] = [];
    for (const [role, sel, acts] of wants) {
      if (await has(role, sel)) continue;
      const handlerForSelectors = await resolveHandlerForSelectors(g as any, sel);
      console.log('grant handler', sel, 'handlerForSelectors', handlerForSelectors);
      actions.push({ actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(publicClient, RBAC_DEFS, role, { functionSelector: sel, grantedActionsBitmap: bit(...acts), handlerForSelectors }) });
    }
    if (actions.length) await configBatch('role', roleConfigBatchExecutionParams(publicClient, RBAC_DEFS, actions));
    for (const [role, sel, acts] of wants) {
      const perm = (await r.getActiveRolePermissions(role)).find((p: any) => p.functionSelector.toLowerCase() === sel.toLowerCase());
      expect(perm, `grant ausente ${sel}`).toBeTruthy();
      expect(perm!.grantedActionsBitmap & bit(...acts)).toBe(bit(...acts));
    }
  });
});
