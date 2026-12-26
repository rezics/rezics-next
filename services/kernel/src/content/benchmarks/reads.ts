import {
  compareBenchmarkReports,
  type BenchmarkPage,
  type BenchmarkQuery,
  type BenchmarkDetail,
  type BenchmarkBattle,
  type BenchmarkCommand,
  type BenchmarkReport,
} from '@rezics/document/benchmarks';
import { canRunBenchmarks, listBenchmarkProviders } from '../../benchmarks/provider.ts';
import { accessCheck, type Actor } from '../../request/access.ts';
import { jsonParameter } from '../../database/json.ts';
import { routeOf } from '../../route/route.ts';
import { withReadTransaction } from '../../semantic/read.ts';
import { KnowledgeNotFoundError, type KnowledgeDependencies } from '../knowledge-model.ts';
import { benchmarkWindow, type BenchmarkWindow } from './cursor.ts';
import { references, visible, visibleSet } from './disclosure.ts';
import {
  choices,
  digest,
  invalid,
  judgmentScore,
  query,
  reversed,
  swap,
  type Compact,
  type Result,
  type Version,
} from './model.ts';
import { rankingTable } from './rankings.ts';
import version from './version.sql';
import directory from './directory.sql';
import reports from './reports.sql';
import entries from './entries.sql';
import responses from './responses.sql';
import load from './load.sql';

type Header = Omit<Version, 'tasks' | 'route'>;
type Entry = {
  id: string;
  author_id: string;
  task: number;
  state: 'ready' | 'pending' | 'running' | 'failed';
  created_at: Date;
  summary: Compact;
  release_id: string;
  opponent_id: string | null;
};
type Response = { task: number; target_id: string; value: number; n: number; mine: boolean };
function summary(v: Header, viewer: string | null, taskCount: number) {
  return {
    ...v.info,
    id: v.id,
    owned: v.owner_id === viewer,
    publisher: v.handle ?? digest(v.owner_id).slice(0, 16),
    createdAt: v.created_at.toISOString(),
    taskCount,
  };
}

function tallies(rows: Response[]) {
  const table = new Map<string, { counts: number[]; mine: number }>();
  for (const row of rows) {
    const key = row.target_id + ':' + row.task;
    const group = table.get(key) ?? { counts: [0, 0, 0, 0, 0], mine: 0 };
    group.counts[row.value - 1] = row.n;
    if (row.mine) group.mine = row.value;
    table.set(key, group);
  }
  return (id: string, task: number) => table.get(id + ':' + task) ?? { counts: [0, 0, 0, 0, 0], mine: 0 };
}
function presentBattle(
  row: Entry,
  result: Result,
  viewer: string | null,
  counts: number[],
  mine: number,
): BenchmarkBattle {
  const owned = row.author_id === viewer;
  const flip = reversed(result.seed!, viewer ?? 'anonymous');
  const [left, right] = flip ? [result.right!, result.left] : [result.left, result.right!];
  const choice = choices[mine - 1];
  return {
    id: row.id,
    task: row.task,
    createdAt: row.created_at.toISOString(),
    owned,
    left: left.output,
    right: right.output,
    ...((owned && !result.blind) || mine
      ? {
          reveal: {
            left,
            right,
            ...(choice ? { choice: flip ? swap(choice) : choice } : {}),
            votes: { left: counts[flip ? 1 : 0]!, right: counts[flip ? 0 : 1]!, tie: counts[2]!, neither: counts[3]! },
          },
        }
      : {}),
  };
}

async function loadDetail(
  deps: KnowledgeDependencies,
  id: string,
  viewer: string | null,
  filter: BenchmarkQuery,
  window: BenchmarkWindow,
  deadline: number,
) {
  const snapshot = await withReadTransaction(
    deps.pool,
    async (client) => {
      const v = (await query<Version>(client)(version, { id, viewer })).rows[0];
      if (!v || (filter.subjectId && filter.subjectId !== v.info.subjectId)) throw new KnowledgeNotFoundError();
      if (filter.releaseId && v.info.mode === 'arena') invalid();
      const all = (await query<Entry>(client)(entries, { version: id, viewer })).rows;
      const selected = all.filter(
        (row) =>
          row.state === 'ready' && row.id < window.before && (!filter.releaseId || row.release_id === filter.releaseId),
      );
      const { candidates, next } = await window.select(client, selected, references(v.info, v.tasks));
      const page = candidates.map((e) => e.id);
      const loaded = await query<{ id: string; payload: Result }>(client)(load, { version: id, entries: page });
      const answers = (await query<Response>(client)(responses, { version: id, viewer })).rows;
      return {
        v,
        all,
        answers,
        payloads: new Map(loaded.rows.map((row) => [row.id, row.payload])),
        next,
      };
    },
    deadline,
  );
  const { v, all, answers, payloads, next } = snapshot;
  if (!(await visible(deps, references(v.info, v.tasks), deadline))) throw new KnowledgeNotFoundError();
  const releases = [
    ...new Set(all.flatMap((row) => (row.opponent_id ? [row.release_id, row.opponent_id] : [row.release_id]))),
  ];
  const allowed = await visibleSet(deps, releases, deadline);
  const tally = tallies(answers);
  const tasks = v.tasks.map(({ expected, ...task }, index) => {
    const { counts, mine } = tally(id, index);
    return {
      ...task,
      digest: digest(task.input),
      ...(mine ? { myRating: mine } : {}),
      ...(counts.reduce((a, b) => a + b, 0) >= 5 ? { ratings: counts } : {}),
    };
  });
  const detail: BenchmarkDetail = {
    ...summary(v, viewer, tasks.length),
    tasks,
    runs: [],
    jobs: [],
    battles: [],
    rankings: [],
  };
  const board = rankingTable(!!v.info.lowerIsBetter);
  let blind = false;
  for (const row of all) {
    if (row.state !== 'ready') {
      detail.jobs.push({ id: row.id, task: row.task, state: row.state === 'failed' ? 'failed' : 'pending' });
      continue;
    }
    if (!allowed.has(row.release_id) || (row.opponent_id && !allowed.has(row.opponent_id))) continue;
    const result = payloads.get(row.id);
    const { left, right, prediction } = row.summary;
    if (right) {
      const { counts, mine } = tally(row.id, row.task);
      if (!mine && (row.author_id !== viewer || row.summary.blind)) blind = true;
      if (result) detail.battles.push(presentBattle(row, result, viewer, counts, mine));
      const n = counts.reduce((a, b) => a + b, 0);
      // An unopened pair must never change the sample size, timing or identity of a public cohort.
      if (!n) continue;
      board.add(left, row.task, (counts[0]! + counts[2]! / 2) / n);
      board.add(right, row.task, (counts[1]! + counts[2]! / 2) / n);
    } else {
      const score = prediction ? judgmentScore(prediction, tally(id, row.task).counts) : row.summary.score;
      board.add(left, row.task, score);
      if (result)
        detail.runs.push({
          ...result.left,
          id: row.id,
          owned: row.author_id === viewer,
          task: row.task,
          createdAt: row.created_at.toISOString(),
          ...(score !== undefined ? { score } : {}),
          ...(prediction ? { prediction } : {}),
          ...(result.judge ? { judge: result.judge } : {}),
        });
    }
  }
  detail.rankings = board.results().filter((cohort) => !blind || cohort.samples >= 5);
  return { detail, nextCursor: await next() };
}

type ReportRow = {
  id: string;
  owner_id: string;
  subject_id: string;
  public: boolean;
  evidence: Omit<Extract<BenchmarkCommand, { kind: 'report' }>, 'kind' | 'subjectId' | 'visibility'>;
  handle: string | null;
  created_at: Date;
};

async function readReports(
  deps: KnowledgeDependencies,
  viewer: string | null,
  filter: BenchmarkQuery,
  window: BenchmarkWindow,
  deadline: number,
): Promise<BenchmarkPage> {
  const { id, against, subjectId, releaseId } = filter;
  const page: BenchmarkPage = { items: [], providers: [], reports: [], nextCursor: null };
  const { candidates, next } = await withReadTransaction(
    deps.pool,
    async (client) => {
      const { rows } = await query<ReportRow>(client)(reports, {
        viewer,
        id: id ?? null,
        against: against ?? null,
        before: window.before,
        subject: subjectId ?? null,
        release: releaseId ? jsonParameter([{ releaseId }]) : null,
      });
      return window.select(client, rows);
    },
    deadline,
  );
  const refs = (r: ReportRow) => [r.subject_id, ...r.evidence.results.map((v) => v.releaseId)];
  const disclosed = await visibleSet(deps, candidates.flatMap(refs), deadline);
  // Conditions and citations may identify any release. Disclose a report as a whole or withhold it.
  const available = new Map<string, BenchmarkReport>();
  for (const r of candidates) {
    if (!refs(r).every((ref) => disclosed.has(ref))) continue;
    available.set(r.id, {
      ...r.evidence,
      id: r.id,
      subjectId: r.subject_id,
      visibility: r.public ? 'public' : 'private',
      publisher: r.handle ?? digest(r.owner_id).slice(0, 16),
      owned: r.owner_id === viewer,
      createdAt: r.created_at.toISOString(),
      origin: r.evidence.source || r.evidence.citation ? 'external' : 'declared',
    });
  }
  if (id) {
    const first = available.get(id);
    const second = against && available.get(against);
    if (!first || (against && !second)) throw new KnowledgeNotFoundError();
    if (second) return { ...page, reports: [first, second], comparison: compareBenchmarkReports(first, second) };
    return { ...page, reports: [first] };
  }
  return { ...page, reports: [...available.values()], nextCursor: await next() };
}

export async function readBenchmarks(
  deps: KnowledgeDependencies,
  actor: Actor,
  filter: BenchmarkQuery,
  deadline: number,
): Promise<BenchmarkPage> {
  let viewer: string | null = null;
  if (actor.kind === 'account' && actor.scopes.includes('account:read')) {
    const check = await accessCheck(
      deps.access,
      actor,
      'account:read',
      { route: routeOf(actor.accountId)!, id: actor.accountId },
      { pool: deps.pool, deadline },
    );
    if (await withReadTransaction(deps.pool, (client) => check(client), deadline)) viewer = actor.accountId;
  }
  const { view, against, id, cursor, subjectId, releaseId } = filter;
  if (against && (!view || !id || against === id)) invalid();
  if (view && id && (cursor !== undefined || subjectId || releaseId)) invalid();
  const window = await benchmarkWindow(deps, actor, viewer, filter, deadline);
  const filters = [...(subjectId ? [subjectId] : []), ...(releaseId ? [releaseId] : [])];
  if (filters.length && !(await visible(deps, filters, deadline))) {
    if (id) throw new KnowledgeNotFoundError();
    return { items: [], providers: [], nextCursor: null, ...(view && { reports: [] }) };
  }
  if (view === 'reports') return readReports(deps, viewer, filter, window, deadline);
  const providers =
    viewer && actor.kind === 'account' && actor.requestedBy === null && canRunBenchmarks(viewer)
      ? listBenchmarkProviders()
      : [];
  const page: BenchmarkPage = { items: [], providers: [], nextCursor: null };
  const allowed = await visibleSet(
    deps,
    providers.map((p) => p.releaseId),
    deadline,
  );
  page.providers = providers.filter((p) => allowed.has(p.releaseId));
  if (id) return { ...page, ...(await loadDetail(deps, id, viewer, filter, window, deadline)) };
  const { candidates, next } = await withReadTransaction(
    deps.pool,
    async (client) => {
      const { rows } = await query<Header & { task_count: number; works: string[] }>(client)(directory, {
        subject: filter.subjectId ?? null,
        release: filter.releaseId ?? null,
        viewer,
        before: window.before,
      });
      return window.select(client, rows);
    },
    deadline,
  );
  const subjects = await visibleSet(
    deps,
    candidates.flatMap((v) => [...references(v.info), ...v.works]),
    deadline,
  );
  for (const v of candidates) {
    if ([...references(v.info), ...v.works].every((id) => subjects.has(id)))
      page.items.push(summary(v, viewer, v.task_count));
  }
  page.nextCursor = await next();
  return page;
}
