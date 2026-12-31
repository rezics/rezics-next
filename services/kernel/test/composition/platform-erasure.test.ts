import { expect, test } from 'bun:test';
import { migratePlatform } from '../../scripts/migrations.ts';
import { advanceErasureCompletion } from '../../src/access/erasure.ts';
import { openErasureOperationalClient } from '../../src/access/erasure-operational-client.ts';
import { createLifecycleCommands, createLifecycleInternals, LIFECYCLE_ACTIONS } from '../../src/access/lifecycle.ts';
import { createPlatformErasureStep } from '../../src/composition/platform-erasure.ts';
import { createPool } from '../../src/database/pool.ts';
import { effectWorkflowId } from '../../src/events/effect-workflow-id.ts';
import { installHistoryRegistry } from '../../src/history/adapters/installed.ts';
import { newId } from '../../src/route/route.ts';
import type { WorkClient } from '../../src/work/client.ts';
import { admittedAccess, authenticateAccount } from '../support/admitted-access.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';

test('standalone Platform verifies the actual tombstone, recovers admission before checkpoint and leaves absent participants pending', async () => {
  const empty = new URL(process.env.DATABASE_URL!);
  empty.pathname = '/template0';
  const platform = await openIsolatedDatabase(empty);
  const pool = createPool(platform.url, { max: 2 });
  let client: WorkClient | undefined;
  try {
    await migratePlatform(platform.url);
    configureTestReceiptKeys(pool);
    const route = 0x2456;
    const accountId = newId(route);
    const account = [route, accountId];
    await pool.query(
      "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES($1,$2,'actor','active',$2)",
      account,
    );
    await pool.query(
      `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
       VALUES($1,$2,$2,'account:delete','(,)'::tstzrange,$2)`,
      account,
    );
    const access = admittedAccess({ actions: LIFECYCLE_ACTIONS });
    const deadline = Date.now() + 10_000;
    const actor = await authenticateAccount(
      access,
      { pool, deadline },
      {
        accountId,
        clientId: 'platform-erasure-test',
        scopes: [...LIFECYCLE_ACTIONS.keys()],
      },
    );
    const deletion = await createLifecycleCommands({ pool, access }).tombstone(
      { actor, deadline },
      { accountId, key: Bun.randomUUIDv7() },
    );
    const registry = await installHistoryRegistry(pool, 'platform');
    client = await openErasureOperationalClient(pool, { preserveSchedules: true });
    expect(registry.requiredFamilies).toEqual(['access']);
    const inputs = { pool, client, registry, env: {} };
    const advance = createPlatformErasureStep(inputs);
    const slot = [deletion.partition, deletion.position.toString()];
    const observe = async () =>
      (
        await pool.query(
          `SELECT e.completed_at, e.workflow_until IS NOT NULL AS delivered, p.progress_id, p.phase,
         h.job_id, h.barrier_at = e.at::text AND h.barrier_version = e.version AS exact,
         h.registry_generation > 0 AS enrolled, c.position AS checkpoint
       FROM access.erasure e
       LEFT JOIN access.erasure_native_progress p USING(route, account_id)
       LEFT JOIN core.preference_history_job h ON h.account_route=e.route AND h.account_id=e.account_id
       LEFT JOIN core.consumer_checkpoint c ON c.partition_no=e.route/16 AND c.consumer='effects'
       WHERE e.route=$1 AND e.account_id=$2`,
          account,
        )
      ).rows[0];

    // Snapshot the real lagging partition before any relay has run.
    expect(await advance(2n)).toBe(true);
    const floor = async (value: string) =>
      pool.query(
        `UPDATE core.outbox SET data=jsonb_set(data,'{minimumAuthnEpoch}',to_jsonb($3::text))
       WHERE partition_no=$1 AND position=$2 AND event_seq=0`,
        [...slot, value],
      );
    await floor(String(BigInt(deletion.value.minimumAuthnEpoch) + 1n));
    await expect(advance(0n)).rejects.toThrow('Platform effect source');
    expect(await observe()).toMatchObject({ delivered: false, job_id: null, checkpoint: '0' });
    await floor(deletion.value.minimumAuthnEpoch);

    // An unresolved historical delivery cannot acquire native completion.
    const old = effectWorkflowId(deletion, 0, 'shared_history');
    await pool.query(
      `INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id,state)
       VALUES($1,$2,0,'shared_history',$3,'open')`,
      [...slot, old],
    );
    await expect(advance(0n)).rejects.toThrow('Platform effect source');
    expect(
      (await pool.query('SELECT state FROM core.history_event_consumer WHERE workflow_id=$1', [old])).rows,
    ).toEqual([{ state: 'open' }]);
    await pool.query('DELETE FROM core.history_event_consumer WHERE workflow_id=$1', [old]);

    await pool.query(`CREATE FUNCTION public.reject_checkpoint() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'lost checkpoint'; END $$;
      CREATE TRIGGER reject_checkpoint BEFORE UPDATE ON core.consumer_checkpoint
      FOR EACH ROW WHEN (NEW.consumer='effects') EXECUTE FUNCTION public.reject_checkpoint()`);
    await expect(advance(0n)).rejects.toThrow('lost checkpoint');
    const admitted = await observe();
    expect(admitted).toMatchObject({ delivered: false, checkpoint: '0', exact: true });
    expect(admitted.progress_id).toBeTruthy();
    expect(admitted.job_id).toBeTruthy();
    await pool.query('DROP TRIGGER reject_checkpoint ON core.consumer_checkpoint');
    const resume = createPlatformErasureStep(inputs);
    expect(await resume(0n)).toBe(true);
    const consumers = ['account_erasure', 'account_erasure_native', 'shared_history'];
    expect(
      (
        await pool.query(
          `SELECT consumer, workflow_id, state, coordinate_only FROM core.history_event_consumer
       WHERE partition_no=$1 AND position=$2 ORDER BY consumer`,
          slot,
        )
      ).rows,
    ).toEqual(
      consumers.map((consumer) => ({
        consumer,
        workflow_id: effectWorkflowId(deletion, 0, consumer),
        state: 'completed',
        coordinate_only: true,
      })),
    );
    expect(await resume(1n)).toBe(true);
    await resume(3n);
    await advanceErasureCompletion({ pool }, accountId);
    expect(await observe()).toMatchObject({
      delivered: true,
      checkpoint: slot[1],
      exact: true,
      enrolled: true,
      completed_at: null,
      job_id: admitted.job_id,
      progress_id: admitted.progress_id,
    });
    expect((await observe()).phase).toBeGreaterThan(0);
    expect((await pool.query('SELECT participant FROM access.erasure_acknowledgement')).rows).toEqual([]);
  } finally {
    await closeDatabaseResources(
      () => client?.close(),
      () => pool.end(),
      platform.close,
    );
  }
}, 60_000);

test('Platform requires the original account update before closing a tombstoned organization', async () => {
  const empty = new URL(process.env.DATABASE_URL!);
  empty.pathname = '/template0';
  const platform = await openIsolatedDatabase(empty);
  const pool = createPool(platform.url, { max: 2 });
  let client: WorkClient | undefined;
  try {
    await migratePlatform(platform.url);
    configureTestReceiptKeys(pool);
    const route = 0x2456;
    const owner = newId(route);
    const organizationId = newId(route);
    await pool.query(
      "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES($1,$2,'actor','active',$2)",
      [route, owner],
    );
    await pool.query(
      `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
       SELECT $1,$2,$2,action,'(,)'::tstzrange,$2
       FROM unnest(ARRAY['account:read','account:update','account:delete','account:manage']) AS action`,
      [route, owner],
    );
    const internal = createLifecycleInternals({
      pool,
      routeKey: new Uint8Array(32),
      provisioningEvidence: async () => null,
      recoveryEvidence: async () => null,
    });
    const reservation = await internal.reserveCoordination({
      accountId: owner,
      relatedAccountId: organizationId,
      purpose: 'membership',
      key: Bun.randomUUIDv7(),
    });
    await internal.createOrganization({
      organizationId,
      ownerAccountId: owner,
      ownerReservationId: reservation.value.reservationId,
      key: Bun.randomUUIDv7(),
    });
    const registry = await installHistoryRegistry(pool, 'platform');
    client = await openErasureOperationalClient(pool, { preserveSchedules: true });
    const advance = createPlatformErasureStep({ pool, client, registry, env: {} });
    // Deliver the reservation and organization creation on the shared home.
    await advance(0n);
    const access = admittedAccess({ actions: LIFECYCLE_ACTIONS });
    const deadline = Date.now() + 10_000;
    const actor = await authenticateAccount(
      access,
      { pool, deadline },
      { accountId: owner, clientId: 'platform-organization-test', scopes: [...LIFECYCLE_ACTIONS.keys()] },
    );
    const deletion = await createLifecycleCommands({ pool, access }).tombstone(
      { actor, deadline },
      { accountId: organizationId, key: Bun.randomUUIDv7() },
    );
    const slot = [deletion.partition, deletion.position.toString()];
    const companion = (accountId: string) =>
      pool.query(
        `UPDATE core.outbox SET data=jsonb_build_object('accountId',$3::uuid)
       WHERE partition_no=$1 AND position=$2 AND event_seq=1
         AND type='com.rezics.access.account-updated.v1' AND event_count=2`,
        [...slot, accountId],
      );
    expect((await companion(owner)).rowCount).toBe(1);
    await expect(advance(0n)).rejects.toThrow('Platform effect source');
    expect(
      (await pool.query('SELECT FROM core.preference_history_job WHERE account_id=$1', [organizationId])).rowCount,
    ).toBe(0);
    await companion(organizationId);
    expect(await advance(0n)).toBe(true);
    expect(
      (
        await pool.query(
          `SELECT c.complete, e.event_seq, e.state, k.position
       FROM access.organization_close c
       JOIN core.history_event_consumer e ON e.partition_no=$1 AND e.position=$2 AND e.consumer='organization_close'
       JOIN core.consumer_checkpoint k ON k.partition_no=e.partition_no AND k.consumer='effects'
       WHERE c.route=$3 AND c.organization_id=$4`,
          [...slot, route, organizationId],
        )
      ).rows,
    ).toEqual([{ complete: true, event_seq: 0, state: 'completed', position: slot[1] }]);
  } finally {
    await closeDatabaseResources(
      () => client?.close(),
      () => pool.end(),
      platform.close,
    );
  }
}, 60_000);
