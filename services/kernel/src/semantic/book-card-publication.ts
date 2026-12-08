import { isDeepStrictEqual } from 'node:util';
import type { AnonymousSubjectDecision } from '../access/anonymous-subject-read.ts';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { readFencesInSnapshot, type SourceFenceTuple } from '../content/source-fences.ts';
import type { AccessClient, ReadDecisionEligibility, ReadDecisions } from '../request/access.ts';
import { checkBookCardCoversInSnapshot, nativeContentLifecycle } from './adapters/content-lifecycle.ts';
import { nativeSubjectReadingApplication } from './adapters/subject-reading.ts';
import {
  readBookSummaryClosingInputs,
  summaryKeys,
  type BookSummaryClosingObservation,
  type BookSummaryPublicationInputs,
} from './book-summary-publication-inputs.ts';
import type {
  CopyWorkListPresentationDependencies,
  CopyWorkListPresentationOptions,
  CopyWorkSearchEvidencePort,
} from './copy-work-reader-port.ts';
import { prepareSubjectReadDecisions } from './eligibility.ts';
import { fenceKey } from './fences.ts';
import {
  bookListPublicationView,
  captureBookListPublications,
  openPublishedBookListPage,
  prepareBookListPublication,
  serializedBookListBasis,
  type BookListPublication,
  type BookListPublicationBasis,
  type BookListPublicationResult,
} from './list-presentation.ts';
import { withReadTransaction } from './read.ts';
import {
  canBatchSummaryDecisions,
  prepareSummaryDecisions,
  sameBookSummarySelections,
  type SubjectSummaryBatchAuthorizer,
} from './subject-reading-application.ts';
import type { SubjectSummary, SummaryCoverState } from './summaries.ts';

export type BookCardPublication = Readonly<{
  format: 1;
  original: string;
  languages: readonly string[];
  summary: SubjectSummary;
  coverState: SummaryCoverState;
  summaryInputs: BookSummaryPublicationInputs;
  list: string | BookListPublication;
}>;

export type BookCardVariant = Omit<BookCardPublication, 'format' | 'original' | 'list'> & {
  result: BookListPublicationResult;
};
export type BookCardPublicationBundle = Readonly<{
  format: 2;
  /** The store records the profile set attempted by its publisher. */
  profileRevision?: string;
  release: BookSummaryPublicationInputs['basis']['release'];
  list: string;
  variants: Record<string, BookCardVariant>;
}>;

export function encodeBookCardPublicationBundle(
  bundle: BookCardPublicationBundle,
  basis: BookListPublicationBasis,
  maxBytes: number,
): string | undefined {
  const bounded = (list: string | undefined) => {
    if (!list) return;
    const payload = JSON.stringify({ ...bundle, list });
    return Buffer.byteLength(payload) <= maxBytes ? payload : undefined;
  };
  const full = bounded(bundle.list);
  if (full) return full;
  const { originalMappingGuard, ...observation } = basis.observation;
  const withoutGuard = { ...basis, observation };
  return (
    (originalMappingGuard && bounded(serializedBookListBasis(withoutGuard))) ??
    (observation.factProof && bounded(serializedBookListBasis(withoutGuard, false)))
  );
}

export function bookCardPublicationVariant(
  original: string,
  basis: BookListPublicationBasis,
  variant: BookCardVariant,
): BookCardPublication {
  const { result, ...display } = variant;
  return { ...display, format: 1, original, list: bookListPublicationView(basis, display.languages, result) };
}

async function readBookMembership(client: AccessClient, keys: ReturnType<typeof summaryKeys>): Promise<boolean> {
  const { rows } = await client.query<{ id: string }>({
    name: 'semantic_book_card_membership_v1',
    text: `SELECT s.subject_id::text AS id
        FROM unnest($1::integer[], $2::uuid[]) requested(route,id)
        JOIN LATERAL (SELECT subject_id FROM semantic.subject
          WHERE route=requested.route AND subject_id=requested.id
            AND type='schema:Book' AND visibility='visible' LIMIT 1) s ON true
        JOIN core.partition p ON p.partition_no=requested.route/16 AND p.write_state='active'`,
    values: [keys.map(({ route }) => route), keys.map(({ id }) => id)],
  });
  return rows.length === keys.length;
}

/** Check ordered Book membership without hydrating its display or related facts. */
export async function prepareBookCardMembership(
  deps: CopyWorkListPresentationDependencies,
  originals: readonly string[],
) {
  if (deps.actor.kind !== 'anonymous' || !deps.coLocatedHomes || !canBatchSummaryDecisions(deps)) return;
  const keys = summaryKeys(originals);
  if (!keys.length || keys.length !== originals.length || keys.length > 100) return;
  const decide = await prepareSummaryDecisions(deps);
  const ids = keys.map(({ id }) => id);
  return async (client: AccessClient) => {
    if (!(await readBookMembership(client, keys))) return false;
    const allowed = await decide(client, ids);
    requireAccessDeadline(deps.deadline);
    return ids.every((id) => allowed.get(id) === true);
  };
}

type BookCardLookahead = Readonly<{ id: string; changed(): never }>;

type PublishedBookSummary = Pick<BookCardPublication, 'original' | 'languages' | 'summary' | 'summaryInputs'>;

async function prepareSummaryClose(
  deps: CopyWorkListPresentationDependencies,
  cards: readonly PublishedBookSummary[],
  {
    lookahead,
    retainedSummary,
    onStaleCover,
    prepared,
  }: {
    lookahead?: BookCardLookahead | undefined;
    retainedSummary?: SubjectSummaryBatchAuthorizer;
    onStaleCover?: ((original: string) => void) | undefined;
    prepared?: Promise<ReadDecisions>;
  } = {},
) {
  const cover = nativeContentLifecycle();
  const ids = [
    ...new Set(
      cards.flatMap(({ original, summaryInputs }) =>
        summaryInputs.edition ? [original, summaryInputs.edition] : [original],
      ),
    ),
  ];
  const subjectHomes = new Map(summaryKeys(ids).map(({ id, partition_no }) => [id, partition_no]));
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
  const decide = retainedSummary ?? (await prepareSummaryDecisions(deps, prepared));
  const readIds = [...new Set(lookahead ? [...ids, lookahead.id] : ids)];
  const readKeys = summaryKeys(readIds);
  return async (
    client: AccessClient,
    observedInputs?: BookSummaryClosingObservation,
    observedDecide?: AnonymousSubjectDecision,
  ) => {
    requireAccessDeadline(deps.deadline);
    if (lookahead && !readKeys.some(({ id }) => id === lookahead.id)) return lookahead.changed();
    const {
      basis: current,
      visible,
      lookaheadReady,
      selected,
    } = observedInputs ??
    (await readBookSummaryClosingInputs(client, partitions, readKeys, representatives, lookahead?.id));
    const eligibility: ReadDecisionEligibility = async (_client, requested) =>
      Object.fromEntries(requested.map((id) => [id, visible.has(id)]));
    // Summary and lookahead use the same related-read formula on this snapshot.
    // Keep membership loss distinct from a stale display that can be rebuilt.
    let allowed: ReadonlyMap<string, boolean> | undefined;
    if (lookahead) {
      if (!lookaheadReady) lookahead.changed();
      allowed = await decide(client, readIds, eligibility);
      requireAccessDeadline(deps.deadline);
      if (allowed.get(lookahead.id) !== true) lookahead.changed();
    }
    if (!current) return false;
    const homes = new Map(current.homes.map((home) => [home.partition, home]));
    const changedBooks: Parameters<typeof sameBookSummarySelections>[2][number][] = [];
    const changedEditions: { id: string; media: string | null }[] = [];
    for (const { original, languages, summary, summaryInputs } of cards) {
      const { basis, edition } = summaryInputs;
      if (current.lineage !== basis.lineage || !isDeepStrictEqual(current.release, basis.release)) return false;
      if (basis.homes.some((old) => homes.get(old.partition)?.epoch !== old.epoch)) return false;
      const advanced = (id: string) => {
        const home = subjectHomes.get(id);
        const old = basis.homes.find(({ partition }) => partition === home);
        return old?.revision == null || homes.get(old.partition)?.revision !== old.revision;
      };
      if (retainedSummary && (advanced(original) || (edition && advanced(edition)))) return false;
      // A home clock observes unrelated subjects too. Reprove only a card's
      // actual selections on this same closing snapshot when its home changes.
      if (advanced(original)) changedBooks.push({ original, languages, label: summary.label, inputs: summaryInputs });
      if (edition && advanced(edition)) changedEditions.push({ id: edition, media: summaryInputs.media });
    }
    allowed ??= observedDecide?.(readIds, visible) ?? (await decide(client, readIds, eligibility));
    if (ids.some((id) => allowed.get(id) !== true)) return false;
    if (
      cards.some(
        ({ original, summaryInputs: inputs }) =>
          inputs.representatives !== null && !isDeepStrictEqual(inputs.representatives, selected.get(original) ?? []),
      )
    )
      return false;
    if (!(await sameBookSummarySelections(client, selected, changedBooks, changedEditions))) return false;
    const references = await checkBookCardCoversInSnapshot(client, media);
    let coversMatch = true;
    for (const {
      original,
      summaryInputs: { media: id, reference },
    } of cards) {
      if (!id || isDeepStrictEqual(references.get(id) ?? null, reference)) continue;
      if (!onStaleCover) return false;
      onStaleCover(original);
      coversMatch = false;
    }
    if (!coversMatch) return false;
    const fences = await readFencesInSnapshot(client, [...tuples.values()]);
    const admitted = new Map(fences.map((fence) => [fenceKey(fence), !fence.takenDown]));
    requireAccessDeadline(deps.deadline);
    const sourcesMatch = cards.every(({ summaryInputs }, index) => {
      const key = sources[index];
      return summaryInputs.sourceAllowed === (key ? admitted.get(key) === true : false);
    });
    return sourcesMatch ? current.release : false;
  };
}

/** Admit the same published summary on the Detail snapshot using its exact selected edition and cover. */
export async function preparePublishedBookSummary(
  deps: CopyWorkListPresentationDependencies,
  original: string,
  languages: readonly string[],
  digest: string,
  prepareDecisions: () => Promise<SubjectSummaryBatchAuthorizer>,
) {
  if (deps.actor.kind !== 'anonymous' || !deps.coLocatedHomes || !canBatchSummaryDecisions(deps)) return;
  // The request-scoped handle shares preparation only. It decides on this summary's closing snapshot.
  const decide = await prepareDecisions();
  const confirm = async (
    client: AccessClient,
    card: PublishedBookSummary,
    observedInputs: BookSummaryClosingObservation,
    observedDecide?: AnonymousSubjectDecision,
  ) => {
    if (
      card.original !== original ||
      card.summary.id !== original ||
      card.summary.type !== 'schema:Book' ||
      card.summaryInputs.basis.release.digest !== digest ||
      !isDeepStrictEqual(card.languages, languages)
    )
      return;
    const close = await prepareSummaryClose(deps, [card], { retainedSummary: decide });
    const native =
      card.summaryInputs.media === null && card.summaryInputs.reference === null ? observedDecide : undefined;
    return (await close(client, observedInputs, native)) ? card.summary : undefined;
  };
  return { confirm, anonymousSubjectRead: decide.anonymousSubjectRead };
}

/** Build a private publication for the original Book. A reader still needs to close its native dependencies. */
export async function prepareBookCardPublication(
  deps: CopyWorkListPresentationDependencies,
  original: string,
  options: CopyWorkListPresentationOptions,
  evidence: CopyWorkSearchEvidencePort,
): Promise<(BookCardPublication & { list: string }) | undefined> {
  if (deps.actor.kind !== 'anonymous' || !deps.coLocatedHomes || !canBatchSummaryDecisions(deps)) return;
  const { languages = [] } = evidence.validateHitOptions(options);
  const [display] = await nativeSubjectReadingApplication().readBookSummaryPublications(deps, original, [languages]);
  if (!display) return;
  const list = await prepareBookListPublication(deps, [original], options, evidence);
  if (!list) return;
  const card = {
    format: 1 as const,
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

/** Native input and its closing authority are shared by every locally supported profile. */
export async function prepareBookCardPublicationBundle(
  deps: CopyWorkListPresentationDependencies,
  original: string,
  profiles: readonly (readonly string[])[],
  evidence: CopyWorkSearchEvidencePort,
) {
  if (deps.actor.kind !== 'anonymous' || !deps.coLocatedHomes || !canBatchSummaryDecisions(deps)) return;
  const displays = await nativeSubjectReadingApplication().readBookSummaryPublications(deps, original, profiles);
  if (!displays.length) return;
  const languages = displays[0]!.languages;
  const options = { languages, workContext: true } as const;
  const list = await captureBookListPublications(
    deps,
    [original],
    options,
    evidence,
    displays.slice(1).map(({ languages }) => languages),
  );
  if (!list) return;
  const { basis, variants: facts } = list;
  const release = { digest: basis.digest, head: basis.head };
  const variants: BookCardPublicationBundle['variants'] = {};
  const cards: BookCardPublication[] = [];
  for (const [index, display] of displays.entries()) {
    if (
      !isDeepStrictEqual(display.inputs.basis.release, release) ||
      display.inputs.basis.lineage !== basis.observation.openingLineage
    )
      return;
    const { languages, summary, inputs: summaryInputs, coverState } = display;
    const variant = { languages, summary, summaryInputs, coverState, result: facts[index]!.result };
    variants[languages.join(',')] = variant;
    cards.push(bookCardPublicationVariant(original, basis, variant));
  }
  const listCheck = openPublishedBookListPage(
    deps,
    [{ originals: [original], payload: cards[0]!.list }],
    options,
    evidence,
  );
  const shared = serializedBookListBasis(basis);
  if (!listCheck || !shared) return;
  const bundle: BookCardPublicationBundle = { format: 2, release, list: shared, variants };
  return {
    bundle,
    listBasis: basis,
    // The publisher closes this exact List packet on the native write client.
    async prepare() {
      const [summary, facts] = await Promise.all([prepareSummaryClose(deps, cards), listCheck.prepare()]);
      return async (client: AccessClient) => {
        const activation = await summary(client);
        return activation ? facts(client, activation) : false;
      };
    },
  };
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
    cards.push(card);
    summaries.set(original, structuredClone(card.summary));
  }
  const list = openPublishedBookListPage(
    deps,
    cards.map(({ original, list: payload }) => ({ originals: [original], payload })),
    options,
    evidence,
  );
  if (!list) return;
  return {
    summaries,
    facts: list.provisional,
    async prepare(lookahead?: BookCardLookahead, onStaleCover?: (original: string) => void) {
      // Both owners use the same actor and action here. They still decide
      // their own IDs and eligibility on the closing snapshot.
      const prepared = prepareSubjectReadDecisions(deps);
      const [summary, facts] = await Promise.allSettled([
        prepareSummaryClose(deps, cards, { lookahead, onStaleCover, prepared }),
        list.prepare(prepared),
      ]);
      if (summary.status === 'rejected') throw summary.reason;
      if (facts.status === 'rejected') throw facts.reason;
      return async (client: AccessClient) => {
        const activation = await summary.value(client);
        return activation ? facts.value(client, activation) : false;
      };
    },
  };
}
