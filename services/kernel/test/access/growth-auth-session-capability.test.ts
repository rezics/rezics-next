import { afterAll, beforeAll, expect, test } from 'bun:test';
import { checkGrowth, openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { cookies, operatorFixture } from './support/operator-fixture.ts';

let db: GrowthDatabase;
let f: Awaited<ReturnType<typeof operatorFixture>>;
let human: string;
let subject: string;
let headers: Headers;
// A hook or test that times out leaves its promise running; afterAll stops and awaits both so no command outlives the pool.
let seeding: Promise<unknown> = Promise.resolve();
let running: Promise<unknown> = Promise.resolve();
let closing = false;
const assertOpen = () => {
  if (closing) throw new Error('The fixture is closing');
};
async function seed() {
  db = await openGrowthDatabase();
  f = await operatorFixture(db.pool, db.openPool(), db.url);
  human = await f.person();
  subject = await f.automate(human);
  headers = await f.login(human);
  const ids = Array.from({ length: 2048 }, () => newId(routeOf(human)!));
  await db.admin.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id)
    SELECT $1,id,'actor','active',id FROM unnest($2::uuid[]) id`,
    [routeOf(human)!, ids],
  );
  await db.admin.query(
    `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
    SELECT $1,id,id,'account:manage','(,)',id FROM unnest($2::uuid[]) id`,
    [routeOf(human)!, ids],
  );
  // Stay beyond tiny-table planner crossovers at every measured scale.
  for (let index = 0; index < 512 && !closing; index++) {
    const opening = await f.opening(headers, human, subject);
    await f.operators.consumeOpening(await f.context(headers), {
      operatorAccountId: human,
      subjectAccountId: subject,
      receiptId: opening.outcome.value.receiptId,
      purpose: 'session',
      key: f.key(),
    });
  }
}
// The history is fixed work of 512 native openings; the budget covers a host under full check load.
beforeAll(() => (seeding = seed()), 180_000);
afterAll(async () => {
  closing = true;
  await Promise.allSettled([seeding, running]);
  await db?.close();
});

test('native adapter to command to Auth session remains bounded across opening history, invalid locators and replay', async () => {
  const report = await (running = checkGrowth(db, {
    name: 'operator session capability',
    bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
    repetitions: 3,
    warmups: 1,
    grow: async (database, scale, previous) => {
      for (let index = previous * 4; index < scale * 4; index++) {
        assertOpen();
        const opening = await f.opening(headers, human, subject);
        await f.operators.consumeOpening(await f.context(headers), {
          operatorAccountId: human,
          subjectAccountId: subject,
          receiptId: opening.outcome.value.receiptId,
          purpose: 'session',
          key: f.key(),
        });
        // Trusted unrelated account/resource data, with a fixed authorization neighbourhood K.
        const id = newId(routeOf(human)!);
        await database.admin.query(
          `INSERT INTO access.account(route,account_id,kind,state,transaction_id)
          VALUES ($1,$2,'actor','active',$3)`,
          [routeOf(id)!, id, newId(routeOf(id)!)],
        );
        await database.admin.query(
          `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
          VALUES ($1,$2,$2,'account:manage','(,)',$3)`,
          [routeOf(id)!, id, newId(routeOf(id)!)],
        );
      }
      for (const table of [
        'core.receipt',
        'access.operator_opening_receipt',
        'access.account',
        'access.resource_grant',
        'auth_effect_receipt',
        'auth_session_opening',
        'session',
      ])
        await database.admin.query(`VACUUM (ANALYZE) ${table}`);
    },
    operation: async () => {
      assertOpen();
      const opening = await f.opening(headers, human, subject);
      const absent = f.session.createOpeningReference({
        operatorAccountId: human,
        subjectAccountId: subject,
        receiptId: newId(routeOf(human)!),
      });
      await expect(f.open(absent, subject, headers)).rejects.toThrow();
      const response = await f.open(opening.reference, subject, headers);
      expect(response.status).toBe(200);
      const robotHeaders = cookies(response);
      expect((await f.context(robotHeaders)).actor.accountId).toBe(subject);
      expect(
        (
          await db.admin.query('SELECT receipt_id,account_id,purpose FROM auth_effect_receipt WHERE receipt_id=$1', [
            opening.outcome.value.receiptId,
          ])
        ).rows,
      ).toEqual([{ receipt_id: opening.outcome.value.receiptId, account_id: subject, purpose: 'session' }]);
      await expect(f.open(opening.reference, subject, headers)).rejects.toThrow();
      expect((await f.request('/signout', {}, robotHeaders)).status).toBe(200);
    },
  }));
  expect(report.samples.map(({ scale }) => scale)).toEqual([1, 8, 64]);
  for (const sample of report.samples) {
    expect(sample.cost.relations?.['access.operator_opening_receipt']?.rows).toBeGreaterThan(0);
    expect(sample.cost.relations?.['public.auth_effect_receipt']).toBeDefined();
    expect(sample.cost.relations?.['public.session']?.rows).toBeGreaterThan(0);
  }
}, 60_000);
