import { expect, test } from 'bun:test';
import { candidate, plan } from './catalogue.ts';

test('a provider rollback cannot strand an installed client or publish a neighbor', () => {
  const prior = { ...candidate('platform', 'previous', '1', 'old'), configRevision: '1' };
  const sync = { ...candidate('vault-sync', 'installed', '2', 'server'), configRevision: '1' };
  const prepared = { ...prior, provides: [...prior.provides, 'vault-access:2'] };
  const upgraded = { ...sync, requires: ['vault-access:2'] };
  expect(plan({ platform: prior, 'vault-sync': sync }, prepared).unchanged).toEqual(['vault-sync']);
  expect(() => plan({ platform: prepared, 'vault-sync': upgraded }, prior)).toThrow(
    'vault-sync requires vault-access:2',
  );
  expect(() => plan({ platform: prepared, 'vault-sync': sync }, { ...sync, dataFormat: 2 })).toThrow(
    'Persistent format',
  );
});
