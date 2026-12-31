import type { Pool } from 'pg';
import { acknowledgeErasure } from '../access/erasure.ts';
import { noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { withConnection } from '../database/pool.ts';
import { readHistoryOwnerCoverage, verifyHistoryOwnerCoverage } from '../history/application/index.ts';
import { partitionOf } from '../route/route.ts';
import { verifyRatingErasureDone } from '../rating/erasure-evidence.ts';
import copy from './account-erasure-copy.sql';
import lock from './account-erasure-custody-lock.sql';
import read from './account-erasure-custody-read.sql';
import { erasureWorkTurn } from './account-erasure-owner.ts';
import terminalHome from './account-erasure-terminal-home.sql';
import { semanticHistoryRole } from './account-erasure-roles.ts';
import { advanceSubjectErasureSourceProof, verifySubjectErasureSourceProof } from './account-erasure-source.ts';
import { resolveSemanticCustodyItem, semanticErasureProgressEvents } from './account-erasure.ts';

export type SemanticErasureCustody =
  | Readonly<{ state: 'complete' }>
  | Readonly<{
      state: 'pending';
      resumeLocal?: true;
      reason: 'local-cleanup' | 'late-locator' | 'source-progress' | 'producer-contract-unavailable';
    }>;

const waiting = { state: 'pending', reason: 'producer-contract-unavailable' } as const;
const advancing = { state: 'pending', reason: 'source-progress' } as const;
class ChangedCustody extends Error {}

/** One Source transfer, one original artifact slot, or the participant's final receiving transaction.
 * The job id is the only durable input. Native account and receiving evidence stay inside this step. */
export async function advanceSemanticErasureCustody(
  pool: Pool,
  jobId: string,
  workflowId: string | undefined,
): Promise<SemanticErasureCustody> {
  const current = await withConnection(pool, async (client) => {
    await client.query('BEGIN READ ONLY');
    try {
      await client.query('SET LOCAL enable_seqscan=off');
      const value = await read.run(client, { job_id: jobId });
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
  if (!current) throw new TypeError('No committed account erasure obligation');
  if (
    current.version !== 1 ||
    !current.sameObligation ||
    !workflowId ||
    current.workflowId !== workflowId ||
    erasureWorkTurn(jobId, workflowId) === undefined
  )
    return { state: 'pending', reason: 'local-cleanup' };
  if (!current.localPagesComplete) {
    // Only a newly admitted native role can rewind an exhausted local cursor.
    return {
      state: 'pending',
      reason: 'local-cleanup',
      ...(current.localWork && !current.custodyComplete && { resumeLocal: true }),
    };
  }
  if (current.unsettledLocator) return { state: 'pending', reason: 'late-locator' };
  if (current.custodyComplete) return current.outcome ? { state: 'complete' } : waiting;
  const { route, accountId, at, version } = current;
  const barrier = { accountId, accountRoute: route, version, at };
  const context = { deadline: Date.now() + 5_000 };
  if (current.ratingRepairs) {
    const partition = partitionOf(route);
    const page = await runCommand(pool, { maintenance: true, partition, ...context }, async (tx) => {
      // The Rating writer has fenced votes and released both the frame and
      // its repair receipt. Never discard a foreign prepare or a live drain
      // on the strength of the voter-home observation alone.
      if (!(await verifyRatingErasureDone(tx, accountId)).done) return noEffect(false);
      const removed = await tx.query(
        `WITH selected AS MATERIALIZED (
           SELECT o.partition_no,o.obligation_id
           FROM semantic.identity_rating_repair_obligation o
           JOIN semantic.erasure_progress p ON p.account_id=o.voter_id AND p.route/16=o.partition_no
           JOIN semantic.erasure_fence f USING(route,account_id,at)
           JOIN access.erasure a USING(route,account_id,at)
           JOIN core.partition h ON (h.partition_no,h.node::text,h.epoch)=(o.partition_no,o.owner_node,o.owner_epoch)
           WHERE (o.partition_no,o.voter_id)=($1::integer,$2::uuid)
             AND (p.route,p.job_id,p.workflow_id)=($3::integer,$4::uuid,$5::text)
             AND p.partition_no=4096 AND p.state='pending-shared-custody' AND NOT p.custody_complete
             AND p.source_protocol=1 AND p.source_version=a.version
             AND h.write_state='active' AND h.moved_to IS NULL
           ORDER BY o.page_id LIMIT 1 FOR UPDATE OF o,p,f
         )
         DELETE FROM semantic.identity_rating_repair_obligation o USING selected s
         WHERE (o.partition_no,o.obligation_id)=(s.partition_no,s.obligation_id)
           AND o.state='bound' AND o.receipt_transaction_id IS NOT NULL AND o.prepare_homes='[]'::jsonb
           AND NOT (o.later_vote OR o.later_change)
           AND NOT EXISTS(SELECT FROM semantic.identity_rating_repair_handoff h
             WHERE (h.partition_no,h.obligation_id)=(s.partition_no,s.obligation_id))
           AND NOT EXISTS(SELECT FROM semantic.identity_rating_repair_prepare q
             WHERE (q.partition_no,q.obligation_id)=(s.partition_no,s.obligation_id))`,
        [partition, accountId, route, jobId, workflowId],
      );
      if (removed.rowCount !== 1) return noEffect(false);
      await tx.query('UPDATE semantic.erasure_progress SET applied=true WHERE route=$1::integer AND job_id=$2::uuid', [
        route,
        jobId,
      ]);
      return { value: true, events: semanticErasureProgressEvents(jobId) };
    });
    return page.value ? advancing : waiting;
  }
  const source = await advanceSubjectErasureSourceProof({ pool }, barrier, context);
  if (source.status !== 'complete') return source.status === 'progress' ? advancing : waiting;
  // The account checkpoint follows a separate source-home commit. Check the actual terminal home.
  const terminal = await terminalHome.run(pool, { account_id: accountId, at });
  if (!terminal) return { state: 'pending', reason: 'local-cleanup' };
  const semantic = await readHistoryOwnerCoverage({ pool }, barrier, 'semantic', context);
  if (semantic.state !== 'complete') return waiting;
  const zones = await readHistoryOwnerCoverage({ pool }, barrier, 'zones', context);
  if (zones.state !== 'complete') return waiting;

  if (current.copyHome !== null) {
    const role = current.copyRole;
    const roles = role && semanticHistoryRole(role);
    if (!role || !roles) return waiting;
    const partition = current.copyHome;
    const progress = await runCommand(pool, { maintenance: true, partition, ...context }, async (tx) => {
      await tx.query('SET LOCAL enable_seqscan=off');
      const slot = await tx.query(
        copy.sql,
        nativeQueryValues(copy, {
          partition_no: partition,
          account_route: route,
          account_id: accountId,
          barrier_version: version,
          barrier_at: at,
          role,
          roles,
        }),
      );
      if (!slot.rowCount) return noEffect(false);
      return { value: true, events: semanticErasureProgressEvents(jobId) };
    });
    return progress.value ? advancing : waiting;
  }

  // Only the grant and authored-field artifacts actually encountered in shared custody
  // add independent family proofs. A registration with no matching copy is insufficient.
  const grants = current.accessOrigin ? await readHistoryOwnerCoverage({ pool }, barrier, 'access', context) : null;
  if (grants && (grants.state !== 'complete' || !grants.applicable)) return waiting;
  const fields = current.fieldOrigin ? await readHistoryOwnerCoverage({ pool }, barrier, 'content', context) : null;
  if (fields && (fields.state !== 'complete' || !fields.applicable)) return waiting;

  // Re-resolve the coverage generations and Source's exact terminal under the account-home gate.
  // A competing rewind, new copy or changed applicability rolls back the close together with the ACK.
  const verifyProofs = async (tx: CommandTransaction) => {
    if (
      !(await verifySubjectErasureSourceProof(tx, barrier, source.proof)) ||
      !(await verifyHistoryOwnerCoverage(tx, barrier, 'semantic', semantic.coverage)) ||
      !(await verifyHistoryOwnerCoverage(tx, barrier, 'zones', zones.coverage)) ||
      (grants && !(await verifyHistoryOwnerCoverage(tx, barrier, 'access', grants.coverage))) ||
      (fields && !(await verifyHistoryOwnerCoverage(tx, barrier, 'content', fields.coverage)))
    )
      throw new ChangedCustody();
    await tx.query('SET LOCAL enable_seqscan=off');
  };
  const verify = async (tx: CommandTransaction) => {
    await verifyProofs(tx);
    const closed = await tx.query(
      lock.sql,
      nativeQueryValues(lock, {
        route,
        account_id: accountId,
        at,
        job_id: jobId,
        workflow_id: workflowId,
        version,
        applied: current.applied,
        access_origin: current.accessOrigin,
        field_origin: current.fieldOrigin,
        existing: current.outcome ?? '',
      }),
    );
    if (closed.rowCount !== 1) throw new ChangedCustody();
  };
  try {
    if (current.deferredResolution) {
      if (!current.outcome) return waiting;
      return (await resolveSemanticCustodyItem(pool, accountId, jobId, workflowId, verifyProofs)) ? advancing : waiting;
    }
    if (current.outcome) {
      // A late role after an ACK has its own resolution. Preserve the original immutable outcome.
      await runCommand(pool, { maintenance: true, partition: partitionOf(route), ...context }, async (tx) => {
        await verify(tx);
        return { value: null, events: semanticErasureProgressEvents(jobId) };
      });
    } else {
      const present = current.applied || semantic.applicable || zones.applicable || grants || fields;
      const outcome = present ? 'erased' : 'none';
      await acknowledgeErasure({ pool, ...context, verify }, { accountId, participant: 'semantic', outcome });
    }
    return { state: 'complete' };
  } catch (error) {
    if (error instanceof ChangedCustody) return waiting;
    throw error;
  }
}
