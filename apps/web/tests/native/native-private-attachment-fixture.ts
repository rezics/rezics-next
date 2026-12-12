import { expect } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import { threadLocation } from '../../src/threads/thread-href.ts';
import { nativeRouteOf, requestNativeCommunity } from './native-realms-spaces-fixture.ts';
import type { NativeWebStack } from './stack.ts';

export async function createNativePrivateAttachmentFixture(stack: NativeWebStack) {
  const [alice, bob] = await Promise.all([stack.authPersona('alice'), stack.authPersona('bob')]);
  expect(alice.accountId).not.toBe(bob.accountId);
  const suffix = crypto.randomUUID().slice(0, 8);

  async function create(actor: string, path: string, body: object) {
    const result = await requestNativeCommunity(stack, actor, 'POST', path, body);
    expect(result.status, `Creating ${path} as ${actor}: ${JSON.stringify(result.data)}`).toBe(201);
    return result.data;
  }

  await create('governor', '/v1/grants', {
    resource: { route: 0, id: PAGE_GLOBAL_CONTEXT },
    subject: { kind: 'account', id: bob.accountId },
    actions: ['realm:create'],
    valid: '(,)',
  });
  const { realm } = await create('bob', '/v1/realms', {
    title: `Private attachment Realm ${suffix}`,
    visibility: 'protected',
    contextId: PAGE_GLOBAL_CONTEXT,
  });
  expect(realm.visibility).toBe('protected');
  const realmId: string = realm.realmId;

  // Keep read access independent of authorship so the same grant can be restored before the ban.
  const readerGrant = {
    resource: { route: nativeRouteOf(realmId), id: realmId },
    subject: { kind: 'account', id: alice.accountId },
    actions: ['realm:read'],
    valid: '(,)',
  };
  async function restoreAliceRealmRead() {
    await create('bob', '/v1/grants', readerGrant);
  }
  await restoreAliceRealmRead();

  const threadTitle = `Private attachment thread ${suffix}`;
  const { thread } = await create('alice', '/v1/threads', {
    placeId: realmId,
    kind: 'discussion',
    title: threadTitle,
    body: fromPlainText('Protected thread body.'),
    licence: 'LicenseRef-rezics-terms',
    visibility: 'published',
  });
  expect(thread).toMatchObject({
    placeId: realmId,
    authorId: alice.accountId,
    kind: 'discussion',
    title: threadTitle,
    visibility: 'published',
  });

  return {
    aliceAccountId: alice.accountId,
    bobAccountId: bob.accountId,
    realmId,
    threadId: thread.id as string,
    threadTitle,
    threadUrl: new URL(threadLocation('en', thread), stack.web).href,
    restoreAliceRealmRead,
    async revokeAliceRealmRead() {
      const revoked = await requestNativeCommunity(stack, 'bob', 'POST', '/v1/grants:revoke', readerGrant);
      expect(revoked.status).toBe(200);
    },
    async banAlice() {
      const ban = await requestNativeCommunity(stack, 'bob', 'PUT', `/v1/realms/${realmId}/bans/${alice.accountId}`, {
        reason: 'Native attachment authorization test ban.',
      });
      expect(ban.status).toBe(200);
      expect(ban.data.ban).toMatchObject({ realmId, accountId: alice.accountId });
    },
  };
}
