import { afterAll, expect, test } from 'bun:test';
import { ERASURE_LOCATOR_EFFECTS } from '../../src/access/erasure.ts';
import { createLifecycleCommands, LIFECYCLE_ACTIONS } from '../../src/access/lifecycle.ts';
import { purgeCheckInAccountPage } from '../../src/incentive/check-in-erasure.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { admittedAccess, authenticateAccount } from '../support/admitted-access.ts';
import { createReceiptTestPool } from '../support/receipt-test-pool.ts';

const pool = createReceiptTestPool(process.env.DATABASE_URL!);
afterAll(() => pool.end());

const accountRoute = 0x7351;
const access = admittedAccess({ actions: LIFECYCLE_ACTIONS });

async function participant(scopeCount: number) {
  const accountId = newId(accountRoute);
  await pool.query(
    `INSERT INTO access.account(route, account_id, kind, state, transaction_id)
     VALUES ($1, $2, 'actor', 'active', $2)`,
    [routeOf(accountId), accountId],
  );
  await pool.query(
    `INSERT INTO access.resource_grant(route, resource_id, subject_id, action, valid, transaction_id)
     VALUES ($1, $2, $2, 'account:delete', '(,)'::tstzrange, $2)`,
    [routeOf(accountId), accountId],
  );
  await pool.query(
    `WITH attendance AS (
       INSERT INTO incentive.scope_check_in(account_id, scope_id, day)
       SELECT $1::uuid, gen_random_uuid(), CURRENT_DATE FROM generate_series(1, $2::int)
       RETURNING account_id, scope_id, day
     ), xp AS (
       INSERT INTO progression.check_in_xp_entry(
         account_id, scope_id, day, version, entry_id, subject_id, candidate_id, adoption_revision, xp_delta
       )
       SELECT account_id, scope_id, day, 1, gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 1, 25
       FROM attendance
       RETURNING account_id, scope_id
     )
     INSERT INTO progression.check_in_xp_total(account_id, scope_id, total_xp)
     SELECT account_id, scope_id, 25 FROM xp`,
    [accountId, scopeCount],
  );
  return accountId;
}

async function copies(accountId: string) {
  const { rows } = await pool.query(
    `SELECT (SELECT count(*)::int FROM incentive.scope_check_in WHERE account_id = $1) AS attendance,
            (SELECT count(*)::int FROM progression.check_in_xp_entry WHERE account_id = $1) AS entries,
            (SELECT count(*)::int FROM progression.check_in_xp_total WHERE account_id = $1) AS totals`,
    [accountId],
  );
  return rows[0];
}

async function purge(accountId: string) {
  const client = await pool.connect();
  try {
    return await purgeCheckInAccountPage(client, accountId);
  } finally {
    client.release();
  }
}

test('native Check-in erasure requires the tombstone and resumes committed pages for the exact account', async () => {
  const accountId = await participant(101);
  const other = await participant(2);
  const retained = { attendance: 2, entries: 2, totals: 2 };

  expect(ERASURE_LOCATOR_EFFECTS.has('check_in_erasure')).toBe(true);
  await expect(purge(accountId)).rejects.toThrow('Check-in erasure requires a committed Account tombstone');
  expect(await copies(accountId)).toEqual({ attendance: 101, entries: 101, totals: 101 });

  const actor = await authenticateAccount(
    access,
    { pool, deadline: Date.now() + 10_000 },
    { accountId, clientId: 'check-in-erasure-test', scopes: [...LIFECYCLE_ACTIONS.keys()] },
  );
  await createLifecycleCommands({ pool, access }).tombstone(
    { actor, deadline: Date.now() + 10_000 },
    { accountId, key: Bun.randomUUIDv7() },
  );

  expect(await purge(accountId)).toEqual({ status: 'pending', changed: 300 });
  expect(await copies(accountId)).toEqual({ attendance: 1, entries: 1, totals: 1 });
  expect(await copies(other)).toEqual(retained);
  expect(await purge(accountId)).toEqual({ status: 'complete', changed: 3 });
  expect(await purge(accountId)).toEqual({ status: 'complete', changed: 0 });
  expect(await copies(accountId)).toEqual({ attendance: 0, entries: 0, totals: 0 });
  expect(await copies(other)).toEqual(retained);
});
