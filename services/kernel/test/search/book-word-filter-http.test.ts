import { expect, test } from 'bun:test';
import { partitionOf, routeOf } from '../../src/route/contract.ts';
import { discoveryConsumer } from '../../src/search/consumer-name.ts';
import type { SubjectHttpHit } from '../../src/search/http/discovery/subject.ts';
import { discoveryAlias, discoveryIndexName } from '../../src/search/indices.ts';
import { createOpenSearch, OpenSearchError } from '../../src/search/opensearch.ts';
import { createReleasedDiscoveryFixture, discoveryStatement } from '../support/released-discovery.ts';

test('published Books return a ranked keyword, tag and word-count page on its first request', async () => {
  const fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native' });
  try {
    await fixture.setup.openFeatures(['search', 'search_advanced']);
    const tag = await fixture.createSubject('skos:Concept', 'Sea stories');
    const other = await fixture.createSubject('skos:Concept', 'Mountain stories');
    const title = '海風航誌';
    const writeBook = (name: string, tagId: string, words?: number) =>
      fixture.createSubject('schema:Book', name, {
        'schema:keywords': [discoveryStatement('schema:keywords', tagId)],
        ...(words === undefined
          ? {}
          : {
              'schema:wordCount': [discoveryStatement('schema:wordCount', { amount: '+' + words, unit: '1' })],
            }),
      });
    const edge = await writeBook(title, tag.id, 100_000);
    const longer = await writeBook(title, tag.id, 100_001);
    const wrongTag = await writeBook(title, other.id, 120_000);
    const tooShort = await writeBook(title, tag.id, 99_999);
    const wrongText = await writeBook('山中紀行', tag.id, 150_000);
    const missingCount = await writeBook(title, tag.id);
    // The generic catchUp helper searches a different Subject index by label. Observe the
    // actual Discovery read alias without issuing the visitor's request during setup.
    const prefix = fixture.search!.indexPrefix;
    const alias = discoveryAlias(prefix);
    const engine = createOpenSearch(process.env.OPENSEARCH_URL!);
    const ids = [edge, longer, wrongTag, tooShort, wrongText, missingCount].map(({ id }) => id);
    async function visibleOn(index: string) {
      try {
        const { body } = await engine.request<{
          timed_out: boolean;
          _shards: { failed: number };
          hits: { hits: { _source: { id: string } }[] };
        }>('POST', '/' + index + '/_search', {
          size: ids.length,
          _source: ['id'],
          track_total_hits: false,
          query: { bool: { filter: [{ terms: { id: ids } }, { term: { kind: 'schema:Book' } }] } },
        });
        if (!body.timed_out && body._shards.failed === 0)
          return new Set(body.hits.hits.map((hit) => hit._source.id).filter((id) => ids.includes(id))).size;
      } catch (error) {
        if (!(error instanceof OpenSearchError && (error.status === 404 || error.status === 503))) throw error;
      }
      return null;
    }
    const publicationStart = performance.now();
    let visible: number | null;
    do {
      visible = await visibleOn(alias);
      if (visible === ids.length) break;
      await Bun.sleep(250);
    } while (performance.now() - publicationStart < 30_000);
    const publicationMs = performance.now() - publicationStart;

    async function diagnosePublication() {
      const { rows: generations } = await fixture.inspect<{ generation: string; state: string }>(
        `SELECT generation::text,state FROM search.discovery_generation
         WHERE partition_no=0 AND prefix=$1 AND state NOT IN ('retiring','retired','quarantined')
         ORDER BY search.discovery_generation.generation`,
        [prefix],
      );
      const homes = [...new Set(ids.map((id) => partitionOf(routeOf(id)!)))];
      for (const { generation, state } of generations) {
        const number = Number(generation);
        const target = discoveryIndexName(prefix, number);
        const population = await fixture.inspect(
          `SELECT owner,count(*)::int AS allocated,
             count(*) FILTER (WHERE complete)::int AS complete,
             count(*) FILTER (WHERE certified)::int AS certified
           FROM search.discovery_population WHERE prefix=$1 AND generation=$2 GROUP BY owner ORDER BY owner`,
          [prefix, generation],
        );
        const replay = await fixture.inspect(
          `SELECT p.partition_no,p.epoch,p.position::text AS head,c.epoch AS checkpoint_epoch,
             c.position::text AS checkpoint
           FROM core.partition p LEFT JOIN core.consumer_checkpoint c
             ON c.partition_no=p.partition_no AND c.consumer=$1
           WHERE p.partition_no=ANY($2::int[]) ORDER BY p.partition_no`,
          [discoveryConsumer(prefix, number), homes],
        );
        const bookCoverage = await fixture.inspect(
          `SELECT r.consumer_bootstrap IS NOT NULL AS has_bootstrap,
             CASE WHEN $2 = 'active' THEN EXISTS (
               SELECT FROM semantic.public_filter_mixed_coverage(
                 r.physical_target,t.incarnation,d.read_definition,NULL,r.consumer
               )
             ) END AS current_coverage
           FROM search.public_filter_registration r
           JOIN search.public_filter_target t USING (partition_no,physical_target)
           JOIN semantic.public_filter_read_definition d ON d.partition_no=r.partition_no
             AND d.read_definition=(semantic.public_filter_native_json(r.consumer::jsonb)->>'readDefinition')::uuid
           WHERE r.partition_no=0 AND r.physical_target=$1 AND r.state='active' AND d.release_digest=$3
             AND d.dependency_keys @> '[{"kind":"property","property":"schema:keywords"},
               {"kind":"property","property":"schema:wordCount"},{"kind":"order","order":"relevance"}]'::jsonb
           ORDER BY r.id`,
          [target, state, fixture.release.digest],
        );
        console.info(
          'Book filter generation after first request',
          JSON.stringify({
            generation,
            state,
            visibleOnPhysicalTarget: await visibleOn(target),
            population: population.rows,
            bookHomeReplay: replay.rows,
            bookCoverage: bookCoverage.rows,
          }),
        );
      }
    }
    const request = {
      representation: 'discovery-v1',
      text: title,
      filter: {
        and: [
          { type: { in: ['schema:Book'] } },
          { statement: { property: 'schema:keywords', in: [tag.id] } },
          { statement: { property: 'schema:wordCount', range: { gte: 100_000, unit: '1' } } },
        ],
      },
      languages: ['zh-Hant'],
      descriptions: true,
      sort: 'relevance',
      limit: 10,
      kindPage: { limit: 8 },
      emptyRecoveryActions: [
        { kind: 'edit-query' },
        { kind: 'remove-type' },
        { kind: 'remove-facet', property: 'schema:keywords', value: tag.id },
        { kind: 'remove-range', property: 'schema:wordCount' },
      ],
    };
    const page = async (limit: number, cursor?: string, first = false) => {
      const start = performance.now();
      const response = await fixture.request('anonymous', 'POST', '/v1/subjects:search', {
        ...request,
        limit,
        ...(cursor ? { cursor } : {}),
      });
      const ms = performance.now() - start;
      const detail = JSON.stringify({ http: response.status, elapsedMs: ms, code: response.body.code });
      console.info('Published Book filter request', detail);
      if (first) {
        console.info(
          'Book filter publication',
          JSON.stringify({ visible, expected: ids.length, elapsedMs: publicationMs }),
        );
        if (response.status !== 200 || visible !== ids.length) {
          try {
            await diagnosePublication();
          } catch (error) {
            console.info('Book filter publication observation failed', error instanceof Error ? error.name : 'unknown');
          }
        }
      }
      expect(response.status, detail).toBe(200);
      expect(Array.isArray(response.body.hits)).toBe(true);
      return { hits: response.body.hits as SubjectHttpHit[], next: response.body.next, ms };
    };
    const ordered = [edge.id, longer.id].sort();
    const first = await page(10, undefined, true);
    expect(first.hits.map(({ key }) => key.id)).toEqual(ordered);
    for (const { key, summary, matchEvidence } of first.hits) {
      expect(key).toMatchObject({ owner: 'semantic', kind: 'schema:Book' });
      expect(summary).toMatchObject({ kind: 'subject', value: { id: key.id, type: 'schema:Book' } });
      expect(matchEvidence).toMatchObject({ state: 'current', source: { id: key.id } });
    }
    expect(visible).toBe(ids.length);
    expect(first.next).toBeNull();
    expect(first.ms).toBeLessThan(1000);
    const split = await page(1);
    expect(split.hits).toEqual(first.hits.slice(0, 1));
    expect(split.next).toEqual(expect.any(String));
    const last = await page(1, split.next as string);
    expect(last.hits).toEqual(first.hits.slice(1));
    expect(last.next).toBeNull();
  } finally {
    await fixture.close();
  }
}, 180_000);
