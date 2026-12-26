import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { FilterDocument } from '@rezics/filter';
import { compileFilter } from '../../src/search/filter.ts';
import { subjectGenerations, subjectIndexName } from '../../src/search/indices.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import type { PublicFilterConsumerJob } from '../../src/search/public-filter-consumer-contract.ts';
import {
  createReleasedDiscoveryFixture,
  discoveryStatement,
  type ReleasedDiscoveryFixture,
} from '../support/released-discovery.ts';
import { observeComposedWarmup } from './support/composed-page-cost.ts';

const property = 'schema:duration';
const unit = 'http://www.wikidata.org/entity/Q11574';
const points = ['9007199254740995', '9007199254740996', '9007199254740997', '9007199254740998'] as const;

function scaledInteger(amount: string): bigint {
  const [whole, fraction = ''] = amount.split('.');
  return BigInt(whole! + fraction.padEnd(1, '0'));
}

async function reportedChapters(fixture: ReleasedDiscoveryFixture, name: string) {
  const property = 'rezics:chapterCount';
  const count = (amount: number) => discoveryStatement(property, { amount: `+${amount}`, unit: '1' });
  const include = await fixture.createSubject('skos:Concept', 'Ferries');
  const omit = await fixture.createSubject('skos:Concept', 'Ghosts');
  const work = (label: string, amount?: number, tags = [include]) =>
    fixture.createSubject('schema:Book', `${name} ${label}`, {
      ...(tags.length ? { 'schema:keywords': tags.map(({ id }) => discoveryStatement('schema:keywords', id)) } : {}),
      ...(amount === undefined ? {} : { [property]: [count(amount)] }),
    });
  const lower = await work('Lower', 99);
  const edge = await work('Edge', 100);
  const higher = await work('Higher', 101);
  const zero = await work('Zero', 0);
  const excluded = await work('Excluded', 101, [include, omit]);
  const other = await work('Untagged', 101, []);
  const serial = await work('Serial');
  const edition = (language: string, chapters: number) =>
    fixture.createSubject('bf:Instance', `${name} Serial ${language}`, {
      'schema:exampleOfWork': [discoveryStatement('schema:exampleOfWork', serial.id)],
      'schema:inLanguage': [discoveryStatement('schema:inLanguage', language)],
      [property]: [count(chapters)],
    });
  const english = await edition('en', 101);
  const french = await edition('fr', 99);
  const books = { type: { in: ['schema:Book'] } };
  const editions = { type: { in: ['bf:Instance'] } };
  const tag = (id: string) => ({ statement: { property: 'schema:keywords', in: [id] } });
  const threshold: FilterDocument = { statement: { property, range: { type: 'quantity', unit: '1', gte: '100' } } };
  const exactZero: FilterDocument = {
    statement: { property, range: { type: 'quantity', unit: '1', gte: '0', lte: '0' } },
  };
  const inFrench = { statement: { property: 'schema:inLanguage', in: ['fr'] } };
  // Keep a positive French control. A missing work total cannot borrow the English edition's count.
  const cases: [FilterDocument[], Record<string, string>][] = [
    [[books, threshold, tag(include.id), { not: tag(omit.id) }], { [edge.id]: '100', [higher.id]: '101' }],
    [[books, exactZero], { [zero.id]: '0' }],
    [[editions, threshold], { [english.id]: '101' }],
    [[editions, inFrench], { [french.id]: '99' }],
    [[editions, inFrench, threshold], {}],
  ];
  return {
    subjects: [include, omit, lower, edge, higher, zero, excluded, other, serial, english, french],
    query: { property, unit: '1', text: JSON.stringify(name) },
    cases,
  };
}

test('mounted exact quantities retain candidate recall and lossless response amounts', async () => {
  expect(new Set(points.slice(0, 3).map(Number)).size).toBe(1);
  const suffix = randomUUID()
    .replaceAll('-', '')
    .replace(/[0-9]/g, (digit) => 'ghijklmnop'[Number(digit)]!);
  const marker = `quantityoracle${suffix}`;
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
    const chapters = await reportedChapters(fixture, `chaptersoracle${suffix}`);
    const search = createOpenSearch(process.env.OPENSEARCH_URL!);
    const prefix = native.indexPrefix;
    try {
      await native.converge([...created, ...chapters.subjects], Date.now() + 240_000);
    } catch (error) {
      const observed = await subjectGenerations(search, prefix);
      console.error('Exact quantity catalogue readiness', observed);
      throw error;
    }
    const { active } = await subjectGenerations(search, prefix);
    if (active === undefined || active === null) throw new Error('The native catalogue generation did not publish');
    const index = subjectIndexName(prefix, active);
    const ids = created.map(({ id }) => id);

    const ready = async (filter: FilterDocument, discovery: boolean, query = { text, property, unit }) => {
      const deadline = Date.now() + 35_000;
      const catalogueStages = new Set<string>();
      let repair: PublicFilterConsumerJob | undefined;
      if (discovery) discoveryStages.clear();
      const body = { text: query.text, filter, properties: [query.property], sort: 'id', limit: 10 };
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
                [undefined, { statement: { property: query.property, range: { unit: query.unit, gte: 0 } } }].map(
                  async (control) => {
                    const { value, stages } = await observeComposedWarmup(() =>
                      fixture.request('anonymous', 'POST', '/v1/subjects:search', { ...body, filter: control }),
                    );
                    return { status: value.status, code: value.body.code, stages };
                  },
                ),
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
    for (const [and, expected] of chapters.cases) {
      const { body } = await ready({ and }, true, chapters.query);
      const hits = body.hits as { key: { id: string }; facts?: Record<string, unknown> }[];
      expect(hits.map(({ key }) => key.id).sort(), JSON.stringify(and)).toEqual(Object.keys(expected).sort());
      for (const { key, facts } of hits)
        expect(facts?.[chapters.query.property]).toEqual([{ kind: 'quantity', amount: expected[key.id], unit: '1' }]);
    }
  } finally {
    await fixture.close();
  }
}, 420_000);
