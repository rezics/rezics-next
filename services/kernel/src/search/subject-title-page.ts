import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartitions } from '../partition/partition.ts';
import type { RetainedSearchContinuation } from './cursor.ts';
import { decode, encode } from './public-filter-codec.ts';
import { withScopePreparationConnection } from './scope-preparation-store.ts';
import { subjectPartition } from './source.ts';
import read from './subject-title-page-read.sql';
import save from './subject-title-page-save.sql';
import reset from './subject-title-page-reset.sql';

type Cut = readonly [home: number, epoch: number, position: string];
type Progress = { continuation: string; ids: string[]; cuts: Cut[] };
type Prior = {
  observation: string;
  previous: string;
  continuation: RetainedSearchContinuation;
  ids: string[];
  cuts: Cut[];
};
export type TitlePageSettlement = {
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

async function unchanged(client: PoolClient, cuts: readonly Cut[]) {
  const actual = await positions(
    client,
    cuts.map(([home]) => home),
  );
  const byHome = new Map(actual.map((row) => [row[0], row]));
  return cuts.every(([home, epoch, position]) => {
    const row = byHome.get(home);
    return row?.[1] === epoch && row[2] === position;
  });
}

/** One private checkpoint per live observation. The request includes the original public
 * page boundary. Public Next never points at a partly grouped prefix.
 */
export async function openTitlePage(
  pool: Pool,
  deadline: number,
  binding: unknown,
  limit: number,
  continuing: boolean,
) {
  const request = createHash('sha256').update(encode(binding)).digest('hex');
  const run = <T>(work: (client: PoolClient) => Promise<T>) => withScopePreparationConnection(pool, deadline, work);
  const prior = await run(async (client): Promise<Prior | undefined> => {
    const saved = await client.query<{ observation: string; literal_page: string }>(
      read.sql,
      nativeQueryValues(read, { request }),
    );
    const row = saved.rows[0];
    if (!row) return;
    const previous = row.literal_page;
    const data = JSON.parse(previous) as Progress;
    const continuation = decode<RetainedSearchContinuation>(data.continuation);
    if (
      !continuation.scoredLiteral ||
      continuation.queried.snapshot.kind !== 'prepared' ||
      continuation.queried.snapshot.observation !== row.observation ||
      data.ids.length >= limit ||
      new Set(data.ids).size !== data.ids.length ||
      data.cuts.length > 4096
    )
      throw restart();
    return { ...data, previous, observation: row.observation, continuation };
  });
  const discard = async () => {
    if (!prior) return;
    const { previous, observation } = prior;
    await run((client) => client.query(reset.sql, nativeQueryValues(reset, { request, previous, observation })));
  };
  if (prior && !(await run((client) => unchanged(client, prior.cuts)))) {
    await discard();
    if (continuing) throw restart();
    throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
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
    async checkpoint(continuation: RetainedSearchContinuation, ids: string[]): Promise<TitlePageSettlement> {
      if (
        !continuation.scoredLiteral ||
        !continuation.window.consumed ||
        ids.length >= limit ||
        new Set(ids).size !== ids.length ||
        (prior && prior.observation !== continuation.queried.snapshot.observation)
      )
        throw restart();
      // Capture before closing the current links and names. A previous cut can never be rebased.
      const fresh = await run((client) => positions(client, [...added]));
      const cuts = [...(prior?.cuts ?? []), ...fresh];
      const data: Progress = { continuation: encode(continuation), ids, cuts };
      return { request, previous: prior?.previous ?? null, progress: JSON.stringify(data), cuts };
    },
    complete: prior && { request, previous: prior.previous, progress: null, cuts: prior.cuts },
  };
}

/** Run on the same client and transaction as FINAL. A failed seal advances neither locator. */
export async function settleTitlePage(
  client: PoolClient,
  settlement: TitlePageSettlement,
  observation: string,
  page: string,
  execution: string,
  write: (statement: string, values: unknown[]) => Promise<{ rowCount: number | null }>,
) {
  const { cuts, request, progress, previous } = settlement;
  if (!(await unchanged(client, cuts))) throw restart();
  const values = nativeQueryValues(save, { request, observation, page, execution, previous, progress });
  if ((await write(save.sql, values)).rowCount !== 1) throw restart();
}
