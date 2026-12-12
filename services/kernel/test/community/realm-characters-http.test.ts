import { expect, test } from 'bun:test';
import type { RealmHomePublicationPage } from '../../src/community/realm-home-publications.ts';
import { derivedId, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { realmBoardWorld } from '../content/realm-board-create-support.ts';

test('Realm Characters pages and follows use current native publications and exact Realm authority', async () => {
  const world = await realmBoardWorld();
  try {
    const realmId = world.realm.realmId as string;

    const { realm } = await world.checked('POST', '/v1/realms', {
      title: 'Protected Character archive',
      contextId: GLOBAL_CONTEXT,
      visibility: 'protected',
    });
    const otherRealmId = realm.realmId as string;
    const publish = async (realmId: string, subjectId: string) =>
      world.checked('POST', `/v1/realms/${realmId}/publications`, { subjectId });
    const shelf = (realmId: string, params: Record<string, string> = {}, bearer?: string) => {
      const query = new URLSearchParams({ languages: 'en', ...params });
      return world.kernel.handle(
        new Request(`http://kernel.test/v1/realms/${realmId}/publicationShelf?${query}`, {
          ...(bearer ? { headers: { authorization: `Bearer ${bearer}` } } : {}),
        }),
      );
    };
    async function page(realmId: string, params?: Record<string, string>, bearer?: string) {
      const response = await shelf(realmId, params, bearer);
      const body = await response.text();
      expect(response.status, body).toBe(200);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      return JSON.parse(body) as RealmHomePublicationPage;
    }

    const firstCharacter = await world.subject('wd:Q95074');
    const secondCharacter = await world.subject('wd:Q95074');
    const outsider = await world.subject('wd:Q95074');
    const hiddenBook = await world.subject('schema:Book');
    await publish(realmId, firstCharacter);
    const selected = await publish(realmId, secondCharacter);
    await publish(otherRealmId, outsider);
    await publish(realmId, hiddenBook);
    for (let index = 1; index < 12; index++) await publish(realmId, await world.subject('schema:Book'));
    await world.checked('POST', `/v1/subjects/${hiddenBook}:hide`, { reason: 'Concealed category cursor anchor' }, 200);

    const first = await page(realmId, { category: 'characters' });
    expect(first.items).toEqual([]);
    expect(first.category).toMatchObject({ id: expect.any(String), key: 'characters' });
    expect(first.next).toBeString();
    const cursor = first.next!;
    const continuation = { category: 'characters', cursor };
    expect(Buffer.from(cursor, 'base64url').includes(Buffer.from(hiddenBook))).toBe(false);
    expect((await shelf(realmId, { cursor })).status).toBe(400);
    expect((await shelf(realmId, continuation, world.owner.bearer)).status).toBe(400);
    expect((await shelf(otherRealmId, continuation)).status).toBe(400);
    expect((await shelf(otherRealmId, { category: 'characters' })).status).toBe(404);
    expect((await shelf(realmId, { category: 'unknown' })).status).toBe(400);
    const generic = await page(realmId);
    expect(generic.category).toBeUndefined();
    expect(generic.next).toBeString();
    expect((await shelf(realmId, { category: 'characters', cursor: generic.next! })).status).toBe(400);

    const second = await page(realmId, continuation);
    expect(second.category).toEqual(first.category);
    expect(second.next).toBeNull();
    expect(second.items.map(({ summary }) => [summary.id, summary.type])).toEqual([
      [secondCharacter, 'wd:Q95074'],
      [firstCharacter, 'wd:Q95074'],
    ]);
    await world.checked('POST', `/v1/realms/${realmId}/publications/${secondCharacter}:withdraw`, {}, 200, {
      headers: { 'if-match': JSON.stringify(selected.publication.publicationId) },
    });
    expect((await page(realmId, continuation)).items.map(({ summary }) => summary.id)).toEqual([firstCharacter]);
    await world.checked(
      'POST',
      `/v1/subjects/${firstCharacter}:hide`,
      { reason: 'Withdraw Character disclosure' },
      200,
    );
    expect((await page(realmId, continuation)).items).toEqual([]);

    await world.checked('POST', '/v1/platform/exposure/personal_library:open', undefined, 200);
    const reader = await world.person();
    const credentials = { bearer: reader.bearer };
    const categoryId = first.category!.id;
    const followed = await world.checked('PUT', `/v1/follows/${categoryId}`, undefined, 200, credentials);
    expect(followed.follow).toMatchObject({ targetId: categoryId, targetType: 'realm_category', state: 'following' });
    const full = await world.checked(
      'GET',
      '/v1/follows?targetType=realm_category&view=FULL',
      undefined,
      200,
      credentials,
    );
    expect(full.follows).toHaveLength(1);
    expect(full.follows[0]).toMatchObject({
      targetId: categoryId,
      target: { id: categoryId, type: 'realm_category' },
      destination: { kind: 'realm_category', realmId, category: 'characters' },
    });
    const protectedPage = await page(otherRealmId, { category: 'characters' }, world.owner.bearer);
    expect(protectedPage.category).toMatchObject({ id: expect.any(String), key: 'characters' });
    await world.checked('PUT', `/v1/follows/${protectedPage.category!.id}`, undefined, 404, credentials);

    const { realm: workshop } = await world.checked('POST', '/v1/realms', { title: 'Workshop', visibility: 'public' });
    const id = workshop.realmId as string;
    const expected = derivedId(id, 'realm-category:characters', routeOf(id)!);
    const follow = `/v1/follows/${expected}`;
    expect((await shelf(id, { category: 'characters' })).status).toBe(404);
    await world.checked('PUT', follow, undefined, 404, credentials);
    const { realm: enabled } = await world.checked('PATCH', `/v1/realms/${id}`, { contextId: GLOBAL_CONTEXT }, 200, {
      headers: { 'if-match': JSON.stringify(workshop.headRevisionId) },
    });
    const empty = await page(id, { category: 'characters' });
    expect(empty).toEqual({ category: { id: expected, key: 'characters' }, items: [], next: null });
    await world.checked('PUT', follow, undefined, 200, credentials);
    await world.checked('PATCH', `/v1/realms/${id}`, { title: 'Renamed workshop', contextId: GLOBAL_CONTEXT }, 200, {
      headers: { 'if-match': JSON.stringify(enabled.headRevisionId) },
    });
    expect((await page(id, { category: 'characters' })).category).toEqual(empty.category);
    const retained = await world.checked(
      'GET',
      '/v1/follows?targetType=realm_category&view=FULL',
      undefined,
      200,
      credentials,
    );
    expect(retained.follows).toContainEqual(
      expect.objectContaining({
        targetId: expected,
        destination: { kind: 'realm_category', realmId: id, category: 'characters' },
      }),
    );
  } finally {
    await world.close();
  }
}, 180_000);
