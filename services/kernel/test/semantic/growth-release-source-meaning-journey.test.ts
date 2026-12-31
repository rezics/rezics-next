import { expect, test } from 'bun:test';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { checkGrowth, seed } from '../support/growth.ts';
import { createListPresentationFixture } from './support/list-presentation-fixture.ts';
import { assertListGrowthPaths, unrelatedFacts } from './support/list-facts-growth.ts';

test('fixed-page native work stays bounded at 64, 512 and 4096 unrelated source concepts', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const work = await f.create('schema:VideoGame', {}, { en: 'Requested visual-novel work' });
    const prior = await f.create('wd:Q20631656', {}, { en: 'Requested prior release' });
    const release = await f.create('wd:Q20631656', { 'wdt:P155': prior }, { en: 'Requested current release' });
    const workLink = await f.propose(release, 'schema:exampleOfWork', work);
    await f.checked('POST', `/v1/subjects/${release}/candidates/${workLink}:accept`, {
      context: GLOBAL_CONTEXT,
      expected_head: null,
    });
    await f.checked('POST', `/v1/subjects/${release}:adopt`, {
      context: GLOBAL_CONTEXT,
      property: 'schema:exampleOfWork',
      target: work,
      mode: 'replace',
      selection: [{ candidate: workLink, rank: 'normal' }],
      expected_head: null,
    });
    await f.drain();
    const data = unrelatedFacts(f, release, {
      name: 'release-source-meaning-unrelated',
      type: 'skos:Concept',
      property: 'schema:keywords',
      value: (subject) => subject,
      source: 'release_growth',
      prefix: 'unrelated',
    });
    const report = await checkGrowth(f.db, {
      name: 'Requested release slots among unrelated source concepts',
      scales: [64, 512, 4096],
      bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
      byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
      includeBackends: true,
      counted: { read: () => ({}), limits: { connections: 1 }, bounds: { connections: 'constant' } },
      async grow(db, scale, previous) {
        await seed(db, data, { from: previous, to: scale });
      },
      async operation() {
        const read = await f.call('GET', `/v1/subjects/${release}`);
        expect(read.status, JSON.stringify(read.body)).toBe(200);
        const statements = read.body.subject.statements as Record<string, { value: { content: unknown } }[]>;
        expect(statements['wdt:P155']?.map((row) => row.value.content)).toEqual([prior]);
        expect(statements['schema:exampleOfWork']?.map((row) => row.value.content)).toEqual([work]);
        const page = await f.call('GET', `/v1/subjects/${release}/relations?property=wdt%3AP155&limit=20`);
        expect(page.status, JSON.stringify(page.body)).toBe(200);
        expect((page.body.relations as unknown[]).length).toBe(1);
        expect(page.body.next).toBeNull();
        return {};
      },
    });
    assertListGrowthPaths(report);
  } finally {
    await f.close();
  }
}, 1_800_000);
