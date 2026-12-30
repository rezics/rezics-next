import type { Pool } from 'pg';
import {
  dispatchIndependentHistoryWork,
  originalControlWork,
  scaleOriginalControl,
  sumOriginalControl,
} from '../../access/identity-original-admission.ts';
import type { KernelClock } from '../../clock.ts';
import {
  CommandUnavailableError,
  runCommand,
  withSingleCommandAttempt,
  type CommandTransaction,
} from '../../command/command.ts';
import { nativeQueryValues, nativeSourceQuery } from '../../database/native-source-query.ts';
import { withBoundedCommandConnection } from '../../database/pool.ts';
import { memoizedValue } from '../../memoized.ts';
import {
  COMMAND_HISTORY_KINDS,
  decodeLocator,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryRegistry,
  type HistoryLocator,
} from '../contract/index.ts';
import {
  accountHistoryWorkDeclaration,
  IDENTITY_HISTORY_ACCOUNTS_LOCAL_WORK as nativeCosts,
} from './agent-identity-inventory-work.ts';
import {
  checkProgressRecord,
  isProgressRecord,
  PROGRESS_RECORD,
  receiveProgressRecord,
} from './library-progress-record.ts';
import { isPersonalResourceCopy, RESOURCE_COMMAND, RESOURCE_EVENT } from './library-resource-consumers.ts';
import { wakeAfterLocalHistory } from './local-history-work.ts';
import { minimizeHistoryOutbox } from './outbox.ts';
import { minimizeHistoryReceipt } from './receipt.ts';
import {
  lockHistoryBarrier,
  recordHistoryReceivingProof,
  scopeDigest,
  verifyCurrentHistoryReceiving,
} from './receiving.ts';
import claim from './library-resource-history-claim.sql';
import lock from './library-resource-history-lock.sql';
import roles from './library-resource-history-roles.sql';
import receipt from './library-resource-history-receipt.sql';
import event from './library-resource-history-event.sql';
import retire from './library-resource-history-retire.sql';
import stage from './library-resource-history-stage.sql';

/** The selected account row filters team work. The receiving command must still lock the entire inverse. */
export async function stageLibraryResourceHistory(
  tx: CommandTransaction,
  barrier: HistoryBarrier,
  artifact: HistoryArtifact,
  registry: HistoryRegistry,
  jobId: string,
  locator: Buffer,
  epoch: number,
  originalId: string,
): Promise<boolean> {
  if (!isPersonalResourceCopy(artifact, barrier)) return false;
  if (!resourceOwner(registry, artifact.locator)) return false;
  const digest = scopeDigest(artifact);
  if (isProgressRecord(artifact.locator)) {
    // Leave unsupported forms in the coverage gap instead of creating a permanently retrying lease.
    const scope = await nativeSourceQuery(tx, roles, {
      partition_no: artifact.partition,
      artifact_type: artifact.locator.artifactType,
      locator,
    });
    const account = scope[0];
    if (
      scope.length !== 1 ||
      !account ||
      account.minimizer_version !== 1 ||
      account.account_route !== barrier.accountRoute ||
      account.account_id !== barrier.accountId ||
      account.roles !== artifact.accounts[0]?.roles ||
      !(await checkProgressRecord(tx, artifact, barrier, { epoch, roleDigest: digest, association: account }))
    )
      return false;
  }
  await tx.query(
    stage.sql,
    nativeQueryValues(stage, {
      job_id: jobId,
      locator,
      original_id: originalId,
      epoch,
      partition_no: artifact.partition,
      account_route: barrier.accountRoute,
      account_id: barrier.accountId,
      artifact_type: artifact.locator.artifactType,
      barrier_version: barrier.version,
      barrier_at: barrier.at,
      role_digest: digest,
    }),
  );
  return true;
}

function resourceOwner(registry: HistoryRegistry, locator: HistoryLocator) {
  if (locator.artifactType === 'durable-work/v1') return;
  const progress = isProgressRecord(locator);
  const name =
    locator.artifactType === 'outbox-event/v1' ? RESOURCE_EVENT : progress ? PROGRESS_RECORD : RESOURCE_COMMAND;
  const owner = registry.owner(locator.artifactType, name);
  return owner?.selectedReceiver === (progress ? 'library-progress-record/v1' : 'library-resource/v1')
    ? owner
    : undefined;
}

// Reuse the physical watch, locator, proof and role range prices. No Source or SDK work is admitted.
export function resourceHistoryWork() {
  return memoizedValue(resourceHistoryWork, () => {
    const price = (term: keyof typeof nativeCosts) => {
      const declared = accountHistoryWorkDeclaration(nativeCosts[term]);
      if (!declared) throw new TypeError('Missing native History price');
      return declared;
    };
    return sumOriginalControl(
      originalControlWork(32, 32, 6, 4096, 32), // eight due keys, job and slot locks, ticket and changed home
      originalControlWork(64, 64, 32, 8192, 64), // one command with the empty marker, head advancement and rollback
      originalControlWork(32, 32, 12, 16384, 32), // selected predecessor, barrier, full personal role and source
      // One bounded scalar response classification plus its header-only verification, including misses.
      originalControlWork(138, 10, 2, 25600, 10),
      scaleOriginalControl(price('roleScope'), 3), // minimizer, receiving insert and current verifier
      scaleOriginalControl(originalControlWork(64, 64, 16, 73728, 32), 2), // receipt and verifier custody
      originalControlWork(128, 128, 40, 8192, 128), // physical writes, two Subject checks and retention guards
      price('workInvalidation'),
      price('locatorInvalidation'),
      price('receivingInsert'),
      price('receivingInvalidation'),
      originalControlWork(8, 8, 3, 1024, 8), // exact retirement and last-key wake
    );
  });
}

type Ticket = {
  job_id: string;
  partition_no: number;
  locator: Buffer;
  selected_original_id: string;
  partition_epoch: number;
  ticket: string;
};

type AccountJob = {
  partition_no: number;
  job_id: string;
  account_id: string;
  account_route: number;
  barrier_at: string;
  barrier_version: number;
};

class CopyPending extends Error {}

/** A claimed slot survives a lost reply and every failed attempt. The lease supplies no proof. */
export async function advanceDueLibraryResourceHistory(pool: Pool, registry: HistoryRegistry, clock: KernelClock) {
  const deadline = Date.now() + 5000;
  const settle = dispatchIndependentHistoryWork('library-resource-history', resourceHistoryWork(), deadline);
  try {
    const work = await withBoundedCommandConnection(
      pool,
      deadline,
      async (client) =>
        (await client.query<Ticket>(claim.sql, nativeQueryValues(claim, { receiver: 'library-resource' }))).rows[0],
    );
    if (!work) return false;
    await withSingleCommandAttempt(() =>
      runCommand(
        pool,
        {
          maintenance: true,
          partition: work.partition_no,
          deadline,
          clock,
        },
        async (tx) => {
          await receiveResourceCopy(tx, work, registry);
          return { value: true, events: [{ type: 'com.rezics.history.minimized.v1', data: {} }] };
        },
      ),
    );
    return true;
  } catch (error) {
    // The committed lease yields to the next due key, including on a moved or contended home.
    if (error instanceof CopyPending || error instanceof CommandUnavailableError) return false;
    throw error;
  } finally {
    settle();
  }
}

async function receiveResourceCopy(tx: CommandTransaction, work: Ticket, registry: HistoryRegistry) {
  const {
    job_id,
    partition_no,
    locator: encoded,
    selected_original_id: original_id,
    partition_epoch: epoch,
    ticket,
  } = work;
  const locator = decodeLocator(encoded.length === 14 ? 'outbox-event/v1' : 'command-receipt/v1', encoded);
  if (locator.artifactType === 'durable-work/v1' || locator.partitionNo !== partition_no) throw new CopyPending();
  const artifact_type = locator.artifactType;
  const slot = { job_id, locator: encoded, original_id, epoch, ticket, receiver: 'library-resource' };
  const job = (
    await tx.query<AccountJob>(
      lock.sql,
      nativeQueryValues(lock, {
        ...slot,
        partition_no,
        artifact_type,
        registry_digest: registry.digest(),
      }),
    )
  ).rows[0];
  if (!job) throw new CopyPending();
  const barrier = {
    accountId: job.account_id,
    accountRoute: job.account_route,
    version: job.barrier_version,
    at: job.barrier_at,
  };
  if (!(await lockHistoryBarrier(tx, barrier))) throw new CopyPending();

  const scope = await roles.run(tx, { partition_no, artifact_type, locator: encoded });
  const account = scope[0];
  if (scope.length !== 1 || !account || account.minimizer_version !== 1) throw new CopyPending();
  const artifact = {
    partition: partition_no,
    locator,
    accounts: [{ accountRoute: account.account_route, accountId: account.account_id, roles: account.roles }],
  };
  if (!isPersonalResourceCopy(artifact, barrier)) throw new CopyPending();

  const owner = resourceOwner(registry, locator);
  if (!owner) throw new CopyPending();
  const source = { partition_no, epoch, account_id: job.account_id };
  const prove = async () => {
    if (await recordHistoryReceivingProof(tx, barrier, partition_no, locator)) throw new CopyPending();
  };
  if (locator.artifactType === 'command-receipt/v1') {
    const progress = isProgressRecord(locator);
    const command_kind = progress ? PROGRESS_RECORD : RESOURCE_COMMAND;
    if (
      locator.commandKindId !== COMMAND_HISTORY_KINDS[command_kind] ||
      locator.principalKind !== 'account' ||
      locator.principalId !== job.account_id
    )
      throw new CopyPending();
    const storage_key = `rk1.${locator.keyVersion}.${Buffer.from(locator.keyToken, 'hex').toString('base64url')}`;
    if (!(await receipt.run(tx, { ...source, command_kind, storage_key }))) throw new CopyPending();
    const dispose = async () => {
      if (await minimizeHistoryReceipt(tx, job, encoded, registry, barrier)) throw new CopyPending();
      await prove();
    };
    if (progress) {
      if (
        !(await receiveProgressRecord(
          tx,
          artifact,
          barrier,
          { epoch, roleDigest: scopeDigest(artifact), association: account },
          dispose,
        ))
      )
        throw new CopyPending();
    } else await dispose();
  } else {
    const row = await event.run(tx, {
      ...source,
      position: locator.position.toString(),
      event_seq: locator.eventSeq,
      event_type: RESOURCE_EVENT,
    });
    if (!row) throw new CopyPending();
    // A previously minimized event bypasses the minimizer's present-payload readiness path.
    if (row.payload_state === 'minimized' && !(await owner.readiness(tx, artifact, barrier)).ready)
      throw new CopyPending();
    if (await minimizeHistoryOutbox(tx, job, encoded, registry, barrier)) throw new CopyPending();
    await prove();
  }

  // A reselected minimized progress copy must already have its exact native proof.
  if (!(await verifyCurrentHistoryReceiving(tx, barrier, artifact))) throw new CopyPending();
  if ((await tx.query(retire.sql, nativeQueryValues(retire, slot))).rowCount !== 1) throw new CopyPending();
  await wakeAfterLocalHistory(tx, job_id);
}
