import { advanceDueErasure } from '../../src/access/erasure-dispatch.ts';
import { runCommand } from '../../src/command/command.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import {
  acknowledgeErasure,
  advanceErasureCompletion,
  completeLocatorWork,
  ERASURE_PARTICIPANTS,
  openLocatorWork,
  readErasureStatus,
  recordLateErasureItem,
  resolveLateErasureItem,
} from '../../src/access/erasure.ts';
import { expect, test } from 'bun:test';
import { createWorkClient } from '../../src/work/client.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { accountErasureFixture } from '../semantic/support/account-erasure-fixture.ts';
import { accountErasureWorker } from '../semantic/support/account-erasure-worker.ts';

async function until(check: () => Promise<boolean>, stage: string) {
  const end = Date.now() + 60_000;
  do {
    if (await check()) return;
    await Bun.sleep(50);
  } while (Date.now() < end);
  throw new Error('Access erasure did not reach ' + stage);
}

test('a root is due before relay, a lost native lease rotates to another account and resumes without an executor', async () => {
  const f = await accountErasureFixture();
  try {
    const first = await f.person();
    const second = await f.person();
    await f.tombstone(first);
    await f.tombstone(second);
    const pool = f.db.pool;
    const read = async (accountId: string) =>
      (
        await pool.query<{
          native: boolean;
          coordinator: boolean;
          progress_id: string | null;
          phase: number | null;
        }>(
          `SELECT e.native_due<=now() AS native, e.coordinator_due<=now() AS coordinator,p.progress_id,p.phase
         FROM access.erasure e LEFT JOIN access.erasure_native_progress p USING(route,account_id,version)
         WHERE e.route=$1 AND e.account_id=$2`,
          [routeOf(accountId), accountId],
        )
      ).rows[0];
    expect(await read(first.accountId)).toMatchObject({ native: true, coordinator: true });
    // Emulate a dead owner after its claim, before opening any progress.
    await pool.query("UPDATE access.erasure SET native_due=now()+interval '1 hour' WHERE route=$1 AND account_id=$2", [
      routeOf(first.accountId),
      first.accountId,
    ]);
    expect(await advanceDueErasure(pool, 'native')).toBe(true);
    const committed = await read(second.accountId);
    expect(committed?.phase).toBeGreaterThan(0);
    expect(committed?.progress_id).not.toBe(second.accountId);
    expect(await advanceDueErasure(pool, 'coordinator')).toBe(true);
    expect((await read(first.accountId))?.coordinator).toBe(false);
    await pool.query("UPDATE access.erasure SET native_due=now()-interval '1 hour' WHERE route=$1 AND account_id=$2", [
      routeOf(first.accountId),
      first.accountId,
    ]);
    expect(await advanceDueErasure(pool, 'native')).toBe(true);
    expect((await read(first.accountId))?.phase).toBeGreaterThan(0);
    expect((await read(second.accountId))?.progress_id).toBe(committed?.progress_id);
  } finally {
    await f.close();
  }
}, 180000);

test('the current Access owner survives a failed post, a lost response and replay of the stale parent', async () => {
  const f = await accountErasureFixture();
  let worker: Awaited<ReturnType<typeof accountErasureWorker>> | undefined;
  try {
    const client = await createWorkClient(f.db.url);
    await client.close();
    const person = await f.person();
    // Carry a real, independently durable pre-cut charge across both crashes.
    const locator = 'dispatch-probe:' + person.accountId;
    await openLocatorWork(f.db.pool, [{ workflow_id: locator, effect: 'semantic_erasure_locator' }]);
    const deleted = await f.tombstone(person);
    const account = [routeOf(person.accountId), person.accountId];
    const observed = async () => {
      const {
        rows: [row],
      } = await f.db.admin.query<{
        turn: number;
        has_cut: boolean;
        delay: number | null;
        committed: boolean;
        recorded: boolean;
        released: boolean;
        current: boolean;
      }>(
        `SELECT e.dispatch_turn::integer AS turn,e.workflow_until IS NOT NULL AS has_cut,
          (SELECT (w.delay_until_epoch_ms-w.created_at)::integer FROM dbos.workflow_status w
           WHERE w.workflow_uuid=('erasure:'||p.progress_id::text)||':turn:'||e.dispatch_turn AND w.queue_name='maintenance'
               AND w.name='access.erasure' AND w.status='DELAYED') AS delay,
          EXISTS(SELECT FROM dbos.workflow_status w WHERE w.workflow_uuid=('erasure:'||p.progress_id::text)||':turn:1'
             AND w.name='access.erasure' AND w.queue_name='maintenance') AS committed,
          EXISTS(SELECT FROM dbos.operation_outputs o WHERE o.workflow_uuid=('erasure:'||p.progress_id::text) AND o.function_name='access.erasure.post'
            AND o.error IS NULL) AS recorded,
          EXISTS(SELECT FROM dbos.workflow_status old WHERE old.workflow_uuid=('erasure:'||p.progress_id::text) AND old.status='SUCCESS') AS released,
          EXISTS(SELECT FROM dbos.workflow_status tail WHERE tail.workflow_uuid=('erasure:'||p.progress_id::text)||':turn:'||e.dispatch_turn
            AND tail.name='access.erasure' AND tail.queue_name='maintenance'
            AND tail.status IN ('PENDING','ENQUEUED','DELAYED')) AS current
       FROM access.erasure e JOIN access.erasure_native_progress p USING(route,account_id,version) WHERE e.route=$1 AND e.account_id=$2 AND e.version=1 AND e.completed_at IS NULL`,
        account,
      );
      return row!;
    };
    async function crashAt(table: 'workflow_status' | 'operation_outputs') {
      const initial = table === 'workflow_status';
      const key = initial ? 714291 : 714292;
      const condition = initial
        ? "NEW.name='access.erasure' AND NEW.workflow_uuid LIKE 'erasure:%:turn:1'"
        : "NEW.function_name='access.erasure.post' AND NEW.workflow_uuid NOT LIKE '%:turn:%'";
      const lock = await f.db.admin.connect();
      try {
        await lock.query('SELECT pg_advisory_lock($1)', [key]);
        // Hold just the chosen statement. The forced rollback also covers a
        // backend that processes the disconnect only after unblocking.
        await f.db.admin.query(
          `CREATE FUNCTION public.pause_erasure_dispatch() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN PERFORM pg_advisory_xact_lock(${key}); RAISE EXCEPTION 'test interrupted dispatch'; END; $$;
          CREATE TRIGGER pause_erasure_dispatch BEFORE INSERT ON dbos.${table}
            FOR EACH ROW WHEN (${condition}) EXECUTE FUNCTION public.pause_erasure_dispatch()`,
        );
        worker = await accountErasureWorker(f.db.url);
        await until(
          async () => {
            const { rowCount } = await f.db.admin.query(
              `SELECT 1 FROM pg_locks WHERE locktype='advisory' AND NOT granted AND objid=$1
               AND database=(SELECT oid FROM pg_database WHERE datname=current_database()) LIMIT 1`,
              [key],
            );
            return rowCount === 1;
          },
          initial ? 'pre-commit workflow admission' : 'committed handoff before the step receipt',
        );
      } finally {
        try {
          await worker?.crash();
          worker = undefined;
        } finally {
          lock.release(true);
          await f.db.admin.query(`DROP TRIGGER IF EXISTS pause_erasure_dispatch ON dbos.${table};
           DROP FUNCTION IF EXISTS public.pause_erasure_dispatch()`);
        }
      }
    }
    await crashAt('workflow_status');
    expect(await observed()).toMatchObject({ turn: 0, committed: false, recorded: false, released: false });
    await crashAt('operation_outputs');
    const posted = await observed();
    expect(posted).toMatchObject({ committed: true, recorded: false, released: false, current: true });
    expect(posted.turn).toBeGreaterThanOrEqual(1);
    worker = await accountErasureWorker(f.db.url);
    await until(async () => {
      const done = await observed();
      return (
        done.recorded &&
        done.released &&
        done.current &&
        done.has_cut &&
        done.turn > posted.turn &&
        done.delay !== null &&
        done.delay > 0 &&
        done.delay < 5_000
      );
    }, 'stale parent recovery and a fresh successor');
    const blocked = await f.status(person.accountId);
    expect(blocked?.outstanding.effectsFrontier).toBe(true);
    const reserved = await observed();
    await completeLocatorWork(f.db.pool, locator);
    await until(async () => {
      const due = await observed();
      return (
        due.turn > reserved.turn &&
        due.current &&
        due.has_cut &&
        due.delay !== null &&
        due.delay >= 55_000 &&
        due.delay <= 65_000
      );
    }, 'release to the slower owner check after the actual frontier clears');
    const status = await f.status(person.accountId);
    expect(status?.outstanding.effectsFrontier).toBe(false);
    expect(status?.at).toBe(deleted.status!.at);
    expect(status?.completedAt).toBeNull();
    expect(status?.participants.semantic?.outcome).toBe('pending');
  } finally {
    try {
      await worker?.crash();
    } finally {
      await f.close();
    }
  }
}, 300_000);

// Start at a coordinator checkpoint like the growth controls. The SQL fixture
// contains all earlier participant receipts except Delivery. The final ACK,
// locator, late updates and completion below always run the real product gate.
test('the last owner pays the same late and locator cut as the coordinator', async () => {
  const db = await openGrowthDatabase();
  try {
    const route = 0x4346;
    const ids = ERASURE_PARTICIPANTS[1];
    const omitted = 'delivery';
    expect(ids).toContain(omitted);
    const id = newId(route);
    const caseState = async (terminal: 'ack' | 'late' | 'locator') => {
      const accountId = newId(route);
      const locator = 'terminal-test:' + accountId;
      const copy = { accountId, participant: 'content', locator };
      const basis = {
        actorAccountId: '00000000-0000-8000-8000-000000000001',
        clientId: 'internal-access',
        requestedBy: null,
      };
      const run = { pool: db.pool };
      const status = () => readErasureStatus(db.admin, accountId);
      const ack = () => acknowledgeErasure(run, { accountId, participant: omitted, outcome: 'none' });
      const purge = () => resolveLateErasureItem(run, copy);
      const held = terminal === 'locator';
      if (held) await openLocatorWork(db.pool, [{ workflow_id: id, effect: 'semantic_erasure_locator' }]);
      // The coordinator may inspect this account immediately. Keep the same
      // account and barrier commit invariant as the native request above.
      const setup = await db.admin.connect();
      try {
        await setup.query('BEGIN');
        await setup.query(
          `INSERT INTO access.account(route,account_id,kind,state,transaction_id)
        VALUES($1,$2,'actor','deleted',$2)`,
          [route, accountId],
        );
        await setup.query(
          `INSERT INTO access.erasure(route,account_id,version,at,frontier,workflow_until)
       VALUES($1,$2,1,clock_timestamp(),'[]'::jsonb,ceil(extract(epoch from clock_timestamp())*1000)::bigint)`,
          [route, accountId],
        );
        await setup.query(
          `INSERT INTO access.erasure_acknowledgement(route,account_id,participant,outcome)
          SELECT $1,$2,id,'none' FROM unnest($3::text[]) id`,
          [route, accountId, ids.filter((p) => p !== omitted)],
        );
        await setup.query('COMMIT');
      } catch (error) {
        await setup.query('ROLLBACK');
        throw error;
      } finally {
        setup.release();
      }
      await runCommand(
        db.pool,
        {
          partition: partitionOf(route),
          principal: { kind: 'account', id: basis.actorAccountId },
          basis: { clientId: basis.clientId, requestedBy: basis.requestedBy },
        },
        async (tx) => {
          await tx.query('SELECT 1 FROM access.account WHERE route=$1 AND account_id=$2 FOR UPDATE', [
            route,
            accountId,
          ]);
          await recordLateErasureItem(tx, copy);
          return {
            value: null,
            events: [{ type: 'com.rezics.access.account-updated.v1', subject: accountId, data: { accountId } }],
          };
        },
      );
      expect(await status()).toMatchObject({
        completedAt: null,
        outstanding: { lateItems: true, effectsFrontier: held },
      });
      if (terminal === 'ack') {
        await purge();
        expect(await status()).toMatchObject({
          completedAt: null,
          outstanding: { lateItems: false, effectsFrontier: false },
          participants: { delivery: { outcome: 'pending' } },
        });
        await ack();
      } else {
        await ack();
        expect(await status()).toMatchObject({
          completedAt: null,
          outstanding: { lateItems: true, effectsFrontier: held },
          participants: { delivery: { outcome: 'none' } },
        });
        await purge();
      }
      if (held) {
        expect(await status()).toMatchObject({
          completedAt: null,
          outstanding: { lateItems: false, effectsFrontier: true },
        });
        expect((await advanceErasureCompletion(run, accountId)).value).toBe(false);
        await completeLocatorWork(db.pool, id);
        expect((await advanceErasureCompletion(run, accountId)).value).toBe(true);
      }
      const done = await status();
      expect(done).toMatchObject({
        state: 'complete',
        completedAt: expect.any(String),
        outstanding: { lateItems: false, effectsFrontier: false },
      });
      await ack();
      await purge();
      expect(await status()).toEqual(done);
    };
    await caseState('ack');
    await caseState('late');
    await caseState('locator');
  } finally {
    await db.close();
  }
}, 60000);
