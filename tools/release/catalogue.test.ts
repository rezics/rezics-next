import { expect, test } from 'bun:test';
import { candidate, plan } from './catalogue.ts';

test('a provider rollback cannot strand an installed client or publish a neighbor', () => {
  const prior = { ...candidate('platform', 'previous', '1', 'old'), configRevision: '1' };
  const auth = { ...candidate('account-api', 'registered', '3', 'identity'), configRevision: '1' };
  const sync = { ...candidate('vault-sync', 'installed', '2', 'server'), configRevision: '1' };
  const oldAuth = { ...auth, provides: ['oidc:1', 'account-pages:1'] };
  expect(() => plan({ 'account-api': oldAuth, platform: prior }, sync)).toThrow('vault-sync requires vault-session:1');
  expect(() => plan({ 'account-api': auth, platform: prior, 'vault-sync': sync }, oldAuth)).toThrow(
    'predates Platform isolation',
  );
  const prepared = { ...prior, provides: [...prior.provides, 'vault-access:2'] };
  const upgraded = { ...sync, requires: ['vault-access:2'] };
  expect(plan({ 'account-api': auth, platform: prior, 'vault-sync': sync }, prepared).unchanged).toEqual([
    'account-api',
    'vault-sync',
  ]);
  expect(() => plan({ 'account-api': auth, platform: prepared, 'vault-sync': upgraded }, prior)).toThrow(
    'vault-sync requires vault-access:2',
  );
  expect(() =>
    plan({ 'account-api': auth, platform: prepared, 'vault-sync': sync }, { ...sync, dataFormat: 2 }),
  ).toThrow('Persistent format');
});

test('a healthy provider does not make a pre-revocation Sync rollback safe', () => {
  const platform = { ...candidate('platform', 'current', '1', 'platform'), configRevision: '1' };
  const auth = { ...candidate('account-api', 'current', '2', 'auth'), configRevision: '1' };
  const oldSync = { ...candidate('vault-sync', 'prior', '3', 'sync'), requires: ['vault-access:1'] };
  expect(() => plan({ platform, 'account-api': auth }, oldSync)).toThrow('predates Platform isolation');
});
