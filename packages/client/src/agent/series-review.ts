import { readingLanguageSchema } from '@rezics/operations/reading-choice';
import { Value } from 'typebox/value';
import type { KernelClient } from '../index.ts';
import { ChoiceSourceError } from '../reading-sources/page.ts';
import { SeriesProposalSchema, selectedSubject, type SeriesItem, type SeriesProposal } from './series-contract.ts';
import {
  compareOrder,
  readEvidence,
  readSeries,
  seekPlacement,
  seriesSource,
  type SeriesEvidence,
} from './series-evidence.ts';
import { reviewDigest } from './subject-preview.ts';

export { SeriesProposalSchema, selectedSubject, type SeriesItem, type SeriesProposal } from './series-contract.ts';
export { type SeriesEvidence };
export { ChoiceSourceError };

export function parseSeriesProposal(value: unknown): SeriesProposal {
  if (
    !Value.Check(SeriesProposalSchema, value) ||
    new Set(value.items.map(selectedSubject)).size !== value.items.length
  )
    throw new ChoiceSourceError(400);
  return value;
}

/** Never accept labels, personal answers, continuation tokens or authority from a file. */
export async function reviewSeries(client: KernelClient, file: SeriesProposal, language: string, signal?: AbortSignal) {
  if (!Value.Check(readingLanguageSchema, language)) throw new ChoiceSourceError(400);
  const { series, items } = parseSeriesProposal(file);
  const source = seriesSource(language, signal);
  await readSeries(client, source, series.subjectId, series);
  const current: { item: SeriesItem; orderNote: ReturnType<typeof compareOrder> }[] = [];
  for (const item of items) {
    const placement = await seekPlacement(client, source, series.subjectId, item);
    if (placement) current.push({ item, orderNote: placement.orderNote });
  }
  const rows = await readEvidence(
    client,
    source,
    current.map(({ item }) => item),
  );
  const header = await readSeries(client, source, series.subjectId, series);
  const available = rows.flatMap((row, index) => (row ? [{ ...row, orderNote: current[index]!.orderNote }] : []));
  return { ...header, rows: available, unavailable: items.length - available.length };
}

export type SeriesReview = Awaited<ReturnType<typeof reviewSeries>>;

/** A comparison of the facts seen on screen, never authorization to append. */
export function seriesEvidenceDigest(row: SeriesReview['rows'][number]) {
  return reviewDigest(row);
}
