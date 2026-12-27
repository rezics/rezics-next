import { expect, test } from 'bun:test';
import { newId, routeOf } from '../../src/route/route.ts';
import { nativeOperator } from '../content/support/native-system.ts';
import { postPublicationFixture } from '../content/support/post-publication-fixture.ts';

test('the owner can reach a 129th bookmark without loading targets or disclosing positions', async () => {
  const f = await postPublicationFixture();
  try {
    const { system } = f;
    const opening = await system.kernel.handle(
      new Request('https://content.test/v1/platform/exposure/reading_progress:open', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${nativeOperator(system).bearer}`,
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
        },
      }),
    );
    expect(opening.status, await opening.text()).toBe(200);
    const path = '/v1/libraryPassageBookmarks/directory';
    const accountId = system.actors.other.actor.accountId;
    const route = routeOf(accountId)!;
    const catalogueId = newId(route);
    // No Content object exists. Even unreadable publications must retain the owner's private names.
    const releases = Array.from({ length: 5 }, () => newId(route)).sort();
    const items = [];
    for (const [index, publicationRevisionId] of releases.entries()) {
      const address = {
        catalogueId,
        publicationRevisionId,
        occurrenceId: newId(route),
        targetDocumentId: newId(route),
        targetRevisionId: newId(route),
        targetSha256: 'a'.repeat(64),
      };
      const rows = Array.from({ length: index === 4 ? 1 : 32 }, (_, i) => ({
        id: newId(route),
        name: 'The key',
        address: { ...address, documentPosition: { blockId: `p-${i}`, offset: 0 } },
      }));
      await f.pool.query(
        `INSERT INTO library.passage_bookmark_set
        (route,account_id,catalogue_id,publication_revision_id,bookmarks)
        VALUES ($1,$2,$3,$4,$5::jsonb)`,
        [route, accountId, catalogueId, publicationRevisionId, JSON.stringify(rows)],
      );
      items.push({ catalogueId, publicationRevisionId, rows: rows.map(({ id, name }) => ({ id, name })) });
    }
    const first = await f.call('GET', path, undefined, { other: true });
    expect(first).toEqual({ status: 200, value: { items: items.slice(0, 4), nextCursor: expect.any(String) } });
    const next = path + '?' + new URLSearchParams({ cursor: first.value.nextCursor });
    expect(await f.call('GET', next, undefined, { other: true })).toEqual({
      status: 200,
      value: { items: items.slice(4), nextCursor: null },
    });
    expect(await f.call('GET', path)).toEqual({ status: 200, value: { items: [], nextCursor: null } });
    expect((await f.call('GET', next)).status).toBe(400);
    expect((await f.call('GET', path, undefined, { anonymous: true })).status).toBe(401);
  } finally {
    await f.close();
  }
}, 180_000);
