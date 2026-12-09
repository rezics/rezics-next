import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { FilterDocument } from '@rezics/filter';
import { compileFilter } from '../../src/search/filter.ts';
import { subjectGenerations, subjectIndexName } from '../../src/search/indices.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import type { PublicFilterConsumerJob } from '../../src/search/public-filter-consumer-contract.ts';
import { createReleasedDiscoveryFixture, discoveryStatement } from '../support/released-discovery.ts';
import { observeComposedWarmup } from './support/composed-page-cost.ts';

const property = 'schema:duration';
const unit = 'http://www.wikidata.org/entity/Q11574';
const points = ['9007199254740995', '9007199254740996', '9007199254740997', '9007199254740998'] as const;

function scaledInteger(amount: string): bigint {
  const [whole, fraction = ''] = amount.split('.');
  return BigInt(whole! + fraction.padEnd(1, '0'));
}

test('mounted exact quantities retain candidate recall and lossless response amounts', async () => {
  expect(new Set(points.slice(0, 3).map(Number)).size).toBe(1);
  const marker = `quantityoracle${randomUUID()
    .replaceAll('-', '')
    .replace(/[0-9]/g, (digit) => 'ghijklmnop'[Number(digit)]!)}`;
  const text = JSON.stringify(marker);
  const fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native', searchWorker: 'owned-child' });
  try {
    await fixture.setup.openFeatures(['search', 'search_advanced']);
    const native = fixture.search!;
    const discoveryStages = new Set<string>();
    const origin = await native.startDefaultSearchServer(({ stage, result, generation, generationState }) => {
      discoveryStages.add(JSON.stringify({ stage, result, generation, generationState }));
    });
    const created = [];
    for (const amount of points) {
      created.push(
        await fixture.createSubject('schema:Movie', `${marker} ${created.length}`, {
          [property]: [discoveryStatement(property, { amount: `+${amount}`, unit })],
        }),
      );
    }
    const search = createOpenSearch(process.env.OPENSEARCH_URL!);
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
      const catalogueStages = new Set<string>();
      let repair: PublicFilterConsumerJob | undefined;
      if (discovery) discoveryStages.clear();
      const body = { text, filter, properties: [property], sort: 'id', limit: 10 };
      async function readDiscovery() {
        const result = await fetch(new URL('/v1/subjects:search', origin), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...body, representation: 'discovery-v1' }),
        });
        return { status: result.status, body: (await result.json()) as Record<string, unknown> };
      }
      async function readCatalogue() {
        const { value, stages } = await observeComposedWarmup(() =>
          fixture.request('anonymous', 'POST', '/v1/subjects:search', body),
        );
        for (const { snapshot, stage, status, reason, sourceReason, job, repair: observedRepair } of stages) {
          catalogueStages.add(JSON.stringify({ snapshot, stage, status, reason, sourceReason, job }));
          if (observedRepair) repair = observedRepair;
        }
        return value;
      }
      for (;;) {
        const response = await (discovery ? readDiscovery() : readCatalogue());
        if (response.status === 200) return response;
        const preparing =
          response.status === 503 && ['index_not_ready', 'semantic_not_ready'].includes(String(response.body.code));
        if (!preparing || Date.now() >= deadline) {
          const controls = discovery
            ? undefined
            : await Promise.all(
                [undefined, { statement: { property, range: { unit, gte: 0 } } }].map(async (control) => {
                  const { value, stages } = await observeComposedWarmup(() =>
                    fixture.request('anonymous', 'POST', '/v1/subjects:search', { ...body, filter: control }),
                  );
                  return { status: value.status, code: value.body.code, stages };
                }),
              );
          throw new Error(
            `Exact quantity ${discovery ? 'Discovery' : 'Catalogue'} read failed: ${JSON.stringify({
              status: response.status,
              body: response.body,
              stages: [...(discovery ? discoveryStages : catalogueStages)].map((value) => JSON.parse(value)),
              controls,
            })}`,
          );
        }
        if (repair) {
          // Drive the actual job produced by this HTTP request. The owned publishers and repair worker stay live.
          const job = repair;
          repair = undefined;
          const step = await native.repair(job, { deadline: Math.min(deadline, Date.now() + 10_000) });
          catalogueStages.add(JSON.stringify({ stage: 'repair', job: job.job, status: step.status }));
          if (step.status === 'progress' || step.status === 'settled') continue;
        }
        await Bun.sleep(250);
      }
    };
    const failures: unknown[] = [];
    for (const [bound, endpoint] of [
      ['lte', '9007199254740996'],
      ['gte', '9007199254740996.5'],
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
        const responses = await Promise.allSettled([ready(filter, false), ready(filter, true)]);
        for (const [offset, result] of responses.entries()) {
          const representation = offset === 0 ? 'Catalogue' : 'Discovery';
          const label = `${representation} ${negated ? 'NOT ' : ''}${bound} ${endpoint}`;
          try {
            if (result.status === 'rejected') throw result.reason;
            const response = result.value;
            expect(response.status, label).toBe(200);
            type Facts = { facts?: Record<string, unknown> };
            const hits =
              offset === 0
                ? (response.body.subjects as ({ id: string } & Facts)[])
                : (response.body.hits as ({ key: { id: string } } & Facts)[]).map(({ key, facts }) => ({
                    id: key.id,
                    facts,
                  }));
            expect(hits.map(({ id }) => id).sort(), label).toEqual([...expected.keys()].sort());
            for (const hit of hits)
              expect(hit.facts?.[property], label).toEqual([{ kind: 'quantity', amount: expected.get(hit.id), unit }]);
          } catch (error) {
            failures.push(new Error(label, { cause: error }));
          }
        }
      }
    }
    if (failures.length) throw new AggregateError(failures, 'Exact quantity wire outcomes');
  } finally {
    await fixture.close();
  }
}, 420_000);
