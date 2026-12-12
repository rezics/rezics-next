import { afterAll, beforeAll, test } from 'bun:test';
import { creditFixture, type CreditFixture, checkCreditWindow } from './support/credit-pages.ts';

let fixture: CreditFixture;
beforeAll(async () => {
  fixture = await creditFixture();
});
afterAll(async () => {
  await fixture?.db.close();
});

test("an inverse page examines the same rows whatever the anchor's in-degree", async () => {
  for (const middle of [false, true]) await checkCreditWindow(fixture, middle, true);
}, 60_000);
