import type { AuthErasureObligation, AuthReceivingBinding } from '@rezics/auth-contract';
import type { Pool } from 'pg';
import { NATIVE_PHASE_END, NATIVE_PHASE_VERSION } from './erasure-phases.ts';
import { exactObligation, key, ordinal, restoreDatabaseWithin } from './restore-progress.ts';

type LiveSource = { continuationId: string; nativeObligationId: string };
const account = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-([0-9a-f]{4})[0-9a-f]{8}$/;

// Row filtering could hide a newer revision or a replay. Reject writable
// inspector credentials even when they connected in read-only mode.
const inspector = `pg_catalog.current_setting('transaction_read_only')='on'
  AND session_user=current_user
  AND NOT pg_catalog.has_schema_privilege('public','CREATE')
  AND NOT pg_catalog.pg_has_role(session_user,
    (SELECT datdba FROM pg_catalog.pg_database WHERE datname=pg_catalog.current_database()),'MEMBER')
  AND (SELECT count(*) FROM pg_catalog.pg_class c
    WHERE c.oid IN ('public.auth_erasure'::regclass,'public.auth_receiving_work'::regclass,
                    'public.auth_restore_replay'::regclass,'public.auth_copy_coverage'::regclass,
                    'public.auth_restore_generation'::regclass,'public.auth_restore_live_generation'::regclass,
                    'public.auth_restore_live_work'::regclass)
      AND c.relkind='r' AND c.relpersistence='p' AND NOT c.relrowsecurity
      AND NOT pg_catalog.pg_has_role(session_user,c.relowner,'MEMBER')
      AND NOT pg_catalog.has_table_privilege(c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
      AND NOT pg_catalog.has_any_column_privilege(c.oid,'INSERT,UPDATE,REFERENCES'))=7`;

export async function canInspectLiveAuthSource(database: Pool) {
  return (await database.query(`SELECT 1 WHERE ${inspector}`)).rowCount === 1;
}

/** Read one ordinary Auth source after the operator verifies the installation
 * and Platform obligation. Only Access owns the feed ordinal. Consent, SDK
 * retirement and the receiving receipt still belong to the native publisher. */
export async function readLiveAuthSource(
  database: Pool,
  input: { obligation: AuthErasureObligation; binding: AuthReceivingBinding; deadline: number },
): Promise<LiveSource | null> {
  const { binding, deadline } = input;
  if (!Number.isSafeInteger(deadline) || Date.now() >= deadline) return null;
  try {
    const source = exactObligation(input.obligation);
    const route = account.exec(source.accountId)?.[1];
    const serialized = JSON.stringify(binding);
    if (
      !route ||
      Number.parseInt(route, 16) !== source.route ||
      source.minimumAuthnEpoch === '0' ||
      Math.floor(source.route / 16) !== binding.partition ||
      !ordinal(binding.controlRevision) ||
      binding.controlRevision === '0' ||
      !Number.isSafeInteger(binding.sourceEpoch) ||
      binding.sourceEpoch < 0 ||
      ![
        binding.sourceGeneration,
        binding.sourceOwner,
        binding.databaseIdentity,
        binding.receivingIncarnation,
        binding.restoreGeneration,
        binding.ownerInstallation,
        binding.writerFence,
      ].every(key) ||
      Buffer.byteLength(serialized) > 1024
    )
      return null;

    // Pick the newest revision before matching any of its fields. The native
    // guard records the completing transaction once. Later retries can update
    // the row without changing that xid, so xmin cannot identify completion.
    const result = await restoreDatabaseWithin(database, deadline).query<LiveSource>(
      `SELECT e.source_continuation_id::text AS "continuationId",e.id::text AS "nativeObligationId"
       FROM ONLY public.auth_erasure e
       JOIN LATERAL (
         SELECT control_revision,binding,restore_generation,native_xid
         FROM ONLY public.auth_receiving_work WHERE obligation_id=e.id ORDER BY control_revision DESC LIMIT 1
       ) w ON true
       WHERE e.account_id=$1 AND e.id>0 AND e.version=1 AND e.kernel_version=$2 AND e.kernel_at=$3
         AND e.barrier::text=$4 AND e.source_receipt_id::text=$5 AND e.source_continuation_id IS NOT NULL
         AND e.source_workflow_id<>'' AND pg_catalog.isfinite(e.source_accepted_at)
         AND e.source_discharged_at>=e.source_accepted_at AND e.source_published_at>=e.source_discharged_at
         AND pg_catalog.isfinite(e.source_published_at)
         AND e.source_route IS NULL AND e.original_native_id IS NULL AND w.restore_generation IS NULL
         AND NOT EXISTS(SELECT 1 FROM ONLY public.auth_restore_replay r
                        WHERE r.generation=$6 AND r.obligation_id=e.id)
         AND w.control_revision=$7 AND w.binding=$8::jsonb
         AND w.native_xid IS NOT NULL AND pg_catalog.pg_visible_in_snapshot(w.native_xid,pg_catalog.pg_current_snapshot())
         AND e.native_role_version=1 AND e.native_phase_version=$9 AND e.phase=$10
         AND pg_catalog.isfinite(e.user_deleted_at) AND pg_catalog.isfinite(e.native_completed_at)
         AND EXISTS(SELECT 1 FROM ONLY public.auth_copy_coverage WHERE singleton AND version=1 AND native_covered)
         AND ${inspector}`,
      [
        source.accountId,
        source.version,
        source.at,
        source.minimumAuthnEpoch,
        source.receiptId,
        binding.restoreGeneration,
        binding.controlRevision,
        serialized,
        NATIVE_PHASE_VERSION,
        NATIVE_PHASE_END,
      ],
    );
    return Date.now() < deadline && result.rowCount === 1 ? (result.rows[0] ?? null) : null;
  } catch {
    return null;
  }
}
