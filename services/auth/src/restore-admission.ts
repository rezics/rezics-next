import { NATIVE_PHASE_END } from './erasure-phases.ts';
import type {
  AuthErasureObligation,
  AuthErasureObligationCut,
  AuthErasureObligationCursor,
  AuthErasureObligationPage,
  AuthErasureObligationVerification,
} from '@rezics/auth-contract';
import type { Pool } from 'pg';
import type { EmailChangeDelivery } from './email-change-delivery.ts';
import { nativeErasurePage } from './erasure-native.ts';
import { erasureHistoryPage } from './erasure-history.ts';
import { installNativeRoleCoverage, reconcileNativeRoleCoveragePage } from './erasure-coverage.ts';
import type { NativeConsumerRuntime } from './erasure-consumers.ts';
import { bridgeRestoredAuthTail, stageRestoredAuthLive } from './restore-live.ts';
import { beginAuthReceivingClosure } from './receiving-closure.ts';
import { requireAuthRestoreRelease } from './restore-release.ts';
import {
  bindInventory,
  exactObligation,
  fail,
  importProgress,
  inventoryFor,
  key,
  ordinal,
  restoreDatabaseWithin,
  sourceCall,
  sourcePoint,
  type AuthRestoredGeneration,
  type AuthRestorePendingCode,
  type Pending,
} from './restore-progress.ts';

export {
  AuthRestoreAdmissionError,
  type AuthRestoredGeneration,
  type AuthRestoreDatabaseOwner,
  type AuthRestoreInventory,
  type AuthRestoreNativeProgress,
  type AuthRestorePendingCode,
} from './restore-progress.ts';

/** Recovery/import proceeds independently of Source availability. It never
 * registers a new Source consumer, renews an approval or discharges a root.
 * Each invocation recovers ONE exact native obligation, with no user polling.
 */
export async function importRestoredAuthProgress(
  database: Pool,
  restored: AuthRestoredGeneration,
  accountId: string,
): Promise<string> {
  const deadline = Date.now() + 5000;
  const inventory = await inventoryFor(database, restored, deadline);
  if (!key(accountId)) fail('original-progress-mismatch');
  const obligation = restored.obligations ? await sourcePoint(restored.obligations, accountId, deadline) : undefined;
  return importProgress(database, restored, inventory, accountId, obligation, deadline);
}

/** One existing native page, then (on a later invocation) one shared-copy page.
 * Native held consumers retain their original supported continuation/proofs.
 * Returning a pending reason is never an admission or physical-copy result.
 */
export async function replayRestoredAuthPage(
  database: Pool,
  restored: AuthRestoredGeneration,
  id: string,
  runtime?: NativeConsumerRuntime,
  deadline = Date.now() + 5000,
  emailChangeDelivery?: Pick<EmailChangeDelivery, 'erase'>,
): Promise<{ pending: AuthRestorePendingCode }> {
  const inventory = await inventoryFor(database, restored, deadline);
  database = restoreDatabaseWithin(database, deadline);
  await bindInventory(database, inventory);
  const row = (
    await database.query(
      'SELECT phase,native_completed_at,consent_completed_at FROM auth_restore_replay WHERE generation=$1 AND obligation_id=$2',
      [restored.generation, id],
    )
  ).rows[0];
  if (!row) return { pending: 'original-progress-unavailable' };
  const root = (
    await database.query<{ accountId: string; version: number; at: string; route: number | null }>(
      `SELECT account_id::text AS "accountId",kernel_version AS version,kernel_at AS at,source_route AS route
     FROM auth_erasure WHERE id=$1`,
      [id],
    )
  ).rows[0];
  const receiving = restored.receiving;
  if (
    !root ||
    root.route === null ||
    !receiving?.invalidateAuthReceivingClosure ||
    !receiving.registerAuthReceivingClosure
  )
    return { pending: 'receiving-closure-pending' };
  if (
    !(await receiving.invalidateAuthReceivingClosure({
      partition: Math.floor(root.route / 16),
      restoreGeneration: restored.generation,
      deadline,
    }))
  )
    return { pending: 'receiving-closure-pending' };
  const { route: _route, ...expected } = root;
  const registration = await receiving.registerAuthReceivingClosure({ barrier: expected, deadline });
  if (
    registration.state !== 'bound' ||
    registration.binding.partition !== Math.floor(root.route / 16) ||
    registration.binding.receivingIncarnation !== restored.generation ||
    registration.binding.restoreGeneration !== restored.generation ||
    registration.binding.databaseIdentity !== inventory.databaseIdentity
  )
    return { pending: 'receiving-closure-pending' };
  if (await reconcileRestoredAuthCoverage(database, restored)) return { pending: 'native-replay-pending' };
  if (!(await beginAuthReceivingClosure(database, receiving, id, deadline)))
    return { pending: 'receiving-closure-pending' };
  // Re-publish only a real source transfer. A missing continuation or an
  // acceptance without discharge never authorizes native work.
  if (restored.proofs) {
    const source = (
      await database.query<{ continuationId: string; receiptId: string; published: boolean }>(
        `SELECT source_continuation_id AS "continuationId", source_receipt_id AS "receiptId",
       source_published_at IS NOT NULL AS published FROM auth_erasure
       WHERE id=$1 AND source_discharged_at IS NOT NULL AND source_accepted_at IS NOT NULL`,
        [id],
      )
    ).rows[0];
    if (!source) return { pending: 'source-consumer-pending' };
    if (!source.published) {
      await sourceCall(deadline, () =>
        restored.proofs!.recordAuthNativeConsumption({
          ...expected,
          continuationId: source.continuationId,
          receiptId: source.receiptId,
        }),
      );
      await database.query(
        'UPDATE auth_erasure SET source_published_at=clock_timestamp() WHERE id=$1 AND source_published_at IS NULL',
        [id],
      );
    }
  }
  if (row.phase !== NATIVE_PHASE_END || !row.native_completed_at || !row.consent_completed_at) {
    const page = await nativeErasurePage(
      database,
      id,
      runtime,
      restored.generation,
      undefined,
      emailChangeDelivery,
      deadline,
    );
    return { pending: page.code === 'native-source' ? 'source-consumer-pending' : 'native-replay-pending' };
  }
  if (!(await erasureHistoryPage(database, id, restored.generation))) return { pending: 'receiving-closure-pending' };
  return { pending: 'external-owner-pending' };
}

/** One unit of the existing native deployment classifier, also needed when
 * the original Source cut contains no account obligations. Caller has verified
 * and bound this generation before invoking it. */
async function reconcileRestoredAuthCoverage(database: Pool, restored: AuthRestoredGeneration): Promise<boolean> {
  const deployment = (
    await database.query<{ armed: boolean }>(
      'SELECT armed FROM auth_native_role_deployment WHERE singleton AND version=1',
    )
  ).rows[0];
  const generation = (
    await database.query<{ native_coverage_started: boolean }>(
      'SELECT native_coverage_started FROM auth_restore_generation WHERE generation=$1',
      [restored.generation],
    )
  ).rows[0]!;
  if (!deployment?.armed || !generation.native_coverage_started) {
    await installNativeRoleCoverage(database);
    const connection = await database.connect();
    try {
      await connection.query('BEGIN');
      // Same deployment lock order as native role discovery. An older image's
      // EOF cannot classify reintroduced version-zero rows for a new image.
      await connection.query('SELECT 1 FROM auth_native_role_deployment WHERE singleton FOR UPDATE');
      const claimed = await connection.query(
        `UPDATE auth_restore_generation SET native_coverage_started=true
         WHERE generation=$1 AND NOT native_coverage_started RETURNING generation`,
        [restored.generation],
      );
      if (claimed.rowCount) {
        await connection.query('UPDATE auth_native_role_deployment SET store_index=0 WHERE singleton');
        await connection.query('UPDATE auth_copy_coverage SET native_covered=false WHERE singleton');
      }
      await connection.query('COMMIT');
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      await connection.release();
    }
    return true;
  }
  if (await reconcileNativeRoleCoveragePage(database)) return true;
  return false;
}

const partition = (value: number) => Number.isInteger(value) && value >= 0 && value < 4096;
function validCursor(value: AuthErasureObligationCursor): boolean {
  return !!value && partition(value.partition) && ordinal(value.afterOrdinal);
}
function validCut(cut: AuthErasureObligationCut, cutId: string): boolean {
  return (
    !!cut &&
    cut.cutId === cutId &&
    cut.participant === 'auth' &&
    cut.inventoryVersion === 1 &&
    cut.producerVersion === 1 &&
    cut.partitions === 4096 &&
    Number.isInteger(cut.sealedPartitions) &&
    cut.sealedPartitions >= 0 &&
    cut.sealedPartitions <= 4096
  );
}
const sameObligation = (a: AuthErasureObligation, b: AuthErasureObligation) =>
  JSON.stringify(exactObligation(a)) === JSON.stringify(exactObligation(b));

type SourceCheckpoint = {
  source_cut_id: string;
  source_cursor: AuthErasureObligationCursor | null;
  source_verify_partition: number;
  source_revision: string;
};

/** One actual Source partition/page (max 48), or one current partition verifier.
 * Each foreign read runs after the previous Auth query/checkpoint has released
 * its checkout. CAS checkpoints make concurrent/crashed attempts replay the same
 * cut and page; a cut UUID is only a native locator, never backup evidence.
 * Native cleanup remains replayRestoredAuthPage's existing engine.
 */
export async function stageRestoredAuthObligations(
  database: Pool,
  restored: AuthRestoredGeneration,
  deadline = Date.now() + 5000,
): Promise<{ pending: AuthRestorePendingCode }> {
  const inventory = await inventoryFor(database, restored, deadline);
  database = restoreDatabaseWithin(database, deadline);
  await bindInventory(database, inventory);
  const ports = restored.obligations;
  if (!ports) return { pending: 'source-authority-unavailable' };
  const checkpoint = (
    await database.query<SourceCheckpoint>(
      `SELECT source_cut_id,source_cursor,source_verify_partition,source_revision
     FROM auth_restore_generation WHERE generation=$1`,
      [restored.generation],
    )
  ).rows[0]!;
  const cutId = checkpoint.source_cut_id;
  const cut = await sourceCall(deadline, () => ports.startAuthErasureObligationCut({ cutId, deadline }));
  if (!validCut(cut, cutId)) fail('source-consumer-pending');
  const cursor = checkpoint.source_cursor;
  if (cursor) {
    if (!validCursor(cursor)) fail('source-consumer-pending');
    const page = await sourceCall(deadline, () => ports.pageAuthErasureObligations({ cutId, cursor, deadline }));
    validatePage(page, cutId, cursor);
    for (const raw of page.obligations) {
      const obligation = exactObligation(raw);
      const current = await sourcePoint(ports, obligation.accountId, deadline);
      if (!sameObligation(current, obligation)) fail('original-progress-mismatch');
      await importProgress(database, restored, inventory, obligation.accountId, obligation, deadline);
    }
    // Pending/initializing pages may contain useful ready obligations, but their
    // next locator never skips an unresolved original floor or Source home.
    const advance = page.pending.length === 0 && (page.state === 'page' || page.state === 'partition-end');
    await checkpointSource(database, restored.generation, checkpoint, page, advance, deadline);
    return { pending: 'source-consumer-pending' };
  }
  if (checkpoint.source_verify_partition < 4096) {
    const selected = checkpoint.source_verify_partition;
    const verification = await sourceCall(deadline, () =>
      ports.verifyAuthErasureObligationCut({
        cutId,
        partition: selected,
        deadline,
      }),
    );
    const last = (
      await database.query<{ last_ordinal: string }>(
        `SELECT coalesce(page->'obligations'->(-1)->>'ordinal',page->'cursor'->>'afterOrdinal') AS last_ordinal
       FROM auth_restore_source_partition WHERE generation=$1 AND partition=$2 AND page->>'state'='partition-end'`,
        [restored.generation, selected],
      )
    ).rows[0];
    const current =
      cut.sealedPartitions === 4096 &&
      last?.last_ordinal === verification?.highWater &&
      (validVerification(verification, cutId, selected) ||
        (verification?.state === 'pending' &&
          verification.cutId === cutId &&
          verification.partition === selected &&
          (await bridgeRestoredAuthTail(restored, inventory, verification, deadline))));
    await checkpointVerification(database, restored.generation, checkpoint, verification, current, deadline);
    return { pending: current && selected === 4095 ? 'source-live-handoff-pending' : 'source-consumer-pending' };
  }
  return stageRestoredAuthLive(database, restored, inventory, deadline);
}

function validatePage(page: AuthErasureObligationPage, cutId: string, cursor: AuthErasureObligationCursor) {
  if (
    !page ||
    Buffer.byteLength(JSON.stringify(page)) > 65536 ||
    !validCut(page.cut, cutId) ||
    !page.cursor ||
    page.cursor.partition !== cursor.partition ||
    page.cursor.afterOrdinal !== cursor.afterOrdinal ||
    !Array.isArray(page.obligations) ||
    !Array.isArray(page.pending) ||
    page.obligations.length + page.pending.length > 48 ||
    !['initializing', 'pending', 'page', 'partition-end'].includes(page.state)
  )
    fail('source-consumer-pending');
  let previous = BigInt(cursor.afterOrdinal);
  for (const item of page.obligations) {
    exactObligation(item);
    if (
      Math.floor(item.route / 16) !== cursor.partition ||
      BigInt(item.ordinal) <= previous ||
      (!page.pending.length && BigInt(item.ordinal) !== previous + 1n)
    )
      fail('source-consumer-pending');
    previous = BigInt(item.ordinal);
  }
  if (page.next !== null && !validCursor(page.next)) fail('source-consumer-pending');
  if (
    page.state === 'page' &&
    (!page.next ||
      page.next.partition !== cursor.partition ||
      BigInt(page.next.afterOrdinal) !== previous ||
      BigInt(page.next.afterOrdinal) <= BigInt(cursor.afterOrdinal))
  )
    fail('source-consumer-pending');
  if (
    page.state === 'partition-end' &&
    (page.pending.length !== 0 ||
      (cursor.partition === 4095
        ? page.next !== null
        : !page.next || page.next.partition !== cursor.partition + 1 || page.next.afterOrdinal !== '0'))
  )
    fail('source-consumer-pending');
}
function validVerification(value: AuthErasureObligationVerification, cutId: string, selected: number): boolean {
  return (
    !!value &&
    value.cutId === cutId &&
    value.partition === selected &&
    value.state === 'current' &&
    key(value.sourceGeneration) &&
    key(value.sourceOwner) &&
    Number.isSafeInteger(value.sourceEpoch) &&
    value.sourceEpoch! >= 0 &&
    ordinal(value.highWater) &&
    ordinal(value.liveHighWater) &&
    value.highWater === value.liveHighWater
  );
}
async function checkpointSource(
  database: Pool,
  generation: string,
  checkpoint: SourceCheckpoint,
  page: AuthErasureObligationPage,
  advance: boolean,
  deadline: number,
) {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    if (Date.now() >= deadline) fail('source-consumer-pending');
    await client.query("SELECT set_config('statement_timeout',$1,true),set_config('lock_timeout',$1,true)", [
      String(Math.max(1, deadline - Date.now())),
    ]);
    const changed = await client.query(
      `UPDATE auth_restore_generation SET source_cut=$3::jsonb,source_cursor=$4::jsonb,source_revision=source_revision+1
       WHERE generation=$1 AND source_revision=$2 RETURNING generation`,
      [
        generation,
        checkpoint.source_revision,
        JSON.stringify(page.cut),
        (advance ? page.next : checkpoint.source_cursor) === null
          ? null
          : JSON.stringify(advance ? page.next : checkpoint.source_cursor),
      ],
    );
    if (changed.rowCount)
      await client.query(
        `INSERT INTO auth_restore_source_partition(generation,partition,page) VALUES($1,$2,$3::jsonb)
       ON CONFLICT(generation,partition) DO UPDATE SET page=EXCLUDED.page`,
        [generation, page.cursor.partition, JSON.stringify(page)],
      );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.release();
  }
}
async function checkpointVerification(
  database: Pool,
  generation: string,
  checkpoint: SourceCheckpoint,
  verification: AuthErasureObligationVerification,
  current: boolean,
  deadline: number,
) {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    if (Date.now() >= deadline) fail('source-consumer-pending');
    await client.query("SELECT set_config('statement_timeout',$1,true),set_config('lock_timeout',$1,true)", [
      String(Math.max(1, deadline - Date.now())),
    ]);
    const changed = await client.query(
      `UPDATE auth_restore_generation SET source_verify_partition=source_verify_partition+$3,source_revision=source_revision+1
       WHERE generation=$1 AND source_revision=$2 RETURNING generation`,
      [generation, checkpoint.source_revision, current ? 1 : 0],
    );
    if (changed.rowCount)
      await client.query(
        `UPDATE auth_restore_source_partition SET verification=$3::jsonb WHERE generation=$1 AND partition=$2`,
        [generation, checkpoint.source_verify_partition, JSON.stringify(verification)],
      );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.release();
  }
}

/** Isolated scheduling alternates Source and existing native replay durably.
 * No service or issuer is constructed. A restart resumes this generation's turn
 * and indexed native key; a held native consumer cannot starve other accounts. */
export async function reconcileRestoredAuthPage(
  database: Pool,
  restored: AuthRestoredGeneration,
  emailChangeDelivery?: Pick<EmailChangeDelivery, 'erase'>,
): Promise<Pending> {
  const deadline = Date.now() + 5000;
  const local = restoreDatabaseWithin(database, deadline);
  const turn = (
    await local.query<{ turn: number; replay_after: string }>(
      `UPDATE auth_restore_live_generation SET reconcile_turn=1-reconcile_turn WHERE generation=$1
     RETURNING 1-reconcile_turn AS turn,replay_after`,
      [restored.generation],
    )
  ).rows[0];
  if (!turn || turn.turn === 0) return stageRestoredAuthObligations(database, restored, deadline);
  const inventory = await inventoryFor(database, restored, deadline);
  await bindInventory(local, inventory);
  if (await attachOriginalReplayPage(local, restored.generation))
    return sourceBoundary(local, restored, { pending: 'native-replay-pending' });
  const select = (after: string) =>
    local.query<{ obligation_id: string }>(
      `SELECT obligation_id FROM auth_restore_live_work WHERE generation=$1 AND obligation_id>$2
     AND state<>'external' ORDER BY obligation_id LIMIT 1`,
      [restored.generation, after],
    );
  const row = (await select(turn.replay_after)).rows[0] ?? (await select('0')).rows[0];
  if (!row) {
    if (await reconcileRestoredAuthCoverage(local, restored))
      return sourceBoundary(local, restored, { pending: 'native-replay-pending' });
    return stageRestoredAuthObligations(database, restored, deadline);
  }
  await local.query('UPDATE auth_restore_live_generation SET replay_after=$2 WHERE generation=$1', [
    restored.generation,
    row.obligation_id,
  ]);
  const result = await replayRestoredAuthPage(
    database,
    restored,
    row.obligation_id,
    undefined,
    deadline,
    emailChangeDelivery,
  );
  await local.query(
    `UPDATE auth_restore_live_work SET state=CASE WHEN r.phase<>${NATIVE_PHASE_END} THEN 'native' WHEN r.copies_completed_at IS NOT NULL THEN 'external'
     WHEN r.native_completed_at IS NOT NULL AND r.consent_completed_at IS NOT NULL THEN 'receiving' ELSE 'native' END
     FROM auth_restore_replay r WHERE auth_restore_live_work.generation=$1 AND auth_restore_live_work.obligation_id=$2
     AND r.generation=$1 AND r.obligation_id=$2`,
    [restored.generation, row.obligation_id],
  );
  return sourceBoundary(local, restored, result);
}

/** Earlier restored-generation consumers already imported genuine immutable
 * progress. Attach at most 48 existing primary keys, rather than discovering
 * that work through an unindexed pending scan or treating an empty NEW queue as
 * native completion. Later imports enqueue in their original transaction. */
async function attachOriginalReplayPage(database: Pool, generation: string): Promise<boolean> {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    const state = (
      await client.query<{ replay_inventory_after: string; replay_inventory_complete: boolean }>(
        'SELECT replay_inventory_after,replay_inventory_complete FROM auth_restore_live_generation WHERE generation=$1 FOR UPDATE',
        [generation],
      )
    ).rows[0]!;
    if (state.replay_inventory_complete) {
      await client.query('COMMIT');
      return false;
    }
    const rows = (
      await client.query<{ obligation_id: string; state: string }>(
        `SELECT obligation_id,CASE WHEN phase<>${NATIVE_PHASE_END} THEN 'native' WHEN copies_completed_at IS NOT NULL THEN 'external'
       WHEN native_completed_at IS NOT NULL AND consent_completed_at IS NOT NULL THEN 'receiving' ELSE 'native' END AS state
       FROM auth_restore_replay WHERE generation=$1 AND obligation_id>$2 ORDER BY obligation_id LIMIT 48`,
        [generation, state.replay_inventory_after],
      )
    ).rows;
    if (rows.length)
      await client.query(
        `INSERT INTO auth_restore_live_work(generation,obligation_id,state)
       SELECT $1,id,state FROM unnest($2::bigint[],$3::text[]) AS old(id,state) WHERE true ON CONFLICT DO NOTHING`,
        [generation, rows.map((row) => row.obligation_id), rows.map((row) => row.state)],
      );
    await client.query(
      `UPDATE auth_restore_live_generation SET replay_inventory_after=$2,replay_inventory_complete=$3 WHERE generation=$1`,
      [generation, rows.at(-1)?.obligation_id ?? state.replay_inventory_after, rows.length < 48],
    );
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.release();
  }
}

async function sourceBoundary(local: Pool, restored: AuthRestoredGeneration, result: Pending): Promise<Pending> {
  const source = (
    await local.query<{ source_cursor: unknown; source_verify_partition: number }>(
      'SELECT source_cursor,source_verify_partition FROM auth_restore_generation WHERE generation=$1',
      [restored.generation],
    )
  ).rows[0]!;
  if (source.source_cursor !== null || source.source_verify_partition !== 4096)
    return { pending: 'source-consumer-pending' };
  const live = (
    await local.query<{ live_verified_partitions: number }>(
      'SELECT live_verified_partitions FROM auth_restore_live_generation WHERE generation=$1',
      [restored.generation],
    )
  ).rows[0]!;
  if (!restored.live || live.live_verified_partitions !== 4096) return { pending: 'source-live-handoff-pending' };
  return result;
}

/** Admission precedes handler/issuer/SDK/maintenance construction. Native Source
 * staging is useful progress, never an assertion of external or physical custody.
 */
export async function requireRestoredAuthAdmission(
  database: Pool,
  restored?: AuthRestoredGeneration,
  emailChangeDelivery?: Pick<EmailChangeDelivery, 'erase'>,
): Promise<void> {
  if (!restored) {
    return requireAuthRestoreRelease(database);
  }
  const result = await reconcileRestoredAuthPage(database, restored, emailChangeDelivery);
  fail(result.pending);
}
