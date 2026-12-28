import { expect, test } from 'bun:test';
import { isFicPage, type FicDraft } from '@rezics/operations/fic';
import type { HttpResponse } from '../../../../specs/semantic-driver.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { createReleasedDiscoveryFixture, discoveryKey } from '../support/released-discovery.ts';

const shelf = '/v1/libraryFic';
function body(response: HttpResponse, expected = 200) {
  expect(response.status, JSON.stringify(response.body)).toBe(expected);
  return response.body;
}

test('two Fic versions keep separate private rereads, stable continuation and exact return references', async () => {
  const f = await createReleasedDiscoveryFixture({ version: 1 });
  try {
    await f.setup.openFeatures(['personal_library', 'reading_progress']);
    const route = routeOf(f.personas.alice.accountId)!;
    const post = newId(route);
    const other = newId(route);
    const draft: FicDraft = {
      label: 'My late train',
      source: 'https://example.org/works/48',
      version: 'Serial',
      reason: 'Read with the group',
      warnings: [],
      postIds: [post],
      waiting: { version: 'TV', unit: 'episode', chapter: 7 },
      readings: [
        { status: 'finished', startedAt: '2026-03-03', finishedAt: '2026-03-07', chapter: 5 },
        { status: 'paused', startedAt: '2026-05-03', chapter: 1, note: 'Try the alternate route' },
      ],
    };
    const create = (input: unknown, key = discoveryKey()) => f.request('alice', 'POST', shelf, input, key);
    const page = async (query: string, as: 'alice' | 'bob' = 'alice') => {
      const value = body(await f.request(as, 'GET', shelf + query));
      if (!isFicPage(value)) throw new Error('Expected a complete Fic page');
      return value;
    };
    body(await f.request('anonymous', 'GET', shelf), 401);
    body(await create({ ...draft, source: draft.source + '?token=private' }), 400);
    body(await create({ ...draft, postIds: [post, post] }), 400);
    body(await create({ ...draft, readings: [{ status: 'finished', startedAt: '2026-02-30' }] }), 400);
    body(await create({ ...draft, postText: 'Do not copy this' }), 400);
    const key = discoveryKey();
    const saved = body(await create(draft, key), 201);
    expect(saved).toEqual({ id: expect.any(String), revision: 1 });
    expect(body(await create(draft, key), 201)).toEqual(saved);
    body(await create({ ...draft, label: 'Edited' }, key), 422);
    const address = shelf + '/' + saved.id;
    expect(body(await f.request('alice', 'GET', address)).item).toMatchObject(draft);
    body(await f.request('bob', 'GET', address), 404);
    body(await f.request('bob', 'DELETE', address + '?revision=1', undefined, discoveryKey()), 409);
    expect(await page('?postId=' + post, 'bob')).toEqual({ items: [], next: null });

    const subject = await f.createSubject('schema:Book', 'Late train');
    const selected = { label: draft.label, subjectId: subject.id, version: 'Print', postIds: [post, other] };
    const matched = body(await create(selected), 201);
    const first = await page('?limit=1&postId=' + post);
    expect(first.items).toHaveLength(1);
    expect(first.items[0]).toMatchObject({ ...selected, id: matched.id });
    expect(first.items[0]).not.toHaveProperty('warnings');
    if (!first.next) throw new Error('Missing Fic continuation');
    const more = '?limit=1&cursor=' + encodeURIComponent(first.next);
    body(await f.request('alice', 'GET', shelf + more + '&postId=' + other), 400);
    body(await f.request('bob', 'GET', shelf + more + '&postId=' + post), 400);
    body(await f.request('alice', 'GET', shelf + '?limit=21'), 400);
    const edit = { ...draft, revision: 1, note: 'Switch to print' };
    const update = (input: unknown) => f.request('alice', 'PUT', address, input, discoveryKey());
    expect(body(await update(edit))).toEqual({ id: saved.id, revision: 2 });
    body(await update(edit), 409);
    body(await f.request('alice', 'DELETE', address + '?revision=1', undefined, discoveryKey()), 409);
    const second = await page(more + '&postId=' + post);
    expect(second.next).toBeNull();
    expect(second.items).toMatchObject([{ ...draft, id: saved.id, note: edit.note, revision: 2 }]);

    body(await update({ ...edit, revision: 2, postIds: [other] }));
    expect((await page('?postId=' + post)).items.map((item) => item.id)).toEqual([matched.id]);
    expect((await page('?postId=' + other)).items.map((item) => item.id)).toEqual([matched.id, saved.id]);
    const removeKey = discoveryKey();
    const remove = () => f.request('alice', 'DELETE', address + '?revision=3', undefined, removeKey);
    body(await remove(), 204);
    body(await remove(), 204);
    body(await f.request('alice', 'GET', address), 404);
    expect((await page('?postId=' + other)).items.map((item) => item.id)).toEqual([matched.id]);
  } finally {
    await f.close();
  }
});
