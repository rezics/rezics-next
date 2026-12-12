import { expect, test } from 'bun:test';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createReleasedDiscoveryFixture, discoveryKey, discoveryStatement } from '../support/released-discovery.ts';
import { waitForBookRank } from './book-rank-fixture.ts';
import { createBody } from './resource-fixture.ts';

test('an exhaustive filtered Books window proves one settled withdrawal and refuses a wider gap', async () => {
  const fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native' });
  try {
    const scheme = await fixture.createSubject('skos:ConceptScheme', 'Travel');
    const tag = await fixture.createSubject('skos:Concept', 'Snow', {
      'skos:inScheme': [discoveryStatement('skos:inScheme', scheme.id)],
    });
    const genre = await fixture.createSubject('skos:Concept', 'Expedition', {
      'skos:inScheme': [discoveryStatement('skos:inScheme', scheme.id)],
    });
    const edition = await fixture.createSubject('bf:Instance', 'Alpine edition');
    const ids: string[] = [];
    for (const name of ['Alps', 'Caucasus', 'Himalayas']) {
      const subject = await fixture.createSubject('schema:Book', name, {
        'schema:keywords': [discoveryStatement('schema:keywords', tag.id)],
        ...(ids.length ? {} : { 'schema:genre': [discoveryStatement('schema:genre', genre.id)] }),
      });
      ids.push(subject.id);
    }
    await fixture.grant('editor', ['zone:create', 'moderation:hide'], GLOBAL_CONTEXT);
    await fixture.grantAccount('bob', ['gate:zone_sources']);
    const input = createBody();
    input.configuration.pages
      .find(({ route }) => route === 'works')!
      .document.content.find(({ props }) => props.id === 'works')!.props.limit = 2;
    const created = await fixture.request('editor', 'POST', '/v1/zones', input, discoveryKey());
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const { id, revision } = created.body.zone as { id: string; revision: string };
    const url = '/v1/zones/' + id;
    const publish = await fixture.request(
      'editor',
      'POST',
      url + ':publish',
      { visibility: 'public' },
      { ...discoveryKey(), 'if-match': JSON.stringify(revision) },
    );
    expect(publish.status, JSON.stringify(publish.body)).toBe(200);
    const filter = { node: 'works', property: 'schema:keywords', scheme: scheme.id, concept: tag.id };
    const page = (cursor?: string) =>
      fixture.request('bob', 'POST', url + ':readPage' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''), {
        target: { route: 'works' },
        languages: ['en'],
        selection: { filters: [filter] },
      });
    const hide = async (subject: string) => {
      const hidden = await fixture.request(
        'editor',
        'POST',
        '/v1/subjects/' + subject + ':hide',
        { reason: 'withdraw' },
        discoveryKey(),
      );
      expect(hidden.status, JSON.stringify(hidden.body)).toBe(200);
    };
    async function visible(expected: string[], count: number) {
      const read = await page();
      expect(read.status, JSON.stringify(read.body)).toBe(200);
      expect(read.body.classifications).toContainEqual({ ...filter, label: expect.any(String) });
      const key = planReads(platformRegistry, read.body.document as CompositionDocument, { subject: null }).nodes
        .works!;
      const list = (read.body.reads as Record<string, { body: { subjects: { id: string }[]; next: string | null } }>)[
        key
      ]!;
      expect(list.body.subjects.map(({ id }) => id)).toEqual(expected);
      expect(list.body).toHaveProperty('zoneStatistic', { count, relation: 'exact' });
      return { cursor: list.body.next, body: JSON.stringify(read.body) };
    }
    await waitForBookRank(fixture, ids);
    await waitForBookRank(fixture, [edition.id], 'bf:Instance');
    const editions = () =>
      fixture.request('bob', 'POST', url + ':readPage', { target: { route: 'editions' }, languages: ['en'] });
    const firstEdition = await editions();
    expect(firstEdition.status, JSON.stringify(firstEdition.body)).toBe(200);
    expect(JSON.stringify(firstEdition.body)).toContain(edition.id);
    const first = await visible(ids.slice(0, 2), 3);
    expect(first.body).toContain(genre.id);
    expect(first.cursor).toBeTruthy();
    await hide(ids[0]!);
    await waitForBookRank(fixture, ids.slice(1));
    const current = await visible(ids.slice(1), 2);
    expect(current.cursor).toBeNull();
    expect(current.body).not.toContain(ids[0]!);
    expect(current.body).not.toContain(genre.id);
    // The Book-specific withdrawal witness never admits an Edition rank.
    const dirtyEdition = await editions();
    expect(dirtyEdition.status, JSON.stringify(dirtyEdition.body)).toBe(503);
    expect(dirtyEdition.body.code).toBe('semantic_not_ready');
    expect(dirtyEdition.body).not.toHaveProperty('reads');
    const replay = await page(first.cursor!);
    expect(replay.status).toBe(409);
    expect(replay.body).toMatchObject({ code: 'stale_cursor' });
    await hide(ids[1]!);
    await waitForBookRank(fixture, ids.slice(2));
    const refused = await page();
    expect(refused.status, JSON.stringify(refused.body)).toBe(503);
    expect(refused.body.code).toBe('semantic_not_ready');
    expect(refused.body).not.toHaveProperty('reads');
  } finally {
    await fixture.close();
  }
}, 220_000);
