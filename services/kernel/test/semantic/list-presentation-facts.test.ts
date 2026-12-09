import { expect, test } from 'bun:test';
import { observeSql } from '../content/support/sql-observer.ts';
import { readListPresentationFacts } from '../../src/semantic/list-presentation.ts';
import { effectiveGlobalSlotFacts, effectiveGlobalSlotFactsBatch } from '../../src/semantic/slots.ts';
import slotHeads from '../../src/semantic/slots-read-global-heads.sql';
import compactHistories from '../../src/semantic/slots-read-global-compact.sql';
import selectedCandidates from '../../src/semantic/slots-read-global-candidates.sql';
import hiddenCandidates from '../../src/semantic/slots-read-hidden.sql';
import { createListPresentationFixture } from './support/list-presentation-fixture.ts';

import { ensureAccountAgent } from '../../src/semantic/account-agents.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { readPartitions } from '../../src/partition/partition.ts';
import { withBoundedReadOnlyTransaction } from '../../src/database/pool.ts';
import { readLabels } from '../../src/semantic/public-subject-facts.ts';
import labelsRead from '../../src/semantic/read-labels.sql';

test('current visible labels share one exact same-node batch across homes while hidden and missing keys stay absent', async () => {
  const f = await createListPresentationFixture();
  try {
    const book = await f.create('schema:Book', {}, { en: 'Original', ja: '原文' });
    const film = await f.create('schema:Movie', {}, { fr: 'Film' });
    const blank = (await ensureAccountAgent(f.pool, { account: f.accounts.reader, kind: 'person', name: null })).subject
      .id;
    const hidden = await f.create('schema:Person', {}, { en: 'Withheld' });
    await f.hide(hidden);
    const missing = newId((routeOf(book)! + 16) % 65536);
    const ids = [book, film, missing, blank, hidden, book];
    const homes = [...new Set(ids.map((id) => partitionOf(routeOf(id)!)))];
    const trace = observeSql(f.pool);
    try {
      const read = (together: boolean) =>
        withBoundedReadOnlyTransaction(f.pool, Date.now() + 5000, async (client) => {
          const current = new Map((await readPartitions(client, homes)).map((row) => [row.partitionNo, row]));
          return readLabels(client, ids, together ? current : undefined);
        });
      const result = await read(true);
      const labelReads = () =>
        trace.records.filter(
          ({ statement }) => statement === labelsRead.sql || statement === labelsRead['~standard'].query.text,
        );
      expect(labelReads()).toHaveLength(1);
      expect(result).toEqual(
        new Map([
          [book, { en: 'Original', ja: '原文' }],
          [film, { fr: 'Film' }],
          [blank, {}],
        ]),
      );
      expect(await read(false)).toEqual(result);
      expect(labelReads()).toHaveLength(1 + homes.length);
    } finally {
      await trace.close();
    }
  } finally {
    await f.close();
  }
}, 180000);

test('native released book film and recipe list facts come from actual adopted values in one original-keyed batch', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const book = await f.create('schema:Book', { 'schema:wordCount': { amount: '+1000001', unit: '1' } });
    const film = await f.create('schema:Movie', {
      'schema:duration': { amount: '+5400', unit: 'http://www.wikidata.org/entity/Q11574' },
    });
    const recipe = await f.create('schema:Recipe', {
      'schema:cookTime': { amount: '+25', unit: 'http://www.wikidata.org/entity/Q7727' },
    });
    const values = await readListPresentationFacts(await f.deps('anonymous'), [book, film, recipe], {
      languages: ['en'],
    });
    expect(values.get(book)).toEqual({
      id: book,
      facts: { 'schema:wordCount': [{ kind: 'quantity', amount: '1000001', unit: '1' }] },
    });
    expect(values.get(film)).toEqual({
      id: film,
      facts: {
        'schema:duration': [{ kind: 'quantity', amount: '5400', unit: 'http://www.wikidata.org/entity/Q11574' }],
      },
    });
    expect(values.get(recipe)).toEqual({
      id: recipe,
      facts: { 'schema:cookTime': [{ kind: 'quantity', amount: '25', unit: 'http://www.wikidata.org/entity/Q7727' }] },
    });
    expect(f.maximumHeldBackends()).toBeLessThanOrEqual(1);
  } finally {
    await f.close();
  }
}, 180000);

test('batched Global slots preserve compact, adopted and absent evidence across the 256-slot boundary', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const property = 'schema:inLanguage';
    const expanded = await f.create('schema:Book', { [property]: 'en' });
    const first = await f.propose(expanded, property, 'fr');
    const second = await f.propose(expanded, property, 'de');
    await f.adopt(expanded, property, [second, first], 1);
    const compact = await f.create('schema:Book', { [property]: 'ja' });
    const slots = [
      { subject: expanded, property },
      { subject: compact, property },
      { subject: compact, property: 'schema:datePublished' },
    ];
    const trace = observeSql(f.pool);
    const client = await f.pool.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const expected: Awaited<ReturnType<typeof effectiveGlobalSlotFacts>>[] = [];
      for (const { subject, property } of slots)
        expected.push(await effectiveGlobalSlotFacts(client, subject, property));
      expect(expected[0]!.facts.map((fact) => fact.statement_id)).toEqual([second, first]);
      expect(expected[1]!.facts).toHaveLength(1);
      expect(expected[2]).toEqual({ facts: [], basis: [] });
      const inputs = Array.from({ length: 257 }, (_, index) => slots[index % slots.length]!);
      const start = trace.records.length;
      const views = await effectiveGlobalSlotFactsBatch(client, inputs);
      expect<unknown>(views).toEqual(inputs.map((_, index) => expected[index % slots.length]!));
      const statements = trace.records.slice(start).map((record) => record.statement);
      // The first 256 slots contain 257 selected facts. The last slot contains one more compact fact.
      for (const [query, expectedCount] of [
        [slotHeads, 2],
        [compactHistories, 2],
        [selectedCandidates, 1],
        [hiddenCandidates, 3],
      ] as const) {
        const count = statements.filter((text) => text === query['~standard'].query.text || text === query.sql).length;
        expect(count).toBe(expectedCount);
      }
    } finally {
      await client.query('ROLLBACK');
      client.release();
      await trace.close();
    }
  } finally {
    await f.close();
  }
}, 180000);

test('native current withholding conceals the subject rather than leaking sibling list facts or false empty proof', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const id = await f.create('schema:Book', { 'schema:wordCount': { amount: '+12345', unit: '1' } });
    expect(
      (await readListPresentationFacts(await f.deps('anonymous'), [id])).get(id)?.facts['schema:wordCount'],
    ).toEqual([{ kind: 'quantity', amount: '12345', unit: '1' }]);
    await f.hide(id);
    expect((await readListPresentationFacts(await f.deps('anonymous'), [id])).get(id)).toBeNull();
  } finally {
    await f.close();
  }
}, 180000);
