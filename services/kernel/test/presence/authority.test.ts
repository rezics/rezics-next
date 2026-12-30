import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { defaultPresencePreferences } from '@rezics/operations/presence';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import { createPresenceAuthority } from '../../src/presence/authority.ts';
import { ensureAccountAgent } from '../../src/semantic/account-agents.ts';
import {
  createReviewLifecycleFixture,
  type ReviewLifecyclePerson,
} from '../content/review-native-lifecycle-fixture.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

test('a retained presence sample loses names on audience changes, post removal or a new messaging tenure', async () => {
  const f = await createReviewLifecycleFixture();
  try {
    const {
      access,
      tokenKeys: tokens,
      database: { pool },
    } = f.system;
    const auth = createPresenceAuthority({ access, pool, tokens, clock: () => new Date() });
    const context = async (person: ReviewLifecyclePerson) => {
      const deadline = Date.now() + 120_000;
      const actor = await access.authenticate(person.bearer, { pool, deadline });
      return { actor, deadline, signal: new AbortController().signal };
    };
    const author = await context(f.author);
    const reader = await context(f.other);
    const accountId = f.author.accountId;
    const defaults = defaultPresencePreferences();
    const account = { kind: 'account', accountId } as const;
    const status = () => auth.disclose(reader, [{ topic: account, accountIds: [accountId] }]);
    const shown = [{ accountId, name: expect.any(String) }];
    const authorAgent = await ensureAccountAgent(pool, { account: accountId, name: 'Reviewer', kind: 'person' });
    const readerAgent = await ensureAccountAgent(pool, { account: f.other.accountId, name: 'Reader', kind: 'person' });
    const follow = async (person: ReviewLifecyclePerson, id: string, method = 'PUT') => {
      const result = await f.call(method, '/v1/follows/' + id, { bearer: person.bearer });
      expect(result.response.status, result.text).toBe(200);
    };
    await follow(f.other, authorAgent.subject.id);
    expect(await auth.read(reader, [account])).toEqual([null]);
    await follow(f.author, readerAgent.subject.id);
    expect(await status()).toEqual([shown]);
    await follow(f.other, authorAgent.subject.id, 'DELETE');
    expect(await status()).toEqual([[]]);

    // Presence and the ordinary preferences editor may each make the first
    // save. A conflict in one editor must never reset the other.
    const everyone = { ...defaults, visibility: 'everyone' as const };
    await auth.save(author, 0, { ...everyone, hiddenAccountIds: [f.other.accountId] });
    const edited = await f.call('PATCH', '/v1/accounts/' + accountId + '/preferences', {
      bearer: f.author.bearer,
      body: { expectedVersion: 0, spoilerLevel: 1 },
    });
    expect(edited.response.status, edited.text).toBe(200);
    await expect(auth.save(author, 0, everyone)).rejects.toMatchObject({ code: 'conflict' });
    expect(await status()).toEqual([[]]);
    await auth.save(author, 1, everyone);
    expect(await status()).toEqual([shown]);
    await auth.save(reader, 0, { ...defaults, hiddenAccountIds: [accountId] });
    expect(await status()).toEqual([[]]);
    await auth.save(reader, 1, defaults);
    const general = await f.call('GET', '/v1/accounts/' + accountId + '/preferences', { bearer: f.author.bearer });
    expect(general.value).toMatchObject({ version: 1, spoilerLevel: 1 });
    expect(general.text).not.toContain('hiddenAccountIds');

    const created = await f.call('POST', '/v1/threads', {
      bearer: f.author.bearer,
      body: {
        kind: 'review',
        title: 'Activity',
        body: fromPlainText('Opening'),
        licence: 'CC0-1.0',
        placeId: f.placeId,
        subjectId: f.subjectId,
        visibility: 'published',
      },
    });
    expect(created.response.status, created.text).toBe(201);
    const threadId = created.value.thread.id as string;
    const added = await f.call('POST', '/v1/threads/' + threadId + '/posts', {
      bearer: f.author.bearer,
      body: { body: fromPlainText('Reply'), licence: 'CC0-1.0', subjectIds: [] },
    });
    expect(added.response.status, added.text).toBe(201);
    const postId = added.value.post.id as string;
    const reply = { kind: 'thread.replying', threadId, parentId: postId } as const;
    const edit = { kind: 'post.editing', threadId, postId } as const;
    const requests = [reply, edit];
    const sample = () =>
      auth.disclose(
        reader,
        requests.map((topic) => ({ topic, accountIds: [accountId] })),
      );
    expect(await auth.read(reader, [{ kind: 'thread.viewing', threadId }])).toEqual([
      { latestPostId: postId, latestPostAt: expect.any(String) },
    ]);
    expect(await auth.publish(author, requests)).toEqual([{}, {}]);
    expect(await auth.publish(reader, [edit])).toEqual([null]);
    expect(await sample()).toEqual([shown, shown]);
    await auth.save(author, 2, { ...defaults, visibility: 'nobody', replying: false });
    expect(await sample()).toEqual([[], shown]);
    await auth.save(author, 3, { ...everyone, invisible: true });
    expect(await sample()).toEqual([[], []]);
    expect(await status()).toEqual([[]]);
    await auth.save(author, 4, everyone);
    const removed = await f.call('DELETE', '/v1/posts/' + postId, { bearer: f.author.bearer });
    expect(removed.response.status, removed.text).toBe(204);
    expect(await auth.read(reader, requests)).toEqual([null, null]);
    expect(await sample()).toEqual([[], []]);

    // Joining again gives the sender a different membership. The old Redis
    // activity cannot be attributed to that new tenure, even with the same ID.
    for (const person of [f.author, f.other])
      await installIdentityGrants(pool, PLATFORM_RESOURCE.id, person.accountId, ['gate:messaging']);
    const path = '/v1/messaging/conversations/';
    const room = await f.call('POST', path + 'group', {
      bearer: f.author.bearer,
      body: { title: 'Presence', accountIds: [f.other.accountId] },
    });
    expect(room.response.status, room.text).toBe(200);
    const conversationId = room.value.id as string;
    const topic = {
      kind: 'conversation.typing',
      conversationId,
      membershipId: room.value.membershipId as string,
    } as const;
    const accept = async () => {
      const invite = await f.call('GET', path + conversationId, { bearer: f.other.bearer });
      const membershipId = invite.value.membershipId as string;
      const accepted = await f.call('POST', path + conversationId + '/accept', {
        bearer: f.other.bearer,
        body: { membershipId },
      });
      expect(accepted.response.status, accepted.text).toBe(200);
      return membershipId;
    };
    expect((await auth.read(author, [topic]))[0]?.members).toEqual([]);
    const membershipId = await accept();
    const members = (await auth.read(author, [topic]))[0]!.members!;
    const typing = () => auth.disclose(author, [{ topic, members, accountIds: [f.other.accountId] }]);
    expect(await typing()).toEqual([[{ accountId: f.other.accountId, name: expect.any(String) }]]);
    await f.call('POST', path + conversationId + '/leave', { bearer: f.other.bearer, body: { membershipId } });
    await f.call('POST', path + conversationId + '/members', {
      bearer: f.author.bearer,
      body: { accountId: f.other.accountId },
    });
    expect(await accept()).not.toBe(membershipId);
    expect(await auth.publish(reader, [{ ...topic, membershipId }])).toEqual([null]);
    expect(await typing()).toEqual([[]]);
  } finally {
    await f.close();
  }
}, 240_000);
