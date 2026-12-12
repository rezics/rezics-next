import { afterAll, beforeAll, expect, test } from 'bun:test';
import { partitionOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import readIdentities from '../../src/semantic/read-related-identities.sql';
import readLabels from '../../src/semantic/summaries-requested-language.sql';
import { slotId } from '../../src/semantic/slots.ts';
import { unrelatedSemanticPopulation } from './planner-fixtures.ts';
import { seedSubjectBirths } from './support/seed-subject-births.ts';
import { creditFixture, type CreditFixture, checkCreditWindow } from './support/credit-pages.ts';

let fixture: CreditFixture;
beforeAll(async () => {
  fixture = await creditFixture();
  // Hold the unrelated catalogue fixed so only incoming credits change.
  const { population } = unrelatedSemanticPopulation('fixed-credit-background', fixture.route >>> 4);
  await seedSubjectBirths(fixture.db, population, { from: 0, to: 2048 });
});
afterAll(async () => {
  await fixture?.db.close();
});

test('exact Subject points still require the holder home supplied by the reader', async () => {
  const { db, route, anchor: id } = fixture;
  for (const partition_no of [partitionOf(route), partitionOf(route) + 1]) {
    const expected = partition_no === partitionOf(route) ? [id] : [];
    const identities = await readIdentities.run(db.pool, {
      routes: [route],
      subject_ids: [id],
      partition_nos: [partition_no],
    });
    const summaries = await readLabels.run(db.pool, {
      context_id: GLOBAL_CONTEXT,
      requested_language_keys: ['en'],
      publication_date_types: [],
      subjects: [
        {
          route,
          id,
          partition_no,
          image: slotId(id, 'schema:image'),
          original: slotId(id, 'schema:inLanguage'),
          publication_date: null,
          representatives: [],
        },
      ],
    });
    expect(identities.map((row) => row.id)).toEqual(expected);
    expect(summaries.map((row) => row.id)).toEqual(expected);
  }
});

for (const middle of [false, true]) {
  test(`public ${middle ? 'translator midpoint' : 'first author'} page keeps 25 current credits at fixed background`, async () => {
    await checkCreditWindow(fixture, middle, false);
  }, 60_000);
}
