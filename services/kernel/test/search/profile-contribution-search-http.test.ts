import { expect, test } from 'bun:test';
import { fromMarkdown, fromPlainText } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { createAuthorItemEffect } from '../../src/content/author-item-index.ts';
import { projectBatch } from '../../src/events/log.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import {
  createReactionRelayBase,
  type CallResult,
  type NativePerson,
  type ReactionRelayBase,
} from '../content/reaction-relay-convergence-fixture.ts';
import { grantAccountActions, installRealmMember } from '../content/support/native-board-host.ts';
import { callNativeContentAuth, type NativeContentSystem } from '../content/support/native-system.ts';

const views = ['posts', 'comments', 'discussion'] as const;
const text = 'lantern';
type View = (typeof views)[number];
type SearchInput = { handle: string; view: View; text?: string; realmId?: string; limit?: number; cursor?: string };
type SearchPage = {
  hits: { id: string; threadId: string; postId: string; revisionId: string; kind: 'post' | 'comment' | 'discussion' }[];
  next: string | null;
};

function found(result: CallResult): SearchPage {
  expect(result.response.status, result.text).toBe(200);
  expect(result.response.headers.get('cache-control')).toBe('private, no-store');
  expect(result.value).toMatchObject({ hits: expect.any(Array) });
  expect(Object.keys(result.value!).sort()).toEqual(['hits', 'next']);
  return result.value as SearchPage;
}

function concealed(result: CallResult, status: number): void {
  expect(result.response.status, result.text).toBe(status);
  for (const field of ['hits', 'next', 'count', 'total', 'facets']) expect(result.value).not.toHaveProperty(field);
}

async function projectContributions(fixture: ReactionRelayBase, threadIds: readonly string[]) {
  const pool = fixture.system.database.pool;
  const authorItems = createAuthorItemEffect(pool);
  const partitions = new Set(threadIds.map((id) => partitionOf(routeOf(id)!)));
  for (const partition of partitions) {
    for (let batch = 0; batch < 5; batch++) {
      const result = await projectBatch(pool, {
        consumer: 'profile_contribution_search_acceptance',
        partition,
        envelopes: 64,
        async apply(envelopes) {
          for (const { events } of envelopes)
            for (const event of events) if (authorItems.types.includes(event.type)) await authorItems.run(event);
        },
      });
      if (result.status !== 'read') throw new Error(`Content author projection returned ${result.status}`);
      if (result.envelopes === 0) break;
      if (batch === 4) throw new Error(`Content author projection did not settle in partition ${partition}`);
    }
  }
}

async function renameProfile(system: NativeContentSystem, accountId: string, previous: string, handle: string) {
  const issuer = system.nativeAuth.verifier.issuer;
  const post = (path: string, body: unknown, cookie = '') =>
    callNativeContentAuth(
      system,
      new Request(`${issuer}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: issuer, cookie },
        body: JSON.stringify(body),
      }),
    );
  const signedIn = await post('/signin', {
    account_id: accountId,
    password: 'ordinary native registration password',
    client_id: system.auth.ordinaryClient.id,
    scope: system.auth.ordinaryScopes,
  });
  expect(signedIn.status).toBe(200);
  const cookie = signedIn.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
  const operationKey = crypto.randomUUID();
  const operation = { kind: 'rename', accountId, handle, expectedHandle: previous };
  const approval = await post('/account-operations/approve', { operationKey, operation }, cookie);
  const approvalText = await approval.text();
  expect(approval.status, approvalText).toBe(200);
  const { reference } = JSON.parse(approvalText) as { reference: string };
  const executed = await post('/account-operations/execute', { operationKey, operation, reference }, cookie);
  expect(executed.status, await executed.text()).toBe(200);
}

async function addMembership(fixture: ReactionRelayBase, realmId: string, viewer: NativePerson) {
  const pool = fixture.system.database.pool;
  await installRealmMember(pool, realmId, viewer.accountId);
  // This is the current Realm member role alongside the shared fixture's native membership and inverse rows.
  await pool.query(
    `INSERT INTO access.resource_role_grant
       (route,resource_id,subject_kind,subject_id,subject_role,grant_role,valid,transaction_id)
     VALUES ($1,$2,'identity',$3,'','community.realm.member','(,)'::tstzrange,$4)`,
    [routeOf(realmId), realmId, viewer.accountId, crypto.randomUUID()],
  );
}

test('a granted reader searches one canonical profile and follows current Realm and activity disclosure on every page', async () => {
  const f = await createReactionRelayBase();
  try {
    const { author, other } = f;
    const member = {
      accountId: f.system.actors.moderator.actor.accountId,
      bearer: f.system.actors.moderator.bearer,
    };
    const search = (input: SearchInput, bearer?: string, account = author.accountId) =>
      f.call('POST', `/v1/accounts/${account}:searchContributions`, {
        ...(bearer === undefined ? {} : { bearer }),
        body: input,
      });
    const query = { handle: 'author', view: 'posts', text } as const;
    const expectClosed = (result: CallResult) => {
      concealed(result, 403);
      expect(result.value).toMatchObject({ code: 'platform_closed' });
    };
    expectClosed(await search(query));
    expectClosed(await search(query, other.bearer));
    await grantAccountActions(f.system.kernel, f.governance, PLATFORM_RESOURCE, other.accountId, ['gate:any']);
    expectClosed(await search(query, other.bearer));
    await f.command('POST', '/v1/platform/exposure/search:open', undefined, {
      bearer: f.governance.bearer,
      expectedStatus: 200,
    });
    expectClosed(await search(query));
    expectClosed(await search(query, other.bearer));
    for (const viewer of [author, other, member])
      await grantAccountActions(f.system.kernel, f.governance, PLATFORM_RESOURCE, viewer.accountId, [
        'gate:profile_search',
      ]);

    const profile = (handle: string) => f.call('GET', `/v1/accounts?handle=${handle}`);
    const displayName = 'Shared display name';
    for (const person of [author, other])
      await f.command(
        'PATCH',
        `/v1/accounts/${person.accountId}`,
        { displayName, publicViews: { posts: true } },
        {
          bearer: person.bearer,
          expectedStatus: 200,
        },
      );
    expect((await profile('author')).value?.accounts).toMatchObject([{ id: author.accountId, displayName }]);
    expect((await profile('other')).value?.accounts).toMatchObject([{ id: other.accountId, displayName }]);

    const publicThread = await f.createThread(f.mainBoardId, 'A lantern conversation');
    const anotherThread = await f.createThread(f.mainBoardId, 'Making a lantern');
    const protectedThread = await f.createRealmTarget('Protected lantern', 'protected');
    await addMembership(f, f.mainTarget.realmId, other);
    await addMembership(f, protectedThread.realmId, member);

    const reply = async (threadId: string, body: string | ReturnType<typeof fromMarkdown>, person = author) => {
      const result = await f.command<{ post: { id: string } }>(
        'POST',
        `/v1/threads/${threadId}/posts`,
        {
          body: typeof body === 'string' ? fromPlainText(body) : body,
          licence: 'CC0-1.0',
          subjectIds: [],
        },
        { bearer: person.bearer },
      );
      return result.post.id;
    };
    const publicReply = await reply(publicThread.threadId, 'Find the lantern in this public reply');
    const otherReply = await reply(publicThread.threadId, 'Find the lantern by the other same-named author', other);
    await reply(publicThread.threadId, 'An unrelated reply with different words');
    const spoilerReply = await reply(publicThread.threadId, fromMarkdown('Visible hint about >!nightfall!<.'));
    const protectedReply = await reply(protectedThread.threadId, 'The protected lantern has restricted readers');
    await projectContributions(f, [publicThread.threadId, anotherThread.threadId, protectedThread.threadId]);

    // The first page binds the reader and exact query. Following it locates each original post once.
    const first = found(await search({ ...query, limit: 1 }, other.bearer));
    expect(first.hits).toHaveLength(1);
    expect(first.next).toEqual(expect.any(String));
    const pageTwo = { ...query, limit: 1, cursor: first.next! };
    for (const altered of [
      { ...pageTwo, text: 'unrelated' },
      { ...pageTwo, view: 'comments' as const },
      { ...pageTwo, realmId: f.mainTarget.realmId },
    ])
      concealed(await search(altered, other.bearer), 409);
    concealed(await search(pageTwo, member.bearer), 409);
    const second = found(await search(pageTwo, other.bearer));
    expect([...first.hits, ...second.hits].map(({ id }) => id).sort()).toEqual(
      [publicThread.postId, anotherThread.postId].sort(),
    );

    expect(found(await search({ ...query, view: 'comments' }, other.bearer)).hits).toMatchObject([
      {
        id: publicReply,
        postId: publicReply,
        threadId: publicThread.threadId,
        kind: 'comment',
        revisionId: expect.any(String),
      },
    ]);
    expect(
      found(await search({ ...query, handle: 'other', view: 'comments' }, other.bearer, other.accountId)).hits,
    ).toMatchObject([{ id: otherReply, threadId: publicThread.threadId }]);
    concealed(await search({ ...query, handle: 'other' }, other.bearer), 404);
    const discussions = found(await search({ ...query, view: 'discussion' }, other.bearer)).hits;
    expect(discussions.map(({ id }) => id).sort()).toEqual([publicThread.threadId, anotherThread.threadId].sort());
    expect(discussions).toContainEqual(
      expect.objectContaining({ id: publicThread.threadId, postId: publicThread.postId, kind: 'discussion' }),
    );
    expect(found(await search({ ...query, view: 'comments', text: 'nightfall' }, other.bearer)).hits).toEqual([]);
    expect(found(await search({ ...query, view: 'comments', text: 'visible hint' }, other.bearer)).hits).toMatchObject([
      { id: spoilerReply },
    ]);
    expect(
      found(await search({ ...query, view: 'comments', text: '' }, other.bearer)).hits.map(({ id }) => id),
    ).toContain(publicReply);

    const protectedQuery = { ...query, view: 'comments', realmId: protectedThread.realmId } as const;
    concealed(await search(protectedQuery, other.bearer), 404);
    expect(
      found(await search({ ...query, view: 'comments' }, member.bearer))
        .hits.map(({ id }) => id)
        .sort(),
    ).toEqual([publicReply, protectedReply].sort());
    expect(found(await search(protectedQuery, member.bearer)).hits).toMatchObject([{ id: protectedReply }]);
    const original = await f.call('GET', `/v1/posts/${protectedReply}`, {
      bearer: member.bearer,
    });
    expect(original.response.status, original.text).toBe(200);
    expect(original.value?.post).toMatchObject({ id: protectedReply, revisionId: expect.any(String) });

    // Rename through Auth. Only the current canonical handle can start a search for this account ID.
    const newHandle = 'renamed_author';
    await renameProfile(f.system, author.accountId, 'author', newHandle);
    expect((await profile(newHandle)).value?.accounts).toMatchObject([{ id: author.accountId, handle: newHandle }]);
    concealed(await search(query, other.bearer), 404);
    concealed(await search({ ...pageTwo, handle: newHandle }, other.bearer), 409);
    const currentQuery = { ...query, handle: newHandle };
    const renamedOwner = await f.system.auth.issue({
      accountId: author.accountId,
      clientId: f.system.auth.ordinaryClient.id,
      scopes: f.system.auth.ordinaryScopes,
    });
    const beforeRevoke = found(await search({ ...currentQuery, limit: 1 }, member.bearer));
    expect(beforeRevoke.next).toEqual(expect.any(String));

    // A live Access preference change takes effect on fresh and retained requests without replaying the projection.
    await f.command(
      'PATCH',
      `/v1/accounts/${author.accountId}`,
      { publicViews: { posts: false } },
      {
        bearer: renamedOwner.bearer,
        expectedStatus: 200,
      },
    );
    for (const bearer of [renamedOwner.bearer, member.bearer]) {
      for (const view of views)
        expect(found(await search({ ...currentQuery, view }, bearer))).toEqual({ hits: [], next: null });
    }
    expect(found(await search({ ...currentQuery, limit: 1, cursor: beforeRevoke.next! }, member.bearer))).toEqual({
      hits: [],
      next: null,
    });
    expect(
      (
        await f.call('GET', `/v1/posts/${protectedReply}`, {
          bearer: member.bearer,
        })
      ).response.status,
    ).toBe(200);

    await f.command(
      'POST',
      '/v1/grants:revoke',
      {
        resource: PLATFORM_RESOURCE,
        subject: { kind: 'account', id: other.accountId },
        actions: ['gate:profile_search'],
        valid: '(,)',
      },
      { bearer: f.governance.bearer, expectedStatus: 200 },
    );
    expectClosed(await search(currentQuery, other.bearer));
  } finally {
    await f.system.close();
  }
}, 240_000);
