import { DriveError } from '@rezics/client/drive';
import type { DriveRequest, DriveResponse } from '@rezics/operations/drive';

type Rule = DriveResponse['quotaRule'];
type Entry = { revision: string; settings: Rule['effective'] };

export function quotaPolicyFixture() {
  let sequence = 10;
  const rules = new Map<string, Entry>([
    ['video', { revision: '1', settings: { mode: 'enforce', limitBytes: 4294967296, limitFiles: null } }],
    ['music', { revision: '2', settings: { mode: 'warn', limitBytes: 524288000, limitFiles: null } }],
    ['game', { revision: '3', settings: { mode: 'enforce', limitBytes: 107374182400, limitFiles: null } }],
    ['gallery_pending', { revision: '4', settings: { mode: 'enforce', limitBytes: 4000000000, limitFiles: 8 } }],
  ]);
  function read({ category, accountId }: DriveRequest['quotaRule']): Rule {
    const base: Entry = rules.get(category) ?? {
      revision: '5',
      settings: { mode: 'observe', limitBytes: null, limitFiles: null },
    };
    const override = accountId ? rules.get(accountId + category) : undefined;
    return {
      revision: (override ?? base).revision,
      defaultRevision: base.revision,
      overridden: !!override,
      effective: (override ?? base).settings,
      inherited: base.settings,
    };
  }
  function apply(change: DriveRequest['policy']) {
    const { category, accountId, settings } = change;
    const current = read(change);
    if (change.expectedRevision !== current.revision || change.expectedDefaultRevision !== current.defaultRevision)
      throw new DriveError(409);
    const key = (accountId ?? '') + category;
    if (!settings) {
      if (!accountId) throw new DriveError(400);
      rules.delete(key);
    } else {
      if (
        category === 'gallery_pending' &&
        (settings.mode !== 'enforce' || settings.limitBytes === null || settings.limitFiles === null)
      )
        throw new DriveError(400);
      rules.set(key, { revision: String(++sequence), settings });
    }
    return { done: true };
  }
  return { read, apply };
}
