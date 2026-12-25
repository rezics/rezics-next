import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { favoritePageQuery } from '../../src/content/favorites.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { checkStatement } from '../support/partition-binding.ts';
import { seedResourceDenial } from './support/disclosure-fixtures.ts';
import { replyNoticeFixture } from './support/reply-notice-fixture.ts';

const favorites = '/v1/contentFavorites';
const favoriteGate = 'gate:content_favorites';
const exposurePath = '/v1/platform/exposure';

type FavoriteEntry = {
  id: string;
  audience: 'public' | 'private';
  note: string | null;
  createdAt: string;
  updatedAt: string;
  target: { threadId: string; postId: string | null; title: string | null } | null;
};
type FavoritePage = { entries: FavoriteEntry[]; nextCursor: string | null };

test('native private favorites preserve the owner’s notes and order through current Content revocation', async () => {
  const fixture = await replyNoticeFixture();
  try {
    const { actor: owner, principal: peer, recipient: author, grant } = fixture.accounts;
    const { call } = fixture;
    const get = (actor: string | null, path = favorites) => call(actor, 'GET', path);
    const save = (actor: string, body: { threadId: string; postId?: string }, key?: string) =>
      call(actor, 'PUT', `${favorites}/target`, body, key);
    const change = (
      actor: string,
      id: string,
      body: { note?: string | null; expectedNote?: string | null; moveToFirst?: true },
      key?: string,
    ) => call(actor, 'PATCH', `${favorites}/${id}`, body, key);
    const remove = (actor: string, id: string, key?: string) =>
      call(actor, 'DELETE', `${favorites}/${id}`, undefined, key);
    const page = async (actor: string, query = ''): Promise<FavoritePage> => {
      const response = await get(actor, favorites + query);
      expect(response.status, JSON.stringify(response.value)).toBe(200);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      return response.value;
    };
    const states = (actor: string, threadId: string, postId: string) =>
      get(actor, `${favorites}/states?threadId=${threadId}&postIds=${postId}`);

    await grant(owner, 'gate:any', PLATFORM_RESOURCE);
    expect(await get(null)).toMatchObject({ status: 403, value: { code: 'platform_closed' } });
    expect(await get(owner)).toMatchObject({ status: 403, value: { code: 'platform_closed' } });
    expect((await get(owner, exposurePath)).value.admitted).not.toContain('content_favorite.list');
    await grant(owner, 'exposure:open', PLATFORM_RESOURCE);
    expect(await call(owner, 'POST', '/v1/platform/exposure/content_favorites:open')).toMatchObject({
      status: 403,
      value: { code: 'forbidden' },
    });
    await grant(owner, favoriteGate, PLATFORM_RESOURCE);
    await grant(peer, favoriteGate, PLATFORM_RESOURCE);
    expect((await get(owner, exposurePath)).value.admitted).toEqual(
      expect.arrayContaining([
        'content_favorite.list',
        'content_favorite.states',
        'content_favorite.save',
        'content_favorite.update',
        'content_favorite.remove',
      ]),
    );
    expect(await page(owner)).toEqual({ entries: [], nextCursor: null });

    const resource = { resourceKind: 'realm', resourceId: fixture.placeId };
    const state = (actor: string) => get(actor, favorites + '/states?' + new URLSearchParams(resource));
    await grant(owner, 'realm:read', { route: routeOf(fixture.placeId)!, id: fixture.placeId });
    const saved = await call(owner, 'PUT', favorites + '/target', resource);
    expect(saved.status).toBe(200);
    expect(await call(owner, 'PUT', favorites + '/target', resource)).toMatchObject({
      status: 200,
      value: saved.value,
    });
    expect(await state(owner)).toMatchObject({ value: { resource: { ...resource, favoriteId: saved.value.id } } });
    expect((await page(owner)).entries).toMatchObject([{ target: resource }]);

    await grant(owner, 'gate:collections', PLATFORM_RESOURCE);
    const create = async (title: string) => {
      const response = await call(owner, 'POST', '/v1/collections', {
        title,
        description: 'Reference links',
        visibility: 'private',
      });
      expect(response.status).toBe(201);
      return response.value.collection.id as string;
    };
    const reading = await create('Reading');
    const reference = await create('Reference');
    const linked = { resourceKind: 'collection', resourceId: reference, collectionId: reading };
    const inReading = '?collectionId=' + reading;
    const inReference = '?collectionId=' + reference;
    const inside = await call(owner, 'PUT', favorites + '/target', { ...resource, collectionId: reference });
    expect(inside.status).toBe(200);
    expect(inside.value.id).not.toBe(saved.value.id);
    const link = await call(owner, 'PUT', favorites + '/target', linked);
    expect(link.status).toBe(200);
    expect((await call(owner, 'PUT', favorites + '/target', linked)).value).toEqual(link.value);
    expect((await call(owner, 'PUT', favorites + '/target', { ...linked, collectionId: reference })).status).toBe(400);
    expect((await get(peer, favorites + inReading)).status).toBe(404);
    expect(await page(owner, inReading)).toMatchObject({
      collectionId: reading,
      entries: [
        { id: link.value.id, target: { resourceKind: 'collection', resourceId: reference, title: 'Reference' } },
      ],
    });
    expect((await get(owner, favorites + '/states?' + new URLSearchParams(linked))).value).toMatchObject({
      collectionId: reading,
      resource: { resourceKind: 'collection', resourceId: reference, favoriteId: link.value.id },
    });
    // No traversal into Reference. Removing the direct edge leaves both other locations intact.
    expect((await remove(owner, link.value.id)).status).toBe(200);
    expect((await page(owner, inReading)).entries).toEqual([]);
    expect((await page(owner, inReference)).entries).toMatchObject([{ id: inside.value.id, target: resource }]);
    expect((await page(owner)).entries).toMatchObject([{ id: saved.value.id, target: resource }]);
    expect((await remove(owner, inside.value.id)).status).toBe(200);
    expect((await page(peer)).entries).toEqual([]);
    expect((await call(owner, 'PUT', favorites + '/target', { ...resource, threadId: fixture.placeId })).status).toBe(
      400,
    );
    // The public locator is opaque. A private draft and a withdrawn publication never open in Favorites.
    const draftBase = '/v1/accounts/' + author + '/conversations';
    const draft = await call(author, 'POST', draftBase, {
      conversation: {
        version: 'rezics-conversation-v1',
        title: 'Private draft',
        participants: [{ id: 'writer', kind: 'human', displayName: 'Researcher' }],
        messages: [{ id: 'first', participantId: 'writer', body: fromPlainText('Compare two editions.') }],
      },
    });
    expect(draft.status, JSON.stringify(draft.value)).toBe(200);
    const draftPath = draftBase + '/' + draft.value.id;
    const saveConversation = (resourceId: string) =>
      call(owner, 'PUT', favorites + '/target', { resourceKind: 'conversation', resourceId });
    expect((await saveConversation(draft.value.id)).status).toBe(404);
    async function publish(title: string, expectedPublicationId: string | null) {
      const input = {
        expectedRevisionId: draft.value.revisionId,
        selection: { title, anonymous: true, edited: false, messageIds: ['first'] },
      };
      const preview = await call(author, 'POST', draftPath + '/preview', input);
      expect(preview.status, JSON.stringify(preview.value)).toBe(200);
      const receipt = await call(author, 'POST', draftPath + '/publish', {
        ...input,
        expectedPublicationId,
        previewSha256: preview.value.previewSha256,
        permissionConfirmed: true,
      });
      expect(receipt.status, JSON.stringify(receipt.value)).toBe(200);
      return receipt.value;
    }
    const published = await publish('Reading notes', null);
    const target = { resourceKind: 'conversation', resourceId: published.publicId };
    const conversationState = () => get(owner, favorites + '/states?' + new URLSearchParams(target));
    const bookmark = await saveConversation(published.publicId);
    expect(bookmark.status, JSON.stringify(bookmark.value)).toBe(200);
    expect(await conversationState()).toMatchObject({
      status: 200,
      value: { resource: { ...target, favoriteId: bookmark.value.id } },
    });
    expect((await page(owner)).entries).toMatchObject([
      { id: bookmark.value.id, target: { ...target, title: 'Reading notes' } },
      { id: saved.value.id, target: resource },
    ]);
    expect((await change(owner, bookmark.value.id, { note: 'Revisit', expectedNote: null })).status).toBe(200);
    const shared = '/v1/publicFavoriteRecords?accountId=' + owner;
    const share = (actor: string, audience: 'public' | 'private') =>
      call(actor, 'PATCH', favorites + '/' + bookmark.value.id, { audience });
    expect((await get(null, shared)).value).toEqual({ entries: [], next: null });
    expect((await share(peer, 'public')).status).toBe(404);
    expect((await share(owner, 'public')).status).toBe(200);
    // Duplicate saves preserve a deliberate audience. The public projection has no note, ID or location.
    expect((await call(owner, 'PUT', favorites + '/target', { ...target, audience: 'private' })).value).toEqual(
      bookmark.value,
    );
    expect((await get(null, shared)).value).toEqual({
      entries: [{ target: { ...target, title: 'Reading notes' } }],
      next: null,
    });
    // The same public source in a private Collection has a distinct record. Only the owner learns where.
    const second = await call(owner, 'PUT', favorites + '/target', {
      ...target,
      collectionId: reference,
      audience: 'public',
    });
    expect(second.status).toBe(200);
    expect((await get(owner, favorites + '/records?audience=public')).value.entries).toMatchObject([
      { id: second.value.id, destination: { kind: 'collection', id: reference, title: 'Reference' } },
      { id: bookmark.value.id, destination: { kind: 'favorites' } },
    ]);
    const copies = () => get(owner, favorites + '/states?' + new URLSearchParams({ ...target, copies: 'first' }));
    expect((await copies()).value.copies).toEqual({
      selected: { id: bookmark.value.id, audience: 'public' },
      entries: [
        {
          id: second.value.id,
          audience: 'public',
          destination: { kind: 'collection', id: reference, title: 'Reference' },
        },
        { id: bookmark.value.id, audience: 'public', destination: { kind: 'favorites' } },
      ],
      next: null,
    });
    const publicEntry = { target: { ...target, title: 'Reading notes' } };
    expect((await get(owner, shared)).value.entries).toEqual([publicEntry, publicEntry]);
    expect((await page(owner)).entries[0]).toMatchObject({ id: bookmark.value.id, audience: 'public' });
    expect((await page(owner, inReference)).entries[0]).toMatchObject({ id: second.value.id, audience: 'public' });
    const revision = (await get(owner, '/v1/collections/' + reference)).value.collection.revision;
    expect((await call(owner, 'DELETE', '/v1/collections/' + reference + '?revision=' + revision)).status).toBe(204);
    expect((await get(owner, favorites + '/records?audience=public')).value.entries[0]).toMatchObject({
      id: second.value.id,
      destination: null,
    });
    expect((await call(owner, 'PATCH', favorites + '/' + second.value.id, { audience: 'private' })).status).toBe(200);
    expect((await copies()).value.copies.entries).toMatchObject([
      { id: second.value.id, audience: 'private', destination: null },
      { id: bookmark.value.id, audience: 'public' },
    ]);
    expect((await get(null, shared)).value.entries).toEqual([publicEntry]);
    expect((await remove(owner, second.value.id)).status).toBe(200);
    expect((await get(owner, favorites + '/records?audience=private')).value.entries).toMatchObject([
      { id: saved.value.id, audience: 'private', target: resource },
    ]);
    const showCollections = (collections: boolean) =>
      call(owner, 'PATCH', '/v1/accounts/' + owner, { publicViews: { collections } });
    expect((await showCollections(false)).status).toBe(200);
    expect((await get(null, shared)).status).toBe(404);
    expect((await get(owner, favorites + '/records?audience=public')).value.entries).toMatchObject([
      { id: bookmark.value.id, audience: 'public' },
    ]);
    expect((await showCollections(true)).status).toBe(200);
    expect((await share(owner, 'private')).status).toBe(200);
    expect((await get(owner, shared)).value).toEqual({ entries: [], next: null });
    expect((await share(owner, 'public')).status).toBe(200);
    const replacement = await publish('Second reading', published.publicationId);
    expect(replacement.publicId).toBe(published.publicId);
    expect((await page(owner)).entries[0]).toMatchObject({ target: { ...target, title: 'Second reading' } });
    expect(
      (await call(author, 'POST', draftPath + '/withdraw', { expectedPublicationId: replacement.publicationId }))
        .status,
    ).toBe(200);
    expect((await page(owner)).entries[0]).toMatchObject({ id: bookmark.value.id, note: 'Revisit', target: null });
    expect((await conversationState()).value.resource).toBeUndefined();
    expect((await copies()).value.copies).toBeUndefined();
    expect((await get(null, shared)).value).toEqual({ entries: [], next: null });
    expect((await saveConversation(published.publicId)).status).toBe(404);
    expect((await remove(owner, bookmark.value.id)).status).toBe(200);

    expect((await remove(owner, saved.value.id)).status).toBe(200);
    expect(await state(owner)).toMatchObject({ value: { resource: { ...resource, favoriteId: null } } });

    const thread = await fixture.thread();
    const reply = await fixture.post(thread.id, author, thread.firstPost.id);
    const unrelated = await fixture.thread();
    const threadTarget = { threadId: thread.id };
    const replyTarget = { threadId: thread.id, postId: reply.id };
    const threadPath = `/v1/threads/${thread.id}`;
    const postPath = `/v1/posts/${reply.id}`;
    expect((await get(owner, threadPath)).status).toBe(200);
    const source = await get(owner, postPath);
    expect(source.status).toBe(200);
    expect((await save(owner, { threadId: unrelated.id, postId: reply.id })).status).toBe(404);

    const replySaved = await save(owner, replyTarget);
    expect(replySaved).toMatchObject({ status: 200, value: { id: expect.any(String) } });
    const replyId: string = replySaved.value.id;
    const saveKey = crypto.randomUUID();
    const discussionSaved = await save(owner, threadTarget, saveKey);
    expect(discussionSaved).toMatchObject({ status: 200, value: { id: expect.any(String) } });
    const discussionId: string = discussionSaved.value.id;
    expect(replyId).not.toBe(discussionId);
    expect(await save(owner, threadTarget, saveKey)).toMatchObject({ status: 200, value: { id: discussionId } });
    expect(await save(owner, threadTarget)).toMatchObject({ status: 200, value: { id: discussionId } });
    expect((await save(owner, replyTarget, saveKey)).status).toBe(422);

    expect(await states(owner, thread.id, reply.id)).toMatchObject({
      status: 200,
      value: {
        available: true,
        threadId: thread.id,
        threadFavoriteId: discussionId,
        posts: [{ postId: reply.id, favoriteId: replyId }],
      },
    });
    const replyCopies = () =>
      get(owner, favorites + '/states?copies=first&threadId=' + thread.id + '&postIds=' + reply.id);
    expect((await replyCopies()).value.copies).toEqual({
      selected: { id: replyId, audience: 'private' },
      entries: [{ id: replyId, audience: 'private', destination: { kind: 'favorites' } }],
      next: null,
    });
    expect(await states(peer, thread.id, reply.id)).toMatchObject({
      status: 200,
      value: {
        available: true,
        threadId: thread.id,
        threadFavoriteId: null,
        posts: [],
      },
    });
    expect(await page(peer)).toEqual({ entries: [], nextCursor: null });
    const absentId = newId(routeOf(peer)!);
    const foreign = await change(peer, replyId, { note: 'Foreign change', expectedNote: null });
    const absent = await change(peer, absentId, { note: 'Foreign change', expectedNote: null });
    expect(foreign).toMatchObject({ status: 404, value: { code: 'not_found' } });
    expect(absent).toMatchObject({ status: foreign.status, value: { code: foreign.value.code } });
    for (const id of [replyId, absentId]) {
      const deletion = await remove(peer, id);
      expect(deletion.status).toBe(200);
      expect(deletion.value).toEqual({});
    }

    expect((await page(owner)).entries.map(({ id }) => id)).toEqual([discussionId, replyId]);
    const note = 'My private reply note';
    const editKey = crypto.randomUUID();
    expect(await change(owner, replyId, { note, expectedNote: null, moveToFirst: true }, editKey)).toMatchObject({
      status: 200,
      value: { id: replyId },
    });
    // Both clients opened the original blank note. A later stale edit cannot also reorder the list.
    expect((await change(owner, replyId, { note: 'Missing basis' })).status).toBe(400);
    expect((await change(owner, replyId, { expectedNote: note, moveToFirst: true })).status).toBe(400);
    expect((await change(owner, discussionId, { moveToFirst: true })).status).toBe(200);
    const beforeConflict = await page(owner);
    const stale = await change(owner, replyId, { note: 'Stale replacement', expectedNote: null, moveToFirst: true });
    expect(stale).toMatchObject({ status: 409, value: { code: 'conflict' } });
    expect(JSON.stringify(stale.value)).not.toContain(note);
    expect(await page(owner)).toEqual(beforeConflict);
    expect((await change(owner, replyId, { moveToFirst: true })).status).toBe(200);
    const publishReply = (audience: 'public' | 'private') =>
      call(owner, 'PATCH', favorites + '/' + replyId, { audience });
    expect((await publishReply('public')).status).toBe(200);
    expect((await get(owner, favorites + '/records?audience=public')).value.entries).toMatchObject([
      {
        id: replyId,
        target: { ...replyTarget, post: { authorId: author, createdAt: source.value.post.createdAt, isReply: true } },
      },
    ]);
    // Visiting one's own public links must still omit the private note and owner-only Post metadata.
    expect((await get(owner, shared)).value.entries).toEqual([{ target: { ...replyTarget, title: 'Reply notices' } }]);
    expect((await publishReply('private')).status).toBe(200);
    // Both saves display in one millisecond. The date cursor must retain their distinct microseconds,
    // while the later move still controls the independent manual rank.
    const savedTimes = await fixture.db.admin.query(
      `UPDATE content.favorite SET created_at = CASE WHEN favorite_id=$3
         THEN '2000-01-01 00:00:00.000123Z'::timestamptz ELSE '2000-01-01 00:00:00.000124Z'::timestamptz END
       WHERE route=$1 AND account_id=$2 AND favorite_id IN ($3,$4)`,
      [routeOf(owner), owner, replyId, discussionId],
    );
    expect(savedTimes.rowCount).toBe(2);
    const first = await page(owner, '?limit=1');
    expect(first.entries).toEqual([
      {
        id: replyId,
        audience: 'private',
        note,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
        target: {
          ...replyTarget,
          title: 'Reply notices',
          post: { authorId: author, createdAt: source.value.post.createdAt, isReply: true },
        },
      },
    ]);
    expect(first.nextCursor).toBeString();
    const nextQuery = `?limit=1&cursor=${encodeURIComponent(first.nextCursor!)}`;
    const next = await page(owner, nextQuery);
    expect(await get(peer, favorites + nextQuery)).toMatchObject({
      status: 400,
      value: { code: 'invalid_cursor' },
    });
    expect(next.entries).toMatchObject([
      { id: discussionId, note: null, target: { ...threadTarget, postId: null, title: 'Reply notices' } },
    ]);
    expect(next.nextCursor).toBeNull();
    const [replyFavorite] = first.entries;
    const [threadFavorite] = next.entries;
    if (!replyFavorite || !threadFavorite) throw new Error('Both pages must contain a favorite');
    for (const sort of ['oldest', 'newest'] as const) {
      const query = `?sort=${sort}&limit=1`;
      const start = await page(owner, query);
      expect(start.entries).toEqual([sort === 'oldest' ? replyFavorite : threadFavorite]);
      expect(start.nextCursor).toBeString();
      const end = await page(owner, `${query}&cursor=${encodeURIComponent(start.nextCursor!)}`);
      expect(end).toEqual({ entries: [sort === 'oldest' ? threadFavorite : replyFavorite], nextCursor: null });
    }
    for (const sort of ['manual', 'oldest', 'newest'] as const) {
      const statement = favoritePageQuery(sort, { at: '2000-01-01 00:00:00.000123Z', id: replyId }, 1);
      expect(await checkStatement(fixture.db.admin, { sql: statement.sql, params: [...statement.params] })).toEqual({
        bound: true,
        parameter: 'route',
      });
    }

    const secondDevice = await fixture.newReadClient(owner);
    expect(await secondDevice(favorites)).toMatchObject({
      status: 200,
      value: { entries: [replyFavorite, threadFavorite], nextCursor: null },
    });
    expect((await secondDevice(postPath)).status).toBe(200);

    await seedResourceDenial(fixture.db.pool, routeOf(reply.id)!, reply.id, owner, ['post:read']);
    expect((await secondDevice(postPath)).status).toBe(404);
    expect((await secondDevice(threadPath)).status).toBe(200);
    expect((await page(owner)).entries).toEqual([{ ...replyFavorite, target: null }, threadFavorite]);
    expect((await replyCopies()).value.copies).toBeUndefined();
    expect(await states(owner, thread.id, reply.id)).toMatchObject({
      status: 200,
      value: { threadId: thread.id, threadFavoriteId: discussionId, posts: [] },
    });

    const restorePostRead = (postId: string) =>
      fixture.db.admin.query(
        `DELETE FROM access.resource_denial
         WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND action='post:read'`,
        [routeOf(postId), postId, owner],
      );
    await restorePostRead(reply.id);
    expect((await secondDevice(postPath)).status).toBe(200);

    // An opener-only denial also conceals the discussion and its descendant reply.
    const opener = thread.firstPost.id;
    await seedResourceDenial(fixture.db.pool, routeOf(opener)!, opener, owner, ['post:read']);
    expect((await secondDevice(threadPath)).status).toBe(404);
    expect((await secondDevice(postPath)).status).toBe(404);
    expect((await page(owner)).entries).toEqual([
      { ...replyFavorite, target: null },
      { ...threadFavorite, target: null },
    ]);
    expect((await save(owner, threadTarget)).status).toBe(404);
    expect((await save(owner, replyTarget)).status).toBe(404);
    await restorePostRead(opener);
    expect((await page(owner)).entries).toEqual([replyFavorite, threadFavorite]);

    for (const actor of [owner, peer])
      await seedResourceDenial(fixture.db.pool, routeOf(thread.id)!, thread.id, actor, ['thread:read']);
    expect((await secondDevice(threadPath)).status).toBe(404);
    expect((await get(author, threadPath)).status).toBe(200);
    const redacted = await page(owner);
    expect(redacted.entries).toEqual([
      { ...replyFavorite, target: null },
      { ...threadFavorite, target: null },
    ]);
    for (const secret of [thread.id, reply.id, 'Reply notices']) {
      expect(JSON.stringify(redacted)).not.toContain(secret);
    }
    const unknownThread = newId(routeOf(thread.id)!);
    const unknownPost = newId(routeOf(reply.id)!);
    const hiddenState = await states(peer, thread.id, reply.id);
    expect(hiddenState.value).toEqual((await states(peer, unknownThread, unknownPost)).value);
    expect(hiddenState.value).toEqual({ available: true, threadId: null, threadFavoriteId: null, posts: [] });
    const hiddenSave = await save(peer, replyTarget);
    const absentSave = await save(peer, { threadId: unknownThread, postId: unknownPost });
    expect(hiddenSave).toMatchObject({ status: 404, value: { code: 'not_found' } });
    expect(absentSave).toMatchObject({ status: hiddenSave.status, value: { code: hiddenSave.value.code } });
    expect((await save(owner, threadTarget, saveKey)).status).toBe(404);
    expect(await page(peer)).toEqual({ entries: [], nextCursor: null });

    expect((await change(owner, replyId, { note: 'Updated after loss of access', expectedNote: note })).status).toBe(
      200,
    );
    expect((await change(owner, replyId, { note, expectedNote: null, moveToFirst: true }, editKey)).status).toBe(200);
    expect((await page(owner)).entries[0]).toMatchObject({
      id: replyId,
      note: 'Updated after loss of access',
      target: null,
    });
    expect((await change(owner, replyId, { note: null, expectedNote: note })).status).toBe(409);
    expect((await change(owner, replyId, { note: null, expectedNote: 'Updated after loss of access' })).status).toBe(
      200,
    );
    expect((await page(owner)).entries[0]?.note).toBeNull();
    const removeKey = crypto.randomUUID();
    expect(await remove(owner, replyId, removeKey)).toMatchObject({ status: 200, value: {} });
    expect(await remove(owner, replyId, removeKey)).toMatchObject({ status: 200, value: {} });
    expect(await remove(owner, replyId)).toMatchObject({ status: 200, value: {} });
    expect((await page(owner)).entries).toEqual([{ ...threadFavorite, target: null }]);
  } finally {
    await fixture.close();
  }
}, 120_000);
