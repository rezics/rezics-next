import { afterAll, beforeAll, expect, test } from 'bun:test';
import { newId, routeOf } from '../../src/route/route.ts';
import { bootstrapGovernance } from '../../src/access/bootstrap-governance.ts';
import { capture, checkGrowth } from '../support/growth.ts';
import { seedConcurrency, suspensionFixture } from './support/suspension-fixture.ts';

const fixture = suspensionFixture('suspension-growth');
const { person, call, refreshRoot, seedPendingAccounts } = fixture;
type Resources = Awaited<ReturnType<typeof fixture.start>>;
let db: Resources['db'];
let root: Awaited<ReturnType<typeof person>>;
let grantor: typeof root;
let recipient: typeof root;
const accountsPerScale = 500;
// Every batch performs handle reservation and pending-account creation through
// native commands. Budget 500 ms per batch under concurrent workspace gates,
// plus the mounted requests in three warm-ups, captures and the final proof.
const growthTimeout = Math.ceil((64 * accountsPerScale) / seedConcurrency) * 500 + 7 * 5 * 3_000;
const positives: { accountId: string; bearer: string }[] = [];
let replayKey: string;

beforeAll(async () => {
  const { db: database, lifecycle } = await fixture.start();
  db = database;
  root = await person('grant_root');
  grantor = await person('grant_grantor');
  recipient = await person('grant_recipient');
  await bootstrapGovernance(db.pool, root.accountId);
  for (let i = 0; i < 4; i++) positives.push(await person(`positive_${i}`));
  await lifecycle.reserveCoordination({
    accountId: grantor.accountId,
    relatedAccountId: newId(0x7311),
    purpose: 'operator',
    key: Bun.randomUUIDv7(),
  });
  replayKey = Bun.randomUUIDv7();
  expect((await call(root.bearer, `/v1/accounts/${recipient.accountId}:suspend`, {}, replayKey)).response.status).toBe(
    200,
  );
}, 60000);
afterAll(fixture.close);

test(
  'mounted suspension keeps full native formula, stage and counter cost bounded at 1/8/64 x 500',
  async () => {
    let positive = positives[0]!;
    let spare = positive;
    // Coordination does not block suspension. Restore between probes so each
    // sample suspends the same account, whose hold cardinality is what grows.
    let grantorSuspended = false;
    const restoreGrantor = async () => {
      if (!grantorSuspended) return;
      const restored = await call(root.bearer, `/v1/accounts/${grantor.accountId}:reinstate`, {});
      expect(restored.response.status).toBe(200);
      expect(restored.value).toMatchObject({
        reinstatement: { accountId: grantor.accountId, state: 'active' },
      });
      grantorSuspended = false;
    };
    const suspendGrantor = async () => {
      const suspended = await call(root.bearer, `/v1/accounts/${grantor.accountId}:suspend`, {});
      expect(suspended.response.status).toBe(200);
      expect(suspended.value).toMatchObject({
        suspension: { accountId: grantor.accountId, state: 'suspended' },
      });
      grantorSuspended = true;
    };
    const exercise = async (subject: { accountId: string }, freshKey: string) => {
      expect((await call(root.bearer, `/v1/accounts/${subject.accountId}:suspend`, {}, freshKey)).response.status).toBe(
        200,
      );
      expect(
        (await call(root.bearer, `/v1/accounts/${recipient.accountId}:suspend`, {}, replayKey)).response.status,
      ).toBe(200);
      expect((await call(root.bearer, `/v1/accounts/${recipient.accountId}:suspend`, {})).response.status).toBe(403);
      await suspendGrantor();
      // A fresh command against the now-suspended coordinated account is refused.
      expect((await call(root.bearer, `/v1/accounts/${grantor.accountId}:suspend`, {})).response.status).toBe(403);
    };
    const report = await checkGrowth(db, {
      name: 'mounted native suspension',
      bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
      repetitions: 1,
      async grow(database, scale, previous) {
        positive = positives[[1, 8, 64].indexOf(scale)]!;
        if (previous === 0) {
          // Authorization and the rate counter read these relations. Unrelated keys
          // keep them past the sequential-scan crossover before the first scale.
          const background = Array.from({ length: 4000 }, () => newId(0));
          const backgroundTransaction = newId(0);
          await database.admin.query(
            `INSERT INTO semantic.context(route,context_id,kind,labels)
          SELECT 0,id,'community','{}' FROM unnest($1::uuid[]) id
          WHERE id <> '00000000-0000-8000-8000-000000000000'`,
            [background],
          );
          await database.admin.query(
            `INSERT INTO access.resource_role_grant(route,resource_id,subject_id,grant_role,valid,transaction_id)
          SELECT 0,id,id,'unrelated.reader','(,)',$2 FROM unnest($1::uuid[]) id
          WHERE id <> '00000000-0000-8000-8000-000000000000'`,
            [background, backgroundTransaction],
          );
          await database.admin.query(
            `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
          SELECT 0,id,id,'subject:read','(,)',$2 FROM unnest($1::uuid[]) id
          WHERE id <> '00000000-0000-8000-8000-000000000000'`,
            [background, backgroundTransaction],
          );
          await database.admin.query(
            `INSERT INTO access.resource_denial(route,resource_id,subject_id,action,reason,valid,transaction_id)
          SELECT 0,id,id,'subject:read','resource','(,)',$2 FROM unnest($1::uuid[]) id
          WHERE id <> '00000000-0000-8000-8000-000000000000'`,
            [background, backgroundTransaction],
          );
          await database.admin.query(
            `INSERT INTO access.write_rate_counter (route, identity_digest, family, count, expires_at)
          SELECT 7, md5(i::text) || md5((i + 100000)::text), 'background', 1, '2099-01-01'::timestamptz
          FROM generate_series(1, 4000) i`,
          );
          // The suspend locks one account and probes coordination by key. Unrelated
          // rows keep both relations past the sequential-scan crossover.
          await database.admin.query(
            `INSERT INTO access.account(route,account_id,kind,state,transaction_id)
          SELECT 0,id,'actor','active',$2 FROM unnest($1::uuid[]) id`,
            [background, backgroundTransaction],
          );
          await database.admin.query(
            `INSERT INTO access.lifecycle_coordination(route,account_id,reservation_id,related_account_id,purpose,transaction_id)
          SELECT 0,id,id,id,'membership',$2 FROM unnest($1::uuid[]) id`,
            [background, backgroundTransaction],
          );
        }
        // A fresh active account for the unmeasured suspend. The positive mutation stays one-shot.
        spare = await person(`growth_warmup_${scale}`);
        // Unrelated account rows are produced by native pending registration;
        // no SQL fixture writes an account state, floor, fence or measured outcome.
        await seedPendingAccounts(previous * accountsPerScale, scale * accountsPerScale);
        const ids = Array.from({ length: (scale - previous) * accountsPerScale }, () =>
          newId(routeOf(grantor.accountId)!),
        );
        // Cardinality-only history and mixed-purpose holds are never used to
        // establish authority, a successful response, or a suspension state.
        await database.admin.query(
          `INSERT INTO access.lifecycle_coordination(route,account_id,reservation_id,related_account_id,purpose,transaction_id)
        SELECT $1,$2,id,id,CASE WHEN n%2=0 THEN 'membership' ELSE 'operator' END,$3
        FROM unnest($4::uuid[]) WITH ORDINALITY a(id,n)`,
          [routeOf(grantor.accountId), grantor.accountId, Bun.randomUUIDv7(), ids],
        );
        for (const subject of [recipient, ...positives]) {
          await database.admin.query(
            `INSERT INTO access.lifecycle_fence_receipt(route,account_id,receipt_id,minimum_authn_epoch,kind,transaction_id)
          SELECT $1,$2,id,1,'fence',$3 FROM unnest($4::uuid[]) id`,
            [routeOf(subject.accountId), subject.accountId, Bun.randomUUIDv7(), ids],
          );
          await database.admin.query(
            `INSERT INTO core.receipt(partition_no,principal_kind,principal_id,command_kind,idempotency_key,request_digest,epoch,position,transaction_id,response)
          SELECT $1,'account',$2,'access.authentication-fenced',id::text,$3,1,1,$4,'{}' FROM unnest($5::uuid[]) id`,
            [routeOf(subject.accountId)! >>> 4, root.accountId, Buffer.alloc(32), Bun.randomUUIDv7(), ids],
          );
        }
        root.bearer = await refreshRoot();
        for (const table of [
          'access.account',
          'access.handle_claim',
          'access.resource_grant',
          'access.resource_role_grant',
          'access.resource_denial',
          'access.lifecycle_coordination',
          'access.lifecycle_fence_receipt',
          'access.write_rate_counter',
          'semantic.context',
          'core.receipt',
          'core.outbox',
          'editorial.write_basis',
        ])
          await database.admin.query(`VACUUM (ANALYZE) ${table}`);
        // Native seeding can outlast the pool's idle lifetime. Warm the real
        // mounted path after seeding so per-connection SQL type discovery does
        // not enter only the largest sample. The positive mutation remains fresh.
        // Leave the coordinated account active for the unmeasured and measured suspends.
        await restoreGrantor();
        await suspendGrantor();
        await restoreGrantor();
        expect(
          (await call(root.bearer, `/v1/accounts/${recipient.accountId}:suspend`, {}, replayKey)).response.status,
        ).toBe(200);
      },
      warmup: async (_database, scale) => {
        await exercise(spare, `growth-warmup-${scale}`);
        await restoreGrantor();
      },
      operation: () => exercise(positive, 'growth-positive'),
    });
    positive = positives[3]!;
    await restoreGrantor();
    const observed = await capture(db, () => exercise(positive, 'growth-positive'));
    for (const fragment of [
      'access.account',
      'access.lifecycle_coordination',
      'access.lifecycle_fence_receipt',
      'access.resource_role_grant',
      'access.write_rate_counter',
      'core.receipt',
      'core.outbox',
    ])
      expect(observed.capture.statements.some((sql) => sql.includes(fragment))).toBe(true);
    expect(report.samples.map(({ scale }) => scale)).toEqual([1, 8, 64]);
    expect(report.samples.every(({ cost }) => cost.rows > 0 && cost.blocks > 0)).toBe(true);
    console.info(report.name, report.samples);
  },
  growthTimeout,
);
