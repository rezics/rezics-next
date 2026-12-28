import {
  isReadingFeedback,
  readingDifficulties,
  readingDnfReasons,
  readingFocuses,
  readingIntensities,
  readingMoods,
  readingPaces,
  readingWarnings,
  type ReadingFeedback,
  type ReadingSignals,
} from '@rezics/operations/reading-signals';
import type { Pool, PoolClient } from 'pg';
import {
  CommandUnavailableError,
  currentCommand,
  noEffect,
  runCommand,
  type CommandTransaction,
} from '../command/command.ts';
import { jsonObjectParameter } from '../database/json.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { partitionReadClientObservation } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { PARTITIONS, partitionOf } from '../route/route.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { requireRoute, workStepDeadline } from './collection-command-work.ts';
import adjust from './reading-totals-adjust.sql';
import apply from './reading-totals-apply.sql';
import read from './reading-totals-read.sql';
import source from './reading-totals-source.sql';

function contribution(feedback: ReadingFeedback | null): Record<string, number> {
  if (feedback === null) return {};
  if (!isReadingFeedback(feedback)) throw new TypeError('Invalid reading feedback contribution');
  const counts: Record<string, number> = { readers: 1 };
  for (const mood of feedback.moods ?? []) counts[`moods.${mood}`] = 1;
  for (const focus of feedback.focus ?? []) counts[`focus.${focus}`] = 1;
  for (const field of ['pace', 'difficulty', 'dnfReason'] as const) {
    if (feedback[field]) counts[`${field}.${feedback[field]}`] = 1;
  }
  if (feedback.warnings?.length === 0) counts.noWarnings = 1;
  for (const { warning, intensity } of feedback.warnings ?? []) counts[`warnings.${warning}.${intensity}`] = 1;
  return counts;
}

/** The account command supplies null for an absent or unshared report on either side. */
export async function adjustReadingTotals(
  tx: CommandTransaction,
  partition: number,
  subjectId: string,
  before: ReadingFeedback | null,
  after: ReadingFeedback | null,
): Promise<void> {
  if (before === null && after === null) return;
  if (currentCommand(tx).partition !== partition) throw new Error('Wrong reading totals source partition');
  const row = await nativeSourceQuery(tx, adjust, {
    partition_no: partition,
    subject_id: subjectId,
    removed: jsonObjectParameter(contribution(before)),
    added: jsonObjectParameter(contribution(after)),
  });
  if (!row || (row.created && before !== null)) throw new Error('Missing prior reading totals source');
}

/** A wake names a partition, never a reader. Release the source snapshot before entering the subject home. */
export async function syncReadingTotals(pool: Pool, partition: number, subjectId: string): Promise<void> {
  if (!Number.isInteger(partition) || partition < 0 || partition >= PARTITIONS)
    throw new RangeError('Invalid reading totals source partition');
  const route = requireRoute(subjectId);
  const deadline = workStepDeadline();
  const snapshot = await withReadTransaction(
    pool,
    async (client) => {
      const { partition: home } = await partitionReadClientObservation(client, partition);
      if (home.writeState !== 'active') throw new CommandUnavailableError('fenced', partition);
      const row = await source.run(client, { partition_no: partition, subject_id: subjectId });
      if (!row) throw new Error('Missing reading totals source');
      return { source_epoch: home.epoch, revision: row.revision, totals: jsonObjectParameter(row.totals) };
    },
    deadline,
  );
  await runCommand(pool, { maintenance: true, partition: partitionOf(route), deadline }, async (tx) => {
    const row = await nativeSourceQuery(tx, apply, {
      route,
      subject_id: subjectId,
      source_partition: partition,
      ...snapshot,
    });
    if (!row) return noEffect(null);
    if (row.created && row.replaced) throw new Error('Missing reading totals shard');
    return {
      value: null,
      events: [{ type: 'com.rezics.library.reading-totals.applied.v1', subject: subjectId, data: { subjectId } }],
    };
  });
}

/** Caller owns the current Subject disclosure check and the partition-bound read snapshot. */
export async function readReadingTotals(
  client: Pick<PoolClient, 'query'>,
  subjectId: string,
): Promise<Omit<ReadingSignals, 'creator'>> {
  const rows = await nativeSourceQuery(client, read, { route: requireRoute(subjectId), subject_id: subjectId });
  const totals = new Map<string, number>();
  for (const row of rows) {
    const amount = Number(row.amount);
    // Individual shards fit the public integer range. Their sum still has to fit.
    if (!row.metric || !Number.isSafeInteger(amount) || amount <= 0) throw new ProblemError('dependency_unavailable');
    totals.set(row.metric, amount);
  }
  function distribution<T extends string>(field: string, values: readonly T[]) {
    return values.flatMap((value) => {
      const count = totals.get(`${field}.${value}`);
      return count ? [{ value, count }] : [];
    });
  }
  return {
    subjectId,
    readers: totals.get('readers') ?? 0,
    moods: distribution('moods', readingMoods),
    pace: distribution('pace', readingPaces),
    difficulty: distribution('difficulty', readingDifficulties),
    focus: distribution('focus', readingFocuses),
    dnfReason: distribution('dnfReason', readingDnfReasons),
    noWarnings: totals.get('noWarnings') ?? 0,
    warnings: readingWarnings.flatMap((warning) =>
      distribution(`warnings.${warning}`, readingIntensities).map(({ value, count }) => ({
        warning,
        intensity: value,
        count,
      })),
    ),
  };
}
