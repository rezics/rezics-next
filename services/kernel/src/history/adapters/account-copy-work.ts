import type { Pool } from 'pg';
import {
  CommandUnavailableError,
  currentCommand,
  runCommand,
  withSingleCommandAttempt,
  type CommandTransaction,
} from '../../command/command.ts';
import {
  dispatchIndependentHistoryWork,
  originalControlWork,
  sumOriginalControl,
} from '../../access/identity-original-admission.ts';
import { withBoundedCommandConnection } from '../../database/pool.ts';
import { observeAccountErasureSearch } from '../../search/account-erasure-source.ts';
import { readAgentIdentityRecoveryArtifactInTransaction } from '../application/identity.ts';
import type { HistoryReceivingContext } from '../contract/index.ts';
import type { KernelClock } from '../../clock.ts';
import { decodeLocator, type HistoryBarrier, type HistoryRegistry, type HistoryLocator } from '../contract/index.ts';
import { commandHistoryKind } from './record.ts';
import { LIBRARY_BULK_TARGET_HISTORY_OWNER } from './library-bulk-receipt-owner.ts';
import { resourceHistoryWork } from './library-resource-history-work.ts';
import { minimizeHistoryReceipt } from './receipt.ts';
import { minimizeHistoryOutbox } from './outbox.ts';
import { lockHistoryBarrier, recordHistoryReceivingProof, verifyCurrentHistoryReceiving } from './receiving.ts';
import { wakeAfterLocalHistory } from './local-history-work.ts';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import lock from './library-resource-history-lock.sql';
import claim from './library-resource-history-claim.sql';
import retire from './library-resource-history-retire.sql';

type AccountCopy = Exclude<HistoryLocator, { artifactType: 'durable-work/v1' }>;
const receiver = 'account-copy';

/** A selection creates only a durable obligation. Registered owners must still
 * approve the full locked role union at the artifact's own command home. */
export async function stageAccountCopy(
  tx: CommandTransaction,
  jobId: string,
  originalId: string,
  barrier: HistoryBarrier,
  epoch: number,
  locator: AccountCopy,
  encoded: Buffer,
) {
  await tx.query(
    `INSERT INTO core.local_history_work AS w(job_id,locator,receiver,selected_original_id,partition_epoch)
     SELECT $1,$2,'account-copy',$3,$4
     WHERE EXISTS (SELECT FROM core.local_history_work WHERE job_id=$1 AND locator=$2)
       OR NOT EXISTS (SELECT FROM core.history_receiving_proof p
         JOIN core.history_locator l USING(partition_no,account_route,account_id,artifact_type,locator)
         WHERE p.partition_no=$5 AND p.account_route=$6 AND p.account_id=$7 AND p.artifact_type=$8 AND p.locator=$2
           AND p.partition_epoch=$4 AND p.barrier_version=$9 AND p.barrier_at=$10
           AND l.state='minimized' AND l.proof_barrier=p.account_id)
     ON CONFLICT(job_id,locator) DO UPDATE SET selected_original_id=EXCLUDED.selected_original_id,
       partition_epoch=EXCLUDED.partition_epoch,next_attempt=now() WHERE w.receiver='account-copy'`,
    [
      jobId,
      encoded,
      originalId,
      epoch,
      locator.partitionNo,
      barrier.accountRoute,
      barrier.accountId,
      locator.artifactType,
      barrier.version,
      barrier.at,
    ],
  );
}

class PendingCopy extends Error {}
type Ticket = {
  job_id: string;
  partition_no: number;
  locator: Buffer;
  selected_original_id: string;
  partition_epoch: number;
  ticket: string;
  identity_copy: boolean;
};

/** The selection command has released its connection. A ticket grants no
 * authority without the original's exact, prepaid successor and current seal. */
export async function advanceDueAccountCopy(
  pool: Pool,
  registry: HistoryRegistry,
  clock: KernelClock,
  prefix?: string,
) {
  const deadline = Date.now() + 5000;
  const settle = dispatchIndependentHistoryWork(
    'account-copy-history',
    sumOriginalControl(
      resourceHistoryWork(),
      // One 65-row inverse, two 33-row fanout checks, source and route locks.
      originalControlWork(160, 160, 24, 262144, 160),
      // Released two-slot recovery inventory and Search observation, then
      // both locked rechecks (137 + 100 rows each), including controls.
      originalControlWork(768, 768, 152, 196608, 128),
    ),
    deadline,
  );
  try {
    const ticket = await withBoundedCommandConnection(
      pool,
      deadline,
      async (client) => (await client.query<Ticket>(claim.sql, nativeQueryValues(claim, { receiver }))).rows[0],
    );
    if (!ticket) return false;
    const {
      job_id,
      partition_no,
      locator: encoded,
      selected_original_id: original_id,
      partition_epoch: epoch,
    } = ticket;
    const locator = decodeLocator(encoded.length === 14 ? 'outbox-event/v1' : 'command-receipt/v1', encoded);
    if (locator.artifactType === 'durable-work/v1' || locator.partitionNo !== partition_no) throw new PendingCopy();
    const artifact_type = locator.artifactType;
    const slot = { job_id, locator: encoded, original_id, epoch, ticket: ticket.ticket, receiver };
    const lockParameters = nativeQueryValues(lock, {
      ...slot,
      partition_no,
      artifact_type,
      registry_digest: registry.digest(),
    });
    let receiving: HistoryReceivingContext | undefined;
    if (ticket.identity_copy) {
      if (!registry.requiredFamilies.includes('library')) throw new PendingCopy();
      // Release the original home before asking Search for its current generations.
      // Reacquire the exact paid successor and recheck the cut inside the minimizer.
      const source = await withBoundedCommandConnection(pool, deadline, async (client) => {
        await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
        try {
          await client.query("SET LOCAL lock_timeout='200ms'");
          await client.query("SET LOCAL statement_timeout='2s'");
          const job = (await client.query(lock.sql, lockParameters)).rows[0];
          if (!job) throw new PendingCopy();
          const cut = await readAgentIdentityRecoveryArtifactInTransaction(
            client,
            { partition: partition_no, locator, accounts: [] },
            pool,
            { deadline },
          );
          if (
            cut.state !== 'sealed' ||
            cut.proof.epoch !== epoch ||
            !cut.artifact.accounts.some((a) => a.accountId === job.account_id && a.accountRoute === job.account_route)
          )
            throw new PendingCopy();
          const event = cut.recoveryEvent;
          if (
            event.partition !== partition_no ||
            event.locator.artifactType !== 'outbox-event/v1' ||
            event.locator.eventSeq !== 0
          )
            throw new PendingCopy();
          await client.query('COMMIT');
          return {
            accountId: cut.proof.key.accountId,
            accountPartition: event.partition,
            eventPosition: event.locator.position,
          };
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      });
      const observation = await observeAccountErasureSearch(
        pool,
        { ...source, ...(prefix === undefined ? {} : { prefix }) },
        deadline,
      );
      if (observation.state !== 'observed') throw new PendingCopy();
      receiving = { deadline, accountErasureSearchObservation: observation };
    }
    await withSingleCommandAttempt(() =>
      runCommand(pool, { partition: partition_no, maintenance: true, deadline, clock }, async (tx) => {
        const job = (
          await tx.query<{ account_id: string; account_route: number; barrier_version: number; barrier_at: string }>(
            lock.sql,
            lockParameters,
          )
        ).rows[0];
        if (!job || currentCommand(tx).partition !== partition_no) throw new PendingCopy();
        const barrier = {
          accountId: job.account_id,
          accountRoute: job.account_route,
          version: job.barrier_version,
          at: job.barrier_at,
        };
        if (!(await lockHistoryBarrier(tx, barrier))) throw new PendingCopy();
        const roles = await tx.query<{
          account_route: number;
          account_id: string;
          roles: number;
          minimizer_version: number;
        }>(
          `SELECT account_route,account_id,roles,minimizer_version FROM core.history_locator l
         WHERE partition_no=$1 AND artifact_type=$2 AND locator=$3
           AND $4::boolean=EXISTS (SELECT FROM core.agent_identity_history_copy c
             WHERE c.partition_no=$1 AND c.artifact_type=$2 AND c.locator=$3)
         ORDER BY account_route,account_id LIMIT 65 FOR UPDATE OF l`,
          [partition_no, artifact_type, encoded, receiving !== undefined],
        );
        if (
          roles.rows.length > 64 ||
          roles.rows.some((r) => r.minimizer_version !== 1) ||
          !roles.rows.some((r) => r.account_route === job.account_route && r.account_id === job.account_id)
        )
          throw new PendingCopy();
        const artifact = {
          partition: partition_no,
          locator,
          accounts: roles.rows.map((r) => ({ accountRoute: r.account_route, accountId: r.account_id, roles: r.roles })),
        };
        const event =
          locator.artifactType === 'outbox-event/v1'
            ? (
                await tx.query<{ type: string; payload_state: string }>(
                  'SELECT type,payload_state FROM core.outbox WHERE partition_no=$1 AND position=$2 AND event_seq=$3 FOR UPDATE',
                  [partition_no, locator.position.toString(), locator.eventSeq],
                )
              ).rows[0]
            : undefined;
        const name =
          locator.artifactType === 'command-receipt/v1' ? commandHistoryKind(locator.commandKindId) : event?.type;
        const owner =
          name &&
          registry.owner(
            artifact_type,
            name === 'library.collectionBulk.target' ? LIBRARY_BULK_TARGET_HISTORY_OWNER : name,
          );
        if (receiving && name !== 'access.agent-identity.recover' && name !== 'com.rezics.access.account-updated.v1')
          throw new PendingCopy();
        if (!owner || owner.selectedReceiver !== 'account-copy/v1') throw new PendingCopy();
        if (event?.payload_state === 'minimized' && !(await owner.readiness(tx, artifact, barrier, receiving)).ready)
          throw new PendingCopy();
        const source = { partition_no, account_route: job.account_route, account_id: job.account_id };
        const gap =
          artifact_type === 'command-receipt/v1'
            ? await minimizeHistoryReceipt(tx, source, encoded, registry, barrier, receiving)
            : await minimizeHistoryOutbox(tx, source, encoded, registry, barrier, receiving);
        if (gap || (await recordHistoryReceivingProof(tx, barrier, partition_no, locator, pool, receiving)))
          throw new PendingCopy();
        if (!(await verifyCurrentHistoryReceiving(tx, barrier, artifact))) throw new PendingCopy();
        const retired = await tx.query(retire.sql, nativeQueryValues(retire, slot));
        if (retired.rowCount !== 1) throw new PendingCopy();
        await wakeAfterLocalHistory(tx, job_id);
        return { value: true, events: [{ type: 'com.rezics.history.minimized.v1', data: {} }] };
      }),
    );
    return true;
  } catch (error) {
    if (error instanceof PendingCopy || error instanceof CommandUnavailableError) return false;
    throw error;
  } finally {
    settle();
  }
}
