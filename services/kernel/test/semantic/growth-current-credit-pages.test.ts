import { afterAll, beforeAll, test } from 'bun:test';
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

for (const middle of [false, true]) {
  test(`public ${middle ? 'translator midpoint' : 'first author'} page keeps 25 current credits at fixed background`, async () => {
    await checkCreditWindow(fixture, middle, false);
  }, 60_000);
}
