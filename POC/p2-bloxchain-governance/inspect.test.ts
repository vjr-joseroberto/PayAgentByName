import { it } from 'vitest';
import { rbac, gc, GSEL, EngineBlox, roleHash } from './lib';
const names: Record<string, string> = Object.fromEntries(Object.entries(GSEL).map(([k, v]) => [String(v).toLowerCase(), k]));
it('grants atuais por papel', async () => {
  const r = rbac('OWNER');
  for (const [n, h] of [['OWNER', EngineBlox.OWNER_ROLE], ['BROADCASTER', EngineBlox.BROADCASTER_ROLE], ['AGENT', roleHash('PAYMENT_AGENT')], ['REVIEWER', roleHash('PAYMENT_REVIEWER')]] as const) {
    const perms = await r.getActiveRolePermissions(h);
    console.log(`== ${n}`);
    for (const p of perms) {
      const acts = [...Array(9).keys()].filter((i) => (p.grantedActionsBitmap >> i) & 1);
      console.log('  ', p.functionSelector, (names[p.functionSelector.toLowerCase()] ?? '').padEnd(42), 'ações', acts.join(','));
    }
  }
});
