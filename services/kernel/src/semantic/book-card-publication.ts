import { memoizedValue } from '../memoized.ts';
import { isDeepStrictEqual } from 'node:util';
import {
  anonymousSubjectRead,
  type AnonymousSubjectDecision,
  type AnonymousSubjectReadObservation,
} from '../access/subject-read-observation.ts';
import { anonymousSubjectObservationSql } from './anonymous-subject-observation.ts';
import { requireAccessDeadline } from '../access/unavailable.ts';
import type { AccessClient } from '../request/access.ts';
import { nativeSubjectReadingApplication } from './adapters/subject-reading.ts';
import { summaryKeys, type BookSummaryPublicationInputs } from './book-summary-publication-basis.ts';
import {
  bookCardPublicationVariant,
  prepareSummaryClose,
  type BookCardLookahead,
} from './book-summary-publication-inputs.ts';
import type {
  CopyWorkListPresentationDependencies,
  CopyWorkListPresentationOptions,
  CopyWorkSearchEvidencePort,
} from './copy-work-reader-port.ts';
import { prepareSubjectReadDecisions } from './eligibility.ts';
import {
  captureBookListPublications,
  openPublishedBookListPage,
  prepareBookListPublication,
  serializedBookListBasis,
  type BookListPublication,
  type BookListPublicationBasis,
  type BookListPublicationResult,
} from './list-presentation.ts';
import { withReadTransaction } from './read.ts';
import { canBatchSummaryDecisions, prepareSummaryDecisions } from './subject-reading-application.ts';
import type { SubjectSummary, SummaryCoverState } from './summaries.ts';

export { bookCardPublicationVariant, preparePublishedBookSummary } from './book-summary-publication-inputs.ts';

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

const bookMembershipSql = `SELECT s.subject_id::text AS id
        FROM unnest($1::integer[], $2::uuid[]) requested(route,id)
        JOIN LATERAL (SELECT subject_id FROM semantic.subject
          WHERE route=requested.route AND subject_id=requested.id
            AND type='schema:Book' AND visibility='visible' LIMIT 1) s ON true
        JOIN core.partition p ON p.partition_no=requested.route/16 AND p.write_state='active'`;

function bookMembershipWithAccessSql() {
  return memoizedValue(
    bookMembershipWithAccessSql,
    () => `WITH membership AS MATERIALIZED (${bookMembershipSql})
  SELECT count(*)::integer AS count,
    CASE WHEN count(*)=cardinality($2::uuid[]) THEN
      ${anonymousSubjectObservationSql('$2::uuid[]::text[]', '$3')}
    END AS "accessObservation"
  FROM membership`,
  );
}

/** Check ordered Book membership without hydrating its display or related facts. */
export async function prepareBookCardMembership(
  deps: CopyWorkListPresentationDependencies,
  originals: readonly string[],
) {
  if (deps.actor.kind !== 'anonymous' || !deps.coLocatedHomes || !canBatchSummaryDecisions(deps)) return;
  const keys = summaryKeys(originals);
  if (!keys.length || keys.length !== originals.length || keys.length > 100) return;
  const decisions = prepareSubjectReadDecisions(deps);
  const decide = await prepareSummaryDecisions(deps, decisions);
  const native = anonymousSubjectRead(await decisions);
  const ids = keys.map(({ id }) => id);
  const values = [keys.map(({ route }) => route), ids];
  return async (client: AccessClient) => {
    const accept = async (count: number, observe?: AnonymousSubjectDecision) => {
      if (count !== ids.length) return false;
      const allowed = observe?.(ids, new Set(ids)) ?? (await decide(client, ids));
      requireAccessDeadline(deps.deadline);
      return ids.every((id) => allowed.get(id) === true);
    };
    if (native)
      return native.read(
        client,
        async (bounded, databaseDeadline) => {
          const {
            rows: [row],
          } = await bounded.query<{ count: number; accessObservation?: AnonymousSubjectReadObservation | null }>({
            name: 'semantic_book_card_membership_with_access_v1',
            text: bookMembershipWithAccessSql(),
            values: [...values, databaseDeadline],
          });
          return { row: row?.count ?? 0, ...(row?.accessObservation && { observation: row.accessObservation }) };
        },
        accept,
      );
    const { rows } = await client.query<{ id: string }>({
      name: 'semantic_book_card_membership_v1',
      text: bookMembershipSql,
      values,
    });
    return accept(rows.length);
  };
}

// The prepared Search owner admits only the keyword and word-count Book shape.
function bookCardProfile(options: CopyWorkListPresentationOptions): CopyWorkListPresentationOptions {
  return options.workContext ? { ...options, bookCounts: ['schema:wordCount'] } : options;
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
  const list = await prepareBookListPublication(deps, [original], bookCardProfile(options), evidence);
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
  const options = bookCardProfile({ languages, workContext: true });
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
    bookCardProfile(options),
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
