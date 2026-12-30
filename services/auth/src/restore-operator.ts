import { DBOS, DBOSClient } from '@dbos-inc/dbos-sdk';
import type { Pool } from 'pg';
import type { AuthErasureObligation, AuthReceivingBinding, AuthReceivingClosurePorts } from '@rezics/auth-contract';
import { authWorkflowLogger } from './diagnostics.ts';
import type { EmailChangeDelivery } from './email-change-delivery.ts';
import { installNativeRoleProducer } from './erasure-coverage.ts';
import { NATIVE_PHASE_END } from './erasure-phases.ts';
import { createAuthRestoreHost } from './host.ts';
import { AUTH_SYSTEM_SCHEMA } from './maintenance.ts';
import { createAuthReceivingClosureProducer } from './receiving-closure.ts';
import { AUTH_WORKFLOW_APPLICATION } from './retention.ts';
import { bindAuthSdkMaintenance, unbindAuthSdkMaintenance } from './sdk-retirement-fence.ts';
import { verifyRestoredAuthPartition } from './restore-live.ts';
import {
  type AuthRestoredGeneration,
  bindInventory,
  exactObligation,
  fail,
  inventoryFor,
  restoreDatabaseWithin,
  sourcePoint,
} from './restore-progress.ts';

export type AuthRestoreOwnerTask = {
  nativeObligationId: string;
  obligation: AuthErasureObligation;
  applicable: boolean;
  binding: AuthReceivingBinding;
  turn: string;
};

type Checkpoint = {
  generation: string;
  cutId: string;
  cursor: { partition: number; afterOrdinal: string } | null;
  verified: number;
  live: number;
  partition: number;
  mainPartition: number;
  freezeRequest: string | null;
  seal: string | null;
  sealed: number;
  ownerAfter: string;
  ownersVerified: boolean;
  admission: string | null;
  covered: boolean;
  nativePending: boolean;
  closurePending: boolean;
};

const snapshot = `SELECT g.generation, g.source_cut_id AS "cutId",g.source_cursor AS cursor,
  g.source_verify_partition AS verified,l.live_verified_partitions AS live,l.live_partition AS partition,
  r.freeze_request AS "freezeRequest",r.seal_digest AS seal, r.seal_partition AS sealed,r.admission_digest AS admission,
  r.main_partition AS "mainPartition",r.owner_after::text AS "ownerAfter",r.owners_verified AS "ownersVerified",
  (g.native_coverage_started AND l.replay_inventory_complete
   AND EXISTS (SELECT 1 FROM auth_kind_consent_transition WHERE transition_key='kind-consent:restore:'||g.generation
     AND transition_kind='restore' AND state='applied' AND target->>'identity'=g.generation
     AND target->>'operation'='restore-admission')
   AND NOT EXISTS (SELECT 1 FROM auth_kind_consent_dependency WHERE active LIMIT 1)
   AND NOT EXISTS (SELECT 1 FROM auth_kind_consent_transition WHERE state<>'applied' LIMIT 1)
   AND EXISTS (
    SELECT 1 FROM auth_copy_coverage WHERE singleton AND version=1 AND covered AND native_covered
  )) AS covered,
  EXISTS (SELECT 1 FROM auth_restore_live_work WHERE generation=g.generation AND state<>'external') AS "nativePending",
  EXISTS (SELECT 1 FROM auth_restore_live_work WHERE generation=g.generation AND state='external'
    AND closure_digest IS NULL) AS "closurePending"
 FROM auth_restore_generation g JOIN auth_restore_live_generation l USING(generation)
 JOIN restore_operations.auth_run r ON r.generation=$1::text::uuid AND r.cut_id=g.source_cut_id
 JOIN restore_operations.incarnation i ON i.singleton AND i.incarnation=r.generation
 WHERE g.generation=$1 AND g.inventory->>'planDigest'=$2 AND r.plan_digest=$2
 AND r.system_identifier=(pg_catalog.pg_control_system()).system_identifier::text
 AND r.system_identifier=g.inventory->>'sourceCluster' AND r.timeline=(pg_catalog.pg_control_checkpoint()).timeline_id
 AND g.source_cut_id=l.source_cut_id AND g.inventory=l.inventory
 AND g.declaration_id=(SELECT declaration_id FROM auth_restore_generation ORDER BY declaration_id DESC LIMIT 1)`;

export async function readAuthRestoreCheckpoint(database: Pool, generation: string, hash: string) {
  return (await database.query<Checkpoint>(snapshot, [generation, hash])).rows[0] ?? null;
}

/** Retire any previous freeze before touching either Main or Platform. A
 * process crash before Auth's first declaration has no seal to invalidate. */
export async function resumeAuthRestore(database: Pool, generation: string, hash: string) {
  const ready = await database.query(
    `WITH current_run AS (${snapshot}), reset AS (
       UPDATE restore_operations.auth_run r SET seal_partition=0,seal_digest=NULL,owner_after=0,owners_verified=false,
         main_partition=CASE WHEN r.freeze_request IS NULL THEN r.main_partition ELSE 0 END,freeze_request=NULL
       FROM current_run x WHERE r.generation=x.generation::uuid AND r.admission_digest IS NULL RETURNING 1
     )
     SELECT 1 WHERE EXISTS (SELECT 1 FROM reset) OR (
       NOT EXISTS (SELECT 1 FROM restore_operations.auth_run WHERE generation=$1::text::uuid)
       AND NOT EXISTS (SELECT 1 FROM auth_restore_generation WHERE generation=$1 AND inventory IS NOT NULL
         AND inventory->>'planDigest' IS DISTINCT FROM $2)
     )`,
    [generation, hash],
  );
  if (ready.rowCount !== 1) fail('restore-lineage-mismatch');
}

/** Schedule only after the real history engine has retired its copies. A
 * delayed external receipt cannot pin the front of the remaining queue. */
async function claimOwner(database: Pool, generation: string) {
  const row = (
    await database.query<{ id: string; turn: string }>(
      `WITH cursor AS MATERIALIZED (
        SELECT owner_after FROM auth_restore_live_generation WHERE generation=$1 FOR UPDATE
      ), selected AS MATERIALIZED (
        SELECT coalesce(
          (SELECT obligation_id FROM auth_restore_live_work WHERE generation=$1 AND state='external'
           AND closure_digest IS NULL AND obligation_id>(SELECT owner_after FROM cursor) ORDER BY obligation_id LIMIT 1),
          (SELECT obligation_id FROM auth_restore_live_work WHERE generation=$1 AND state='external'
           AND closure_digest IS NULL ORDER BY obligation_id LIMIT 1)) AS id
      ), rotated AS (
        UPDATE auth_restore_live_generation SET owner_after=selected.id FROM selected
        WHERE generation=$1 AND selected.id IS NOT NULL RETURNING owner_after
      )
      UPDATE auth_restore_live_work w SET owner_turn=owner_turn+1 FROM rotated
      WHERE w.generation=$1 AND w.obligation_id=rotated.owner_after AND w.closure_digest IS NULL
      RETURNING w.obligation_id AS id,(owner_turn-1)::text AS turn`,
      [generation],
    )
  ).rows[0];
  if (!row) return null;
  return readOwner(database, generation, row);
}

async function readOwner(database: Pool, generation: string, row: { id: string; turn: string }) {
  const work = (
    await database.query<{ obligation: AuthErasureObligation; applicable: boolean; binding: AuthReceivingBinding }>(
      `SELECT r.source_obligation AS obligation,e.applicable,w.binding
     FROM auth_restore_replay r JOIN auth_erasure e ON e.id=r.obligation_id
     JOIN LATERAL (SELECT * FROM auth_receiving_work WHERE obligation_id=e.id ORDER BY control_revision DESC LIMIT 1) w ON true
     WHERE r.generation=$1 AND r.obligation_id=$2 AND w.restore_generation=r.generation
     AND w.native_xid IS NOT NULL AND r.phase=$3 AND r.user_replayed AND r.native_completed_at IS NOT NULL
     AND r.consent_completed_at>=e.consent_due_at AND r.copies_completed_at IS NOT NULL
     AND e.source_published_at IS NOT NULL AND e.source_discharged_at IS NOT NULL
     AND e.source_receipt_id::text=r.source_obligation->>'receiptId'
     AND e.account_id=r.source_obligation->>'accountId' AND e.kernel_at=r.source_obligation->>'at'
     AND e.kernel_version::text=r.source_obligation->>'version' AND e.source_route::text=r.source_obligation->>'route'
     AND e.barrier::text=r.source_obligation->>'minimumAuthnEpoch'
     AND NOT EXISTS(SELECT 1 FROM "user" WHERE id=e.account_id)
     AND NOT EXISTS(SELECT 1 FROM auth_copy_role WHERE account_id=e.account_id)
     AND NOT EXISTS(SELECT 1 FROM auth_consent WHERE account_id=e.account_id)`,
      [generation, row.id, NATIVE_PHASE_END],
    )
  ).rows[0];
  if (!work) fail('receiving-closure-pending');
  return { ...work, nativeObligationId: row.id, turn: row.turn, obligation: exactObligation(work.obligation) };
}

/** An SDK maintenance client can retire copies. It must never launch an
 * executor, register a queue, recover workflows or publish a handler. */
export async function openAuthRestoreOperator(
  database: Pool,
  restored: AuthRestoredGeneration & { receiving: AuthReceivingClosurePorts },
  email: Pick<EmailChangeDelivery, 'erase'>,
  mode: 'frozen' | 'replay',
) {
  const { generation } = restored;
  if (!restored.databaseOwner) fail('database-owner-unavailable');
  const inventory =
    mode === 'replay'
      ? await inventoryFor(database, restored, Date.now() + 5000)
      : await restored.databaseOwner.verifyRestoredDatabase({ database, generation, deadline: Date.now() + 5000 });
  if ('pending' in inventory) fail(inventory.pending);
  const hash = inventory.planDigest;
  const url = database.options.connectionString;
  if (!hash || !url || DBOS.isInitialized()) fail('restore-lineage-unavailable');
  const pin = [generation, hash];
  if (mode === 'replay') {
    installNativeRoleProducer(database);
    await bindInventory(database, inventory);
    await database.query(
      `INSERT INTO restore_operations.auth_run(generation,plan_digest,cut_id,system_identifier,timeline)
     SELECT generation::uuid,$2,source_cut_id,(pg_catalog.pg_control_system()).system_identifier::text,
        (pg_catalog.pg_control_checkpoint()).timeline_id FROM auth_restore_generation WHERE generation=$1::text
     ON CONFLICT(generation) DO NOTHING`,
      pin,
    );
  }
  async function checkpoint() {
    const result = (await database.query<Checkpoint>(snapshot, pin)).rows[0];
    if (!result) fail('restore-lineage-mismatch');
    return result;
  }
  const initial = await checkpoint();
  if (initial.admission || (mode === 'frozen') !== !!initial.freezeRequest) fail('restore-lineage-mismatch');
  const host = createAuthRestoreHost({ database, restoredGeneration: restored, emailChangeDelivery: email });
  const producer = createAuthReceivingClosureProducer(
    database,
    restored.receiving,
    async () => {
      // The isolated page scheduler owns native work. Only completed work may
      // reach the private closure producer through this composition.
      fail('native-replay-pending');
    },
    email,
  );
  const sdk =
    mode === 'replay'
      ? await DBOSClient.create({
          systemDatabaseUrl: url,
          systemDatabasePool: database,
          systemDatabaseSchemaName: AUTH_SYSTEM_SCHEMA,
          applicationName: AUTH_WORKFLOW_APPLICATION,
          preserveSchedules: true,
          logger: authWorkflowLogger,
        })
      : undefined;
  if (sdk)
    try {
      if (sdk.preserveSchedules !== true) fail('receiving-closure-pending');
      bindAuthSdkMaintenance(database, sdk);
    } catch (error) {
      await sdk.destroy();
      throw error;
    }
  return {
    checkpoint,
    producer,
    cutId: initial.cutId,
    reconcile: host.reconcile,
    async nextBackground() {
      const next = await database.query<{ turn: string }>(
        `UPDATE restore_operations.auth_run SET background_turn=background_turn+1
         WHERE generation=$1 AND plan_digest=$2 AND freeze_request IS NULL AND admission_digest IS NULL
         RETURNING (background_turn-1)::text AS turn`,
        pin,
      );
      const row = next.rows[0];
      if (!row) fail('restore-lineage-mismatch');
      return BigInt(row.turn);
    },
    async checkpointMain(partition: number) {
      await database.query(
        `UPDATE restore_operations.auth_run SET main_partition=main_partition+1
        WHERE generation=$1 AND plan_digest=$2 AND main_partition=$3 AND admission_digest IS NULL
        AND seal_digest IS NULL AND main_partition<4096`,
        [...pin, partition],
      );
    },
    async requestFreeze() {
      // The signer must observe the end of THIS replay, including a mutable
      // replay that resumed on the very same incarnation and source cut.
      const result = await database.query(
        `WITH current_run AS (${snapshot})
         UPDATE restore_operations.auth_run r SET freeze_request=gen_random_uuid()
         FROM current_run x WHERE r.generation=$1::text::uuid AND r.plan_digest=$2
           AND r.main_partition=4096 AND r.seal_digest IS NULL AND r.freeze_request IS NULL
           AND r.admission_digest IS NULL AND x.cursor IS NULL AND x.verified=4096 AND x.live=4096 AND x.covered
           AND NOT x."nativePending" AND NOT x."closurePending"`,
        pin,
      );
      if (result.rowCount !== 1) fail('source-live-handoff-pending');
      return checkpoint();
    },
    async nextOwner(deadline: number) {
      const task = await claimOwner(restoreDatabaseWithin(database, deadline), generation);
      if (!task) return null;
      if (!restored.obligations) fail('source-authority-unavailable');
      const current = await sourcePoint(restored.obligations, task.obligation.accountId, deadline);
      if (
        JSON.stringify(current) !== JSON.stringify(task.obligation) ||
        task.binding.partition !== Math.floor(task.obligation.route / 16) ||
        task.binding.receivingIncarnation !== generation ||
        task.binding.restoreGeneration !== generation ||
        task.binding.databaseIdentity !== inventory.databaseIdentity
      )
        fail('original-progress-mismatch');
      return task;
    },
    async closeOwner(task: AuthRestoreOwnerTask, closureDigest: string, deadline: number) {
      const result = await restoreDatabaseWithin(database, deadline).query(
        `UPDATE auth_restore_live_work w SET closure_digest=$4
         WHERE w.generation=$1 AND w.obligation_id=$2 AND w.owner_turn=$3::bigint+1
         AND w.state='external' AND w.closure_digest IS NULL AND EXISTS (
           SELECT 1 FROM auth_receiving_work r WHERE r.obligation_id=w.obligation_id AND r.control_revision=$5
           AND r.restore_generation=w.generation AND r.binding=$6::jsonb AND r.closure_receipt_id IS NOT NULL
           AND r.native_xid IS NOT NULL AND r.closure_xid IS NOT NULL)`,
        [
          generation,
          task.nativeObligationId,
          task.turn,
          closureDigest,
          task.binding.controlRevision,
          JSON.stringify(task.binding),
        ],
      );
      if (!result.rowCount) fail('receiving-closure-pending');
    },
    async verifyHome(seal: string, deadline: number) {
      const local = restoreDatabaseWithin(database, deadline);
      const row = await checkpoint();
      if (!readyToSeal(row)) fail('native-replay-pending');
      const partition = row.seal === seal ? row.sealed : 0;
      if (partition === 4096) return true;
      if (!(await verifyRestoredAuthPartition(local, restored, inventory, row.cutId, partition, deadline)))
        fail('source-live-handoff-pending');
      const advanced = await local.query(
        `UPDATE restore_operations.auth_run SET seal_digest=$3,seal_partition=$4,owner_after=0,owners_verified=false
         WHERE generation=$1 AND plan_digest=$2 AND admission_digest IS NULL
         AND seal_digest IS NOT DISTINCT FROM $5 AND seal_partition=$6 AND freeze_request=$7`,
        [...pin, seal, partition + 1, row.seal, row.sealed, initial.freezeRequest],
      );
      return advanced.rowCount === 1 && partition === 4095;
    },
    async verifyOwner(
      seal: string,
      deadline: number,
      verify: (task: AuthRestoreOwnerTask, digest: string) => Promise<boolean>,
    ) {
      const local = restoreDatabaseWithin(database, deadline);
      const current = await checkpoint();
      if (!readyToSeal(current) || current.seal !== seal || current.sealed !== 4096)
        fail('source-live-handoff-pending');
      if (current.ownersVerified) return true;
      const row = (
        await local.query<{ id: string; turn: string; digest: string }>(
          `SELECT obligation_id::text AS id,owner_turn::text AS turn,closure_digest AS digest
         FROM auth_restore_live_work WHERE generation=$1 AND obligation_id>$2 ORDER BY obligation_id LIMIT 1`,
          [generation, current.ownerAfter],
        )
      ).rows[0];
      if (row) {
        const owner = await readOwner(local, generation, row);
        if (!restored.obligations || !row.digest) fail('original-progress-unavailable');
        const source = await sourcePoint(restored.obligations, owner.obligation.accountId, deadline);
        if (JSON.stringify(source) !== JSON.stringify(owner.obligation)) fail('original-progress-mismatch');
        if (!(await verify(owner, row.digest))) fail('external-owner-pending');
      }
      const advanced = await local.query(
        `UPDATE restore_operations.auth_run SET owner_after=$5,owners_verified=$6
         WHERE generation=$1 AND plan_digest=$2 AND seal_digest=$3 AND seal_partition=4096
         AND owner_after=$4 AND NOT owners_verified AND admission_digest IS NULL AND freeze_request=$7`,
        [...pin, seal, current.ownerAfter, row?.id ?? current.ownerAfter, !row, initial.freezeRequest],
      );
      if (advanced.rowCount !== 1) fail('source-live-handoff-pending');
      return !row;
    },
    verifyExercise: validateRestoreExercise.bind(null, database, generation),
    async admit(seal: string, expiresAt: number) {
      const local = restoreDatabaseWithin(database, Math.min(Date.now() + 5000, expiresAt));
      const result = await local.query(
        `WITH current_run AS (${snapshot})
         UPDATE restore_operations.auth_run r SET admission_digest=$3
         FROM current_run x WHERE r.generation=$1::text::uuid AND r.plan_digest=$2
          AND r.main_partition=4096 AND r.seal_digest=$3 AND r.seal_partition=4096 AND r.owners_verified AND r.admission_digest IS NULL
          AND x.cursor IS NULL AND x.verified=4096 AND x.live=4096 AND x.covered
          AND NOT x."nativePending" AND NOT x."closurePending"
          AND clock_timestamp()<to_timestamp($4::double precision/1000) AND r.freeze_request=$5`,
        [...pin, seal, expiresAt, initial.freezeRequest],
      );
      if (result.rowCount !== 1) fail('source-live-handoff-pending');
    },
    async stop() {
      if (sdk) unbindAuthSdkMaintenance(sdk);
      try {
        await sdk?.destroy();
      } finally {
        await host.stop();
      }
    },
  };
}

export function readyToSeal(state: Checkpoint) {
  return (
    state.mainPartition === 4096 &&
    state.cursor === null &&
    state.verified === 4096 &&
    state.live === 4096 &&
    state.covered &&
    !state.nativePending &&
    !state.closurePending
  );
}

export async function validateRestoreExercise(
  database: Pool,
  generation: string,
  pair: { afterBackup: string; duringReplay: string },
  baseline: {
    accountId: string;
    partition: number;
    sourceGeneration: string;
    sourceEpoch: number;
    sourceOwner: string;
    highWater: string;
  },
) {
  if (pair.afterBackup !== baseline.accountId || pair.afterBackup === pair.duringReplay)
    fail('original-progress-mismatch');
  for (const [accountId, live] of [
    [pair.afterBackup, false],
    [pair.duringReplay, true],
  ] as const) {
    const result = await database.query(
      `SELECT 1 FROM auth_erasure e JOIN auth_restore_replay r ON r.obligation_id=e.id
           JOIN auth_restore_live_work w USING(generation,obligation_id)
           JOIN auth_restore_source_partition s ON s.generation=w.generation AND s.partition=e.source_route/16
           WHERE e.account_id=$1 AND w.generation=$2 AND w.closure_digest IS NOT NULL
             AND ((r.source_obligation->>'ordinal')::bigint>(s.verification->>'highWater')::bigint)=$3
             AND ($3 OR (s.partition=$4 AND s.verification->>'sourceGeneration'=$5
               AND s.verification->>'sourceEpoch'=$6 AND s.verification->>'sourceOwner'=$7
               AND (r.source_obligation->>'ordinal')::bigint>$8::bigint))`,
      [
        accountId,
        generation,
        live,
        baseline.partition,
        baseline.sourceGeneration,
        String(baseline.sourceEpoch),
        baseline.sourceOwner,
        baseline.highWater,
      ],
    );
    if (result.rowCount !== 1) fail('source-live-handoff-pending');
  }
}
