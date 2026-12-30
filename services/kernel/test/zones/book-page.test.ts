import { expect, test } from 'bun:test';
import { planReads, platformRegistry, walkStructuralContent, type CompositionDocument } from '@rezics/composition';
import { newId } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createReleasedDiscoveryFixture, discoveryKey } from '../support/released-discovery.ts';
import { waitForBookRank } from './book-rank-fixture.ts';
import { createBody, resourceFixture } from './resource-fixture.ts';

test('a saved Books route charges its selected preview and withholds forthcoming editorial choices', async () => {
  const fixture = await resourceFixture();
  try {
    await fixture.available();
    const input = createBody();
    input.configuration.scope = [];
    const workId = newId(0x7116);
    const document: CompositionDocument = {
      root: { props: {} },
      content: [
        {
          type: 'TypeList',
          props: { id: 'works', title: { en: 'Works' }, types: ['schema:Book'], sort: 'name', limit: 6 },
        },
        {
          type: 'ListTabs',
          props: {
            id: 'activity',
            title: { en: 'Activity' },
            active: 'newSerials',
            children: ['newSerials', 'recentReviews'].map((order) => ({
              type: 'BookFeed',
              props: { id: order, title: { en: order }, order, source: 'works', limit: 3 },
            })),
          },
        },
        ...['2098-02-01', '2098-02-02'].map((day, index) => ({
          type: 'BookEditorial',
          props: {
            id: 'daily' + index,
            section: 'daily',
            entries: [{ id: 'future' + index, day, workId, note: { en: 'Unannounced pick' } }],
          },
        })),
      ],
    };
    const games = ['name', 'collections'].map((sort) => ({
      type: 'TypeList',
      props: { id: sort, title: sort, types: ['schema:VideoGame'], sort, limit: 6 },
    }));
    const group = {
      type: 'ListTabs',
      props: { id: 'order', title: 'Games', active: 'name', children: games },
    };
    const preview = {
      type: 'TypeList',
      props: { id: 'novels', title: 'Novels', types: ['schema:Book'], sort: 'name', limit: 6 },
    };
    const feed = {
      type: 'BookFeed',
      props: { id: 'reviews', title: 'Reviews', order: 'recentReviews', source: 'novels', limit: 3 },
    };
    input.configuration.pages = [
      { id: '9ba29021-f190-4f7f-8e75-1d03ff47234d', route: '', document },
      {
        id: '20f52547-7eed-4860-b852-737129b14476',
        route: 'games',
        document: { root: { props: {} }, content: [group] },
      },
      {
        id: '8b8d2dea-1cde-4349-bffc-4fb2e7a24547',
        route: 'mixed',
        document: {
          root: { props: {} },
          content: [preview, { ...group, props: { ...group.props, children: [...games, feed] } }],
        },
      },
    ];
    const { id, revision } = await fixture.create(input);
    const url = '/v1/zones/' + id;
    const publication = await fixture.call(
      'owner',
      'POST',
      url + ':publish',
      { visibility: 'public' },
      fixture.conditional(revision),
    );
    expect(publication.status, JSON.stringify(publication.body)).toBe(200);
    const request = { target: { route: '' }, selection: { tabs: { activity: 'recentReviews' } } };
    const closed = await fixture.call('anonymous', 'POST', url + ':readPage', request);
    expect(closed.status).toBe(403);
    expect(closed.body.code).toBe('platform_closed');
    await fixture.access.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', 'gate:zone_sources');
    const read = await fixture.call('editor', 'POST', url + ':readPage', request);
    expect(read.status, JSON.stringify(read.body)).toBe(200);
    expect(read.headers.get('cache-control')).toBe('private, no-store');
    expect(read.body.classifications).toEqual([]);
    expect(JSON.stringify(read.body)).not.toContain('Unannounced pick');
    expect(JSON.stringify(read.body)).not.toContain(workId);
    const visible = read.body.document as CompositionDocument;
    const plan = planReads(platformRegistry, visible, { subject: null });
    expect(plan.nodes.newSerials).toBeUndefined();
    expect(plan.nodes.recentReviews).toBeDefined();
    expect(Object.keys(read.body.reads).sort()).toEqual(Object.keys(plan.reads).sort());
    for (const node of ['daily0', 'daily1', 'recentReviews'])
      expect(read.body.reads[plan.nodes[node]!]).toEqual({ status: 200, body: { entries: [] } });
    expect(read.body.reads[plan.nodes.works!].body).toEqual({ subjects: [], next: null });
    const saved = await fixture.configuration(id);
    expect(saved.body.configuration.pages[0].document).toEqual(document);
    // Neither the unrelated Work preview nor its inactive feed requires a classification read.
    for (const route of ['games', 'mixed']) {
      const choice = { target: { route }, selection: { tabs: { order: 'collections' } } };
      const selected = await fixture.call('editor', 'POST', url + ':readPage', choice);
      expect(selected.status, JSON.stringify(selected.body)).toBe(200);
      expect(selected.body).not.toHaveProperty('classifications');
      const active = planReads(platformRegistry, selected.body.document as CompositionDocument, { subject: null });
      expect(active.nodes).toEqual(route === 'games' ? { collections: 'r0' } : { novels: 'r0', collections: 'r1' });
      expect(Object.keys(selected.body.reads).sort()).toEqual(Object.keys(active.reads).sort());
      const invalid = await fixture.call('editor', 'POST', url + ':readPage', {
        ...choice,
        selection: {
          ...choice.selection,
          filters: [{ node: 'collections', property: 'schema:genre', scheme: workId, concept: workId }],
        },
      });
      expect(invalid.status).toBe(400);
    }
  } finally {
    await fixture.close();
  }
}, 120_000);

test('the released Books starter keeps all saved scopes when a visitor refines its works list', async () => {
  // A fresh Search node must publish its initial Subject generation before text convergence.
  const fixture = await createReleasedDiscoveryFixture({
    version: 1,
    search: 'native',
    coldPublicationDeadline: Date.now() + 160_000,
  });
  try {
    // The native fixture waits for Search visibility while seeding. Keep Zone access closed separately.
    await fixture.setup.openFeatures(['search', 'search_advanced']);
    const { subjects, edition } = await fixture.books();
    await waitForBookRank(
      fixture,
      Object.values(subjects).map((row) => row.id),
    );
    await waitForBookRank(fixture, [edition.id], 'bf:Instance');
    const { sourceScheme, harem } = await fixture.classification();
    const input = createBody();
    const editionPage = input.configuration.pages.find(({ route }) => route === 'editions')!;
    const editionNode = [...walkStructuralContent(platformRegistry, editionPage.document.content)].find(
      ({ props }) => props.id === 'editions',
    )!;
    editionNode.props.limit = 1;
    expect(input.configuration.scope).toEqual(['book/all', 'book/editions', 'book/before-2000']);
    await fixture.grant('editor', ['zone:create'], GLOBAL_CONTEXT);
    const created = await fixture.request('editor', 'POST', '/v1/zones', input, discoveryKey());
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const { id, revision } = created.body.zone as { id: string; revision: string };
    const url = '/v1/zones/' + id;
    const published = await fixture.request(
      'editor',
      'POST',
      url + ':publish',
      { visibility: 'public' },
      {
        ...discoveryKey(),
        'if-match': '"' + revision + '"',
      },
    );
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    const home = { target: { route: '' }, languages: ['en'] };
    const closed = await fixture.request('anonymous', 'POST', url + ':readPage', home);
    expect(closed.status).toBe(403);
    expect(closed.body.code).toBe('platform_closed');
    await fixture.setup.openFeatures(['zone_sources']);
    async function read(body: typeof home & { selection?: unknown }, cursor?: string) {
      const seen = new Set<string>();
      let query = cursor ? '?cursor=' + encodeURIComponent(cursor) : '';
      for (;;) {
        const answer = await fixture.request('anonymous', 'POST', url + ':readPage' + query, body);
        expect(answer.headers.get('cache-control')).toBe('private, no-store');
        if (answer.status !== 202) {
          expect(answer.status, JSON.stringify(answer.body)).toBe(200);
          return answer.body;
        }
        const next = answer.body.next as string;
        expect(answer.body).toEqual({ next: expect.any(String) });
        expect(seen.has(next)).toBe(false);
        seen.add(next);
        query = '?cursor=' + encodeURIComponent(next);
      }
    }
    function list(page: Awaited<ReturnType<typeof read>>, node: string) {
      const plan = planReads(platformRegistry, page.document as CompositionDocument, { subject: null });
      const reads = page.reads as Record<
        string,
        { status: number; body: { subjects: { id: string }[]; next: string | null } }
      >;
      const slot = reads[plan.nodes[node]!]!;
      expect(slot.status).toBe(200);
      return slot.body;
    }
    const filter = { node: 'works', property: 'schema:keywords', scheme: sourceScheme.id, concept: harem.id };
    const first = await read(home);
    expect(first.classifications).toContainEqual({ ...filter, label: expect.any(String) });
    const preview = list(first, 'works');
    expect(preview.subjects).toHaveLength(6);
    expect(preview.next).toEqual(expect.any(String));
    expect(preview).toHaveProperty('zoneStatistic', { count: 7, relation: 'exact' });
    expect(preview).toHaveProperty('bookContinuation', { section: 'browse-works', node: 'works', route: 'works' });
    const refined = await read({ ...home, target: { route: 'works' }, selection: { filters: [filter] } });
    const works = list(refined, 'works');
    const ids = works.subjects.map((row) => row.id);
    expect(ids).not.toContain(edition.id);
    expect(ids.sort()).toEqual(
      [
        subjects['B-long'].id,
        subjects['B-edge'].id,
        subjects['B-unknown'].id,
        subjects['B-characters'].id,
        subjects['B-tag-only'].id,
      ].sort(),
    );
    expect(works.next).toBeNull();
    expect(works).toHaveProperty('zoneStatistic', { count: 5, relation: 'exact' });

    // This admitted concept is used only as a keyword. The genre predicate has a proven empty set.
    const empty = await read({
      ...home,
      target: { route: 'works' },
      selection: { filters: [{ ...filter, property: 'schema:genre' }] },
    });
    expect(list(empty, 'works')).toMatchObject({ subjects: [], zoneStatistic: { count: 0, relation: 'exact' } });

    // The same visitor must be able to open the edition excluded from the Work list.
    const editionRequest = { ...home, target: { route: 'editions' } };
    const editions = await read(editionRequest);
    const editionRead = list(editions, 'editions');
    expect(editionRead.subjects).toEqual([expect.objectContaining({ id: edition.id, type: 'bf:Instance' })]);
    expect(editionRead.next).toBeNull();
    expect(editionRead).toHaveProperty('zoneStatistic', { count: 1, relation: 'exact' });
    expect(editions.classifications).toBeUndefined();

    // Split one tied NAME group across three windows. Reopening the middle
    // one must preserve its successor and must never count just the last page.
    const title = 'Book edition, pages are not work words';
    const added = [
      await fixture.createSubject('bf:Instance', title),
      await fixture.createSubject('bf:Instance', title),
    ];
    await fixture.catchUp(added);
    const ordered = [edition, ...added].map(({ id }) => id).sort();
    await waitForBookRank(fixture, ordered, 'bf:Instance');
    let cursor: string | undefined;
    for (const [index, expected] of ordered.entries()) {
      const window = list(await read(editionRequest, cursor), 'editions');
      expect(window.subjects.map(({ id }) => id)).toEqual([expected]);
      expect(window).not.toHaveProperty('zoneStatistic');
      if (index === 1) {
        const replay = list(await read(editionRequest, cursor), 'editions');
        expect(replay).toEqual(window);
      }
      if (index < ordered.length - 1) {
        expect(window.next).toEqual(expect.any(String));
        cursor = window.next!;
      } else expect(window.next).toBeNull();
    }

    // An insertion before the retained opening leaves its entire suffix unchanged.
    // Only a publication-bound replay can distinguish this from the original list.
    const earlier = await fixture.createSubject('bf:Instance', 'An earlier printing');
    await fixture.catchUp([earlier]);
    await waitForBookRank(fixture, [earlier.id, ...ordered], 'bf:Instance');
    const stale = await fixture.request(
      'anonymous',
      'POST',
      url + ':readPage?cursor=' + encodeURIComponent(cursor!),
      editionRequest,
    );
    expect(stale.status, JSON.stringify(stale.body)).toBe(409);
    expect(stale.body).toMatchObject({ code: 'stale_cursor' });
    expect(stale.body).not.toHaveProperty('reads');
  } finally {
    await fixture.close();
  }
}, 210_000);
