import { expect, test } from 'bun:test';
import { discoveryAlias } from '../../src/search/indices.ts';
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
    const publicationStart = performance.now();
    let visible = 0;
    do {
      try {
        const response = await engine.request<{
          timed_out: boolean;
          _shards: { failed: number };
          hits: { hits: { _source: { id: string } }[] };
        }>('POST', '/' + alias + '/_search', {
          size: ids.length,
          _source: ['id'],
          track_total_hits: false,
          query: { bool: { filter: [{ terms: { id: ids } }, { term: { kind: 'schema:Book' } }] } },
        });
        if (!response.body.timed_out && response.body._shards.failed === 0)
          visible = new Set(response.body.hits.hits.map((hit) => hit._source.id).filter((id) => ids.includes(id))).size;
      } catch (error) {
        if (!(error instanceof OpenSearchError && (error.status === 404 || error.status === 503))) throw error;
      }
      if (visible === ids.length) break;
      await Bun.sleep(250);
    } while (performance.now() - publicationStart < 30_000);
    const native = await fixture.inspect(
      'SELECT g.generation::text,g.state,p.owner,p.complete,p.certified FROM search.discovery_generation g ' +
        'LEFT JOIN search.discovery_population p USING (partition_no,prefix,generation) ' +
        'WHERE g.partition_no=0 AND g.prefix=$1 ORDER BY g.generation,p.owner',
      [prefix],
    );
    console.info(
      'Book filter publication',
      JSON.stringify({
        visible,
        expected: ids.length,
        elapsedMs: performance.now() - publicationStart,
        generations: native.rows,
      }),
    );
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
    const page = async (limit: number, cursor?: string) => {
      const start = performance.now();
      const response = await fixture.request('anonymous', 'POST', '/v1/subjects:search', {
        ...request,
        limit,
        ...(cursor ? { cursor } : {}),
      });
      const ms = performance.now() - start;
      const detail = JSON.stringify({ http: response.status, elapsedMs: ms, code: response.body.code });
      console.info('Published Book filter request', detail);
      expect(response.status, detail).toBe(200);
      expect(Array.isArray(response.body.hits)).toBe(true);
      const ids = (response.body.hits as { key: { id: string } }[]).map(({ key }) => key.id);
      return { ids, next: response.body.next, ms };
    };
    const ordered = [edge.id, longer.id].sort();
    const first = await page(10);
    expect(first.ids).toEqual(ordered);
    expect(visible).toBe(ids.length);
    expect(first.next).toBeNull();
    expect(first.ms).toBeLessThan(1000);
    const split = await page(1);
    expect(split.ids).toEqual(ordered.slice(0, 1));
    expect(split.next).toEqual(expect.any(String));
    const last = await page(1, split.next as string);
    expect(last.ids).toEqual(ordered.slice(1));
    expect(last.next).toBeNull();
  } finally {
    await fixture.close();
  }
}, 180_000);
