import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import type { CollectionTarget } from '@rezics/operations/resource';
import { builtinCollectionId } from '../../src/library/builtin-identity.ts';
import { favoritePageQuery, type FavoriteEntry } from '../../src/content/favorites.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { checkStatement } from '../support/partition-binding.ts';
import { seedResourceDenial } from './support/disclosure-fixtures.ts';
import { replyNoticeFixture } from './support/reply-notice-fixture.ts';

const favorites = '/v1/contentFavorites';
const favoriteGate = 'gate:content_favorites';
const exposurePath = '/v1/platform/exposure';

type FavoritePage = { collectionId: string; entries: FavoriteEntry[]; nextCursor: string | null };

test('native private favorites preserve the owner’s notes and order through current Content revocation', async () => {
  const fixture = await replyNoticeFixture();
  try {
    const { actor: owner, principal: peer, recipient: author, grant } = fixture.accounts;
    const { call } = fixture;
    const get = (actor: string | null, path = favorites) => call(actor, 'GET', path);
    const save = (actor: string, target: CollectionTarget, key?: string) =>
      call(actor, 'PUT', `${favorites}/target`, { target }, key);
    const change = (
      actor: string,
      id: string,
      body: { note?: string | null; expectedNote?: string | null; moveToFirst?: true },
      key?: string,
    ) => call(actor, 'PATCH', `${favorites}/${id}`, body, key);
    const remove = (actor: string, id: string, key?: string, expectedNote: string | null = null) =>
      call(actor, 'POST', `${favorites}/${id}/remove`, { expectedNote }, key);
    const page = async (actor: string, query = ''): Promise<FavoritePage> => {
      const response = await get(actor, favorites + query);
      expect(response.status, JSON.stringify(response.value)).toBe(200);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(response.value.collectionId).toBe(builtinCollectionId(actor, { kind: 'favorites' }));
      return response.value;
    };
    const states = (actor: string, threadId: string, postId: string) =>
      get(actor, `${favorites}/states?family=thread&id=${threadId}&postIds=${postId}`);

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
    const empty = await page(owner);
    expect(empty.entries).toEqual([]);
    expect(empty.nextCursor).toBeNull();

    const resource = { family: 'realm', id: fixture.placeId } as const;
    const state = (actor: string) => get(actor, favorites + '/states?' + new URLSearchParams(resource));
    await grant(owner, 'realm:read', { route: routeOf(fixture.placeId)!, id: fixture.placeId });
    const saved = await save(owner, resource);
    expect(saved.status).toBe(200);
    expect(await save(owner, resource)).toMatchObject({ status: 200, value: saved.value });
    expect((await state(owner)).value).toEqual({
      available: true,
      favorite: { id: saved.value.id, audience: 'private' },
      posts: [],
    });
    expect((await page(owner)).entries).toMatchObject([{ target: resource, subjectId: null }]);
    expect((await save(owner, { family: 'subject', subjectOwner: 'library', id: empty.collectionId })).status).toBe(
      400,
    );
    expect((await call(owner, 'PUT', favorites + '/target', { target: resource, audience: 'public' })).status).toBe(
      400,
    );

    await grant(owner, 'gate:collections', PLATFORM_RESOURCE);
    await grant(peer, 'gate:collections', PLATFORM_RESOURCE);
    const builtinMembers = '/v1/collections/' + empty.collectionId + '/members';
    expect(await get(owner, builtinMembers)).toMatchObject({
      status: 200,
      value: { members: [{ id: saved.value.id, target: resource }], next: null },
    });
    expect((await get(peer, builtinMembers)).status).toBe(404);
    const reference = await call(owner, 'POST', '/v1/collections', {
      title: 'Reference',
      description: 'Reading list',
      visibility: 'private',
    });
    expect(reference.status).toBe(201);
    const collectionId = reference.value.collection.id;
    expect((await call(owner, 'PUT', favorites + '/target', { target: resource, collectionId })).status).toBe(400);
    const linked = { family: 'subject', subjectOwner: 'library', id: collectionId } as const;
    const link = await save(owner, linked);
    expect(link.status).toBe(200);
    expect(await get(owner, favorites + '/states?' + new URLSearchParams(linked))).toMatchObject({
      status: 200,
      value: { available: true, favorite: { id: link.value.id } },
    });
    expect(await get(owner, favorites + '/states?family=subject&id=' + collectionId)).toMatchObject({
      status: 200,
      value: { available: false, favorite: null },
    });
    expect((await page(owner)).entries).toMatchObject([
      { id: link.value.id, target: linked, resource: { ...linked, title: 'Reference' } },
      { id: saved.value.id, target: resource },
    ]);
    expect((await remove(owner, link.value.id)).status).toBe(200);

    // A curator can place a saved resource twice. Unsave leaves both placements and captions intact.
    const members = '/v1/collections/' + collectionId + '/members';
    const place = (note: string) =>
      call(owner, 'POST', members, { target: resource, expectedVisibility: 'private', note });
    const opening = await place('Introduction');
    const closing = await place('Revisit');
    expect(opening.status).toBe(201);
    expect(closing.status).toBe(201);
    expect(new Set([opening.value.member.id, closing.value.member.id, saved.value.id]).size).toBe(3);
    expect((await page(owner)).entries).toMatchObject([{ id: saved.value.id, target: resource }]);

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
    const saveConversation = (id: string) => save(owner, { family: 'conversation', id });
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
    const target = { family: 'conversation', id: published.publicId } as const;
    const conversationState = () => get(owner, favorites + '/states?' + new URLSearchParams(target));
    const bookmark = await saveConversation(published.publicId);
    expect(bookmark.status, JSON.stringify(bookmark.value)).toBe(200);
    expect(await conversationState()).toMatchObject({
      status: 200,
      value: { favorite: { id: bookmark.value.id, audience: 'private' } },
    });
    expect((await page(owner)).entries).toMatchObject([
      { id: bookmark.value.id, target, resource: { ...target, title: 'Reading notes' } },
      { id: saved.value.id, target: resource },
    ]);
    expect((await change(owner, bookmark.value.id, { note: 'Revisit', expectedNote: null })).status).toBe(200);
    const shared = '/v1/publicFavoriteRecords?accountId=' + owner;
    const share = (actor: string, audience: 'public' | 'private') =>
      call(actor, 'PATCH', favorites + '/' + bookmark.value.id, { audience });
    expect((await get(null, shared)).value).toEqual({ entries: [], next: null });
    expect((await share(peer, 'public')).status).toBe(404);
    expect((await share(owner, 'public')).status).toBe(200);
    // A fresh repeated save must keep the explicit audience, original identity and private note.
    expect((await save(owner, target)).value).toEqual(bookmark.value);
    const publicEntry = { target: { ...target, title: 'Reading notes' } };
    expect((await get(null, shared)).value).toEqual({ entries: [publicEntry], next: null });
    expect((await page(owner)).entries[0]).toMatchObject({
      id: bookmark.value.id,
      audience: 'public',
      note: 'Revisit',
    });
    expect((await get(owner, favorites + '/records?audience=public')).value.entries).toEqual([
      { id: bookmark.value.id, audience: 'public', savedAt: expect.any(String), ...publicEntry },
    ]);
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
    expect((await page(owner)).entries[0]).toMatchObject({ resource: { ...target, title: 'Second reading' } });
    expect(
      (await call(author, 'POST', draftPath + '/withdraw', { expectedPublicationId: replacement.publicationId }))
        .status,
    ).toBe(200);
    expect((await page(owner)).entries[0]).toMatchObject({ id: bookmark.value.id, note: 'Revisit', target: null });
    expect((await conversationState()).value).toEqual({ available: false, favorite: null, posts: [] });
    expect((await get(null, shared)).value).toEqual({ entries: [], next: null });
    expect((await share(owner, 'private')).status).toBe(200);
    expect((await share(owner, 'public')).status).toBe(404);
    expect((await saveConversation(published.publicId)).status).toBe(404);
    expect((await remove(owner, bookmark.value.id)).status).toBe(409);
    expect((await page(owner)).entries[0]).toMatchObject({ id: bookmark.value.id, note: 'Revisit' });
    // The other device changes the note after the first confirmation opened, even on a withdrawn target.
    const review = '?favoriteId=' + bookmark.value.id;
    expect((await page(peer, review)).entries).toEqual([]);
    expect((await get(owner, favorites + review + '&limit=1')).status).toBe(400);
    const replacementNote = 'Revisit\nSecond edition ';
    expect((await change(owner, bookmark.value.id, { note: replacementNote, expectedNote: 'Revisit' })).status).toBe(
      200,
    );
    const stale = await remove(owner, bookmark.value.id, undefined, 'Revisit');
    expect(stale.status).toBe(409);
    expect(JSON.stringify(stale.value)).not.toContain('Second edition');
    expect(await page(owner, review)).toMatchObject({
      entries: [{ id: bookmark.value.id, target: null, note: replacementNote }],
      nextCursor: null,
    });
    const removal = favorites + '/' + bookmark.value.id + '/remove';
    expect((await call(owner, 'POST', removal, {})).status).toBe(400);
    expect((await call(owner, 'POST', removal, { expectedNote: null, removeNote: true })).status).toBe(400);
    const consent = crypto.randomUUID();
    expect((await remove(owner, bookmark.value.id, consent, replacementNote)).status).toBe(200);
    expect((await remove(owner, bookmark.value.id, consent, replacementNote)).status).toBe(200);
    expect((await remove(owner, bookmark.value.id, consent, 'Revisit')).status).toBe(422);

    const trash = async (id: string) => {
      const result = await fixture.db.admin.query<{ ticket: string }>(
        "SELECT ticket FROM core.trash_item WHERE route=$1 AND owner_id=$2 AND kind='favorite' AND resource_id=$3",
        [routeOf(owner), owner, id],
      );
      expect(result.rows).toHaveLength(1);
      return `/v1/accounts/${owner}/trash/${result.rows[0]!.ticket}`;
    };
    const missingSource = await trash(bookmark.value.id);
    expect((await page(owner, review)).entries).toEqual([]);
    expect((await get(owner, missingSource)).value).toMatchObject({ text: replacementNote, public: false });
    expect((await call(owner, 'POST', missingSource + '/restore')).status).toBe(404);
    expect((await call(owner, 'POST', missingSource + '/clear')).status).toBe(200);
    expect((await get(owner, missingSource)).status).toBe(404);
    expect(
      (
        await fixture.db.admin.query(
          'SELECT note FROM content.favorite WHERE route=$1 AND account_id=$2 AND favorite_id=$3 AND deleted_at IS NOT NULL',
          [routeOf(owner), owner, bookmark.value.id],
        )
      ).rows,
    ).toEqual([{ note: replacementNote }]);

    const personal = 'Keep my annotation';
    expect((await change(owner, saved.value.id, { note: personal, expectedNote: null })).status).toBe(200);
    expect((await call(owner, 'PATCH', favorites + '/' + saved.value.id, { audience: 'public' })).status).toBe(200);
    expect((await remove(owner, saved.value.id, undefined, personal)).status).toBe(200);
    expect((await state(owner)).value).toEqual({ available: true, favorite: null, posts: [] });
    expect(await page(owner)).toEqual(empty);
    expect((await get(owner, builtinMembers)).value.members).toEqual([]);
    expect((await get(owner, favorites + '/records')).value.entries).toEqual([]);
    expect((await change(owner, saved.value.id, { note: null, expectedNote: personal })).status).toBe(404);
    const old = await trash(saved.value.id);
    const again = await save(owner, resource);
    expect(again.value.id).not.toBe(saved.value.id);
    expect((await call(owner, 'POST', old + '/restore')).status).toBe(409);
    expect((await page(owner)).entries).toMatchObject([{ id: again.value.id, note: null }]);
    expect((await remove(owner, again.value.id)).status).toBe(200);
    expect((await call(owner, 'POST', old + '/restore')).status).toBe(200);
    expect((await page(owner)).entries).toMatchObject([{ id: saved.value.id, note: personal, audience: 'private' }]);
    expect((await get(owner, shared)).value.entries).toEqual([]);
    expect((await get(owner, old)).status).toBe(404);
    expect((await remove(owner, saved.value.id, undefined, personal)).status).toBe(200);
    const items = (await get(owner, members)).value.members;
    expect(items).toHaveLength(2);
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: opening.value.member.id, target: resource, note: 'Introduction' }),
        expect.objectContaining({ id: closing.value.member.id, target: resource, note: 'Revisit' }),
      ]),
    );

    const thread = await fixture.thread();
    const reply = await fixture.post(thread.id, author, thread.firstPost.id);
    const threadTarget = { family: 'thread', id: thread.id } as const;
    const replyTarget = { family: 'post', id: reply.id } as const;
    const replySummary = { ...replyTarget, threadId: thread.id, title: 'Reply notices' };
    const threadPath = `/v1/threads/${thread.id}`;
    const postPath = `/v1/posts/${reply.id}`;
    expect((await get(owner, threadPath)).status).toBe(200);
    const source = await get(owner, postPath);
    expect(source.status).toBe(200);
    expect(
      (
        await call(owner, 'PUT', favorites + '/target', {
          target: { ...replyTarget, threadId: newId(routeOf(thread.id)!) },
        })
      ).status,
    ).toBe(400);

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

    // Two captions for one reply must disappear together for a reader who loses access.
    const curated = await call(owner, 'POST', '/v1/collections', { title: 'Discussion guide', visibility: 'public' });
    expect(curated.status, JSON.stringify(curated.value)).toBe(201);
    const guide = '/v1/collections/' + curated.value.collection.id;
    const occurrences = guide + '/members';
    const placeReply = (note: string, key: string) =>
      call(owner, 'POST', occurrences, { target: replyTarget, expectedVisibility: 'public', note }, key);
    const firstKey = crypto.randomUUID();
    const firstPlacement = await placeReply('Read first', firstKey);
    expect(firstPlacement.status).toBe(201);
    expect((await placeReply('Read first', firstKey)).value).toEqual(firstPlacement.value);
    const middlePlacement = await call(owner, 'POST', occurrences, { target: threadTarget });
    expect(middlePlacement.status).toBe(201);
    const lastPlacement = await placeReply('Revisit the reply', crypto.randomUUID());
    expect(lastPlacement.status).toBe(201);
    const firstId = firstPlacement.value.member.id;
    const lastId = lastPlacement.value.member.id;
    expect(new Set([firstId, lastId, replyId]).size).toBe(3);
    expect((await get(peer, occurrences + '?view=FULL')).value.members).toMatchObject([
      { id: firstId, target: replyTarget, resource: replySummary, note: 'Read first' },
      { id: middlePlacement.value.member.id, target: threadTarget },
      { id: lastId, target: replyTarget, resource: replySummary, note: 'Revisit the reply' },
    ]);
    expect((await get(peer, guide)).value.collection.memberCount).toBe(3);
    await seedResourceDenial(fixture.db.pool, routeOf(reply.id)!, reply.id, peer, ['post:read']);
    expect((await get(peer, occurrences)).value.members).toMatchObject([{ target: threadTarget }]);
    expect((await get(peer, guide)).value.collection.memberCount).toBe(1);

    expect(await states(owner, thread.id, reply.id)).toMatchObject({
      status: 200,
      value: {
        available: true,
        favorite: { id: discussionId, audience: 'private' },
        posts: [{ postId: reply.id, favoriteId: replyId, audience: 'private' }],
      },
    });
    const replyState = () => get(owner, favorites + '/states?' + new URLSearchParams(replyTarget));
    expect((await replyState()).value).toEqual({
      available: true,
      favorite: { id: replyId, audience: 'private' },
      posts: [],
    });
    expect(await states(peer, thread.id, reply.id)).toMatchObject({
      status: 200,
      value: {
        available: true,
        favorite: null,
        posts: [],
      },
    });
    expect((await page(peer)).entries).toEqual([]);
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
        target: { ...replySummary, post: { authorId: author, createdAt: source.value.post.createdAt, isReply: true } },
      },
    ]);
    // Visiting one's own public links must still omit the private note and owner-only Post metadata.
    expect((await get(owner, shared)).value.entries).toEqual([{ target: replySummary }]);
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
        addedAt: expect.any(String),
        updatedAt: expect.any(String),
        target: replyTarget,
        subjectId: null,
        resource: {
          ...replySummary,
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
      { id: discussionId, note: null, target: threadTarget, resource: { ...threadTarget, title: 'Reply notices' } },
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
      expect(end).toEqual({
        collectionId: empty.collectionId,
        entries: [sort === 'oldest' ? threadFavorite : replyFavorite],
        nextCursor: null,
      });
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
    expect((await placeReply('Read first', firstKey)).status).toBe(404);
    expect((await get(owner, occurrences)).value.members).toMatchObject([
      { id: firstId, target: null, resource: null, note: 'Read first' },
      { target: threadTarget },
      { id: lastId, target: null, resource: null, note: 'Revisit the reply' },
    ]);
    expect((await page(owner)).entries).toEqual([{ ...replyFavorite, target: null, resource: null }, threadFavorite]);
    expect((await replyState()).value).toEqual({ available: false, favorite: null, posts: [] });
    expect(await states(owner, thread.id, reply.id)).toMatchObject({
      status: 200,
      value: { favorite: { id: discussionId }, posts: [] },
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
      { ...replyFavorite, target: null, resource: null },
      { ...threadFavorite, target: null, resource: null },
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
      { ...replyFavorite, target: null, resource: null },
      { ...threadFavorite, target: null, resource: null },
    ]);
    for (const secret of [thread.id, reply.id, 'Reply notices']) {
      expect(JSON.stringify(redacted)).not.toContain(secret);
    }
    const unknownThread = newId(routeOf(thread.id)!);
    const unknownPost = newId(routeOf(reply.id)!);
    const hiddenState = await states(peer, thread.id, reply.id);
    expect(hiddenState.value).toEqual((await states(peer, unknownThread, unknownPost)).value);
    expect(hiddenState.value).toEqual({ available: false, favorite: null, posts: [] });
    const hiddenSave = await save(peer, replyTarget);
    const absentSave = await save(peer, { family: 'post', id: unknownPost });
    expect(hiddenSave).toMatchObject({ status: 404, value: { code: 'not_found' } });
    expect(absentSave).toMatchObject({ status: hiddenSave.status, value: { code: hiddenSave.value.code } });
    expect((await save(owner, threadTarget, saveKey)).status).toBe(404);
    expect((await page(peer)).entries).toEqual([]);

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
    expect((await remove(owner, replyId, undefined, 'Updated after loss of access')).status).toBe(409);
    const removeKey = crypto.randomUUID();
    expect(await remove(owner, replyId, removeKey)).toMatchObject({ status: 200, value: {} });
    expect(await remove(owner, replyId, removeKey)).toMatchObject({ status: 200, value: {} });
    expect(await remove(owner, replyId)).toMatchObject({ status: 200, value: {} });
    expect((await page(owner)).entries).toEqual([{ ...threadFavorite, target: null, resource: null }]);
  } finally {
    await fixture.close();
  }
}, 120_000);
