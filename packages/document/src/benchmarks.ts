// SPDX-License-Identifier: Apache-2.0
import type { Static } from 'typebox';
import * as t from './schema-builders.ts';

const closed = { additionalProperties: false };
const text = (maxLength: number) => t.String({ minLength: 1, maxLength, pattern: '\\S' });
const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
const count = t.Integer({ minimum: 0, maximum: 2147483647 });
const task = t.Integer({ minimum: 0, maximum: 31 });
const model = { releaseId: id, provider: text(100) };
const settings = t.Object(
  {
    temperature: t.Optional(t.Number({ minimum: 0, maximum: 2 })),
    maxTokens: t.Optional(t.Integer({ minimum: 1, maximum: 4096 })),
  },
  closed,
);
const target = t.Object({ ...model, settings: t.Optional(settings) }, closed);
const outputType = t.Union([t.Literal('text'), t.Literal('code'), t.Literal('image'), t.Literal('video')]);
const measurements = {
  durationMs: t.Optional(count),
  costUsd: t.Optional(t.Number({ minimum: 0, maximum: 1e9 })),
  inputTokens: t.Optional(count),
  outputTokens: t.Optional(count),
};
const answer = { ...model, settings: t.Optional(settings), output: text(16000), ...measurements };
const evidence = {
  ...answer,
  origin: t.Union([t.Literal('platform'), t.Literal('declared'), t.Literal('external')]),
  source: t.Optional(text(2048)),
};
const supplied = t.Object({ ...answer, source: t.Optional(text(2048)) }, closed);
const info = {
  subjectId: id,
  title: text(160),
  version: text(80),
  category: text(80),
  visibility: t.Union([t.Literal('public'), t.Literal('private')]),
  mode: t.Union([
    t.Literal('judgment'),
    t.Literal('exact'),
    t.Literal('rubric'),
    t.Literal('arena'),
    t.Literal('reported'),
  ]),
  outputType,
  instruction: t.Optional(text(4000)),
  rubric: t.Optional(text(4000)),
  judge: t.Optional(t.Object(model, closed)),
  metric: t.Optional(text(80)),
  lowerIsBetter: t.Optional(t.Boolean()),
};
const item = { input: text(100000), workId: t.Optional(id), revision: t.Optional(text(160)) };
const rating = t.Integer({ minimum: 1, maximum: 5 });
const choice = t.Union([t.Literal('left'), t.Literal('right'), t.Literal('tie'), t.Literal('neither')]);
const reference = { id, task };
// A published aggregate is a claim about releases, independent of tasks and provider execution.
const score = t.Number({ minimum: -1e12, maximum: 1e12 });
const observation = t.Object(
  { releaseId: id, score, samples: t.Optional(t.Integer({ minimum: 1, maximum: 2147483647 })) },
  closed,
);
const reportFields = {
  subjectId: id,
  visibility: info.visibility,
  method: text(160),
  metric: text(80),
  unit: text(40),
  lowerIsBetter: t.Optional(t.Boolean()),
  conditions: t.Optional(text(1000)),
  source: t.Optional(text(2048)),
  citation: t.Optional(text(500)),
  results: t.Array(observation, { minItems: 1, maxItems: 8 }),
};
const report = t.Object(
  {
    ...reportFields,
    id,
    publisher: text(64),
    owned: t.Boolean(),
    createdAt: text(40),
    origin: t.Union([t.Literal('external'), t.Literal('declared')]),
  },
  closed,
);
const reportComparison = t.Object(
  {
    mismatches: t.Array(
      t.Union([
        t.Literal('subjectId'),
        t.Literal('method'),
        t.Literal('metric'),
        t.Literal('unit'),
        t.Literal('direction'),
        t.Literal('conditions'),
        t.Literal('origin'),
      ]),
    ),
    sameSource: t.Boolean(),
    rows: t.Array(
      t.Object(
        {
          releaseId: id,
          first: t.Union([score, t.Null()]),
          second: t.Union([score, t.Null()]),
          delta: t.Optional(t.Number()),
          repeated: t.Optional(t.Union([t.Literal('duplicate'), t.Literal('conflict')])),
        },
        closed,
      ),
    ),
    betweenReleases: t.Optional(t.Number()),
  },
  closed,
);
export const benchmarkCommandSchema = t.Union([
  t.Object({ kind: t.Literal('report'), ...reportFields }, closed),
  t.Object({ kind: t.Literal('withdrawReport'), id }, closed),
  t.Object(
    {
      kind: t.Literal('publish'),
      ...info,
      permissionConfirmed: t.Literal(true),
      tasks: t.Array(t.Object({ ...item, expected: t.Optional(text(16000)) }, closed), { minItems: 1, maxItems: 32 }),
    },
    closed,
  ),
  t.Object({ kind: t.Literal('withdraw'), id }, closed),
  t.Object(
    {
      kind: t.Literal('submit'),
      ...reference,
      answer: supplied,
      score: t.Optional(score),
    },
    closed,
  ),
  t.Object({ kind: t.Literal('match'), ...reference }, closed),
  t.Object({ kind: t.Literal('run'), ...reference, target, opponent: t.Optional(target) }, closed),
  t.Object({ kind: t.Literal('pair'), ...reference, left: supplied, right: supplied }, closed),
  t.Object({ kind: t.Literal('rate'), ...reference, rating }, closed),
  t.Object({ kind: t.Literal('vote'), id, battleId: id, choice }, closed),
  t.Object({ kind: t.Literal('retract'), id, entryId: id }, closed),
]);
const summary = { id, ...info, publisher: text(64), owned: t.Boolean(), createdAt: text(40), taskCount: count };
const buckets = t.Array(count, { minItems: 5, maxItems: 5 });
const probability = t.Number({ minimum: 0, maximum: 1 });
const distribution = t.Array(probability, { minItems: 5, maxItems: 5 });
const run = t.Object(
  {
    id,
    task,
    createdAt: text(40),
    owned: t.Boolean(),
    ...evidence,
    score: t.Optional(t.Number()),
    prediction: t.Optional(distribution),
    judge: t.Optional(t.Object({ ...answer, score: probability }, closed)),
  },
  closed,
);
const battle = t.Object(
  {
    id,
    task,
    createdAt: text(40),
    owned: t.Boolean(),
    left: text(16000),
    right: text(16000),
    reveal: t.Optional(
      t.Object(
        {
          left: t.Object(evidence, closed),
          right: t.Object(evidence, closed),
          choice: t.Optional(choice),
          votes: t.Object({ left: count, right: count, tie: count, neither: count }, closed),
        },
        closed,
      ),
    ),
  },
  closed,
);
const cursor = t.String({ minLength: 1, maxLength: 4096, pattern: '^[A-Za-z0-9_-]+$' });

export const benchmarkQuerySchema = t.Object(
  {
    view: t.Optional(t.Literal('reports')),
    subjectId: t.Optional(id),
    releaseId: t.Optional(id),
    id: t.Optional(id),
    against: t.Optional(id),
    cursor: t.Optional(cursor),
  },
  closed,
);
export const benchmarkPageSchema = t.Object(
  {
    reports: t.Optional(t.Array(report)),
    comparison: t.Optional(reportComparison),
    items: t.Array(t.Object(summary, closed)),
    nextCursor: t.Union([cursor, t.Null()]),
    providers: t.Array(t.Object({ ...model, outputType }, closed)),
    detail: t.Optional(
      t.Object(
        {
          ...summary,
          tasks: t.Array(
            t.Object({ ...item, digest: text(64), ratings: t.Optional(buckets), myRating: t.Optional(rating) }, closed),
          ),
          rankings: t.Array(
            t.Object(
              {
                ...model,
                origin: evidence.origin,
                settings: t.Optional(settings),
                samples: count,
                tasks: count,
                score: t.Union([t.Number(), t.Null()]),
                costUsd: t.Union([t.Number(), t.Null()]),
                durationMs: t.Union([t.Number(), t.Null()]),
                tokensPerSecond: t.Union([t.Number(), t.Null()]),
              },
              closed,
            ),
          ),
          runs: t.Array(run),
          battles: t.Array(battle),
          jobs: t.Array(t.Object({ id, task, state: t.Union([t.Literal('pending'), t.Literal('failed')]) }, closed)),
        },
        closed,
      ),
    ),
  },
  closed,
);
export type BenchmarkReport = Static<typeof report>;
export type BenchmarkReportComparison = Static<typeof reportComparison>;
export type BenchmarkQuery = Static<typeof benchmarkQuerySchema>;
export type BenchmarkPage = Static<typeof benchmarkPageSchema>;
export type BenchmarkDetail = NonNullable<BenchmarkPage['detail']>;
export type BenchmarkCommand = Static<typeof benchmarkCommandSchema>;
export type BenchmarkRun = Static<typeof run>;
export type BenchmarkBattle = Static<typeof battle>;
export type BenchmarkTarget = Static<typeof target>;
export type BenchmarkAnswer = Static<typeof supplied>;
export type BenchmarkEvidence = NonNullable<BenchmarkBattle['reveal']>['left'];

const canonical = (text: string) => text.trim().replace(/\s+/gu, ' ');
function sourceAddress(source: string) {
  const url = new URL(source);
  url.hash = '';
  return url.href;
}

/** Retain every witness. Never average reports, infer a missing observation or compare undisclosed conditions. */
export function compareBenchmarkReports(first: BenchmarkReport, second: BenchmarkReport): BenchmarkReportComparison {
  const mismatches: BenchmarkReportComparison['mismatches'] = [];
  for (const key of ['subjectId', 'method', 'metric', 'unit', 'origin'] as const)
    if (canonical(first[key]) !== canonical(second[key])) mismatches.push(key);
  if (first.lowerIsBetter === undefined || first.lowerIsBetter !== second.lowerIsBetter) mismatches.push('direction');
  if (!first.conditions || !second.conditions || canonical(first.conditions) !== canonical(second.conditions))
    mismatches.push('conditions');
  const sameSource = !!(
    (first.source && second.source && sourceAddress(first.source) === sourceAddress(second.source)) ||
    (first.citation && second.citation && canonical(first.citation) === canonical(second.citation)) ||
    (first.origin === 'declared' && second.origin === 'declared' && first.publisher === second.publisher)
  );
  const rows: BenchmarkReportComparison['rows'] = [];
  const left = new Map(first.results.map((row) => [row.releaseId, row]));
  const right = new Map(second.results.map((row) => [row.releaseId, row]));
  for (const releaseId of new Set([...left.keys(), ...right.keys()])) {
    const a = left.get(releaseId);
    const b = right.get(releaseId);
    const row: BenchmarkReportComparison['rows'][number] = {
      releaseId,
      first: a?.score ?? null,
      second: b?.score ?? null,
    };
    if (!mismatches.length && a && b) {
      if (sameSource) {
        const differentSamples = a.samples !== undefined && b.samples !== undefined && a.samples !== b.samples;
        row.repeated = a.score === b.score && !differentSamples ? 'duplicate' : 'conflict';
      } else row.delta = b.score - a.score;
    }
    rows.push(row);
  }
  const comparison: BenchmarkReportComparison = { mismatches, sameSource, rows };
  if (!mismatches.length && rows.length === 2 && left.size === 1 && right.size === 1)
    comparison.betweenReleases = second.results[0]!.score - first.results[0]!.score;
  return comparison;
}

export type BenchmarkRanking = BenchmarkDetail['rankings'][number];
type Cohort = Pick<BenchmarkRanking, 'releaseId' | 'provider' | 'origin' | 'settings'>;
export function cohortKey(row: Cohort) {
  return JSON.stringify([row.releaseId, row.provider, row.origin, row.settings?.temperature, row.settings?.maxTokens]);
}

/** Never reward an absent result by silently renormalizing the weights. */
export function compareBenchmarks(selected: Array<{ detail: BenchmarkDetail; weight: number }>) {
  const rows = new Map<string, Cohort & { score: number | null; versions: number; scores: (number | null)[] }>();
  const seen = new Set<string>();
  let total = 0;
  selected.forEach(({ detail, weight }, index) => {
    if (detail.mode === 'reported' || seen.has(detail.id) || !Number.isFinite(weight) || weight <= 0) return;
    seen.add(detail.id);
    total += weight;
    for (const ranking of detail.rankings) {
      const { releaseId, provider, origin, settings, score } = ranking;
      const key = cohortKey(ranking);
      const row = rows.get(key) ?? {
        releaseId,
        provider,
        origin,
        ...(settings ? { settings } : {}),
        score: 0,
        versions: 0,
        scores: Array<number | null>(selected.length).fill(null),
      };
      row.scores[index] = score;
      if (score !== null && ranking.tasks === detail.taskCount) {
        row.versions++;
        row.score = (row.score ?? 0) + score * weight;
      }
      rows.set(key, row);
    }
  });
  for (const row of rows.values())
    row.score = row.versions === seen.size && total > 0 && Number.isFinite(total) ? row.score! / total : null;
  return [...rows.values()].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}
export const judgmentInstruction =
  'Predict how readers will rate the following work on a 1 to 5 star scale. Respond only with a JSON array of five probabilities in ascending star order, summing to 1.';

/** The sole projection into a model prompt. In particular no version metadata or observations. */
export function benchmarkPrompt(info: Pick<BenchmarkDetail, 'mode' | 'instruction'>, task: { input: string }) {
  const instruction = info.mode === 'judgment' ? judgmentInstruction : info.instruction;
  return instruction ? instruction + '\n\n' + task.input : task.input;
}

/** The price frontier at a fixed task set. Keep exact ties and compare evidence of the same origin. */
export function benchmarkPriceFrontier(
  detail: Pick<BenchmarkDetail, 'taskCount' | 'lowerIsBetter'>,
  rows: BenchmarkRanking[],
) {
  const order = detail.lowerIsBetter ? -1 : 1;
  const measured = rows.filter((row) => row.tasks === detail.taskCount && row.score !== null && row.costUsd !== null);
  measured.sort((a, b) => a.costUsd! - b.costUsd! || order * (b.score! - a.score!));
  const best = new Map<BenchmarkRanking['origin'], BenchmarkRanking>();
  return measured.filter((row) => {
    const prior = best.get(row.origin);
    if (!prior || order * (row.score! - prior.score!) > 0) {
      best.set(row.origin, row);
      return true;
    }
    return prior.score === row.score && prior.costUsd === row.costUsd;
  });
}
