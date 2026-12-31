import type { Pool } from 'pg';
import {
  CommandUnavailableError,
  currentCommand,
  hasLiveCommandTransaction,
  noEffect,
  runCommand,
  type CommandTransaction,
} from '../../command/command.ts';
import { withConnection } from '../../database/pool.ts';
import { partitionOf } from '../../route/route.ts';
import { sealHistoryAfterHandoff } from './gates.ts';
import { lockHistoryWriterCut } from './writer-cut.ts';
import { recordHistoryFamilyArtifactWatch } from './receiving.ts';
import { lockHistoryBarrier } from '../application/receiving.ts';
import { commandHistoryKind } from '../application/records.ts';
import {
  type HistoryArtifactType,
  type HistoryBarrier,
  type HistoryFamilySource,
  type HistoryProducerFamily,
  HistoryRegistry,
  MAX_HISTORY_FAMILY_SOURCES,
  decodeLocator,
  nativeHistoryProducerFamily,
} from '../contract/index.ts';

export const HISTORY_FAMILY_PAGE = 100;
export type HistoryFamilyProgress = Readonly<{ state: 'more' | 'pending' | 'complete'; gap?: string }>;
type Progress = {
  barrier_version: number;
  barrier_at: string;
  definition_digest: string;
  domain_generation: string;
  fence_revision: string;
  partition_cursor: number;
  current_partition: number | null;
  artifact_type: HistoryArtifactType | null;
  locator: Buffer | null;
  phase: string;
  gap: string | null;
};

export async function installHistoryFamilyDefinitions(
  tx: CommandTransaction,
  registry: HistoryRegistry,
): Promise<void> {
  for (const definition of registry.familyDefinitions()) {
    await tx.query(
      `INSERT INTO core.history_family_definition(family,version,digest,sources,registry_digest) VALUES($1,$2,$3,$4,$5)
       ON CONFLICT(family) DO UPDATE SET version=EXCLUDED.version,digest=EXCLUDED.digest,
         sources=EXCLUDED.sources,registry_digest=EXCLUDED.registry_digest,admit_cursor=NULL,admission_complete=false
       WHERE core.history_family_definition.digest<>EXCLUDED.digest OR core.history_family_definition.registry_digest<>EXCLUDED.registry_digest`,
      [definition.family, definition.version, definition.digest, JSON.stringify(definition.sources), registry.digest()],
    );
  }
}

type Step = { progress: HistoryFamilyProgress; checkpointed: boolean };
type ReceivingCommand = Readonly<{ partition: number }>;

/** Owner input is native enrollment, not a callback: every current/former producer, each
 * configured physical home, original erasure root, source cut/version, and a sealed role prefix.
 * No enrollment is manufactured by this worker, including for empty physical prefixes. */
export async function advanceHistoryFamilyCoverage(
  deps: Readonly<{ pool: Pool }>,
  barrier: HistoryBarrier,
  family: HistoryProducerFamily,
): Promise<HistoryFamilyProgress> {
  const first = await withConnection<HistoryFamilyProgress | ReceivingCommand>(deps.pool, async (tx) => {
    await tx.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    try {
      await tx.query("SET LOCAL statement_timeout='2s'");
      await tx.query("SET LOCAL lock_timeout='200ms'");
      const next = await advanceLocked(tx, barrier, family);
      await tx.query('partition' in next ? 'ROLLBACK' : 'COMMIT');
      return 'partition' in next ? next : next.progress;
    } catch (error) {
      await tx.query('ROLLBACK');
      throw error;
    }
  });
  if (!('partition' in first)) return first;
  // A plain cursor cannot authorize receiving. Release it before admission
  // and reread the root, fence, inventory, current page and custody together.
  const result = await runCommand(
    deps.pool,
    { maintenance: true, partition: first.partition, deadline: Date.now() + 2_000 },
    async (tx) => {
      const next = await advanceLocked(tx, barrier, family);
      if ('partition' in next) throw new TypeError('History receiving command unavailable');
      if (!next.checkpointed) return noEffect(next.progress);
      // A receiving watch or a pending checkpoint is a durable change, even
      // when the caller has no account payload to disclose.
      return { value: next.progress, events: [{ type: 'com.rezics.history.family-coverage-advanced.v1', data: {} }] };
    },
  );
  return result.value;
}

async function advanceLocked(
  tx: CommandTransaction,
  barrier: HistoryBarrier,
  family: HistoryProducerFamily,
): Promise<Step | ReceivingCommand> {
  const domain = (
    await tx.query<{ generation: string }>(
      'SELECT generation FROM core.history_family_domain WHERE singleton FOR SHARE',
    )
  ).rows[0]!;
  if (!(await lockHistoryBarrier(tx, barrier))) throw new TypeError('History barrier mismatch');
  const definition = (
    await tx.query<{ digest: string; registry_digest: string; sources: HistoryFamilySource[] }>(
      'SELECT digest,registry_digest,sources FROM core.history_family_definition WHERE family=$1 FOR SHARE',
      [family],
    )
  ).rows[0];
  if (!definition) {
    return {
      progress: { state: 'pending', gap: `${family}:native-producer-inventory-unavailable` },
      checkpointed: false,
    };
  }
  const fenceInsert = await tx.query(
    `INSERT INTO core.history_family_fence(account_route,account_id) VALUES($1,$2) ON CONFLICT DO NOTHING`,
    [barrier.accountRoute, barrier.accountId],
  );
  const fence = (
    await tx.query<{ revision: string }>(
      'SELECT revision FROM core.history_family_fence WHERE account_route=$1 AND account_id=$2 FOR UPDATE',
      [barrier.accountRoute, barrier.accountId],
    )
  ).rows[0]!;
  const key = [family, barrier.accountRoute, barrier.accountId];
  await tx.query(
    `INSERT INTO core.history_family_coverage(family,account_route,account_id,barrier_version,barrier_at,
          definition_digest,domain_generation,fence_revision) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
    [...key, barrier.version, barrier.at, definition.digest, domain.generation, fence.revision],
  );
  const job = (
    await tx.query<Progress>(
      'SELECT * FROM core.history_family_coverage WHERE family=$1 AND account_route=$2 AND account_id=$3 FOR UPDATE',
      key,
    )
  ).rows[0]!;
  if (job.barrier_version !== barrier.version || job.barrier_at !== barrier.at)
    throw new TypeError('History family immutable root mismatch');
  if (
    job.domain_generation !== domain.generation ||
    job.fence_revision !== fence.revision ||
    job.definition_digest !== definition.digest
  ) {
    job.domain_generation = domain.generation;
    await tx.query(
      `UPDATE core.history_family_coverage SET partition_cursor=-1,current_partition=NULL,artifact_type=NULL,
            locator=NULL,phase='scan',gap=NULL,proof_id=NULL,definition_digest=$4,domain_generation=$5,fence_revision=$6
           WHERE family=$1 AND account_route=$2 AND account_id=$3`,
      [...key, definition.digest, domain.generation, fence.revision],
    );
    job.partition_cursor = -1;
    job.current_partition = null;
    job.artifact_type = null;
    job.locator = null;
    job.phase = 'scan';
    job.gap = null;
  }
  let answer: HistoryFamilyProgress;
  const registry = (
    await tx.query<{ gaps: string[]; digest: string }>(
      'SELECT gaps,digest FROM core.history_registry WHERE singleton FOR SHARE',
    )
  ).rows[0];
  const gap = registry?.gaps.find((entry) => entry.startsWith(`${family}:`));
  if (!registry || gap) answer = { state: 'pending', gap: gap ?? 'producer-registry-unavailable' };
  else if (registry.digest !== definition.registry_digest)
    answer = { state: 'pending', gap: `${family}:native-producer-inventory-unavailable` };
  else if (job.phase === 'complete') {
    return { progress: { state: 'complete' }, checkpointed: fenceInsert.rowCount !== 0 };
  } else if (job.phase === 'pending') answer = { state: 'pending', gap: job.gap! };
  else {
    const next = await segment(tx, barrier, family, definition, job);
    if ('partition' in next) return next;
    answer = next;
  }
  // A receiving watch can change the account fence. Adopt the locked revision with its checkpoint.
  await tx.query(
    `UPDATE core.history_family_coverage SET phase=$4,gap=$5,proof_id=$6,
          fence_revision=(SELECT revision FROM core.history_family_fence WHERE account_route=$2 AND account_id=$3),
          next_run=now()+$7::int*interval '1 second' WHERE family=$1 AND account_route=$2 AND account_id=$3`,
    [
      ...key,
      answer.state === 'more' ? 'scan' : answer.state,
      answer.state === 'pending' ? (answer.gap ?? null) : null,
      answer.state === 'complete' ? Bun.randomUUIDv7() : null,
      answer.state === 'more' && answer.gap ? 1 : 0,
    ],
  );
  return { progress: answer, checkpointed: true };
}

async function segment(
  tx: CommandTransaction,
  barrier: HistoryBarrier,
  family: HistoryProducerFamily,
  definition: { digest: string; registry_digest: string; sources: HistoryFamilySource[] },
  job: Progress,
): Promise<HistoryFamilyProgress | ReceivingCommand> {
  const key = [family, barrier.accountRoute, barrier.accountId];
  const home = (
    await tx.query<{ partition_no: number; epoch: number; write_state: string }>(
      `SELECT partition_no,epoch,write_state FROM core.partition
     WHERE partition_no ${job.current_partition === null ? '>' : '='} $1 ORDER BY partition_no LIMIT 1 FOR SHARE`,
      [job.current_partition ?? job.partition_cursor],
    )
  ).rows[0];
  if (!home) {
    if (job.current_partition !== null) throw new CommandUnavailableError('moved', job.current_partition);
    // The local native domain cannot be empty: account-home is a required physical member.
    const accountHome = (
      await tx.query("SELECT 1 FROM core.partition WHERE partition_no=$1 AND write_state='active' FOR SHARE", [
        partitionOf(barrier.accountRoute),
      ])
    ).rows[0];
    if (!accountHome) throw new CommandUnavailableError('moved', partitionOf(barrier.accountRoute));
    return { state: 'complete' };
  }
  if (home.write_state !== 'active') throw new CommandUnavailableError('moved', home.partition_no);
  // Another worker may have advanced the cursor before command admission.
  // Leave any different home for the next ordinary cursor step.
  if (hasLiveCommandTransaction(tx) && currentCommand(tx).partition !== home.partition_no) return { state: 'more' };
  if (!(await sealHistoryAfterHandoff(tx, home.partition_no, barrier)))
    return { state: 'more', gap: 'access-history-handoff-pending' };
  const cut = await lockHistoryWriterCut(
    tx,
    barrier,
    home.partition_no,
    home.epoch,
    job.domain_generation,
    definition.registry_digest,
  );
  if (cut.state === 'pending' || cut.state === 'more') return cut;
  if (definition.sources.length === 0 || definition.sources.length > MAX_HISTORY_FAMILY_SOURCES)
    return { state: 'pending', gap: family + ':invalid-definition' };
  type Enrollment = {
    artifact_type: HistoryArtifactType;
    producer: string;
    producer_version: number;
    definition_digest: string;
    barrier_version: number;
    barrier_at: string;
    partition_epoch: number;
  };
  // Metadata is finite independently of data cardinality. Read all historical
  // owner declarations by exact keyset pages, including the 101st producer.
  const enrolled = new Map<string, Enrollment>();
  let after: [string, string] = ['', ''];
  for (;;) {
    const rows: Enrollment[] = (
      await tx.query<Enrollment>(
        `SELECT artifact_type,producer,producer_version,definition_digest,barrier_version,barrier_at,partition_epoch
        FROM core.history_family_enrollment WHERE family=$1 AND account_route=$2 AND account_id=$3 AND partition_no=$4
          AND (artifact_type,producer)>($5,$6)
        ORDER BY artifact_type,producer LIMIT 100 FOR SHARE`,
        [...key, home.partition_no, ...after],
      )
    ).rows;
    for (const row of rows) enrolled.set(row.artifact_type + ':' + row.producer, row);
    if (enrolled.size > MAX_HISTORY_FAMILY_SOURCES)
      return { state: 'pending', gap: family + ':historical-producer-inventory-changed' };
    if (rows.length < HISTORY_FAMILY_PAGE) break;
    const last = rows.at(-1)!;
    after = [last.artifact_type, last.producer];
  }
  // A partial explicit owner inventory is never completed by the group cut.
  if (cut.state === 'explicit' || enrolled.size) {
    for (const source of definition.sources) {
      const enrollment = enrolled.get(source.artifactType + ':' + source.producer);
      if (
        !enrollment ||
        enrollment.producer_version !== source.version ||
        enrollment.definition_digest !== definition.digest ||
        enrollment.barrier_version !== barrier.version ||
        enrollment.barrier_at !== barrier.at ||
        enrollment.partition_epoch !== home.epoch
      )
        return { state: 'pending', gap: `${family}:${source.artifactType}:${source.producer}:historical-enrollment` };
    }
    if (enrolled.size !== definition.sources.length)
      return { state: 'pending', gap: family + ':historical-producer-inventory-changed' };
  }
  const page = (
    await tx.query<{ artifact_type: HistoryArtifactType; locator: Buffer }>(
      `SELECT artifact_type,locator FROM core.history_locator
     WHERE partition_no=$1 AND account_route=$2 AND account_id=$3
       AND (artifact_type,locator)>($4::text COLLATE "C",$5::bytea)
     ORDER BY artifact_type,locator LIMIT 100`,
      [
        home.partition_no,
        barrier.accountRoute,
        barrier.accountId,
        job.artifact_type ?? '',
        job.locator ?? Buffer.alloc(0),
      ],
    )
  ).rows;
  if (page.length && !hasLiveCommandTransaction(tx)) return { partition: home.partition_no };
  let applicable = false;
  for (const row of page) {
    const locator = decodeLocator(row.artifact_type, row.locator);
    const producer =
      locator.artifactType === 'command-receipt/v1'
        ? commandHistoryKind(locator.commandKindId)
        : locator.artifactType === 'outbox-event/v1'
          ? (
              await tx.query<{ type: string }>(
                'SELECT type FROM core.outbox WHERE partition_no=$1 AND position=$2 AND event_seq=$3 FOR SHARE',
                [home.partition_no, locator.position.toString(), locator.eventSeq],
              )
            ).rows[0]?.type
          : (
              await tx.query<{ owner: string | null }>(
                'SELECT owner FROM core.history_work WHERE partition_no=$1 AND work_id=$2 FOR SHARE',
                [home.partition_no, locator.workId],
              )
            ).rows[0]?.owner;
    if (!producer) return { state: 'pending', gap: `${family}:${row.artifact_type}:native-producer-unresolved` };
    if (
      !definition.sources.some((source) => source.artifactType === row.artifact_type && source.producer === producer)
    ) {
      const producerFamily = nativeHistoryProducerFamily(producer);
      if (producerFamily === family)
        return { state: 'pending', gap: `${family}:${row.artifact_type}:${producer}:historical-producer-missing` };
      // A namespace only identifies the expected owner. A different family can
      // take custody solely under the same installed registry, barrier and home.
      const foreign = (
        await tx.query<{ family: string }>(
          `SELECT d.family FROM core.history_family_definition d
            WHERE d.family<>$1 AND d.registry_digest=$2 AND (
              EXISTS (SELECT FROM core.history_family_enrollment e WHERE e.family=d.family
                AND e.account_route=$3 AND e.account_id=$4 AND e.partition_no=$5 AND e.partition_epoch=$6
                AND e.barrier_version=$7 AND e.barrier_at=$8 AND e.definition_digest=d.digest
                AND e.artifact_type=$9::text AND e.producer=$10::text
                AND d.sources @> jsonb_build_array(jsonb_build_object('artifactType',e.artifact_type,
                    'producer',e.producer,'version',e.producer_version)) FOR SHARE)
              OR ($11::boolean AND d.sources @> jsonb_build_array(jsonb_build_object(
                    'artifactType',$9::text,'producer',$10::text,'version',1))
                AND NOT EXISTS (SELECT FROM core.history_family_enrollment e
                  WHERE e.family=d.family AND e.account_route=$3 AND e.account_id=$4 AND e.partition_no=$5))
            ) LIMIT 2 FOR SHARE OF d`,
          [
            family,
            definition.registry_digest,
            barrier.accountRoute,
            barrier.accountId,
            home.partition_no,
            home.epoch,
            barrier.version,
            barrier.at,
            row.artifact_type,
            producer,
            cut.state === 'covered',
          ],
        )
      ).rows;
      if (foreign.length === 1 && (!producerFamily || producerFamily === foreign[0]!.family)) continue;
      return { state: 'pending', gap: `${family}:${row.artifact_type}:native-producer-unresolved` };
    }
    applicable = true;
    const roles = (
      await tx.query<{ account_route: number; account_id: string; roles: number }>(
        `SELECT account_route,account_id,roles FROM core.history_locator WHERE partition_no=$1 AND artifact_type=$2 AND locator=$3
       ORDER BY account_route,account_id LIMIT 65 FOR SHARE`,
        [home.partition_no, row.artifact_type, row.locator],
      )
    ).rows;
    if (
      roles.length > 64 ||
      !(await recordHistoryFamilyArtifactWatch(tx, barrier, {
        partition: home.partition_no,
        locator,
        accounts: roles.map((ref) => ({
          accountRoute: ref.account_route,
          accountId: ref.account_id,
          roles: ref.roles,
        })),
      }))
    )
      return { state: 'pending', gap: `${family}:${row.artifact_type}:receiving-custody` };
  }
  const last = page.at(-1);
  if (last && page.length === HISTORY_FAMILY_PAGE) {
    await tx.query(
      `UPDATE core.history_family_coverage SET current_partition=$4,artifact_type=$5,locator=$6,applicable=applicable OR $7
       WHERE family=$1 AND account_route=$2 AND account_id=$3`,
      [...key, home.partition_no, last.artifact_type, last.locator, applicable],
    );
  } else {
    await tx.query(
      `UPDATE core.history_family_coverage SET partition_cursor=$4,current_partition=NULL,artifact_type=NULL,locator=NULL,applicable=applicable OR $5
       WHERE family=$1 AND account_route=$2 AND account_id=$3`,
      [...key, home.partition_no, applicable],
    );
  }
  return { state: 'more' };
}
