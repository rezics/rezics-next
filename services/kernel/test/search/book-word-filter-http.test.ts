import { expect, test } from 'bun:test';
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
    await fixture.catchUp([tag, other, edge, longer, wrongTag, tooShort, wrongText, missingCount]);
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
