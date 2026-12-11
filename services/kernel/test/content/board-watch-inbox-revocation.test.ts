import { expect, test } from 'bun:test';
import { createContentNotificationDriver } from './notification-driver.ts';

test('native publication watch notices recheck only the watcher Realm membership on list and saved exact reads', async () => {
  const driver = await createContentNotificationDriver();
  try {
    const people = await driver.provision();
    const watcher = people.replier;
    const author = people.author;
    const publicTitle = 'Public watched place control';
    const protectedTitle = 'Protected watched place private title';
    const accountId = watcher.id;
    const query = { limit: 20 };

    await driver.fixtures.notificationAllowed(watcher, 'publication_activity', true);
    for (const placeId of [people.publicPlaceId, people.protectedPlaceId]) {
      const watch = await driver.watchPublication(placeId, watcher);
      expect(watch.response.status).toBe(200);
      expect(watch.value).toEqual({ watching: true, revision: 1 });
    }

    // A publication watch receives only openings published strictly after its start.
    await driver.fixtures.now(new Date(Date.parse(people.now) + 1_000).toISOString());
    const publishOpening = async (placeId: string, title: string) => {
      const result = await driver.createThread(
        {
          placeId,
          title,
          visibility: 'published',
          body: {
            version: 'rezics-document-v1',
            profile: 'text',
            doc: {
              type: 'doc',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: title }] }],
            },
          },
        },
        { actor: author, key: JSON.stringify(crypto.randomUUID()) },
      );
      expect(result.response.status).toBe(201);
      return result.value!;
    };
    const control = await publishOpening(people.publicPlaceId, publicTitle);
    const protectedOpening = await publishOpening(people.protectedPlaceId, protectedTitle);

    // Drain the native outbox through the real registered effects worker; the test never inserts notices.
    await driver.effects('drain');
    const before = await driver.inbox(accountId, watcher, query);
    expect(before.response.status).toBe(200);
    const controlNotice = before.value!.items.filter((item) => item.target.postId === control.firstPost.id);
    const protectedNotice = before.value!.items.filter((item) => item.target.postId === protectedOpening.firstPost.id);
    expect(controlNotice).toHaveLength(1);
    expect(protectedNotice).toHaveLength(1);
    const publicNoticeId = controlNotice[0]!.id;
    const protectedNoticeId = protectedNotice[0]!.id;
    const exactBefore = await driver.readNotice(accountId, protectedNoticeId, watcher);
    expect(exactBefore.response.status).toBe(200);
    expect(exactBefore.value?.notice).toMatchObject({
      id: protectedNoticeId,
      kind: 'publication_activity',
      summary: 'new discussion in a watched place',
      currentTarget: {
        state: 'available',
        threadId: protectedOpening.id,
        postId: protectedOpening.firstPost.id,
        boardId: people.protectedPolicyId,
        threadTitle: protectedTitle,
        boardTitle: expect.any(String),
      },
      actions: { open: { kind: 'thread_post', threadId: protectedOpening.id, postId: protectedOpening.firstPost.id } },
    });
    const exactBeforeWire = (await exactBefore.response.json()) as { notice: { target: { boardTitle: string } } };

    // No stop-watch, notification preference change, or content moderation: only the watcher loses this Realm.
    await driver.fixtures.realmMember(watcher, false);
    const protectedTarget = { kind: 'thread', id: protectedOpening.id } as const;
    expect((await driver.readTarget(protectedTarget, watcher)).response.status).toBe(404);
    expect((await driver.readTarget(protectedTarget, author)).response.status).toBe(200);
    const after = await driver.inbox(accountId, watcher, query);
    expect(after.response.status).toBe(200);
    expect(after.value?.items).toMatchObject([
      {
        id: publicNoticeId,
        kind: 'publication_activity',
        currentTarget: { threadId: control.id, postId: control.firstPost.id, threadTitle: publicTitle },
        actions: { open: { kind: 'thread_post', threadId: control.id, postId: control.firstPost.id } },
      },
    ]);
    const exactAfter = await driver.readNotice(accountId, protectedNoticeId, watcher);
    expect(exactAfter.response.status).toBe(404);
    expect(exactAfter.value).toBeNull();
    const afterWire = await after.response.text();
    expect(afterWire).not.toContain(protectedNoticeId);
    const exactAfterWire = await exactAfter.response.text();
    for (const value of [
      protectedOpening.id,
      protectedOpening.firstPost.id,
      people.protectedPolicyId,
      protectedTitle,
      exactBeforeWire.notice.target.boardTitle,
    ]) {
      expect(afterWire).not.toContain(value);
      expect(exactAfterWire).not.toContain(value);
    }
    expect(JSON.parse(exactAfterWire)).not.toHaveProperty('notice');
    expect(exactAfterWire).not.toContain('new discussion in a watched place');
    const exactPublic = await driver.readNotice(accountId, publicNoticeId, watcher);
    expect(exactPublic.response.status).toBe(200);
    expect(exactPublic.value?.notice).toMatchObject({ id: publicNoticeId, kind: 'publication_activity' });
  } finally {
    await driver.close();
  }
}, 120_000);
