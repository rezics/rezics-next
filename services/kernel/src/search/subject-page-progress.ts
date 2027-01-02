import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readUnaffectingProjectionSuffixes, type ProjectionSuffix } from '../events/log.ts';
import { SUBJECT_PAGE_WORK_COMMITTED } from '../semantic/events.ts';
import { readPartitions } from '../partition/partition.ts';
import type { RetainedSearchContinuation } from './cursor.ts';
import { decode, encode } from './public-filter-codec.ts';
import { withScopePreparationConnection } from './scope-preparation-store.ts';
import { subjectPartition } from './source.ts';
import read from './subject-page-progress-read.sql';
import save from './subject-page-progress-save.sql';
import reset from './subject-page-progress-reset.sql';

type Cut = readonly [home: number, epoch: number, position: string];
type Progress = { continuation: string; ids: string[]; cuts: Cut[] };
type Prior = {
  home: number;
  observation: string;
  previous: string;
  continuation: RetainedSearchContinuation;
  ids: string[];
  cuts: Cut[];
};
export type SubjectPageSettlement = {
  suggestion: boolean;
  request: string;
  previous: string | null;
  progress: string | null;
  cuts: readonly Cut[];
};

const restart = () => new ProblemError('search_restart_required');

/** A proof of unchanged supporting rows, never permission to show a saved Subject.
 * One point per distinct contributing home, bounded by the 4,096 native homes even for a long run.
 */
async function positions(client: PoolClient, homes: readonly number[]): Promise<Cut[]> {
  const rows = await readPartitions(client, homes);
  if (rows.length !== homes.length || rows.some((row) => row.writeState !== 'active')) throw restart();
  return rows.map(({ partitionNo, epoch, position }) => [partitionNo, epoch, String(position)]);
}

async function currentCuts(client: PoolClient, cuts: readonly Cut[]): Promise<Cut[] | undefined> {
  const actual = await positions(
    client,
    cuts.map(([home]) => home),
  );
  const byHome = new Map(actual.map((row) => [row[0], row]));
  const suffixes: ProjectionSuffix[] = [];
  for (const [home, epoch, position] of cuts) {
    const row = byHome.get(home);
    if (!row || row[1] !== epoch) return;
    if (row[2] !== position)
      suffixes.push({ partition: home, epoch, after: BigInt(position), through: BigInt(row[2]) });
  }
  // A hot Subject-page publisher can move the same home on every turn. Its work cursor
  // never edits a Subject or link. Prove a complete, bounded suffix before advancing a cut.
  if (
    suffixes.length &&
    !(await readUnaffectingProjectionSuffixes(client, suffixes, (envelopes) =>
      envelopes.every(({ partition, events }) => {
        const event = events[0];
        if (events.length !== 1 || !event || event.subject !== undefined || event.type !== SUBJECT_PAGE_WORK_COMMITTED)
          return false;
        const data = event.data as { partition?: number; kind?: string };
        return (
          !!data &&
          Object.keys(data).length === 2 &&
          data.partition === partition &&
          typeof data.kind === 'string' &&
          ['bootstrap', 'subject', 'fanout', 'dependency', 'owner', 'delivery'].includes(data.kind)
        );
      }),
    ))
  )
    return;
  return actual;
}

/** One private checkpoint per live observation. The request includes the original public
 * page boundary. Public Next never points at a partly grouped prefix.
 */
export async function openSubjectPage(
  pool: Pool,
  deadline: number,
  binding: unknown,
  limit: number,
  continuing: boolean,
  suggestion = false,
) {
  const request = createHash('sha256').update(encode({ suggestion, binding })).digest('hex');
  const run = <T>(work: (client: PoolClient) => Promise<T>) => withScopePreparationConnection(pool, deadline, work);
  const prior = await run(async (client): Promise<Prior | undefined> => {
    const saved = await client.query<{ partition_no: number; observation: string; pending_page: string }>(
      read.sql,
      nativeQueryValues(read, { request }),
    );
    const row = saved.rows[0];
    if (!row) return;
    const previous = row.pending_page;
    const data = JSON.parse(previous) as Progress;
    const continuation = decode<RetainedSearchContinuation>(data.continuation);
    if (
      Boolean(continuation.scoredLiteral) === suggestion ||
      continuation.queried.snapshot.kind !== (suggestion ? 'pit' : 'prepared') ||
      continuation.queried.snapshot.observation !== row.observation ||
      data.ids.length >= limit ||
      new Set(data.ids).size !== data.ids.length ||
      data.cuts.length > 4096
    )
      throw restart();
    return { ...data, previous, home: row.partition_no, observation: row.observation, continuation };
  });
  const discard = async () => {
    if (!prior) return;
    const { previous, observation, home } = prior;
    await run((client) => client.query(reset.sql, nativeQueryValues(reset, { request, previous, observation, home })));
  };
  if (prior) {
    const current = await run((client) => currentCuts(client, prior.cuts));
    if (!current) {
      await discard();
      if (continuing) throw restart();
      throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
    }
    prior.cuts = current;
  }

  const added = new Set<number>();
  const tracked = new Set(prior?.cuts.map(([home]) => home));
  return {
    prior,
    discard,
    track(id: string) {
      const home = subjectPartition(id);
      if (!tracked.has(home)) added.add(home);
    },
    async checkpoint(continuation: RetainedSearchContinuation, ids: string[]): Promise<SubjectPageSettlement> {
      if (
        Boolean(continuation.scoredLiteral) === suggestion ||
        !continuation.window.consumed ||
        ids.length >= limit ||
        new Set(ids).size !== ids.length ||
        (prior && prior.observation !== continuation.queried.snapshot.observation)
      )
        throw restart();
      // Capture before rechecking the current predicate. Older homes keep their verified cuts.
      const fresh = await run((client) => positions(client, [...added]));
      const cuts = [...(prior?.cuts ?? []), ...fresh];
      const data: Progress = { continuation: encode(continuation), ids, cuts };
      return { suggestion, request, previous: prior?.previous ?? null, progress: JSON.stringify(data), cuts };
    },
    complete: prior && { suggestion, request, previous: prior.previous, progress: null, cuts: prior.cuts },
  };
}

/** Run on the same client and transaction as FINAL. A failed seal advances neither locator. */
export async function settleSubjectPage(
  client: PoolClient,
  settlement: SubjectPageSettlement,
  home: number,
  observation: string,
  page: string,
  execution: string,
  write: (statement: string, values: unknown[]) => Promise<{ rowCount: number | null }>,
) {
  const { cuts, request, progress, previous } = settlement;
  if (!(await currentCuts(client, cuts))) throw restart();
  const values = nativeQueryValues(save, {
    suggestion: settlement.suggestion,
    home,
    request,
    observation,
    page,
    execution,
    previous,
    progress,
  });
  if ((await write(save.sql, values)).rowCount !== 1) throw restart();
}
