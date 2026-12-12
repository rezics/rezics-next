import { expect, test } from 'bun:test';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createReleasedDiscoveryFixture, discoveryKey, discoveryStatement } from '../support/released-discovery.ts';
import { createBody } from './resource-fixture.ts';

test('an exhaustive filtered Books window proves one settled withdrawal and refuses a wider gap', async () => {
  const fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native' });
  try {
    const prefix = fixture.search!.indexPrefix;
    // Settle only the independent publication prerequisite. Every Zone read below is attempted once.
    const waitForRank = async (ids: string[]) => {
      const end = Date.now() + 150_000;
      while (Date.now() < end) {
        const { rows } = await fixture.inspect<{ ids: string[] }>(
          `SELECT array_agg(k.subject ORDER BY k.subject) AS ids FROM search.generation_publication j
           JOIN search.type_collection_rank_build b ON (b.partition_no,b.publication_job,b.physical_target,b.incarnation)=(j.partition_no,j.job,j.physical_target,j.native_incarnation)
           JOIN search.type_collection_rank_publication p ON (p.partition_no,p.physical_target,p.incarnation)=(b.partition_no,b.physical_target,b.incarnation)
           JOIN search.type_collection_rank_key k ON (k.partition_no,k.physical_target,k.incarnation,k.subject_type)=(p.partition_no,p.physical_target,p.incarnation,p.subject_type)
           WHERE j.prefix=$1 AND j.family='subjects' AND j.phase='active' AND j.fence IS NULL AND b.phase='ready' AND p.ready AND p.subject_type='schema:Book'`,
          [prefix],
        );
        if (rows[0]?.ids?.join() === ids.toSorted().join()) return;
        await Bun.sleep(500);
      }
      throw Error('The active type rank did not reach the current books');
    };
    const scheme = await fixture.createSubject('skos:ConceptScheme', 'Travel');
    const tag = await fixture.createSubject('skos:Concept', 'Snow', {
      'skos:inScheme': [discoveryStatement('skos:inScheme', scheme.id)],
    });
    const genre = await fixture.createSubject('skos:Concept', 'Expedition', {
      'skos:inScheme': [discoveryStatement('skos:inScheme', scheme.id)],
    });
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
    async function visible(expected: string[]) {
      const read = await page();
      expect(read.status, JSON.stringify(read.body)).toBe(200);
      expect(read.body.classifications).toContainEqual({ ...filter, label: expect.any(String) });
      const key = planReads(platformRegistry, read.body.document as CompositionDocument, { subject: null }).nodes
        .works!;
      const list = (read.body.reads as Record<string, { body: { subjects: { id: string }[]; next: string | null } }>)[
        key
      ]!;
      expect(list.body.subjects.map(({ id }) => id)).toEqual(expected);
      return { cursor: list.body.next, body: JSON.stringify(read.body) };
    }
    await waitForRank(ids);
    const first = await visible(ids.slice(0, 2));
    expect(first.body).toContain(genre.id);
    expect(first.cursor).toBeTruthy();
    await hide(ids[0]!);
    await waitForRank(ids.slice(1));
    const current = await visible(ids.slice(1));
    expect(current.cursor).toBeNull();
    expect(current.body).not.toContain(ids[0]!);
    expect(current.body).not.toContain(genre.id);
    const replay = await page(first.cursor!);
    expect(replay.status).toBe(409);
    expect(replay.body).toMatchObject({ code: 'stale_cursor' });
    await hide(ids[1]!);
    await waitForRank(ids.slice(2));
    const refused = await page();
    expect(refused.status, JSON.stringify(refused.body)).toBe(503);
    expect(refused.body.code).toBe('semantic_not_ready');
    expect(refused.body).not.toHaveProperty('reads');
  } finally {
    await fixture.close();
  }
}, 220_000);
