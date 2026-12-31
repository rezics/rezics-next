import { DriveError } from '@rezics/client/drive';
import type { DriveCall, DriveRequest, DriveResponse } from '@rezics/operations/drive';

type Rule = DriveResponse['chargeRule'];
const builtin: Rule['effective'] = {
  currentPercent: 100,
  historyPercent: 100,
  releaseTarget: 'owner',
  historyTarget: 'owner',
  allowanceBytes: 0,
};

export function chargePolicyFixture(): DriveCall {
  const policies = new Map<string, Pick<Rule, 'revision' | 'settings'>>();
  let next = 100;
  return (async (operation, input) => {
    const { category, accountId, resourceId } = input as DriveRequest['chargeRule'];
    if (resourceId) throw new DriveError(404);
    const key = category + (accountId ?? '');
    const { revision, settings } = policies.get(key) ?? { revision: '0', settings: null };
    const defaults = accountId ? policies.get(category) : undefined;
    const inherited = defaults?.settings ?? builtin;
    const inheritedRevision = defaults?.settings ? defaults.revision : '0';
    const effectiveRevision = settings ? revision : inheritedRevision;
    if (operation === 'chargeRule')
      return {
        revision,
        settings,
        inherited,
        inheritedRevision,
        effective: settings ?? inherited,
        effectiveRevision,
      } satisfies Rule;
    if (operation !== 'chargePolicy') throw new DriveError(403);
    const change = input as DriveRequest['chargePolicy'];
    if (
      change.expectedRevision !== revision ||
      change.expectedEffectiveRevision !== effectiveRevision ||
      change.expectedInheritedRevision !== inheritedRevision
    )
      throw new DriveError(409);
    policies.set(key, { revision: String(++next), settings: change.settings });
    return { done: true };
  }) as DriveCall;
}
