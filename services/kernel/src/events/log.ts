import type { Pool, PoolClient } from 'pg';
import { preparedStatementClient } from '../database/native-source-query.ts';
import readProjectionSuffix from './read-projection-suffix.sql';
import { lookupEventType } from './catalogue.ts';
import { discardConnection, withConnection } from '../database/pool.ts';
import advanceCheckpoint from './advance-checkpoint.sql';
import compareAdvanceCheckpoint from './compare-advance-checkpoint.sql';
import ensureCheckpoint from './ensure-checkpoint.sql';
import readLog from './read-log.sql';
import { advanceScheduledCheckpoint, isScheduledRelay } from './scheduled-checkpoints.ts';

export { EVENT_TYPES } from './catalogue.ts';

export const BATCH_ENVELOPES = 64;

export type CloudEvent = {
  specversion: '1.0';
  id: string;
  source: string;
  type: string;
  subject?: string;
  time: string;
  datacontenttype: 'application/json';
  sequence: string;
  data: unknown;
};

export type Envelope = { partition: number; epoch: number; position: bigint; events: CloudEvent[] };
export type StopReason = 'gap' | 'epoch' | 'unknown_type' | 'invalid_data';
export type BatchResult =
  | { status: 'busy' }
  | { status: 'read'; envelopes: number; position: bigint }
  | { status: 'stopped'; reason: StopReason; envelopes: number; position: bigint };

type LogRow = {
  head_epoch: number | null;
  position: bigint | null;
  event_seq: number | null;
  event_count: number | null;
  epoch: number | null;
  id: string | null;
  type: string | null;
  subject: string | null;
  data: unknown;
  time: string | null;
  payload_state: string | null;
};

type EnvelopeGroup = { position: bigint; rows: LogRow[] };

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

function stop(reason: StopReason, envelopes: number, position: bigint): BatchResult {
  return { status: 'stopped', reason, envelopes, position };
}

function parseRows(
  rows: LogRow[],
  partition: number,
  checkpoint: { epoch: number | null; position: bigint },
): {
  envelopes: Envelope[];
  reason?: StopReason;
} {
  const groups: EnvelopeGroup[] = [];
  for (const row of rows) {
    if (row.position === null) continue;
    const rowPosition = BigInt(row.position);
    let group = groups.at(-1);
    if (!group || group.position !== rowPosition) {
      group = { position: rowPosition, rows: [] };
      groups.push(group);
    }
    if (row.event_seq !== null) group.rows.push(row);
  }
  const envelopes: Envelope[] = [];
  let expectedEpoch = checkpoint.epoch;
  let reason: StopReason | undefined;
  for (const group of groups) {
    const groupRows = group.rows;
    const count = groupRows[0]?.event_count;
    if (
      groupRows.length === 0 ||
      count == null ||
      groupRows.length !== count ||
      groupRows.some((row, index) => row.event_count !== count || row.event_seq !== index)
    ) {
      reason = 'gap';
      break;
    }
    const envelopeEpoch = groupRows[0]!.epoch;
    if (envelopeEpoch === null || groupRows.some((row) => row.epoch !== envelopeEpoch)) {
      reason = 'epoch';
      break;
    }
    expectedEpoch ??= envelopeEpoch;
    if (groupRows.some((row) => row.epoch !== expectedEpoch)) {
      reason = 'epoch';
      break;
    }
    const events: CloudEvent[] = [];
    for (const row of groupRows) {
      const validator = row.type === null ? undefined : lookupEventType(row.type);
      if (!validator) {
        reason = 'unknown_type';
        break;
      }
      const minimized = row.payload_state === 'minimized';
      if (
        (row.payload_state !== 'present' && !minimized) ||
        (minimized
          ? row.subject !== null ||
            typeof row.data !== 'object' ||
            row.data === null ||
            Array.isArray(row.data) ||
            Object.keys(row.data).length !== 0
          : !validator.Check(row.data))
      ) {
        reason = 'invalid_data';
        break;
      }
      events.push({
        specversion: '1.0',
        id: row.id!,
        source: `urn:rezics:log:${partition}.${envelopeEpoch}`,
        type: minimized ? 'com.rezics.history.minimized.v1' : row.type!,
        ...(row.subject === null ? {} : { subject: row.subject }),
        time: row.time!,
        datacontenttype: 'application/json',
        sequence: group.position.toString().padStart(19, '0'),
        data: row.data,
      });
    }
    if (reason) break;
    envelopes.push({ partition, epoch: envelopeEpoch, position: group.position, events });
  }
  return { envelopes, ...(reason === undefined ? {} : { reason }) };
}

export type ProjectionSuffix = { partition: number; epoch: number; after: bigint; through: bigint };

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
  const { rows } = await client.query<LogRow & { partition_no: number }>({
    name: 'events_projection_suffixes_v1',
    text: readProjectionSuffix.sql,
    values: [
      suffixes.map(({ partition }) => partition),
      suffixes.map(({ epoch }) => epoch),
      suffixes.map(({ after }) => String(after)),
      suffixes.map(({ through }) => String(through)),
      BATCH_ENVELOPES + 1,
    ],
  });
  if (rows.length > BATCH_ENVELOPES || rows.some((row) => row.data === null)) return false;
  const byHome = Map.groupBy(rows, (row) => row.partition_no);
  return suffixes.every(({ partition, epoch, after, through }) => {
    const { envelopes, reason } = parseRows(byHome.get(partition) ?? [], partition, { epoch, position: after });
    // The SQL range is closed at its requested end. Prove one complete envelope per position.
    return !reason && BigInt(envelopes.length) === through - after && noEffects(envelopes);
  });
}

export function readUnaffectingProjectionSuffix(
  client: PoolClient,
  partition: number,
  epoch: number,
  after: bigint,
  through: bigint,
  noEffects: (envelopes: readonly Envelope[]) => boolean,
): Promise<boolean> {
  return readUnaffectingProjectionSuffixes(client, [{ partition, epoch, after, through }], noEffects);
}

function validateOptions(options: { consumer: string; envelopes?: number }): number {
  const limit = options.envelopes ?? BATCH_ENVELOPES;
  if (!Number.isInteger(limit) || limit < 1 || limit > BATCH_ENVELOPES)
    throw new RangeError(`envelopes must be an integer from 1 to ${BATCH_ENVELOPES}`);
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(options.consumer)) throw new RangeError('consumer name is invalid');
  return limit;
}

type ReadOptions = {
  consumer: string;
  partition: number;
  envelopes?: number;
  observe?: (progress: ProjectionProgress) => void;
  noEffects?: (envelopes: readonly Envelope[]) => boolean;
  /** This classifier can run before checkpoint admission and again if an applicable page is re-read. */
  classifyBeforeLock?: true;
};

async function readSnapshot(pool: Pool, options: ReadOptions) {
  const limit = validateOptions(options);
  const key = { partition_no: options.partition, consumer: options.consumer };
  const read = (client: PoolClient, lock = true) => {
    // The locked and read-only scans have different plans on an enrolled home.
    const reader = preparedStatementClient(
      client,
      readLog['~standard'].query.text,
      lock ? 'events_locked_relay_log_v1' : 'events_read_relay_log_v1',
    );
    return readLog.run(reader, { ...key, envelopes: limit, lock_checkpoint: lock });
  };
  return withConnection(pool, async (client) => {
    if (options.classifyBeforeLock && options.noEffects && !options.observe && isScheduledRelay(pool)) {
      const observed = await read(client, false);
      const first = observed[0];
      if (first) {
        const checkpoint = { epoch: first.checkpoint_epoch, position: first.checkpoint_position };
        const parsed = parseRows(observed, options.partition, checkpoint);
        // Only a validated effect-free prefix can proceed directly to the native checkpoint CAS.
        // Applicable events are read again under their checkpoint lock before external work.
        if (parsed.envelopes.length && options.noEffects(parsed.envelopes))
          return { checkpoint, ...parsed, rows: undefined, advanced: false, noEffects: true };
      }
    }
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    try {
      let rows = await read(client);
      const enrollment = rows.length === 0;
      if (enrollment) {
        await ensureCheckpoint.run(client, key);
        rows = await read(client);
      }
      const first = rows[0];
      if (!first) {
        await client.query('COMMIT');
        return undefined;
      }
      const checkpoint = { epoch: first.checkpoint_epoch, position: first.checkpoint_position };
      const parsed = parseRows(rows, options.partition, checkpoint);
      const last = parsed.envelopes.at(-1);
      const noEffects = !!(last && !options.observe && options.noEffects?.(parsed.envelopes));
      // On an enrolled home, a scheduler can share the durable CAS with other
      // consumers. Release the checkpoint lock before submitting that advance.
      const advanced = noEffects && (enrollment || !isScheduledRelay(pool));
      if (advanced && last) await advanceCheckpoint.run(client, { ...key, epoch: last.epoch, position: last.position });
      // SELECT FOR UPDATE generates WAL. Abort lock-only snapshots before applying
      // outside the checkout. Enrollment and progress must commit durably.
      await client.query(enrollment || advanced ? 'COMMIT' : 'ROLLBACK');
      return { checkpoint, ...parsed, rows: options.observe ? rows : undefined, advanced, noEffects };
    } catch (error) {
      return rollbackEventTransaction(client, error);
    }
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
    await ensureCheckpoint.run(client, { partition_no: options.partition, consumer: options.consumer });
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    try {
      const rows = await readLog.run(client, {
        partition_no: options.partition,
        consumer: options.consumer,
        envelopes: limit,
        lock_checkpoint: true,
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
    apply: (envelopes: readonly Envelope[]) => Promise<void>;
    envelopes?: number;
    observe?: (progress: ProjectionProgress) => void;
    /** Recognize a validated batch with no apply effects for this consumer. */
    noEffects?: (envelopes: readonly Envelope[]) => boolean;
    /** Opt into read-only scheduled classification, including while another consumer holds the checkpoint. */
    classifyBeforeLock?: true;
  },
): Promise<BatchResult> {
  options.observe?.({ stage: 'read' });
  const snapshot = await readSnapshot(pool, options);
  if (!snapshot) {
    options.observe?.({ stage: 'read_busy' });
    return { status: 'busy' };
  }
  const { checkpoint, envelopes, reason, rows } = snapshot;
  const position = envelopes.at(-1)?.position ?? checkpoint.position;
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
    if (!snapshot.noEffects) await options.apply(envelopes);
    const last = envelopes.at(-1)!;
    options.observe?.({ stage: 'checkpoint' });
    const scheduled = advanceScheduledCheckpoint(pool, {
      partition: options.partition,
      consumer: options.consumer,
      previous: checkpoint,
      next: last,
    });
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
    options.observe?.({ stage: advanced ? 'checkpoint_advanced' : 'checkpoint_busy' });
    if (!advanced) return { status: 'busy' };
  }
  if (reason) return stop(reason, envelopes.length, position);
  return { status: 'read', envelopes: envelopes.length, position };
}
