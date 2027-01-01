// SPDX-License-Identifier: Apache-2.0
import type { Static } from 'typebox';
import * as t from './schema-builders.ts';
import { closed, text, id, visibility, score, filters, cursor } from './benchmark-fields.ts';

const observation = t.Object(
  { releaseId: id, score, samples: t.Optional(t.Integer({ minimum: 1, maximum: 2147483647 })) },
  closed,
);
const reportFields = {
  subjectId: id,
  visibility,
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
export const publishReportSchema = t.Object({ kind: t.Literal('report'), ...reportFields }, closed);
export const benchmarkReportCommandSchema = t.Union([
  publishReportSchema,
  t.Object({ kind: t.Literal('withdrawReport'), id }, closed),
]);
const receipt = t.Object({ id, createdAt: text(40), available: t.Boolean() }, closed);
export type BenchmarkReportReceipt = Static<typeof receipt>;
export const benchmarkReportQuerySchema = t.Object(
  { ...filters, mine: t.Optional(t.Literal('1')), against: t.Optional(id), cursor: t.Optional(cursor) },
  closed,
);
export const benchmarkReportPageSchema = t.Object(
  {
    reports: t.Array(report),
    receipts: t.Optional(t.Array(receipt, { maxItems: 12 })),
    comparison: t.Optional(reportComparison),
    nextCursor: t.Union([cursor, t.Null()]),
  },
  closed,
);
export type BenchmarkReportCommand = Static<typeof benchmarkReportCommandSchema>;
export type BenchmarkReportQuery = Static<typeof benchmarkReportQuerySchema>;
export type BenchmarkReportPage = Static<typeof benchmarkReportPageSchema>;
export type BenchmarkReport = Static<typeof report>;
export type BenchmarkReportComparison = Static<typeof reportComparison>;

export type BenchmarkMeasurement = Omit<Static<typeof publishReportSchema>, 'kind' | 'subjectId' | 'visibility'>;

export function reportOrigin({ source, citation }: BenchmarkMeasurement): BenchmarkReport['origin'] {
  return source || citation ? 'external' : 'declared';
}

export type BenchmarkObservation = BenchmarkMeasurement['results'][number];

export function duplicateReleaseIndex(results: readonly BenchmarkObservation[]) {
  const seen = new Set<string>();
  for (const [index, { releaseId }] of results.entries()) {
    if (seen.has(releaseId)) return index;
    seen.add(releaseId);
  }
  return -1;
}

export function conflictingFields(first: BenchmarkObservation, second: BenchmarkObservation) {
  const fields: ('score' | 'samples')[] = [];
  if (first.score !== second.score) fields.push('score');
  if (first.samples !== undefined && second.samples !== undefined && first.samples !== second.samples)
    fields.push('samples');
  return fields;
}

const canonical = (text: string) => text.trim().replace(/\s+/gu, ' ');

// A label such as "Table 2" has meaning only within its publication.
function publication({ source, citation }: BenchmarkReport) {
  const links = new Set<string>();
  let locator: string | undefined;
  for (const reference of [source, citation]) {
    if (!reference) continue;
    const text = reference.trim();
    if (/^https:\/\/\S+$/iu.test(text) && URL.canParse(text)) {
      const url = new URL(text);
      url.hash = '';
      links.add(url.href);
    } else locator = canonical(text);
  }
  return { links, locator };
}

/** A reader can check the disclosed fields before asking the custodian to compare sources. */
export function benchmarkReportMismatches(first: BenchmarkReport, second: BenchmarkReport) {
  const mismatches: BenchmarkReportComparison['mismatches'] = [];
  for (const key of ['subjectId', 'method', 'metric', 'unit', 'origin'] as const)
    if (canonical(first[key]) !== canonical(second[key])) mismatches.push(key);
  if (first.lowerIsBetter === undefined || first.lowerIsBetter !== second.lowerIsBetter) mismatches.push('direction');
  if (!first.conditions || !second.conditions || canonical(first.conditions) !== canonical(second.conditions))
    mismatches.push('conditions');
  return mismatches;
}

/** Compare disclosed observations. The account check belongs to the custodian, never to a display name. */
export function compareBenchmarkReports(
  first: BenchmarkReport,
  second: BenchmarkReport,
  { sameContributor }: { sameContributor: boolean },
): BenchmarkReportComparison {
  if (first.id === second.id) throw new TypeError('Choose two distinct benchmark reports');
  for (const report of [first, second]) {
    if (duplicateReleaseIndex(report.results) !== -1 || report.origin !== reportOrigin(report))
      throw new TypeError('Ambiguous benchmark report');
  }
  const mismatches = benchmarkReportMismatches(first, second);
  const aSource = publication(first);
  const bSource = publication(second);
  const sameSource =
    first.origin === 'declared' && second.origin === 'declared'
      ? sameContributor
      : [...bSource.links].some((link) => aSource.links.has(link));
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
      if (!sameSource) row.delta = b.score - a.score;
      // One paper may report several runs. Different locators leave the observation unresolved.
      else if (aSource.locator === bSource.locator) {
        if (conflictingFields(a, b).length) row.repeated = 'conflict';
        // A partial transcription cannot establish that the same sample was reported.
        else if (a.samples === b.samples) row.repeated = 'duplicate';
      }
    }
    rows.push(row);
  }
  const comparison: BenchmarkReportComparison = { mismatches, sameSource, rows };
  if (!mismatches.length && rows.length === 2 && left.size === 1 && right.size === 1)
    comparison.betweenReleases = second.results[0]!.score - first.results[0]!.score;
  return comparison;
}
