import type {
  AuthErasureLiveObservation,
  AuthErasureLivePage,
  AuthErasureLivePorts,
  AuthErasureLiveReceiver,
  AuthErasureObligationVerification,
} from '@rezics/auth-contract';
import type { Pool } from 'pg';
import { nativeRoleCoverageComplete } from './erasure-coverage.ts';
import {
  AuthRestoreAdmissionError,
  exactObligation,
  importProgress,
  key,
  ordinal,
  restoreDatabaseWithin,
  sourceCall,
  sourcePoint,
  type AuthRestoredGeneration,
  type AuthRestoreInventory,
  type AuthRestorePendingCode,
  type Pending,
} from './restore-progress.ts';

function refuse(code: AuthRestorePendingCode = 'source-live-handoff-pending'): never {
  throw new AuthRestoreAdmissionError(code);
}
const bounded = (v: unknown, bytes: number) => Buffer.byteLength(JSON.stringify(v) ?? '') <= bytes;

/** A local typed adapter over the producer's ORIGINAL ABI. No replacement
 * declaration, transport, owner implementation or readiness flag lives here. */
function liveAdapter(ports: AuthErasureLivePorts): AuthErasureLivePorts {
  if (
    !ports ||
    ['armAuthErasureLivePartition', 'readAuthErasureLivePage', 'verifyAuthErasureLivePartition'].some(
      (method) => typeof ports[method as keyof AuthErasureLivePorts] !== 'function',
    )
  )
    refuse();
  return {
    armAuthErasureLivePartition: (input) => ports.armAuthErasureLivePartition(input),
    readAuthErasureLivePage: (input) => ports.readAuthErasureLivePage(input),
    verifyAuthErasureLivePartition: (input) => ports.verifyAuthErasureLivePartition(input),
  };
}
function receiverFor(inventory: AuthRestoreInventory, cutId: string): AuthErasureLiveReceiver {
  return {
    authGeneration: inventory.generation,
    databaseIdentity: inventory.databaseIdentity,
    inventoryEntry: inventory.inventoryEntry,
    inventoryVersion: inventory.inventoryVersion,
    cutId,
  };
}
function observation(value: AuthErasureLiveObservation, receiver: AuthErasureLiveReceiver, partition: number) {
  const r = value?.receiver;
  if (
    !r ||
    !bounded(value, 8192) ||
    r.authGeneration !== receiver.authGeneration ||
    r.databaseIdentity !== receiver.databaseIdentity ||
    r.inventoryEntry !== receiver.inventoryEntry ||
    r.inventoryVersion !== receiver.inventoryVersion ||
    r.cutId !== receiver.cutId ||
    value.partition !== partition ||
    !key(value.sourceGeneration) ||
    !key(value.sourceOwner) ||
    !Number.isSafeInteger(value.sourceEpoch) ||
    value.sourceEpoch! < 0 ||
    !ordinal(value.highWater) ||
    !ordinal(value.armHighWater) ||
    !ordinal(value.enrolledThrough) ||
    BigInt(value.enrolledThrough) < BigInt(value.highWater) ||
    BigInt(value.armHighWater) < BigInt(value.highWater) ||
    BigInt(value.armHighWater) > BigInt(value.enrolledThrough)
  )
    refuse();
}
function sameSource(a: AuthErasureLiveObservation, b: AuthErasureLiveObservation) {
  if (
    a.sourceGeneration !== b.sourceGeneration ||
    a.sourceEpoch !== b.sourceEpoch ||
    a.sourceOwner !== b.sourceOwner ||
    a.armHighWater !== b.armHighWater ||
    a.highWater !== b.highWater
  )
    refuse();
}
/** An append after sealing deliberately makes finite verification pending.
 * The locked subscription can bridge that gap without replacing the cut. */
export async function bridgeRestoredAuthTail(
  restored: AuthRestoredGeneration,
  inventory: AuthRestoreInventory,
  finite: AuthErasureObligationVerification,
  deadline: number,
) {
  if (
    !restored.live ||
    !ordinal(finite.highWater) ||
    !ordinal(finite.liveHighWater) ||
    BigInt(finite.liveHighWater) <= BigInt(finite.highWater)
  )
    return false;
  const receiver = receiverFor(inventory, finite.cutId);
  const ports = liveAdapter(restored.live(receiver));
  const partition = finite.partition;
  const arm = await sourceCall(deadline, () => ports.armAuthErasureLivePartition({ partition, deadline }));
  if (arm.state !== 'armed') return false;
  observation(arm, receiver, partition);
  const check = await sourceCall(deadline, () => ports.verifyAuthErasureLivePartition({ partition, deadline }));
  if (check.state !== 'current') return false;
  observation(check, receiver, partition);
  sameSource(check, arm);
  return (
    check.sourceEpoch === finite.sourceEpoch &&
    check.sourceGeneration === finite.sourceGeneration &&
    check.sourceOwner === finite.sourceOwner &&
    check.highWater === finite.highWater &&
    BigInt(check.enrolledThrough!) >= BigInt(finite.liveHighWater)
  );
}

function validatePage(page: AuthErasureLivePage, arm: AuthErasureLiveObservation, after: string) {
  if (
    !page ||
    !bounded(page, 65536) ||
    !['page', 'tail-end', 'pending'].includes(page.state) ||
    !Array.isArray(page.obligations) ||
    !Array.isArray(page.pending) ||
    page.obligations.length + page.pending.length > 48 ||
    page.cursor?.partition !== arm.partition ||
    page.cursor.afterOrdinal !== after ||
    page.next?.partition !== arm.partition ||
    !ordinal(page.next.afterOrdinal)
  )
    refuse();
  if (
    page.partition?.state !== 'current' &&
    !(page.partition?.state === 'pending' && page.partition.reason === 'original-floor-unavailable')
  )
    refuse();
  observation(page.partition, arm.receiver, arm.partition);
  sameSource(page.partition, arm);
  let previous = BigInt(after);
  for (const raw of page.obligations) {
    const item = exactObligation(raw);
    if (
      Math.floor(item.route / 16) !== arm.partition ||
      BigInt(item.ordinal) <= previous ||
      (!page.pending.length && BigInt(item.ordinal) !== previous + 1n) ||
      BigInt(item.ordinal) > BigInt(page.partition.enrolledThrough!)
    )
      refuse();
    previous = BigInt(item.ordinal);
  }
  if (
    (!page.pending.length && BigInt(page.next.afterOrdinal) !== previous) ||
    BigInt(page.next.afterOrdinal) > BigInt(page.partition.enrolledThrough!) ||
    (page.state === 'page' && BigInt(page.next.afterOrdinal) <= BigInt(after)) ||
    (page.state === 'tail-end' &&
      (page.pending.length !== 0 || page.next.afterOrdinal !== page.partition.enrolledThrough))
  )
    refuse();
}
type Checkpoint = {
  arm: AuthErasureLiveObservation;
  after_ordinal: string;
  revision: string;
  verified: boolean;
};

/** ONE native partition or at most 48 tail obligations, under the caller's fixed
 * deadline. Every foreign call follows release of every Auth checkout. Imports
 * precede the CAS: interruption repeats immutable original recovery, never skips
 * a root or invents Auth progress absent from the independently recovered tail. */
export async function stageRestoredAuthLive(
  database: Pool,
  restored: AuthRestoredGeneration,
  inventory: AuthRestoreInventory,
  deadline = Date.now() + 5000,
): Promise<Pending> {
  if (!restored.live) return { pending: 'source-live-handoff-pending' };
  database = restoreDatabaseWithin(database, deadline);
  // Claim a rotating partition durably before calling Source. An unavailable
  // partition cannot starve future obligations in another partition.
  const generation = (
    await database.query<{ source_cut_id: string; selected: number }>(
      `UPDATE auth_restore_live_generation SET live_partition=(live_partition+1)%4096
     WHERE generation=$1
     RETURNING source_cut_id,(live_partition+4095)%4096 AS selected`,
      [restored.generation],
    )
  ).rows[0];
  if (!generation) return { pending: 'source-consumer-pending' };
  const selected = generation.selected;
  // Existing bounded home rotation, never an all-home scan or two held homes.
  // Revocation commits before this replacement may arm any receiving consumer.
  if (
    !restored.receiving?.invalidateAuthReceivingClosure ||
    !(await restored.receiving.invalidateAuthReceivingClosure({
      partition: selected,
      restoreGeneration: restored.generation,
      deadline,
    }))
  )
    return { pending: 'receiving-closure-pending' };
  const binding = await restored.receiving.readAuthReceivingControl?.({
    partition: selected,
    restoreGeneration: restored.generation,
    deadline,
  });
  if (
    !binding ||
    binding.partition !== selected ||
    binding.restoreGeneration !== restored.generation ||
    binding.receivingIncarnation !== restored.generation ||
    binding.databaseIdentity !== inventory.databaseIdentity
  )
    return { pending: 'receiving-closure-pending' };
  const receiver = receiverFor(inventory, generation.source_cut_id);
  const matches = await database.query(
    'SELECT 1 FROM auth_restore_live_generation WHERE generation=$1 AND inventory=$2::jsonb',
    [restored.generation, JSON.stringify(inventory)],
  );
  if (!matches.rowCount) refuse('restore-lineage-mismatch');
  const original = (
    await database.query<{ verification: { highWater: string } }>(
      'SELECT verification FROM auth_restore_source_partition WHERE generation=$1 AND partition=$2',
      [restored.generation, selected],
    )
  ).rows[0]?.verification;
  if (!original || !ordinal(original.highWater)) refuse();
  let checkpoint = (
    await database.query<Checkpoint>(
      'SELECT arm,after_ordinal,revision,verified FROM auth_restore_live_partition WHERE generation=$1 AND partition=$2',
      [restored.generation, selected],
    )
  ).rows[0];
  if (checkpoint?.verified) {
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const changed = await client.query(
        `UPDATE auth_restore_live_partition SET verified=false,revision=revision+1
         WHERE generation=$1 AND partition=$2 AND revision=$3 RETURNING partition`,
        [restored.generation, selected, checkpoint.revision],
      );
      if (changed.rowCount)
        await client.query(
          'UPDATE auth_restore_live_generation SET live_verified_partitions=live_verified_partitions-1 WHERE generation=$1',
          [restored.generation],
        );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      await client.release();
    }
    checkpoint = (
      await database.query<Checkpoint>(
        'SELECT arm,after_ordinal,revision,verified FROM auth_restore_live_partition WHERE generation=$1 AND partition=$2',
        [restored.generation, selected],
      )
    ).rows[0]!;
  }
  let ports: AuthErasureLivePorts;
  try {
    ports = liveAdapter(restored.live(receiver));
  } catch (error) {
    if (error instanceof AuthRestoreAdmissionError) throw error;
    return refuse('source-authority-unavailable');
  }
  if (!checkpoint) {
    const arm = await sourceCall(deadline, () => ports.armAuthErasureLivePartition({ partition: selected, deadline }));
    if (arm?.state !== 'armed') refuse();
    observation(arm, receiver, selected);
    if (arm.highWater !== original.highWater) refuse();
    await database.query(
      `INSERT INTO auth_restore_live_partition(generation,partition,arm,after_ordinal)
       VALUES($1,$2,$3::jsonb,$4) ON CONFLICT DO NOTHING`,
      [restored.generation, selected, JSON.stringify(arm), original.highWater],
    );
    checkpoint = (
      await database.query<Checkpoint>(
        'SELECT arm,after_ordinal,revision,verified FROM auth_restore_live_partition WHERE generation=$1 AND partition=$2',
        [restored.generation, selected],
      )
    ).rows[0]!;
  }
  observation(checkpoint.arm, receiver, selected);
  const page = await sourceCall(deadline, () =>
    ports.readAuthErasureLivePage({
      cursor: { partition: selected, afterOrdinal: checkpoint.after_ordinal },
      deadline,
    }),
  );
  validatePage(page, checkpoint.arm, checkpoint.after_ordinal);
  for (const raw of page.obligations) {
    const obligation = exactObligation(raw);
    if (!restored.obligations) refuse('source-authority-unavailable');
    const point = await sourcePoint(restored.obligations, obligation.accountId, deadline);
    if (JSON.stringify(point) !== JSON.stringify(obligation)) refuse('original-progress-mismatch');
    await importProgress(database, restored, inventory, obligation.accountId, obligation, deadline);
  }
  const verification = await sourceCall(deadline, () =>
    ports.verifyAuthErasureLivePartition({ partition: selected, deadline }),
  );
  let current = false;
  if (verification?.state === 'current') {
    observation(verification, receiver, selected);
    sameSource(verification, checkpoint.arm);
    current =
      page.state === 'tail-end' && page.pending.length === 0 && verification.enrolledThrough === page.next.afterOrdinal;
  }
  // A pending floor keeps its original cursor, including when useful earlier
  // roots were imported. Current Source enrollment is never a consumption ACK.
  const next =
    page.state !== 'pending' && page.pending.length === 0 ? page.next.afterOrdinal : checkpoint.after_ordinal;
  const client = await database.connect();
  let committed = false;
  try {
    await client.query('BEGIN');
    const changed = await client.query(
      `UPDATE auth_restore_live_partition SET after_ordinal=$4,revision=revision+1,
       page=$5::jsonb,verification=$6::jsonb,verified=$7
       WHERE generation=$1 AND partition=$2 AND revision=$3 RETURNING partition`,
      [
        restored.generation,
        selected,
        checkpoint.revision,
        next,
        JSON.stringify(page),
        JSON.stringify(verification),
        current,
      ],
    );
    committed = Boolean(changed.rowCount);
    if (changed.rowCount)
      await client.query(
        `UPDATE auth_restore_live_generation SET live_verified_partitions=live_verified_partitions+$2
       WHERE generation=$1`,
        [restored.generation, Number(current) - Number(checkpoint.verified)],
      );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.release();
  }
  if (!committed || !current) return { pending: 'source-live-handoff-pending' };
  const count = (
    await database.query<{ live_verified_partitions: number }>(
      'SELECT live_verified_partitions FROM auth_restore_live_generation WHERE generation=$1',
      [restored.generation],
    )
  ).rows[0]!.live_verified_partitions;
  return count === 4096
    ? nextNativeBoundary(database, restored.generation)
    : { pending: 'source-live-handoff-pending' };
}

async function nextNativeBoundary(database: Pool, generation: string): Promise<Pending> {
  const inventory = (
    await database.query<{ replay_inventory_complete: boolean }>(
      'SELECT replay_inventory_complete FROM auth_restore_live_generation WHERE generation=$1',
      [generation],
    )
  ).rows[0]!;
  if (!inventory.replay_inventory_complete) return { pending: 'native-replay-pending' };
  const started = (
    await database.query<{ native_coverage_started: boolean }>(
      'SELECT native_coverage_started FROM auth_restore_generation WHERE generation=$1',
      [generation],
    )
  ).rows[0]?.native_coverage_started;
  if (!started) return { pending: 'native-replay-pending' };
  const client = await database.connect();
  let covered: boolean;
  try {
    await client.query('BEGIN');
    covered = await nativeRoleCoverageComplete(client);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.release();
  }
  if (!covered) return { pending: 'native-replay-pending' };
  const native = await database.query(
    `SELECT 1 FROM auth_restore_live_work WHERE generation=$1 AND state='native' LIMIT 1`,
    [generation],
  );
  if (native.rowCount) return { pending: 'native-replay-pending' };
  const receiving = await database.query(
    "SELECT 1 FROM auth_restore_live_work WHERE generation=$1 AND state='receiving' LIMIT 1",
    [generation],
  );
  return { pending: receiving.rowCount ? 'receiving-closure-pending' : 'external-owner-pending' };
}

/** Re-observe one consumed home during the separately fenced cutover.
 * Cached verified counts and an earlier tail-end cannot establish this. */
export async function verifyRestoredAuthPartition(
  database: Pool,
  restored: AuthRestoredGeneration,
  inventory: AuthRestoreInventory,
  cutId: string,
  partition: number,
  deadline: number,
) {
  if (!restored.live) return false;
  const checkpoint = (
    await database.query<Checkpoint>(
      `SELECT arm,after_ordinal,revision,verified FROM auth_restore_live_partition
     WHERE generation=$1 AND partition=$2 AND verified`,
      [inventory.generation, partition],
    )
  ).rows[0];
  if (!checkpoint) return false;
  const receiver = receiverFor(inventory, cutId);
  const ports = liveAdapter(restored.live(receiver));
  const check = await sourceCall(deadline, () => ports.verifyAuthErasureLivePartition({ partition, deadline }));
  if (check.state !== 'current') return false;
  observation(check, receiver, partition);
  observation(checkpoint.arm, receiver, partition);
  sameSource(check, checkpoint.arm);
  if (check.enrolledThrough !== checkpoint.after_ordinal) return false;
  const control = await restored.receiving?.readAuthReceivingControl?.({
    partition,
    restoreGeneration: inventory.generation,
    deadline,
  });
  return (
    control?.databaseIdentity === inventory.databaseIdentity &&
    control.receivingIncarnation === inventory.generation &&
    control.restoreGeneration === inventory.generation &&
    control.sourceEpoch === check.sourceEpoch &&
    control.sourceOwner === check.sourceOwner &&
    control.sourceGeneration === check.sourceGeneration
  );
}
