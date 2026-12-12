import { afterAll, beforeAll, expect, test } from 'bun:test';
import { routeOf } from '../../src/route/route.ts';
import { bootstrapGovernance } from '../../src/access/bootstrap-governance.ts';
import { capture, checkGrowth } from '../support/growth.ts';
import { suspensionFixture } from './support/suspension-fixture.ts';

const fixture = suspensionFixture('reinstatement-growth');
const { person, call, refreshRoot, seedPendingAccounts } = fixture;
type Resources = Awaited<ReturnType<typeof fixture.start>>;
let db: Resources['db'];
let root: Awaited<ReturnType<typeof person>>;
const factor = 24;
const subjects: { accountId: string }[] = [];
let spare: { accountId: string };
let cursor = 0;

async function suspend(accountId: string) {
  expect((await call(root.bearer, `/v1/accounts/${accountId}:suspend`, {})).response.status).toBe(200);
}
async function reinstate(accountId: string) {
  const result = await call(root.bearer, `/v1/accounts/${accountId}:reinstate`, {});
  expect(result.response.status).toBe(200);
  return result;
}

beforeAll(async () => {
  db = (await fixture.start()).db;
  root = await person('grant_root');
  await bootstrapGovernance(db.pool, root.accountId);
  spare = await person('spare_account');
  await suspend(spare.accountId);
  for (let i = 0; i < 15; i++) {
    const subject = await person(`subject_${i}`);
    await suspend(subject.accountId);
    subjects.push(subject);
  }
}, 180000);
afterAll(fixture.close);

test('reinstatement stays bounded as unrelated accounts and suspension history grow', async () => {
  const report = await checkGrowth(db, {
    name: 'account reinstatement',
    bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
    async grow(database, scale, previous) {
      root.bearer = await refreshRoot();
      const spareState = (
        await database.admin.query('SELECT state FROM access.account WHERE account_id=$1', [spare.accountId])
      ).rows[0]!.state;
      if (spareState === 'active') await suspend(spare.accountId);
      const added = (scale - previous) * factor;
      for (const subject of [spare, ...subjects]) {
        await database.admin.query(
          `INSERT INTO access.lifecycle_fence_receipt(route,account_id,receipt_id,minimum_authn_epoch,kind,transaction_id)
           SELECT $1,$2,gen_random_uuid(),1,'fence',$3 FROM generate_series(1,$4)`,
          [routeOf(subject.accountId), subject.accountId, Bun.randomUUIDv7(), added],
        );
        for (const kind of ['access.account.suspend', 'access.account.reinstate']) {
          await database.admin.query(
            `INSERT INTO core.receipt(partition_no,principal_kind,principal_id,command_kind,idempotency_key,request_digest,epoch,position,transaction_id,response)
             SELECT $1,'account',$2,$3,gen_random_uuid()::text,$4,1,1,$5,'{}'::jsonb FROM generate_series(1,$6)`,
            [routeOf(subject.accountId)! >>> 4, root.accountId, kind, Buffer.alloc(32), Bun.randomUUIDv7(), added],
          );
        }
      }
      await seedPendingAccounts(previous * factor, scale * factor);
      for (const table of ['access.account', 'access.lifecycle_fence_receipt', 'core.receipt'])
        await database.admin.query(`VACUUM (ANALYZE) ${table}`);
      root.bearer = await refreshRoot();
    },
    async warmup() {
      await reinstate(spare.accountId);
    },
    async operation() {
      const subject = subjects[cursor++];
      expect(subject).toBeDefined();
      await reinstate(subject!.accountId);
    },
  });
  expect(report.samples.map(({ scale }) => scale)).toEqual([1, 8, 64]);
  expect(report.samples.every(({ cost }) => cost.rows > 0 && cost.blocks > 0 && cost.statements > 0)).toBe(true);
  await suspend(spare.accountId);
  const observed = await capture(db, () => reinstate(spare.accountId));
  for (const fragment of ['access.account', 'core.receipt', 'core.outbox'])
    expect(observed.capture.statements.some((sql) => sql.includes(fragment))).toBe(true);
  console.info(report.name, report.samples);
}, 600000);
