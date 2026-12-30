import type {
  AuthErasureBarrier,
  AuthErasureProofPorts,
  AuthErasureLivePorts,
  AuthErasureLiveReceiver,
  AuthErasureObligation,
  AuthErasureObligationPorts,
  KindConsentInvalidationReceiver,
} from '@rezics/auth-contract';
import type { Pool, PoolClient } from 'pg';
import { lockNativeErasureFrontier } from './erasure-phases.ts';

export type AuthRestorePendingCode =
  | 'database-owner-unavailable'
  | 'restore-lineage-unavailable'
  | 'restore-lineage-mismatch'
  | 'original-progress-unavailable'
  | 'original-progress-mismatch'
  | 'source-authority-unavailable'
  | 'source-consumer-pending'
  | 'source-live-handoff-pending'
  | 'native-replay-pending'
  | 'receiving-closure-pending'
  | 'external-owner-pending';

export type Pending = { pending: AuthRestorePendingCode };

export class AuthRestoreAdmissionError extends Error {
  override readonly name = 'AuthRestoreAdmissionError';
  constructor(readonly code: AuthRestorePendingCode) {
    super(`Auth restored generation admission closed: ${code}`);
  }
}

/** Database-owner evidence, not an assertion of physical deletion. Each identity
 * names existing inventory/recovery records. There are no generated defaults.
 * The owner must verify these against the actual connected restored database,
 * its isolated inventory entry and the independently recovered committed tail.
 */
export interface AuthRestoreInventory {
  generation: string;
  databaseIdentity: string;
  inventoryEntry: string;
  inventoryVersion: string;
  sourceCluster: string;
  sourceTimeline: string;
  sourceLineage: string;
  capturePoint: string;
  committedNativeTail: string;
  /** Pins the independently signed inventory, including the other databases. */
  planDigest?: string;
}

/** Auth's recovered native row, not a Source feed declaration. The route/T are
 * the original binding recovered by the database owner. Only the independent
 * Access owner can establish their CURRENT authority or sealed feed boundary.
 */
export interface AuthRestoreNativeProgress {
  source: AuthErasureBarrier & { route: number };
  originalNativeId: string;
  checkpoint: string;
  floor: number;
  acceptedAt: string;
  applicable: boolean;
  userDeletion:
    | { state: 'never-established' }
    | { state: 'established'; deletedAt: string; consentDueAt: string; consentCompletedAt: string | null };
  consumer:
    | { state: 'pending' }
    | {
        state: 'accepted';
        workflowId: string;
        continuationId: string;
        receiptId: string;
        acceptedAt: string;
        dischargedAt: string | null;
        publishedAt: string | null;
      };
}

/** Trusted database/deployment composition. The isolated operator uses
 * createPostgresAuthRestoreDatabaseOwner with genuine PostgreSQL inventory,
 * including the committed tail beyond the old snapshot; a caller flag, an old
 * row's absence or a current timestamp cannot implement either method.
 * Neither method runs inside an Auth transaction or receives a kernel pool.
 */
export interface AuthRestoreDatabaseOwner {
  verifyRestoredDatabase(input: {
    database: Pool;
    generation: string;
    deadline?: number | undefined;
  }): Promise<AuthRestoreInventory | { pending: 'restore-lineage-unavailable' | 'restore-lineage-mismatch' }>;
  recoverCommittedNativeProgress(input: {
    inventory: AuthRestoreInventory;
    accountId: string;
    deadline?: number | undefined;
  }): Promise<AuthRestoreNativeProgress | { pending: 'original-progress-unavailable' }>;
}

export interface AuthRestoredGeneration {
  /** Fixed native control operations; neither inventory nor live enrollment installs custody. */
  receiving?: Partial<import('@rezics/auth-contract').AuthReceivingClosurePorts>;
  proofs?: Required<AuthErasureProofPorts>;
  kind: 'RESTORED';
  generation: string;
  databaseOwner?: AuthRestoreDatabaseOwner;
  /** Fixed native Access capability, supplied by trusted service/host composition.
   * No kernel pool or runtime request field crosses this boundary. */
  obligations?: AuthErasureObligationPorts;
  /** Trusted composition binds the original native Source factory to this exact
   * verified receiver. This is not a request or a readiness callback. */
  live?: (receiver: AuthErasureLiveReceiver) => AuthErasureLivePorts;
  /** Native same-home Kind invalidation receiver required before restored Auth
   * admissions can reopen when the restored image contains enrolled consumers. */
  kindConsentReceiver?: KindConsentInvalidationReceiver;
}

export function fail(code: AuthRestorePendingCode): never {
  throw new AuthRestoreAdmissionError(code);
}
export const key = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && Buffer.byteLength(value) <= 1024;
const timestamp = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && Buffer.byteLength(value) <= 64 && Number.isFinite(Date.parse(value));
const instant = (value: Date | string | null) => (value === null ? null : new Date(value).getTime());

/** A timeout can refuse work, never certify authority. Late owner replies are
 * ignored; no Auth checkout is held while these trusted reads are outstanding. */
async function boundedRead<T>(
  deadline: number | undefined,
  read: () => Promise<T>,
  pending: AuthRestorePendingCode,
): Promise<T> {
  if (deadline === undefined) return read();
  if (Date.now() >= deadline) fail(pending);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      read(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new AuthRestoreAdmissionError(pending)), Math.max(1, deadline - Date.now()));
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function inventoryFor(
  database: Pool,
  restored: AuthRestoredGeneration,
  deadline?: number,
): Promise<AuthRestoreInventory> {
  if (restored.kind !== 'RESTORED' || !key(restored.generation)) fail('restore-lineage-mismatch');
  // NULL inventory records only the declaration, never verified backup evidence.
  // Failed native recovery must also keep later construction closed by omission.
  await restoreDatabaseWithin(database, deadline ?? Date.now() + 5000).query(
    'INSERT INTO auth_restore_generation(generation) VALUES ($1) ON CONFLICT DO NOTHING',
    [restored.generation],
  );
  if (!restored.databaseOwner) fail('database-owner-unavailable');
  let result: Awaited<ReturnType<AuthRestoreDatabaseOwner['verifyRestoredDatabase']>>;
  try {
    result = await boundedRead(
      deadline,
      () => restored.databaseOwner!.verifyRestoredDatabase({ database, generation: restored.generation, deadline }),
      'restore-lineage-unavailable',
    );
  } catch {
    return fail('restore-lineage-unavailable');
  }
  if (!result || typeof result !== 'object') fail('restore-lineage-unavailable');
  if ('pending' in result) fail(result.pending);
  if (
    result.generation !== restored.generation ||
    ![
      result.generation,
      result.databaseIdentity,
      result.inventoryEntry,
      result.inventoryVersion,
      result.sourceCluster,
      result.sourceTimeline,
      result.sourceLineage,
      result.capturePoint,
      result.committedNativeTail,
    ].every(key)
  )
    fail('restore-lineage-mismatch');
  // Keep only the nonsecret contract fields, not an owner's extra record fields.
  return {
    generation: result.generation,
    databaseIdentity: result.databaseIdentity,
    inventoryEntry: result.inventoryEntry,
    inventoryVersion: result.inventoryVersion,
    sourceCluster: result.sourceCluster,
    sourceTimeline: result.sourceTimeline,
    sourceLineage: result.sourceLineage,
    capturePoint: result.capturePoint,
    committedNativeTail: result.committedNativeTail,
    ...(result.planDigest ? { planDigest: result.planDigest } : {}),
  };
}

export async function bindInventory(database: Pool, inventory: AuthRestoreInventory) {
  // A single exact identity; this is NOT a backup catalogue or physical proof.
  const result = await database.query(
    `INSERT INTO auth_restore_generation(generation,inventory) VALUES ($1,$2::jsonb)
     ON CONFLICT(generation) DO UPDATE SET inventory=EXCLUDED.inventory
     WHERE auth_restore_generation.inventory IS NULL OR auth_restore_generation.inventory=EXCLUDED.inventory RETURNING generation`,
    [inventory.generation, JSON.stringify(inventory)],
  );
  if (!result.rowCount) fail('restore-lineage-mismatch');
  const live = await database.query(
    `INSERT INTO auth_restore_live_generation(generation,inventory,source_cut_id)
     SELECT generation,inventory,source_cut_id FROM auth_restore_generation WHERE generation=$1
     ON CONFLICT(generation) DO UPDATE SET generation=EXCLUDED.generation
     WHERE auth_restore_live_generation.inventory=EXCLUDED.inventory
     AND auth_restore_live_generation.source_cut_id=EXCLUDED.source_cut_id RETURNING generation`,
    [inventory.generation],
  );
  if (!live.rowCount) fail('restore-lineage-mismatch');
}

export async function importProgress(
  database: Pool,
  restored: AuthRestoredGeneration,
  inventory: AuthRestoreInventory,
  accountId: string,
  obligation?: AuthErasureObligation,
  deadline?: number,
): Promise<string> {
  let progress: Awaited<ReturnType<AuthRestoreDatabaseOwner['recoverCommittedNativeProgress']>>;
  try {
    progress = await boundedRead(
      deadline,
      () => restored.databaseOwner!.recoverCommittedNativeProgress({ inventory, accountId, deadline }),
      'original-progress-unavailable',
    );
  } catch {
    return fail('original-progress-unavailable');
  }
  if (!progress || typeof progress !== 'object') fail('original-progress-unavailable');
  if ('pending' in progress) fail(progress.pending);
  progress = normalizeProgress(progress, accountId);
  if (restored.proofs && (progress.consumer.state !== 'accepted' || !progress.consumer.dischargedAt))
    fail('source-consumer-pending');
  if (deadline !== undefined && Date.now() >= deadline) fail('source-consumer-pending');
  if (
    obligation &&
    (progress.source.route !== obligation.route ||
      progress.source.version !== obligation.version ||
      progress.source.at !== obligation.at ||
      String(progress.floor) !== obligation.minimumAuthnEpoch ||
      (progress.consumer.state === 'accepted' && progress.consumer.receiptId !== obligation.receiptId))
  )
    fail('original-progress-mismatch');
  const receiving = restored.receiving;
  if (!receiving?.invalidateAuthReceivingClosure || !receiving.registerAuthReceivingClosure)
    fail('receiving-closure-pending');
  const receivingDeadline = deadline ?? Date.now() + 5000;
  if (
    !(await receiving.invalidateAuthReceivingClosure({
      partition: Math.floor(progress.source.route / 16),
      restoreGeneration: restored.generation,
      deadline: receivingDeadline,
    }))
  )
    fail('receiving-closure-pending');
  const registration = await receiving.registerAuthReceivingClosure({
    barrier: {
      accountId: progress.source.accountId,
      version: progress.source.version,
      at: progress.source.at,
    },
    deadline: receivingDeadline,
  });
  if (
    registration.state !== 'bound' ||
    registration.binding.partition !== Math.floor(progress.source.route / 16) ||
    registration.binding.receivingIncarnation !== restored.generation ||
    registration.binding.restoreGeneration !== restored.generation ||
    registration.binding.databaseIdentity !== inventory.databaseIdentity
  )
    fail('receiving-closure-pending');
  await bindInventory(database, inventory);
  // ALL owner reads have completed before this checkout. There is no foreign
  // call, wait or SDK recovery while holding a native producer lock.
  const connection = await database.connect();
  try {
    await connection.query('BEGIN');
    if (deadline !== undefined) {
      if (Date.now() >= deadline) fail('source-consumer-pending');
      await connection.query("SELECT set_config('statement_timeout',$1,true),set_config('lock_timeout',$1,true)", [
        String(Math.max(1, deadline - Date.now())),
      ]);
    }
    await lockNativeErasureFrontier(connection);
    await connection.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`auth-erasure:${accountId}`]);
    const source = progress.source;
    const deletion = progress.userDeletion.state === 'established' ? progress.userDeletion : null;
    const consumer = progress.consumer.state === 'accepted' ? progress.consumer : null;
    const previous = (
      await connection.query(
        `SELECT *,accepted_at=$2::timestamptz AS accepted_matches,
       (user_deleted_at IS NULL OR user_deleted_at=$3::timestamptz) AS deletion_matches,
       (consent_due_at IS NULL OR consent_due_at=$4::timestamptz) AS due_matches,
       (consent_completed_at IS NULL OR consent_completed_at=$5::timestamptz) AS consent_matches,
       (source_accepted_at IS NULL OR source_accepted_at=$6::timestamptz) AS source_accepted_matches,
       (source_discharged_at IS NULL OR source_discharged_at=$7::timestamptz) AS discharged_matches,
       (source_published_at IS NULL OR source_published_at=$8::timestamptz) AS published_matches
       FROM auth_erasure WHERE account_id=$1 FOR UPDATE`,
        [
          accountId,
          progress.acceptedAt,
          deletion?.deletedAt ?? null,
          deletion?.consentDueAt ?? null,
          deletion?.consentCompletedAt ?? null,
          consumer?.acceptedAt ?? null,
          consumer?.dischargedAt ?? null,
          consumer?.publishedAt ?? null,
        ],
      )
    ).rows[0];
    if (previous) {
      const imported = await connection.query<{ matches: boolean }>(
        `SELECT original_progress=$3::jsonb AS matches FROM auth_restore_replay
         WHERE generation=$1 AND obligation_id=$2 FOR UPDATE`,
        [restored.generation, previous.id, JSON.stringify(progress)],
      );
      if (imported.rows[0]) {
        if (!imported.rows[0].matches) fail('original-progress-mismatch');
        if (obligation) {
          const bound = await connection.query(
            `UPDATE auth_restore_replay SET source_obligation=$3::jsonb
             WHERE generation=$1 AND obligation_id=$2
             AND (source_obligation IS NULL OR source_obligation=$3::jsonb) RETURNING obligation_id`,
            [restored.generation, previous.id, JSON.stringify(obligation)],
          );
          if (!bound.rowCount) fail('original-progress-mismatch');
        }
        // Local native work may since have established its first cutoff or
        // published its genuine consumer proof. Never overwrite that progress
        // with the immutable evidence captured at the start of this generation.
        await connection.query(
          `INSERT INTO auth_restore_live_work(generation,obligation_id) VALUES($1,$2) ON CONFLICT DO NOTHING`,
          [restored.generation, previous.id],
        );
        await connection.query('COMMIT');
        return previous.id;
      }
    }
    if (
      previous &&
      (previous.barrier !== progress.floor ||
        (previous.applicable && !progress.applicable) ||
        (previous.kernel_at !== null &&
          (previous.kernel_at !== source.at || previous.kernel_version !== source.version)) ||
        (previous.source_route !== null && previous.source_route !== source.route) ||
        (previous.original_native_id !== null && previous.original_native_id !== progress.originalNativeId) ||
        !previous.accepted_matches ||
        (previous.user_deleted_at !== null && !previous.deletion_matches) ||
        (previous.consent_due_at !== null && !previous.due_matches) ||
        (previous.consent_completed_at !== null && !previous.consent_matches) ||
        (previous.source_accepted_at !== null &&
          (!consumer ||
            previous.source_workflow_id !== consumer.workflowId ||
            previous.source_continuation_id !== consumer.continuationId ||
            previous.source_receipt_id !== consumer.receiptId ||
            !previous.source_accepted_matches)) ||
        (previous.source_discharged_at !== null && !previous.discharged_matches) ||
        (previous.source_published_at !== null && !previous.published_matches))
    )
      fail('original-progress-mismatch');
    const row = (
      await connection.query<{ id: string }>(
        `INSERT INTO auth_erasure(account_id,barrier,version,applicable,kernel_version,kernel_at,
          source_route,original_native_id,accepted_at,user_deleted_at,consent_due_at,consent_completed_at,
          source_workflow_id,source_continuation_id,source_receipt_id,source_accepted_at,source_discharged_at,source_published_at)
         VALUES ($1,$2,1,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
         ON CONFLICT(account_id) DO UPDATE SET applicable=auth_erasure.applicable OR EXCLUDED.applicable,
          kernel_version=EXCLUDED.kernel_version,kernel_at=EXCLUDED.kernel_at,source_route=EXCLUDED.source_route,
          original_native_id=EXCLUDED.original_native_id,
          user_deleted_at=COALESCE(auth_erasure.user_deleted_at,EXCLUDED.user_deleted_at),
          consent_due_at=COALESCE(auth_erasure.consent_due_at,EXCLUDED.consent_due_at),
          consent_completed_at=COALESCE(auth_erasure.consent_completed_at,EXCLUDED.consent_completed_at),
          source_workflow_id=EXCLUDED.source_workflow_id,source_continuation_id=EXCLUDED.source_continuation_id,
          source_receipt_id=EXCLUDED.source_receipt_id,source_accepted_at=EXCLUDED.source_accepted_at,
          source_discharged_at=EXCLUDED.source_discharged_at,source_published_at=EXCLUDED.source_published_at
         RETURNING id`,
        [
          accountId,
          progress.floor,
          progress.applicable,
          source.version,
          source.at,
          source.route,
          progress.originalNativeId,
          progress.acceptedAt,
          deletion?.deletedAt ?? null,
          deletion?.consentDueAt ?? null,
          deletion?.consentCompletedAt ?? null,
          consumer?.workflowId ?? null,
          consumer?.continuationId ?? null,
          consumer?.receiptId ?? null,
          consumer?.acceptedAt ?? null,
          consumer?.dischargedAt ?? null,
          consumer?.publishedAt ?? null,
        ],
      )
    ).rows[0]!;
    // The original Auth evidence is immutable within this restore generation.
    // New generations get a fresh native cursor even when the old one completed.
    const replay = await connection.query(
      `INSERT INTO auth_restore_replay(generation,obligation_id,original_progress,source_obligation)
       VALUES ($1,$2,$3::jsonb,$4::jsonb) ON CONFLICT(generation,obligation_id)
       DO UPDATE SET generation=EXCLUDED.generation
       WHERE auth_restore_replay.original_progress=EXCLUDED.original_progress RETURNING obligation_id`,
      [restored.generation, row.id, JSON.stringify(progress), obligation ? JSON.stringify(obligation) : null],
    );
    if (!replay.rowCount) fail('original-progress-mismatch');
    await connection.query(
      `INSERT INTO auth_restore_live_work(generation,obligation_id) VALUES($1,$2) ON CONFLICT DO NOTHING`,
      [restored.generation, row.id],
    );
    await connection.query('COMMIT');
    return row.id;
  } catch (error) {
    await connection.query('ROLLBACK');
    throw error;
  } finally {
    await connection.release();
  }
}

function normalizeProgress(progress: AuthRestoreNativeProgress, accountId: string): AuthRestoreNativeProgress {
  const source = progress.source;
  if (
    !source ||
    source.accountId !== accountId ||
    !Number.isInteger(source.route) ||
    source.route < 0 ||
    source.route > 65535 ||
    !Number.isSafeInteger(source.version) ||
    source.version < 1 ||
    source.version > 2147483647 ||
    !key(source.at) ||
    Buffer.byteLength(source.at) > 64 ||
    !timestamp(source.at) ||
    !key(progress.originalNativeId) ||
    !key(progress.checkpoint) ||
    !Number.isSafeInteger(progress.floor) ||
    progress.floor < 0 ||
    progress.floor > 2147483647 ||
    !timestamp(progress.acceptedAt) ||
    typeof progress.applicable !== 'boolean'
  )
    fail('original-progress-mismatch');
  const deletion = progress.userDeletion;
  if (!deletion || !['established', 'never-established'].includes(deletion.state))
    fail('original-progress-unavailable');
  if (
    deletion.state === 'established' &&
    (!timestamp(deletion.deletedAt) ||
      !timestamp(deletion.consentDueAt) ||
      instant(deletion.consentDueAt)! - instant(deletion.deletedAt)! < 309_000 ||
      instant(deletion.consentDueAt)! - instant(deletion.deletedAt)! > 310_000 ||
      (deletion.consentCompletedAt !== null &&
        (!timestamp(deletion.consentCompletedAt) ||
          instant(deletion.consentCompletedAt)! < instant(deletion.consentDueAt)!)))
  )
    fail('original-progress-mismatch');
  const consumer = progress.consumer;
  if (!consumer || !['pending', 'accepted'].includes(consumer.state)) fail('original-progress-unavailable');
  if (
    consumer.state === 'accepted' &&
    (![consumer.workflowId, consumer.continuationId, consumer.receiptId].every(key) ||
      !timestamp(consumer.acceptedAt) ||
      (consumer.dischargedAt !== null && !timestamp(consumer.dischargedAt)) ||
      (consumer.publishedAt !== null && (!consumer.dischargedAt || !timestamp(consumer.publishedAt))))
  )
    fail('original-progress-mismatch');
  const selected: AuthRestoreNativeProgress = {
    source: { accountId: source.accountId, route: source.route, version: source.version, at: source.at },
    originalNativeId: progress.originalNativeId,
    checkpoint: progress.checkpoint,
    floor: progress.floor,
    acceptedAt: progress.acceptedAt,
    applicable: progress.applicable,
    userDeletion:
      deletion.state === 'established'
        ? {
            state: 'established',
            deletedAt: deletion.deletedAt,
            consentDueAt: deletion.consentDueAt,
            consentCompletedAt: deletion.consentCompletedAt,
          }
        : { state: 'never-established' },
    consumer:
      consumer.state === 'accepted'
        ? {
            state: 'accepted',
            workflowId: consumer.workflowId,
            continuationId: consumer.continuationId,
            receiptId: consumer.receiptId,
            acceptedAt: consumer.acceptedAt,
            dischargedAt: consumer.dischargedAt,
            publishedAt: consumer.publishedAt,
          }
        : { state: 'pending' },
  };
  if (Buffer.byteLength(JSON.stringify(selected)) > 16384) fail('original-progress-mismatch');
  return selected;
}

/** Canonical native integer domains, checked as strings before conversion. */
export const ordinal = (value: unknown): value is string =>
  typeof value === 'string' && /^(0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= 9223372036854775807n;
const floor = (value: unknown): value is string =>
  typeof value === 'string' && /^(0|[1-9][0-9]{0,9})$/.test(value) && BigInt(value) <= 2147483647n;

export function exactObligation(value: AuthErasureObligation): AuthErasureObligation {
  if (
    !value ||
    !Number.isInteger(value.route) ||
    value.route < 0 ||
    value.route > 65535 ||
    !key(value.accountId) ||
    !Number.isInteger(value.version) ||
    value.version < 1 ||
    value.version > 2147483647 ||
    !timestamp(value.at) ||
    !floor(value.minimumAuthnEpoch) ||
    !key(value.receiptId) ||
    !ordinal(value.ordinal) ||
    value.ordinal === '0' ||
    Buffer.byteLength(JSON.stringify(value)) > 1024
  )
    fail('original-progress-mismatch');
  return {
    route: value.route,
    accountId: value.accountId,
    version: value.version,
    at: value.at,
    minimumAuthnEpoch: value.minimumAuthnEpoch,
    receiptId: value.receiptId,
    ordinal: value.ordinal,
  };
}

export async function sourceCall<T>(deadline: number, call: () => Promise<T>): Promise<T> {
  if (Date.now() >= deadline) fail('source-consumer-pending');
  try {
    const result = await boundedRead(deadline, call, 'source-consumer-pending');
    if (Date.now() >= deadline) fail('source-consumer-pending');
    return result;
  } catch (error) {
    if (error instanceof AuthRestoreAdmissionError) throw error;
    return fail('source-authority-unavailable');
  }
}
export async function sourcePoint(ports: AuthErasureObligationPorts, accountId: string, deadline: number) {
  const point = await sourceCall(deadline, () => ports.readAuthErasureObligation({ accountId, deadline }));
  if (!point || point.state !== 'ready') fail('source-consumer-pending');
  const obligation = exactObligation(point.obligation);
  if (obligation.accountId !== accountId) fail('original-progress-mismatch');
  return obligation;
}

const boundedPools = new WeakMap<Pool, number>();

/** Apply the same absolute deadline to the EXISTING native engines without
 * mutating a shared pool or introducing another erasure implementation. Every
 * standalone query commits/releases before the caller can cross an owner port. */
export function restoreDatabaseWithin(database: Pool, deadline: number): Pool {
  // Receiving and live work can re-enter through the same bounded adapter.
  // Keep the more restrictive deadline and avoid nesting transaction setup.
  if ((boundedPools.get(database) ?? Infinity) <= deadline && boundedPools.has(database)) return database;
  const remaining = () => {
    if (Date.now() >= deadline) fail('native-replay-pending');
    return String(Math.max(1, deadline - Date.now()));
  };
  const connect = async (): Promise<PoolClient> => {
    const wait = Number(remaining());
    let timer: ReturnType<typeof setTimeout> | undefined;
    let expired = false;
    const acquiring = database.connect().then(async (client) => {
      if (expired) {
        await client.release();
        fail('native-replay-pending');
      }
      return client;
    });
    let client: PoolClient;
    try {
      client = await Promise.race([
        acquiring,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            expired = true;
            reject(new AuthRestoreAdmissionError('native-replay-pending'));
          }, wait);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
    let transaction = false;
    return new Proxy(client, {
      get(target, property) {
        if (property === 'query')
          return async (...args: unknown[]) => {
            const sql = String(args[0]);
            if (/^ROLLBACK\b/i.test(sql)) {
              transaction = false;
              return Reflect.apply(target.query, target, args);
            }
            const ms = remaining();
            if (transaction)
              await target.query("SELECT set_config('statement_timeout',$1,true),set_config('lock_timeout',$1,true)", [
                ms,
              ]);
            const result = await Reflect.apply(target.query, target, args);
            if (/^BEGIN\b/i.test(sql)) {
              transaction = true;
              await target.query("SELECT set_config('statement_timeout',$1,true),set_config('lock_timeout',$1,true)", [
                remaining(),
              ]);
            }
            if (/^COMMIT\b/i.test(sql)) transaction = false;
            return result;
          };
        const value = Reflect.get(target, property);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };
  const bounded = new Proxy(database, {
    get(target, property) {
      if (property === 'connect') return connect;
      if (property === 'query')
        return async (...args: unknown[]) => {
          const client = await connect();
          try {
            await client.query('BEGIN');
            const result = await Reflect.apply(client.query, client, args);
            await client.query('COMMIT');
            return result;
          } catch (error) {
            await client.query('ROLLBACK');
            throw error;
          } finally {
            // A producer lease resets its markers asynchronously before the owner can verify its pool.
            await client.release();
          }
        };
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  boundedPools.set(bounded, deadline);
  return bounded;
}
