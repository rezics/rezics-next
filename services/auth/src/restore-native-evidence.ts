import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { nativePhases, requireNativeCursor } from './erasure-phases.ts';
import { restoreDatabaseWithin, type AuthRestoreNativeProgress } from './restore-progress.ts';

type TailIdentity = {
  database: string;
  systemIdentifier: string;
  timeline: number;
  incarnation: string;
};

type NativeRow = Parameters<typeof requireNativeCursor>[0] & {
  id: string;
  revision: string;
  native_role_version: number;
  original_native_id: string;
  kernel_version: number;
  kernel_at: string;
  barrier: number;
  applicable: boolean;
  accepted_at: string;
  user_deleted_at: string | null;
  consent_due_at: string | null;
  consent_completed_at: string | null;
  source_workflow_id: string | null;
  source_continuation_id: string | null;
  source_receipt_id: string | null;
  source_accepted_at: string | null;
  source_discharged_at: string | null;
  source_published_at: string | null;
};

const unavailable = Object.freeze({ pending: 'original-progress-unavailable' } as const);
const firstRequest = nativePhases.findIndex((phase) => phase.kind === 'request');
const routable = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-([0-9a-f]{4})[0-9a-f]{8}$/;
const sameTail = `AND pg_catalog.current_database()::text=$3
  AND (pg_catalog.pg_control_system()).system_identifier::text=$4
  AND (pg_catalog.pg_control_checkpoint()).timeline_id=$5
  AND (SELECT incarnation::text FROM restore_operations.incarnation WHERE singleton)=$6`;

// Keep the original page identifiable without duplicating its private client
// and child locators in another database. Restored bytes use a separate cursor.
function checkpoint(row: NativeRow): string {
  requireNativeCursor(row);
  const keys = createHash('sha256')
    .update(JSON.stringify([row.client_id, row.after_key]))
    .digest('hex');
  return [
    'auth_erasure',
    row.id,
    row.revision,
    row.native_phase_version,
    row.native_role_version,
    row.phase,
    row.client_phase,
    keys,
  ].join(':');
}

/** Only the independently recovered Auth tail can supply these facts. The
 * operator verifies its WAL boundary before this read. The same lease checks
 * the selected image again, and Access separately verifies the source tuple. */
export async function readCommittedNativeProgress(
  database: Pool,
  accountId: string,
  deadline: number,
  identity?: TailIdentity,
): Promise<AuthRestoreNativeProgress | typeof unavailable> {
  // Initial native rows predate source_route. Account UUID bytes 10–11
  // encode the route even when the first accepted consumer is still pending.
  const encoded = routable.exec(accountId)?.[1];
  if (!encoded || !Number.isSafeInteger(deadline) || Date.now() >= deadline) return unavailable;
  const route = Number.parseInt(encoded, 16);
  const connection = await restoreDatabaseWithin(database, deadline)
    .connect()
    .catch(() => null);
  if (!connection) return unavailable;
  let committed = false;
  try {
    await connection.query('BEGIN READ ONLY');
    // PostgreSQL timestamps carry microseconds. Passing these through a pg
    // Date would silently change the immutable instants on re-import.
    const result = await connection.query<NativeRow>(
      `SELECT id::text,revision::text,native_role_version,native_phase_version,phase,client_phase,client_id,after_key,
        COALESCE(original_native_id,id::text) AS original_native_id,kernel_version,kernel_at,barrier,applicable,
        source_workflow_id,source_continuation_id,source_receipt_id,
        to_char(accepted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS accepted_at,
        to_char(user_deleted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS user_deleted_at,
        to_char(consent_due_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS consent_due_at,
        to_char(consent_completed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS consent_completed_at,
        to_char(source_accepted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS source_accepted_at,
        to_char(source_discharged_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS source_discharged_at,
        to_char(source_published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS source_published_at
       FROM public.auth_erasure WHERE account_id=$1 AND (source_route IS NULL OR source_route=$2)
        AND kernel_version>0 AND kernel_at IS NOT NULL AND isfinite(accepted_at)
        AND (user_deleted_at IS NOT NULL OR (inventory_coverage='unknown'
          AND consent_due_at IS NULL AND consent_completed_at IS NULL
          AND inventory_completed_at IS NULL AND native_completed_at IS NULL
          AND copies_completed_at IS NULL AND copies_published_at IS NULL))
        AND (user_deleted_at IS NULL OR (isfinite(user_deleted_at) AND consent_due_at
          BETWEEN user_deleted_at+interval '309 seconds' AND user_deleted_at+interval '310 seconds'))
        AND (consent_completed_at IS NULL OR (isfinite(consent_completed_at) AND consent_completed_at>=consent_due_at))
        AND isfinite(source_accepted_at) IS NOT FALSE AND isfinite(source_discharged_at) IS NOT FALSE
        AND isfinite(source_published_at) IS NOT FALSE
        ${identity === undefined ? '' : sameTail}`,
      identity === undefined
        ? [accountId, route]
        : [accountId, route, identity.database, identity.systemIdentifier, identity.timeline, identity.incarnation],
    );
    await connection.query('COMMIT');
    committed = true;
    const row = result.rows[0];
    if (Date.now() >= deadline || !row || result.rowCount !== 1 || !Number.isFinite(Date.parse(row.kernel_at)))
      return unavailable;

    let userDeletion: AuthRestoreNativeProgress['userDeletion'];
    if (row.user_deleted_at === null) {
      // The native engine establishes its first cutoff before advancing
      // past the first request phase. A later cursor contradicts absence.
      if (row.phase > firstRequest) return unavailable;
      userDeletion = { state: 'never-established' };
    } else {
      if (!row.consent_due_at) return unavailable;
      userDeletion = {
        state: 'established',
        deletedAt: row.user_deleted_at,
        consentDueAt: row.consent_due_at,
        consentCompletedAt: row.consent_completed_at,
      };
    }
    let consumer: AuthRestoreNativeProgress['consumer'];
    if (row.source_accepted_at === null) {
      if (row.source_workflow_id !== null) return unavailable;
      consumer = { state: 'pending' };
    } else {
      if (!row.source_workflow_id || !row.source_continuation_id || !row.source_receipt_id) return unavailable;
      consumer = {
        state: 'accepted',
        workflowId: row.source_workflow_id,
        continuationId: row.source_continuation_id,
        receiptId: row.source_receipt_id,
        acceptedAt: row.source_accepted_at,
        dischargedAt: row.source_discharged_at,
        publishedAt: row.source_published_at,
      };
    }
    return {
      source: { accountId, route, version: row.kernel_version, at: row.kernel_at },
      originalNativeId: row.original_native_id,
      checkpoint: checkpoint(row),
      floor: row.barrier,
      acceptedAt: row.accepted_at,
      applicable: row.applicable,
      userDeletion,
      consumer,
    };
  } catch {
    return unavailable;
  } finally {
    // Discard an interrupted read with its transaction still open.
    await connection.release(!committed);
  }
}
