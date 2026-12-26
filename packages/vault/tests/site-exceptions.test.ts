import { expect, test } from 'bun:test';
import { connect } from '../src/index';
import { Store } from '../src/storage';
import { storage, testPlatform } from './memory';

test('a dormant login picker refuses a newly blocked site and damaged preferences keep manual access', async () => {
  const { host } = storage();
  const store = new Store(host);
  const profile = {
    id: crypto.randomUUID(),
    publicKey: 'local',
    signingKey: 'signing',
    protectionId: crypto.randomUUID(),
    wrappedKey: 'wrapped',
    recovery: 'recovery',
    recoveryVerifier: 'verifier',
  };
  await store.put(store.state, { ...store.state, profile });
  const sealed = new Map<string, [string, string]>();
  const platform = testPlatform({
    ...host,
    unlock: async () => {},
    lock: async () => {},
    signingKey: async () => profile.signingKey,
    async localIndex(rows, read) {
      return rows.map(([key, value]) => {
        if (!read) {
          const token = crypto.randomUUID();
          sealed.set(token, [key, value]);
          return token;
        }
        const pair = sealed.get(value);
        if (!pair || pair[0] !== key) throw Error('Unreadable');
        return pair[1];
      });
    },
  });
  const site = 'https://mail.example.invalid';
  const picker = await connect(platform);
  const manager = await connect(platform);
  await picker.unlock('fictional');
  await manager.unlock('fictional');
  await manager.nameProfile(profile.id, undefined, 'This browser');
  await manager.setSiteException(site, true);
  expect(await host.manifest()).not.toContain(site);
  expect(await picker.siteAllowed(site)).toBe(false);
  expect(await picker.siteAllowed(site + ':8443')).toBe(true);
  expect(picker.snapshot().siteExceptions).toEqual([site]);
  await picker.lock();
  expect(picker.snapshot().siteExceptions).toBeUndefined();
  // A device revocation rotates only the sync identity. Local preferences
  // must still decrypt before the next account approval.
  await store.load();
  await store.put(store.state, { ...store.state, device: crypto.randomUUID() });
  const reopened = await connect(platform);
  await reopened.unlock('fictional');
  expect(reopened.snapshot().profileName).toBe('This browser');
  expect(await reopened.siteAllowed(site)).toBe(false);
  expect(await reopened.siteAllowed(site + ':8443')).toBe(true);
  await reopened.lock();
  sealed.clear();
  await reopened.unlock('fictional');
  expect(reopened.snapshot().locked).toBe(false);
  expect(await reopened.siteAllowed(site + ':8443')).toBe(false);
  await reopened.resetUnreadableSites();
  expect(await reopened.siteAllowed(site)).toBe(true);
});
