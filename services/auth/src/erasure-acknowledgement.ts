import type {
  AuthErasureBarrier,
  AuthReceivingBinding,
  AuthReceivingClosurePublication,
  TrustedAccessPorts,
} from '@rezics/auth-contract';
import type { Pool } from 'pg';
import { copyTransaction } from './erasure-copy.ts';
import { lockNativeErasureFrontier, NATIVE_PHASE_END, NATIVE_PHASE_VERSION } from './erasure-phases.ts';
import { authErasureAcknowledgement } from './kernel-access.ts';
import { AUTH_RECEIVING_CLOSURE_PUBLICATION } from './receiving-closure.ts';
import { recoveryCopyPendingCode } from './recovery-copy-source.ts';
import { restoreDatabaseWithin } from './restore-progress.ts';
import { allowNativeErasurePublication } from './restore-release.ts';

type NativeReceipt = {
  applicable: boolean;
  binding: AuthReceivingBinding;
  closureReceiptId: string;
  continuationId: string;
  receiptId: string;
};

/** Take the same writer fences as the native eraser. Re-read the persisted
 * inventory bit even on a retry after physical deletion or a lost ACK. */
async function readNativeReceipt(database: Pool, id: string, root: AuthErasureBarrier) {
  return copyTransaction(database, async (tx) => {
    await lockNativeErasureFrontier(tx);
    await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`auth-erasure:${root.accountId}`]);
    const row = (
      await tx.query<NativeReceipt>(
        `SELECT e.applicable,w.binding,w.closure_receipt_id AS "closureReceiptId",
           e.source_continuation_id AS "continuationId",e.source_receipt_id AS "receiptId"
         FROM auth_erasure e JOIN LATERAL (
           SELECT * FROM auth_receiving_work WHERE obligation_id=e.id ORDER BY control_revision DESC LIMIT 1
         ) w ON true
         WHERE e.id=$1 AND e.account_id=$2 AND e.kernel_version=$3 AND e.kernel_at=$4
           AND e.original_native_id IS NULL AND e.source_route IS NULL AND e.acknowledged_control_revision IS NULL
           AND e.source_accepted_at IS NOT NULL AND e.source_discharged_at IS NOT NULL
           AND e.source_published_at IS NOT NULL AND e.inventory_completed_at IS NOT NULL
           AND e.inventory_coverage='covered' AND e.user_deleted_at IS NOT NULL
           AND e.recovery_copy_pending='recovery-copy-coverage'
           AND e.phase=$5 AND e.native_phase_version=$6 AND e.native_role_version=1
           AND e.native_completed_at IS NOT NULL AND e.consent_completed_at>=e.consent_due_at
           AND e.consent_due_at<=statement_timestamp() AND e.copies_completed_at IS NOT NULL
           AND e.copies_published_at IS NOT NULL AND w.restore_generation IS NULL
           AND w.native_xid IS NOT NULL AND w.closure_receipt_id IS NOT NULL AND w.closure_xid IS NOT NULL
           AND w.control_revision::text=w.binding->>'controlRevision'
           AND NOT EXISTS (SELECT FROM "user" WHERE id=e.account_id)
           AND NOT EXISTS (SELECT FROM auth_copy_role WHERE account_id=e.account_id)
           AND NOT EXISTS (SELECT FROM auth_consent WHERE account_id=e.account_id)
           AND EXISTS (SELECT FROM auth_copy_coverage WHERE singleton AND version=1 AND covered AND native_covered)
         FOR SHARE OF e`,
        [id, root.accountId, root.version, root.at, NATIVE_PHASE_END, NATIVE_PHASE_VERSION],
      )
    ).rows[0];
    if (!row || !(await allowNativeErasurePublication(tx, id, row.binding))) return null;
    // Current physical custody is independently locked in Access. A known
    // delivery with unresolved provider custody still prevents the local ACK.
    if ((await recoveryCopyPendingCode(tx, root.accountId)) === 'recovery-copy-custody') return null;
    return row;
  });
}

/** Auth holds no checkout across Access I/O. The revision is recorded only
 * after a successful remote commit, including an exact idempotent replay. */
export async function acknowledgePublishedErasure(
  database: Pool,
  ports: TrustedAccessPorts,
  id: string,
  root: AuthErasureBarrier,
  deadline: number,
) {
  const access = authErasureAcknowledgement(ports);
  if (!access) return;
  const local = restoreDatabaseWithin(database, deadline);
  const receipt = await readNativeReceipt(local, id, root);
  if (!receipt || Date.now() >= deadline) return;
  const { applicable, binding, closureReceiptId, continuationId, receiptId } = receipt;
  const publication: AuthReceivingClosurePublication = {
    format: AUTH_RECEIVING_CLOSURE_PUBLICATION,
    source: { ...root, continuationId, receiptId },
    binding,
    nativeObligationId: id,
    closureReceiptId,
  };
  await access.acknowledgeAccountErasure(publication, applicable ? 'erased' : 'none', deadline);
  await local.query(
    `UPDATE auth_erasure e SET acknowledged_control_revision=w.control_revision, acknowledgement_attempted_at=NULL
     FROM auth_receiving_work w
     WHERE e.id=$1 AND e.account_id=$2 AND e.acknowledged_control_revision IS NULL AND e.applicable=$3
       AND e.original_native_id IS NULL AND e.source_route IS NULL AND e.copies_published_at IS NOT NULL
       AND w.obligation_id=e.id AND w.control_revision=$4 AND w.closure_receipt_id=$5
       AND w.control_revision=(SELECT control_revision FROM auth_receiving_work
         WHERE obligation_id=e.id ORDER BY control_revision DESC LIMIT 1)
       AND w.restore_generation IS NULL AND w.binding=$6::jsonb`,
    [id, root.accountId, applicable, binding.controlRevision, closureReceiptId, JSON.stringify(binding)],
  );
}
