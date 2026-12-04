import { isDeepStrictEqual } from 'node:util';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { readFencesInSnapshot, type SourceFenceTuple } from '../content/source-fences.ts';
import type { AccessClient } from '../request/access.ts';
import { nativeContentLifecycle } from './adapters/content-lifecycle.ts';
import { nativeSubjectReadingApplication } from './adapters/subject-reading.ts';
import {
  readBookSummaryPublicationBasis,
  readSummaryRepresentativeSlots,
  summaryKeys,
  type BookSummaryPublicationInputs,
} from './book-summary-publication-inputs.ts';
import type {
  CopyWorkListNativeClose,
  CopyWorkListPresentationDependencies,
  CopyWorkListPresentationOptions,
  CopyWorkListPresentationResult,
  CopyWorkSearchEvidencePort,
} from './copy-work-reader-port.ts';
import { fenceKey } from './fences.ts';
import { openPublishedBookList, prepareBookListPublication } from './list-presentation.ts';
import { withReadTransaction } from './read.ts';
import { canBatchSummaryDecisions, prepareSummaryDecisions } from './subject-reading-application.ts';
import type { SubjectSummary, SummaryCoverState } from './summaries.ts';

export type BookCardPublication = Readonly<{
  format: 1;
  original: string;
  languages: readonly string[];
  summary: SubjectSummary;
  coverState: SummaryCoverState;
  summaryInputs: BookSummaryPublicationInputs;
  list: string;
}>;

async function prepareSummaryClose(
  deps: CopyWorkListPresentationDependencies,
  cards: readonly { original: string; summaryInputs: BookSummaryPublicationInputs }[],
) {
  const cover = nativeContentLifecycle();
  const ids = [
    ...new Set(
      cards.flatMap(({ original, summaryInputs }) =>
        summaryInputs.edition ? [original, summaryInputs.edition] : [original],
      ),
    ),
  ];
  const representatives = summaryKeys(
    cards.filter(({ summaryInputs }) => summaryInputs.representatives !== null).map(({ original }) => original),
  );
  const media = [...new Set(cards.flatMap(({ summaryInputs }) => (summaryInputs.media ? [summaryInputs.media] : [])))];
  const tuples = new Map<string, SourceFenceTuple>();
  const sources = cards.map(({ summaryInputs: { reference } }) => {
    if (!reference) return null;
    const { source } = reference;
    const tuple = { ...source, route: cover.importedTupleRoute(deps.routeKey, source.source, source.external_id) };
    const key = fenceKey(tuple);
    tuples.set(key, tuple);
    return key;
  });
  const partitions = [
    ...new Set(cards.flatMap(({ summaryInputs }) => summaryInputs.basis.homes.map(({ partition }) => partition))),
  ];
  const decide = await prepareSummaryDecisions(deps);
  return async (client: AccessClient) => {
    requireAccessDeadline(deps.deadline);
    const current = await readBookSummaryPublicationBasis(client, partitions);
    if (!current) return false;
    const homes = new Map(current.homes.map((home) => [home.partition, home]));
    for (const { original, summaryInputs } of cards) {
      const { basis, edition } = summaryInputs;
      if (current.lineage !== basis.lineage || !isDeepStrictEqual(current.release, basis.release)) return false;
      const mutable = summaryKeys(edition ? [original, edition] : [original]);
      if (basis.homes.some((old) => homes.get(old.partition)?.epoch !== old.epoch)) return false;
      if (
        mutable.some(({ partition_no }) => {
          const old = basis.homes.find(({ partition }) => partition === partition_no);
          return old?.revision == null || homes.get(partition_no)?.revision !== old.revision;
        })
      )
        return false;
    }
    const selected = await readSummaryRepresentativeSlots(client, representatives);
    const allowed = await decide(client, ids);
    if (ids.some((id) => allowed.get(id) !== true)) return false;
    if (
      cards.some(
        ({ original, summaryInputs: inputs }) =>
          inputs.representatives !== null && !isDeepStrictEqual(inputs.representatives, selected.get(original) ?? []),
      )
    )
      return false;
    const references = await cover.checkCovers(client, media);
    if (
      cards.some(
        ({ summaryInputs: { media: id, reference } }) =>
          id && !isDeepStrictEqual(references.get(id) ?? null, reference),
      )
    )
      return false;
    const fences = await readFencesInSnapshot(client, [...tuples.values()]);
    const admitted = new Map(fences.map((fence) => [fenceKey(fence), !fence.takenDown]));
    requireAccessDeadline(deps.deadline);
    return cards.every(({ summaryInputs }, index) => {
      const key = sources[index];
      return summaryInputs.sourceAllowed === (key ? admitted.get(key) === true : false);
    });
  };
}

/** Build a private publication for the original Book. A reader still needs to close its native dependencies. */
export async function prepareBookCardPublication(
  deps: CopyWorkListPresentationDependencies,
  original: string,
  options: CopyWorkListPresentationOptions,
  evidence: CopyWorkSearchEvidencePort,
): Promise<BookCardPublication | undefined> {
  if (deps.actor.kind !== 'anonymous' || !deps.coLocatedHomes || !canBatchSummaryDecisions(deps)) return;
  const { languages = [] } = evidence.validateHitOptions(options);
  const display = await nativeSubjectReadingApplication().readBookSummaryPublication(deps, original, languages);
  if (!display) return;
  const list = await prepareBookListPublication(deps, [original], options, evidence);
  if (!list) return;
  const card: BookCardPublication = {
    format: 1,
    original,
    languages,
    summary: display.summary,
    coverState: display.coverState,
    summaryInputs: display.inputs,
    list,
  };
  const check = await prepareSummaryClose(deps, [card]);
  if (await withReadTransaction(deps.pool, check, deps.deadline)) return card;
}

/** Open trusted local publications in rank order. Provisional values belong to the supplied FINAL transaction. */
export function openPublishedBookCards(
  deps: CopyWorkListPresentationDependencies,
  originals: readonly string[],
  options: CopyWorkListPresentationOptions,
  evidence: CopyWorkSearchEvidencePort,
  publications: ReadonlyMap<string, BookCardPublication>,
) {
  if (
    deps.actor.kind !== 'anonymous' ||
    !deps.coLocatedHomes ||
    !canBatchSummaryDecisions(deps) ||
    !originals.length ||
    originals.length > 100 ||
    new Set(originals).size !== originals.length
  )
    return;
  const { languages = [] } = evidence.validateHitOptions(options);
  const cards: BookCardPublication[] = [];
  const summaries = new Map<string, SubjectSummary>();
  const facts: CopyWorkListPresentationResult = new Map();
  const list: CopyWorkListNativeClose[] = [];
  for (const original of originals) {
    const card = publications.get(original);
    if (
      card?.format !== 1 ||
      card.original !== original ||
      card.summary.id !== original ||
      card.summary.type !== 'schema:Book' ||
      !isDeepStrictEqual(card.languages, languages)
    )
      return;
    const open = openPublishedBookList(deps, [original], options, evidence, card.list);
    if (!open) return;
    cards.push(card);
    list.push(open);
    summaries.set(original, structuredClone(card.summary));
    facts.set(original, open.provisional.get(original)!);
  }
  return {
    summaries,
    facts,
    async prepare() {
      const [summary, ...checks] = await Promise.all([
        prepareSummaryClose(deps, cards),
        ...list.map((entry) => entry.prepare()),
      ]);
      return async (client: AccessClient) => {
        if (!(await summary(client))) return false;
        for (const check of checks) if (!(await check(client))) return false;
        return true;
      };
    },
  };
}
