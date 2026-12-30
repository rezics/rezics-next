import { afterAll, expect, test } from 'bun:test';
import { readErasureStatus } from '../../src/access/erasure.ts';
import { readRatingErasureDone } from '../../src/rating/erasure-status.ts';
import { routeOf } from '../../src/route/route.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import {
  closeCommunityDrivers,
  communityFixtureRuntime,
  createCommunityDriver,
  restartWorker,
  worker,
} from './community-driver.ts';

afterAll(closeCommunityDrivers);
const requests = new Map<string, string>();

async function observeRatingWait(interrupt: boolean) {
  const driver = await createCommunityDriver({ erasureRequests: requests });
  const { system } = communityFixtureRuntime();
  const { pool } = system.database;
  const deletion = accountDeletionRuntime(system);
  const person = await deletion.person();
  const account = person.accountId;
  const route = routeOf(account)!;
  await driver.settle();
  const key = 783520;
  const gate = await pool.connect();
  const deadline = Date.now() + 30_000;
  async function until<T>(read: () => Promise<T | undefined>, label: string) {
    for (;;) {
      const result = await read();
      if (result) return result;
      if (Date.now() >= deadline) throw new Error(label);
      await Bun.sleep(25);
    }
  }
  const terminal = async () => (await readRatingErasureDone({ pool }, account)).done;
  const outcome = async () => (await readErasureStatus(pool, account))?.participants.community?.outcome;
  let handoff;
  try {
    if (interrupt) {
      // Stop the receipt insert after native progress commits. Abort the
      // blocked insert on release, even if PostgreSQL missed the disconnect.
      await gate.query('SELECT pg_advisory_lock($1)', [key]);
      await gate.query(`CREATE FUNCTION public.pause_rating_wait() RETURNS trigger LANGUAGE plpgsql AS $$
         BEGIN PERFORM pg_advisory_xact_lock(${key}); RAISE EXCEPTION 'interrupted Rating wait'; END; $$;
         CREATE TRIGGER pause_rating_wait BEFORE INSERT ON dbos.operation_outputs
           FOR EACH ROW WHEN (NEW.function_name='community.account-erasure.run' AND NEW.error IS NULL
             AND NEW.workflow_uuid LIKE 'community-account-erasure:%:rating:%')
           EXECUTE FUNCTION public.pause_rating_wait()`);
    }
    // Block only the producer write. Readers still see the true absence.
    await gate.query('BEGIN');
    try {
      await gate.query('LOCK TABLE rating.erasure_page IN SHARE MODE');
      const erased = await deletePersona({ version: 1, pool, auth: deletion.auth }, person);
      requests.set(erased.accountId, erased.at);
      handoff = await until(async () => {
        const state = await pool.query<{ prefix: string; due: string; step: number; delay: string | null }>(
          `SELECT p.cursor#>>'{}' AS due,p.step::integer,w.delay_until_epoch_ms-w.created_at AS delay,
                 'community-account-erasure:'||p.job_id::text||':rating:' AS prefix
           FROM community.account_erasure_progress p
           JOIN access.erasure e ON (e.route,e.account_id,e.at)=(p.route,p.account_id,p.erased_at)
           LEFT JOIN dbos.workflow_status w ON w.workflow_uuid='community-account-erasure:'||p.job_id::text||':rating:'||p.step
           WHERE (e.route,e.account_id,e.version)=($1,$2,1) AND p.phase='rating' AND p.phase_pending
           AND CASE WHEN $3 THEN w.workflow_uuid IS NULL AND EXISTS (
             SELECT FROM pg_locks WHERE locktype='advisory' AND database=(
               SELECT oid FROM pg_database WHERE datname=current_database()) AND objid=$4 AND NOT granted)
             ELSE w.name='community.account-erasure.step' AND w.queue_name='governance'
               AND w.status='DELAYED' AND w.started_at_epoch_ms IS NULL END`,
          [route, account, interrupt, key],
        );
        return state.rows[0];
      }, 'Rating recheck not committed');
      if (!interrupt) {
        expect(Number(handoff.delay)).toBeGreaterThan(0);
        expect(Number(handoff.delay)).toBeLessThan(10_000);
      }
      expect(await outcome()).toBe('pending');
      expect(await terminal()).toBe(false);
    } finally {
      await gate.query('ROLLBACK');
    }
    if (interrupt) {
      await until(terminal, 'Rating terminal did not settle');
      expect(await outcome()).toBe('pending');
      await worker.crash();
    }
  } finally {
    gate.release(interrupt);
    if (interrupt)
      await pool.query(`DROP TRIGGER IF EXISTS pause_rating_wait ON dbos.operation_outputs;
      DROP FUNCTION IF EXISTS public.pause_rating_wait()`);
  }
  const { prefix } = handoff;
  const parent = prefix + (handoff.step - 1),
    child = prefix + handoff.step;
  if (interrupt) {
    expect(
      (
        await pool.query(
          `SELECT 1 FROM dbos.operation_outputs
      WHERE workflow_uuid=$1 AND function_name='community.account-erasure.run'`,
          [parent],
        )
      ).rowCount,
    ).toBe(0);
    expect((await pool.query('SELECT 1 FROM dbos.workflow_status WHERE workflow_uuid=$1', [child])).rowCount).toBe(0);
    // The original due passes during downtime. Recovery must not renew it.
    await Bun.sleep(Math.max(0, Date.parse(handoff.due) - Date.now() + 50));
    await restartWorker();
  }
  await until(async () => (await outcome()) === 'none', 'Community missed the native Rating terminal');
  expect(Date.now()).toBeLessThanOrEqual(deadline);
  expect(await terminal()).toBe(true);
  await driver.settle();
  const observed = await pool.query(
    `SELECT o.output::jsonb->'json'->>'ratingDueAt'=$3 AS preserved,
      w.status='SUCCESS' AND p.phase='complete' AND NOT p.phase_pending AND p.cursor IS NULL AS complete,
      abs(coalesce(w.delay_until_epoch_ms,w.created_at)-
          greatest(w.created_at,extract(epoch FROM $3::text::timestamptz)*1000))<1000 AS due,
      (SELECT count(*)::integer FROM dbos.workflow_status WHERE starts_with(workflow_uuid,$4)
        AND name=w.name AND queue_name=w.queue_name) AS attempts
     FROM dbos.operation_outputs o CROSS JOIN dbos.workflow_status w CROSS JOIN community.account_erasure_progress p
     WHERE o.workflow_uuid=$1 AND o.function_name='community.account-erasure.run'
       AND w.workflow_uuid=$2 AND w.name='community.account-erasure.step' AND w.queue_name='governance'
       AND (p.route,p.account_id)=($5,$6)`,
    [parent, child, handoff.due, prefix, route, account],
  );
  expect(observed.rows).toEqual([{ preserved: true, complete: true, due: true, attempts: 2 }]);
}

test.serial(
  'Community rechecks a late native Rating terminal before acknowledgement',
  () => observeRatingWait(false),
  120_000,
);
test.serial('a lost step receipt cannot renew a committed Rating wait', () => observeRatingWait(true), 120_000);
