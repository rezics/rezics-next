import { expect, test } from 'bun:test';
import type { RealmHomePublicationPage } from '../../src/community/realm-home-publications.ts';
import { derivedId, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { realmBoardWorld } from '../content/realm-board-create-support.ts';

const categories = ['characters', 'works', 'concepts'] as const;

function identity(realmId: string, key: (typeof categories)[number]) {
  return { id: derivedId(realmId, `realm-category:${key}`, routeOf(realmId)!), key };
}

test('Realm category shelves and follows use current native publications and exact Realm authority', async () => {
  const world = await realmBoardWorld();
  try {
    const realmId = world.realm.realmId as string;

    const { realm } = await world.checked('POST', '/v1/realms', {
      title: 'Protected reading archive',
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
    const book = await world.subject('schema:Book');
    const arc = await world.subject('wd:Q2620972');
    const hiddenBook = await world.subject('schema:Book');
    const otherBook = await world.subject('schema:Book');
    const otherConcept = await world.subject('skos:Concept', world.schemeId);

    // A Concept and its scheme are separate Subjects. Only the Concept belongs on its shelf.
    await publish(realmId, world.schemeId);
    const concept = await publish(realmId, world.conceptId);
    await publish(realmId, book);
    await publish(realmId, arc);
    await publish(realmId, firstCharacter);
    const selected = await publish(realmId, secondCharacter);
    await publish(otherRealmId, outsider);
    await publish(otherRealmId, otherBook);
    await publish(otherRealmId, otherConcept);

    // All three shelves advance over the same twelve newest raw heads, ending at a concealed Book.
    await publish(realmId, hiddenBook);
    const visibleBooks: string[] = [];
    for (let index = 1; index < 12; index++) {
      const id = await world.subject('schema:Book');
      await publish(realmId, id);
      visibleBooks.unshift(id);
    }
    await world.checked('POST', `/v1/subjects/${hiddenBook}:hide`, { reason: 'Concealed category cursor anchor' }, 200);

    const first = {
      characters: await page(realmId, { category: 'characters' }),
      works: await page(realmId, { category: 'works' }),
      concepts: await page(realmId, { category: 'concepts' }),
    };
    expect(first.characters.items).toEqual([]);
    expect(first.concepts.items).toEqual([]);
    expect(first.works.items.map(({ summary }) => summary.id)).toEqual(visibleBooks);
    const generic = await page(realmId);
    expect(generic.category).toBeUndefined();
    expect(generic.next).toBeString();
    expect(generic.items).toEqual(first.works.items);
    const unfiltered = await page(realmId, { cursor: generic.next! });
    expect(unfiltered.items.map(({ summary }) => summary.id)).toEqual([
      secondCharacter,
      firstCharacter,
      arc,
      book,
      world.conceptId,
      world.schemeId,
    ]);

    for (const category of categories) {
      const initial = first[category];
      expect(Object.keys(initial).sort()).toEqual(['category', 'items', 'next']);
      expect(initial.category).toEqual(identity(realmId, category));
      expect(initial.next).toBeString();
      const cursor = initial.next!;
      expect(Buffer.from(cursor, 'base64url').includes(Buffer.from(hiddenBook))).toBe(false);
      expect((await shelf(realmId, { cursor })).status).toBe(400);
      expect((await shelf(realmId, { category, cursor: generic.next! })).status).toBe(400);
      expect((await shelf(realmId, { category, cursor }, world.owner.bearer)).status).toBe(400);
      expect((await shelf(otherRealmId, { category, cursor })).status).toBe(400);
      expect((await shelf(otherRealmId, { category })).status).toBe(404);
      for (const other of categories) {
        if (other !== category) expect((await shelf(realmId, { category: other, cursor })).status).toBe(400);
      }
    }
    for (const category of ['unknown', 'Characters', 'work', 'concept', 'schema:Book'])
      expect((await shelf(realmId, { category })).status).toBe(400);

    const continuation = { category: 'characters', cursor: first.characters.next! };
    const works = { category: 'works', cursor: first.works.next! };
    const concepts = { category: 'concepts', cursor: first.concepts.next! };
    const second = await page(realmId, continuation);
    const workPage = await page(realmId, works);
    const conceptPage = await page(realmId, concepts);
    for (const result of [second, workPage, conceptPage]) {
      expect(result.next).toBeNull();
      for (const { publication, summary } of result.items)
        expect(publication).toMatchObject({ realmId, subjectId: summary.id, verdict: 'adopt' });
    }
    expect(second.category).toEqual(first.characters.category);
    expect(second.items.map(({ summary }) => [summary.id, summary.type])).toEqual([
      [secondCharacter, 'wd:Q95074'],
      [firstCharacter, 'wd:Q95074'],
    ]);
    expect(workPage.category).toEqual(first.works.category);
    expect(workPage.items.map(({ summary }) => [summary.id, summary.type])).toEqual([
      [arc, 'wd:Q2620972'],
      [book, 'schema:Book'],
    ]);
    for (const { summary } of workPage.items) expect(summary.types).toContain('schema:CreativeWork');
    expect(conceptPage.category).toEqual(first.concepts.category);
    expect(conceptPage.items.map(({ summary }) => [summary.id, summary.type])).toEqual([
      [world.conceptId, 'skos:Concept'],
    ]);

    // Continuing the same cursor rechecks both the Realm's current adoption and Subject disclosure.
    await world.checked('POST', `/v1/realms/${realmId}/publications/${world.conceptId}:withdraw`, {}, 200, {
      headers: { 'if-match': JSON.stringify(concept.publication.publicationId) },
    });
    expect((await page(realmId, concepts)).items).toEqual([]);
    await world.checked('POST', `/v1/subjects/${book}:hide`, { reason: 'Withdraw Book disclosure' }, 200);
    expect((await page(realmId, works)).items.map(({ summary }) => summary.id)).toEqual([arc]);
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
    const categoryId = first.characters.category!.id;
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
    const protectedSubjects = { characters: outsider, works: otherBook, concepts: otherConcept };
    for (const category of categories) {
      const protectedPage = await page(otherRealmId, { category }, world.owner.bearer);
      const expected = identity(otherRealmId, category);
      expect(protectedPage.category).toEqual(expected);
      expect(protectedPage.items.map(({ summary }) => summary.id)).toEqual([protectedSubjects[category]]);
      await world.checked('PUT', `/v1/follows/${expected.id}`, undefined, 404, credentials);
    }

    const { realm: workshop } = await world.checked('POST', '/v1/realms', { title: 'Workshop', visibility: 'public' });
    const id = workshop.realmId as string;
    expect(await page(id)).toEqual({ items: [], next: null });
    for (const category of categories) {
      expect((await shelf(id, { category })).status).toBe(404);
      await world.checked('PUT', `/v1/follows/${identity(id, category).id}`, undefined, 404, credentials);
    }
    const { realm: enabled } = await world.checked('PATCH', `/v1/realms/${id}`, { contextId: GLOBAL_CONTEXT }, 200, {
      headers: { 'if-match': JSON.stringify(workshop.headRevisionId) },
    });
    for (const category of categories) {
      const expected = identity(id, category);
      expect(await page(id, { category })).toEqual({ category: expected, items: [], next: null });
      const { follow } = await world.checked('PUT', `/v1/follows/${expected.id}`, undefined, 200, credentials);
      expect(follow).toMatchObject({ targetId: expected.id, targetType: 'realm_category', state: 'following' });
    }
    await world.checked('PATCH', `/v1/realms/${id}`, { title: 'Renamed workshop', contextId: GLOBAL_CONTEXT }, 200, {
      headers: { 'if-match': JSON.stringify(enabled.headRevisionId) },
    });
    const retained = await world.checked(
      'GET',
      '/v1/follows?targetType=realm_category&view=FULL',
      undefined,
      200,
      credentials,
    );
    expect(retained.follows).toHaveLength(1 + categories.length);
    expect(retained.follows).toContainEqual(
      expect.objectContaining({
        targetId: categoryId,
        destination: { kind: 'realm_category', realmId, category: 'characters' },
      }),
    );
    for (const category of categories) {
      const expected = identity(id, category);
      expect((await page(id, { category })).category).toEqual(expected);
      expect(retained.follows).toContainEqual(
        expect.objectContaining({
          targetId: expected.id,
          target: { id: expected.id, type: 'realm_category', label: expect.stringContaining('Renamed workshop') },
          destination: { kind: 'realm_category', realmId: id, category },
        }),
      );
    }
  } finally {
    await world.close();
  }
}, 180_000);
