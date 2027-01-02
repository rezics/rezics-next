import { expect, test } from 'bun:test';
import { candidate, plan } from './catalogue.ts';

test('a provider rollback cannot strand an installed client or publish a neighbor', () => {
  const prior = { ...candidate('platform', 'previous', '1', 1, 'old'), configRevision: '1' };
  const auth = { ...candidate('account-api', 'registered', '3', 1, 'identity'), configRevision: '1' };
  const sync = { ...candidate('vault-sync', 'installed', '2', 1, 'server'), configRevision: '1' };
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
    plan({ 'account-api': auth, platform: prepared, 'vault-sync': sync }, { ...sync, dataFormat: sync.dataFormat + 1 }),
  ).toThrow('Persistent format');
});

test('a healthy provider does not make a pre-revocation Sync rollback safe', () => {
  const platform = { ...candidate('platform', 'current', '1', 1, 'platform'), configRevision: '1' };
  const auth = { ...candidate('account-api', 'current', '2', 1, 'auth'), configRevision: '1' };
  const oldSync = { ...candidate('vault-sync', 'prior', '3', 1, 'sync'), requires: ['vault-access:1'] };
  expect(() => plan({ platform, 'account-api': auth }, oldSync)).toThrow('predates Platform isolation');
});

const installed = (name: Parameters<typeof candidate>[0]) => ({
  ...candidate(name, 'current', '1', 1, 'image'),
  configRevision: '1',
});

test('Vault Web requires a Sync writer that stores and erases encrypted attachment chunks', () => {
  const original = { ...installed('vault-sync'), provides: ['vault-sync:1'], dataFormat: 1 };
  const other = {
    platform: installed('platform'),
    'account-api': installed('account-api'),
    'account-web': installed('account-web'),
  };
  expect(() => plan({ ...other, 'vault-sync': original }, installed('vault-web'))).toThrow('vault-objects:1');
  expect(() => plan({ ...other, 'vault-sync': installed('vault-sync') }, original)).toThrow('attachment support');
});

test('Platform upgrades ahead of both Main processes and keeps existing Vault readers usable', () => {
  const platform = installed('platform');
  const previous = { ...platform, provides: ['vault-access:1', 'main-authority:1'] };
  const base = { 'account-api': installed('account-api'), 'vault-sync': installed('vault-sync') };
  expect(plan({ ...base, platform: previous }, platform)).toMatchObject({
    unchanged: ['account-api', 'vault-sync'],
    canFallback: true,
  });
  for (const name of ['main-api', 'main-worker'] as const) {
    const consumer = installed(name);
    const old = { ...consumer, requires: ['oidc:1', 'main-authority:1'] };
    const missing = name + ' requires main-authority:2';
    expect(() => plan({ ...base, platform: previous }, consumer)).toThrow(missing);
    const selfApproval = { ...consumer, provides: ['main-authority:2'] };
    expect(() => plan({ ...base, platform: previous }, selfApproval)).toThrow(missing);
    expect(plan({ ...base, platform }, consumer).unchanged).toEqual(['account-api', 'platform', 'vault-sync']);
    expect(() => plan({ ...base, platform, [name]: consumer }, previous)).toThrow(missing);
    expect(() => plan({ ...base, platform }, previous, { [name]: consumer })).toThrow('interrupted deployment');
    expect(() => plan({ ...base, platform: previous, [name]: old }, platform)).toThrow(missing);
    expect(() => plan({ ...base }, platform, { [name]: old })).toThrow('interrupted deployment');
    expect(plan({ ...base, platform: previous, [name]: consumer }, platform).canFallback).toBe(false);
    expect(() => plan({ ...base, platform, [name]: consumer }, old)).toThrow('Main authority');
    expect(plan({ ...base, platform, [name]: old }, consumer).canFallback).toBe(false);
    const peer = installed(name === 'main-api' ? 'main-worker' : 'main-api');
    expect(() => plan({ ...base, platform, [name]: old }, peer)).toThrow(missing);
    expect(() => plan({ ...base, platform }, peer, { [name]: old })).toThrow(missing);
  }
});

test('a staggered Main change exposes the source mismatch until both images converge', () => {
  const base = { 'account-api': installed('account-api'), platform: installed('platform') };
  const api = installed('main-api');
  const worker = installed('main-worker');
  const nextWorker = { ...worker, revision: 'next', digest: 'new-worker' };
  const nextApi = { ...api, revision: 'next', digest: 'new-api', run: '2' };
  expect(plan(base, api).mainRecoveryIssue).toContain('No Main recovery worker');
  const current = { ...base, 'main-api': api, 'main-worker': worker };
  const staggered = { ...current, 'main-worker': nextWorker };
  expect(plan(current, nextWorker).mainRecoveryIssue).toContain('differs');
  expect(plan(staggered, nextApi).mainRecoveryIssue).toBeUndefined();
  expect(plan(staggered, worker).mainRecoveryIssue).toBeUndefined();
});
