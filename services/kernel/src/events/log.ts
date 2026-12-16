import readProjectionSuffix from './read-projection-suffix.sql';
import type { Pool, PoolClient } from 'pg';
import { isPostgresServerError } from '../database/bounded-read-lifetime.ts';
import { MAX_COMMAND_EVENTS } from '../command/command.ts';
import { takeOpening } from './change-page.ts';
import { parseRows, type LogRow, type Envelope, type StopReason } from './validated-log.ts';
import { discardConnection, withConnection } from '../database/pool.ts';
import { preparedStatementClient } from '../database/native-source-query.ts';
import advanceCheckpoint from './advance-checkpoint.sql';
import compareAdvanceCheckpoint from './compare-advance-checkpoint.sql';
import ensureCheckpoint from './ensure-checkpoint.sql';
import readLog from './read-log.sql';
import readLogCohort from './read-log-cohort.sql';
import {
  advanceProjectedCheckpoint,
  advanceScheduledCheckpoint,
  isScheduledRelay,
  tryAdvanceCheckpoint,
} from './scheduled-checkpoints.ts';

export { parseRows, type CloudEvent, type Envelope, type LogRow, type StopReason } from './validated-log.ts';
export { EVENT_TYPES } from './catalogue.ts';

export const BATCH_ENVELOPES = 64;
const MAX_MAINTENANCE_ENVELOPES = 4;
const COHORT_HOMES = 4;
const COHORT_ENVELOPES = 4;
const COHORT_EVENTS_PER_HOME = 16;
const MAX_OUTBOX_POSITION = 9223372036854775807n;

export type BatchResult =
  | { status: 'busy' }
  | { status: 'read'; envelopes: number; position: bigint }
  | { status: 'stopped'; reason: StopReason; envelopes: number; position: bigint };

function logPoint(row: LogRow) {
  return { epoch: row.epoch, position: String(row.position), eventSeq: row.event_seq, eventId: row.id, type: row.type };
}

export type ProjectionProgress =
  | { stage: 'read' | 'read_busy' | 'checkpoint' | 'checkpoint_busy' | 'checkpoint_advanced' }
  | {
      stage: 'released';
      checkpoint: string;
      readThrough: string;
      validatedThrough: string;
      first?: ReturnType<typeof logPoint>;
      blocked?: ReturnType<typeof logPoint>;
      reason?: StopReason;
    };

/** Observe the normal projection path without selecting the diagnostic read path. */
export type ProjectionTrace =
  | {
      phase: 'read' | 'read_busy' | 'apply' | 'apply_complete' | 'checkpoint' | 'checkpoint_busy';
    }
  | { phase: 'checkpoint_advanced'; committedThrough?: string }
  | {
      phase: 'read_complete';
      checkpointBefore: string;
      checkpointEpoch: number | null;
      firstValidated: string | null;
      validatedThrough: string;
      validatedEpoch: number | null;
      envelopes: number;
      fastCheckpointCommitted: boolean;
      reason?: StopReason;
    };

function stop(reason: StopReason, envelopes: number, position: bigint): BatchResult {
  return { status: 'stopped', reason, envelopes, position };
}

export type ProjectionSuffix = { partition: number; epoch: number; after: bigint; through: bigint };

async function projectionSuffixRows(
  client: Pick<PoolClient, 'query'>,
  suffixes: readonly ProjectionSuffix[],
  maximum: number,
  projectorPayload = false,
) {
  return (
    await client.query<LogRow & { partition_no: number }>({
      name: 'events_projection_suffixes_v2',
      text: readProjectionSuffix.sql,
      values: [
        suffixes.map(({ partition }) => partition),
        suffixes.map(({ epoch }) => epoch),
        suffixes.map(({ after }) => String(after)),
        suffixes.map(({ through }) => String(through)),
        maximum + 1,
        projectorPayload,
      ],
    })
  ).rows;
}

/** Read one complete envelope from its active owner without establishing consumer coverage.
 * Projectors can load compressed payloads in this exact envelope.
 */
export async function readCommittedProjectionEnvelope(
  client: Pick<PoolClient, 'query'>,
  { partition, epoch, position }: { partition: number; epoch: number; position: bigint },
  maximum: number,
  payload: 'inline' | 'projector' = 'inline',
): Promise<Envelope | undefined> {
  if (position <= 0n || !Number.isInteger(maximum) || maximum < 1 || maximum > BATCH_ENVELOPES) return;
  const after = position - 1n;
  const rows = await projectionSuffixRows(
    client,
    [{ partition, epoch, after, through: position }],
    maximum,
    payload === 'projector',
  );
  if (rows.length > maximum || rows.some((row) => row.data === null)) return;
  const { envelopes, reason } = parseRows(rows, partition, { epoch, position: after });
  if (!reason && envelopes.length === 1 && envelopes[0]!.position === position) return envelopes[0];
}

/** Read a bounded, contiguous page without certifying consumer coverage. */
export async function readProjectorEnvelopePage(client: Pick<PoolClient, 'query'>, suffix: ProjectionSuffix) {
  if (suffix.after <= 0n || suffix.through <= suffix.after) return [];
  const rows = await projectionSuffixRows(client, [suffix], BATCH_ENVELOPES, true);
  const first = rows[0];
  if (first?.event_count && first.event_count > BATCH_ENVELOPES && first.event_count <= MAX_COMMAND_EVENTS) {
    // A single authoring command can exceed the shared page budget. Keep the envelope atomic.
    const through = suffix.after + 1n;
    rows.splice(
      0,
      rows.length,
      ...(await projectionSuffixRows(client, [{ ...suffix, through }], first.event_count, true)),
    );
  } else if (rows.length > BATCH_ENVELOPES) {
    rows.length = BATCH_ENVELOPES;
  }
  const { envelopes } = parseRows(rows, suffix.partition, { epoch: suffix.epoch, position: suffix.after });
  const gap = envelopes.findIndex(({ position }, index) => position !== suffix.after + BigInt(index + 1));
  return gap === -1 ? envelopes : envelopes.slice(0, gap);
}

type ProjectionRow = LogRow & { partition_no: number };
export type InlineProjectionSuffix = {
  after: string;
  rows: Array<Omit<ProjectionRow, 'position'> & { position: string }> | null;
};

/** One home, one owner statement. Use only trusted SQL expressions.
 * The same ordered source, probe limit and payload restrictions apply.
 * Return both bigint positions as strings across the JSON boundary. */
export function inlineProjectionSuffixSql(home: string, epoch: string, through: string, consumer: string) {
  const args = [
    `ARRAY[${home}]`,
    `ARRAY[${epoch}]`,
    'ARRAY[progress.position]',
    `ARRAY[${through}]`,
    String(BATCH_ENVELOPES + 1),
    'false',
  ];
  const select = readProjectionSuffix.sql
    .trim()
    .replace(/;$/, '')
    .replace(/\$(\d+)\b/g, (_, n: string) => {
      const arg = args[Number(n) - 1];
      if (!arg) throw new TypeError('Unknown projection suffix operand');
      return arg;
    });
  return `SELECT jsonb_build_object('after',progress.position::text,'rows',(
      SELECT jsonb_agg(to_jsonb(entry) || jsonb_build_object('position',entry.position::text)
        ORDER BY entry.position,entry.event_seq)
      FROM (${select}) entry))
    FROM core.consumer_checkpoint progress
    WHERE progress.partition_no=${home} AND progress.epoch=${epoch} AND progress.consumer=${consumer}
      AND progress.position>0 AND (${through})-progress.position BETWEEN 1 AND ${BATCH_ENVELOPES}
    LIMIT 1`;
}

export function inlineProjectionUnaffected(
  input: InlineProjectionSuffix | null,
  partition: number,
  epoch: number,
  through: bigint,
  noEffects: (envelopes: readonly Envelope[]) => boolean,
) {
  if (!input?.rows) return false;
  const after = BigInt(input.after);
  if (after <= 0n || through <= after || through - after > BigInt(BATCH_ENVELOPES)) return false;
  const rows = input.rows.map((row) => ({ ...row, position: BigInt(row.position) }));
  return validateUnaffectingProjectionSuffixes(rows, [{ partition, epoch, after, through }], noEffects);
}

/** Certify complete per-home suffixes on one snapshot within a single shared event budget. */
export async function readUnaffectingProjectionSuffixes(
  client: Pick<PoolClient, 'query'>,
  suffixes: readonly ProjectionSuffix[],
  noEffects: (envelopes: readonly Envelope[]) => boolean,
): Promise<boolean> {
  const homes = new Set<number>();
  let total = 0n;
  for (const { partition, after, through } of suffixes) {
    if (homes.has(partition)) return false;
    homes.add(partition);
    if (after <= 0n || through <= after) return false;
    total += through - after;
    if (total > BigInt(BATCH_ENVELOPES)) return false;
  }
  if (!suffixes.length) return true;
  const rows = await projectionSuffixRows(client, suffixes, BATCH_ENVELOPES);
  return validateUnaffectingProjectionSuffixes(rows, suffixes, noEffects);
}

function validateUnaffectingProjectionSuffixes(
  rows: ProjectionRow[],
  suffixes: readonly ProjectionSuffix[],
  noEffects: (envelopes: readonly Envelope[]) => boolean,
) {
  if (rows.length > BATCH_ENVELOPES || rows.some((row) => row.data === null)) return false;
  const byHome = Map.groupBy(rows, (row) => row.partition_no);
  return suffixes.every(({ partition, epoch, after, through }) => {
    const { envelopes, reason } = parseRows(byHome.get(partition) ?? [], partition, { epoch, position: after });
    // The SQL range is closed at its requested end. Prove one complete envelope per position.
    return !reason && BigInt(envelopes.length) === through - after && noEffects(envelopes);
  });
}

function validateOptions(options: { consumer: string; envelopes?: number }): number {
  const limit = options.envelopes ?? BATCH_ENVELOPES;
  if (!Number.isInteger(limit) || limit < 1 || limit > BATCH_ENVELOPES)
    throw new RangeError(`envelopes must be an integer from 1 to ${BATCH_ENVELOPES}`);
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(options.consumer)) throw new RangeError('consumer name is invalid');
  return limit;
}

type CheckpointLogRow = LogRow & { checkpoint_epoch: number | null; checkpoint_position: bigint };

function captureCheckpointLog(rows: CheckpointLogRow[], partition: number) {
  const first = rows[0];
  if (!first) return undefined;
  const checkpoint = { epoch: first.checkpoint_epoch, position: first.checkpoint_position };
  return { checkpoint, ...parseRows(rows, partition, checkpoint), rows };
}

type LogSnapshot = NonNullable<ReturnType<typeof captureCheckpointLog>>;
export type RelayIntake = (partition: number, limit: number) => Promise<LogSnapshot | undefined> | undefined;
type CohortLogRow = Omit<CheckpointLogRow, 'checkpoint_position' | 'position'> & {
  partition_no: number;
  checkpoint_position: string;
  position: string | null;
};

/** Coalesce ready work already holding its own scheduler grant. Never wait for
 * another home to become ready, and return uncaptured homes to ordinary intake. */
export function createProjectionIntake(pool: Pool, consumer: string): RelayIntake {
  type Participant = (snapshot: LogSnapshot | undefined) => void;
  type Cohort = Map<number, Participant>;
  const pending = new Map<number, Cohort>();

  async function readCohort(limit: number, cohort: Cohort) {
    if (pending.get(limit) === cohort) pending.delete(limit);
    if (cohort.size === 1) {
      for (const resolve of cohort.values()) resolve(undefined);
      return;
    }
    try {
      const { rows } = await withConnection(pool, (client) =>
        client.query<CohortLogRow>({
          name: 'events_read_ready_log_cohort_v2',
          text: readLogCohort.sql,
          values: [[...cohort.keys()], consumer, limit, COHORT_EVENTS_PER_HOME, client.getTransactionStatus() === 'I'],
        }),
      );
      const homes = Map.groupBy(rows, (row) => row.partition_no);
      for (const [partition, resolve] of cohort) {
        const local = homes.get(partition);
        // The sentinel and omitted payloads may leave an incomplete envelope.
        // Re-read only this home through the full ordinary path in that case.
        if (
          !local ||
          local.length > COHORT_EVENTS_PER_HOME ||
          local.some((row) => row.id !== null && row.data === null)
        ) {
          resolve(undefined);
          continue;
        }
        resolve(
          captureCheckpointLog(
            local.map((row) => ({
              ...row,
              checkpoint_position: BigInt(row.checkpoint_position),
              position: row.position === null ? null : BigInt(row.position),
            })),
            partition,
          ),
        );
      }
    } catch {
      // The shared read had no receiver or checkpoint effect. Each unresolved
      // participant still owns its ordinary intake under its original grant.
      for (const resolve of cohort.values()) resolve(undefined);
    }
  }

  return (partition, limit) => {
    if (!isScheduledRelay(pool)) return undefined;
    const size = Math.min(limit, COHORT_ENVELOPES);
    let cohort = pending.get(size);
    if (!cohort || cohort.size >= COHORT_HOMES || cohort.has(partition)) {
      const next: Cohort = new Map();
      pending.set(size, next);
      queueMicrotask(() => void readCohort(size, next));
      cohort = next;
    }
    const selected = cohort;
    return new Promise((resolve) => selected.set(partition, resolve));
  };
}

// Enroll in autocommit so the lock timeout ends before any read or apply.
async function enrollCheckpoint(client: PoolClient, key: { partition_no: number; consumer: string }) {
  try {
    await ensureCheckpoint.run(client, key);
    return true;
  } catch (error) {
    if (isPostgresServerError(error) && error.code === '55P03') return false;
    throw error;
  }
}

async function readCheckpointLog(client: PoolClient, consumer: string, partition: number, limit: number) {
  const key = { partition_no: partition, consumer };
  const reader = preparedStatementClient(client, readLog['~standard'].query.text, 'events_checkpoint_log_v2');
  // The only effect of this SELECT is a temporary tuple lock. Never carry
  // its local commit policy into enrollment, application or progress.
  const read = () => readLog.run(reader, { ...key, envelopes: limit, released: client.getTransactionStatus() === 'I' });
  let rows = await read();
  if (rows.length === 0) {
    // A competing insert can commit after the first statement's snapshot.
    // Enroll if needed, then observe its committed position or a still-locked row.
    if (!(await enrollCheckpoint(client, key))) return;
    rows = await read();
  }
  return captureCheckpointLog(rows, partition);
}

async function readSnapshot(
  pool: Pool,
  options: {
    consumer: string;
    partition: number;
    envelopes?: number;
    observe?: (progress: ProjectionProgress) => void;
    noEffects?: (envelopes: readonly Envelope[]) => boolean;
    prefixLength?: (envelopes: readonly Envelope[]) => number;
    intake?: RelayIntake;
  },
) {
  const limit = validateOptions(options);
  const { consumer, partition } = options;
  const opening = options.intake && !options.observe && takeOpening(pool, consumer, partition, options.intake, limit);
  const queued = !opening && options.intake?.(partition, limit);
  const captured = opening || (queued && (await queued));
  const finish = async (snapshot: LogSnapshot, client?: PoolClient) => {
    // Keep an ordinary diagnostic or a known stop intact. For a complete
    // native read, an owner may select a smaller nonempty leading batch.
    if (options.prefixLength && !options.observe && !snapshot.reason && snapshot.envelopes.length > 1) {
      const length = options.prefixLength(snapshot.envelopes);
      if (!Number.isInteger(length) || length < 1 || length > snapshot.envelopes.length)
        throw new RangeError('Invalid selected envelope count');
      if (length < snapshot.envelopes.length)
        snapshot = { ...snapshot, envelopes: snapshot.envelopes.slice(0, length) };
    }
    const last = snapshot.envelopes.at(-1);
    let advanced = false;
    if (last && !options.observe && options.noEffects?.(snapshot.envelopes)) {
      // The outbox read released its checkpoint lock. Commit only from the observed epoch and position.
      const change = { partition, consumer, previous: snapshot.checkpoint, next: last };
      advanced = client
        ? await tryAdvanceCheckpoint(client, change)
        : (await advanceProjectedCheckpoint(pool, change)) !== undefined;
      if (!advanced) return undefined;
    }
    return { ...snapshot, advanced, rows: options.observe ? snapshot.rows : undefined };
  };
  if (captured) return finish(captured);
  return withConnection(pool, async (client) => {
    const snapshot = await readCheckpointLog(client, consumer, partition, limit);
    return snapshot && finish(snapshot, client);
  });
}

async function rollbackEventTransaction(client: PoolClient, error: unknown): Promise<never> {
  try {
    await client.query('ROLLBACK');
  } catch (rollbackError) {
    discardConnection(
      client,
      rollbackError instanceof Error
        ? rollbackError
        : new Error('Event transaction rollback failed', { cause: rollbackError }),
    );
  }
  throw error;
}

/**
 * Reads and applies one short transactional batch. `apply` runs inside the open transaction, whose
 * session becomes idle in a transaction after five seconds, so effects should only record or enqueue work.
 */
export async function readBatch(
  pool: Pool,
  options: {
    consumer: string;
    partition: number;
    apply: (envelopes: readonly Envelope[]) => Promise<void>;
    envelopes?: number;
  },
): Promise<BatchResult> {
  return withConnection(pool, async (client) => {
    const limit = validateOptions(options);
    if (!(await enrollCheckpoint(client, { partition_no: options.partition, consumer: options.consumer })))
      return { status: 'busy' };
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    try {
      const rows = await readLog.run(client, {
        partition_no: options.partition,
        consumer: options.consumer,
        envelopes: limit,
        released: false,
      });
      const first = rows[0];
      if (!first) {
        await client.query('COMMIT');
        return { status: 'busy' };
      }
      const position = first.checkpoint_position;
      const { envelopes, reason } = parseRows(rows, options.partition, { epoch: first.checkpoint_epoch, position });

      if (envelopes.length > 0) {
        await options.apply(envelopes);
        const last = envelopes.at(-1)!;
        await advanceCheckpoint.run(client, {
          partition_no: options.partition,
          consumer: options.consumer,
          epoch: last.epoch,
          position: last.position,
        });
      }
      await client.query('COMMIT');
      if (reason) return stop(reason, envelopes.length, envelopes.at(-1)?.position ?? position);
      return { status: 'read', envelopes: envelopes.length, position: envelopes.at(-1)?.position ?? position };
    } catch (error) {
      return rollbackEventTransaction(client, error);
    }
  });
}

/** Reads a batch, releases the connection before applying it, then compare-and-sets its checkpoint. */
export async function projectBatch(
  pool: Pool,
  options: {
    consumer: string;
    partition: number;
    /** Return a prefix length when a durable operation must resume before the rest can be applied. */
    apply: (envelopes: readonly Envelope[]) => Promise<void | { appliedEnvelopes: number }>;
    envelopes?: number;
    observe?: (progress: ProjectionProgress) => void;
    trace?: (progress: ProjectionTrace) => void;
    /** Recognize a validated batch with no apply effects for this consumer. */
    noEffects?: (envelopes: readonly Envelope[]) => boolean;
    /** Select a leading obligation before classification, tracing or owner apply. */
    prefixLength?: (envelopes: readonly Envelope[]) => number;
    /** An empty singleton event owned by this consumer that can extend a successful checkpoint. */
    checkpointMaintenanceEvent?: string;
    intake?: RelayIntake;
  },
): Promise<BatchResult> {
  const { trace } = options;
  trace?.({ phase: 'read' });
  options.observe?.({ stage: 'read' });
  const snapshot = await readSnapshot(pool, options);
  if (!snapshot) {
    options.observe?.({ stage: 'read_busy' });
    trace?.({ phase: 'read_busy' });
    return { status: 'busy' };
  }
  const { checkpoint, envelopes, reason, rows } = snapshot;
  let position = envelopes.at(-1)?.position ?? checkpoint.position;
  let applied = envelopes.length;
  if (trace) {
    const first = envelopes[0];
    trace({
      phase: 'read_complete',
      checkpointBefore: String(checkpoint.position),
      checkpointEpoch: checkpoint.epoch,
      firstValidated: first ? String(first.position) : null,
      validatedThrough: String(position),
      validatedEpoch: first && envelopes.every(({ epoch }) => epoch === first.epoch) ? first.epoch : null,
      envelopes: envelopes.length,
      fastCheckpointCommitted: snapshot.advanced,
      ...(reason ? { reason } : {}),
    });
  }
  if (rows && options.observe) {
    const first = rows[0];
    const blocked = reason && rows.find((row) => row.position !== null && BigInt(row.position) > position);
    options.observe({
      stage: 'released',
      checkpoint: String(checkpoint.position),
      readThrough: String(rows.at(-1)?.position ?? checkpoint.position),
      validatedThrough: String(position),
      ...(first && first.position !== null ? { first: logPoint(first) } : {}),
      ...(blocked ? { blocked: logPoint(blocked) } : {}),
      ...(reason ? { reason } : {}),
    });
  }
  if (envelopes.length > 0 && !snapshot.advanced) {
    trace?.({ phase: 'apply' });
    const result = await options.apply(envelopes);
    applied = result?.appliedEnvelopes ?? envelopes.length;
    if (!Number.isInteger(applied) || applied < 0 || applied > envelopes.length)
      throw new RangeError('Invalid applied envelope count');
    trace?.({ phase: 'apply_complete' });
    if (applied === 0) return { status: 'busy' };
    const last = envelopes[applied - 1]!;
    position = last.position;
    options.observe?.({ stage: 'checkpoint' });
    trace?.({ phase: 'checkpoint' });
    const advance = { partition: options.partition, consumer: options.consumer, previous: checkpoint, next: last };
    const maintenanceLimit = Math.min(
      MAX_MAINTENANCE_ENVELOPES,
      (options.envelopes ?? BATCH_ENVELOPES) - envelopes.length,
    );
    const maintenanceEvent = options.checkpointMaintenanceEvent;
    let committed: bigint | undefined;
    // An invalid captured envelope already establishes where to stop.
    if (
      maintenanceEvent &&
      applied === envelopes.length &&
      !reason &&
      maintenanceLimit > 0 &&
      last.position + BigInt(maintenanceLimit) <= MAX_OUTBOX_POSITION
    ) {
      committed = await advanceProjectedCheckpoint(pool, {
        ...advance,
        maintenance: { event: maintenanceEvent, limit: maintenanceLimit },
      });
    } else {
      const scheduled = advanceScheduledCheckpoint(pool, advance);
      const advanced = scheduled
        ? await scheduled
        : (
            await withConnection(pool, async (client) =>
              compareAdvanceCheckpoint.run(client, {
                partition_no: options.partition,
                consumer: options.consumer,
                expected_epoch: checkpoint.epoch ?? 0,
                expected_epoch_is_null: checkpoint.epoch === null,
                expected_position: checkpoint.position,
                next_epoch: last.epoch,
                next_position: last.position,
              }),
            )
          ).length > 0;
      if (advanced) committed = last.position;
    }
    const advanced = committed !== undefined;
    options.observe?.({ stage: advanced ? 'checkpoint_advanced' : 'checkpoint_busy' });
    if (committed === undefined) {
      trace?.({ phase: 'checkpoint_busy' });
      return { status: 'busy' };
    }
    if (committed > position) {
      trace?.({ phase: 'checkpoint_advanced', committedThrough: String(committed) });
      return { status: 'read', envelopes: envelopes.length + Number(committed - position), position: committed };
    }
    trace?.({ phase: 'checkpoint_advanced' });
  }
  if (reason && applied === envelopes.length) return stop(reason, applied, position);
  return { status: 'read', envelopes: applied, position };
}
