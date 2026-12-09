import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { FilterDocument } from '@rezics/filter';
import { compileFilter } from '../../src/search/filter.ts';
import { subjectGenerations, subjectIndexName } from '../../src/search/indices.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import { createReleasedDiscoveryFixture, discoveryStatement } from '../support/released-discovery.ts';

const property = 'schema:height';
const unit = 'http://www.wikidata.org/entity/Q11573';
const points = ['0.99999999999999999', '1', '1.00000000000000001', '2'] as const;

function scaledInteger(amount: string): bigint {
  const [whole, fraction = ''] = amount.split('.');
  return BigInt(whole! + fraction.padEnd(17, '0'));
}

test('mounted exact quantities retain candidate recall and lossless response amounts', async () => {
  const marker = `quantityoracle${randomUUID().replaceAll('-', '')}`;
  const fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native', searchWorker: 'owned-child' });
  try {
    await fixture.setup.openFeatures(['search', 'search_advanced']);
    const created = [];
    for (const amount of points) {
      created.push(
        await fixture.createSubject('wd:Q95074', `${marker} ${created.length}`, {
          [property]: [discoveryStatement(property, { amount: `+${amount}`, unit })],
        }),
      );
    }
    const search = createOpenSearch(process.env.OPENSEARCH_URL!);
    const native = fixture.search!;
    const prefix = native.indexPrefix;
    try {
      await native.converge(created, Date.now() + 240_000);
    } catch (error) {
      const observed = await subjectGenerations(search, prefix);
      console.error('Exact quantity catalogue readiness', observed);
      throw error;
    }
    const { active } = await subjectGenerations(search, prefix);
    if (active === undefined || active === null) throw new Error('The native catalogue generation did not publish');
    const index = subjectIndexName(prefix, active);
    const ids = created.map(({ id }) => id);

    const ready = async (filter: FilterDocument, discovery: boolean) => {
      const deadline = Date.now() + 35_000;
      for (;;) {
        const response = await fixture.request('anonymous', 'POST', '/v1/subjects:search', {
          text: marker,
          filter,
          properties: [property],
          limit: 10,
          ...(discovery && { representation: 'discovery-v1' }),
        });
        if (response.status !== 503 || Date.now() >= deadline) return response;
        await Bun.sleep(100);
      }
    };
    for (const [bound, endpoint] of [
      ['lte', '1'],
      ['gte', '1.00000000000000001'],
    ] as const) {
      for (const negated of [false, true]) {
        const leaf: FilterDocument = {
          statement: { property, range: { type: 'quantity', unit, [bound]: endpoint } },
        };
        const filter: FilterDocument = negated ? { not: leaf } : leaf;
        const expected = new Map<string, string>();
        for (const [offset, amount] of points.entries()) {
          const a = scaledInteger(amount);
          const b = scaledInteger(endpoint);
          if ((bound === 'lte' ? a <= b : a >= b) !== negated) expected.set(ids[offset]!, amount);
        }
        const candidates = await search.request<{ hits: { hits: { _id: string }[] } }>('POST', `/${index}/_search`, {
          query: {
            bool: {
              filter: [{ ids: { values: ids } }, compileFilter(filter, { prefix: 'q30' }).query],
            },
          },
          size: ids.length,
          _source: false,
        });
        const indexed = new Set(candidates.body.hits.hits.map(({ _id }) => _id));
        expect(candidates.status).toBe(200);
        for (const id of expected.keys()) expect(indexed.has(id)).toBe(true);
        for (const discovery of [false, true]) {
          const response = await ready(filter, discovery);
          expect(response.status, JSON.stringify(response.body)).toBe(200);
          const hits = (discovery ? response.body.hits : response.body.subjects) as {
            id: string;
            facts?: Record<string, unknown>;
          }[];
          expect(hits.map(({ id }) => id).sort()).toEqual([...expected.keys()].sort());
          for (const hit of hits)
            expect(hit.facts?.[property]).toEqual([{ kind: 'quantity', amount: expected.get(hit.id), unit }]);
        }
      }
    }
  } finally {
    await fixture.close();
  }
}, 420_000);
