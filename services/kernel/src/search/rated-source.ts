import type {
  SubjectCanonicalNames,
  SubjectSourceKeyTraversal as SubjectSourceKeyPages,
} from '../semantic/subject-source-key-pages.ts';
import { ownsNativeBookKeywordReader } from '../semantic/search-relations.ts';
import type { Pool } from 'pg';
import { SEARCH_GLOBAL_CONTEXT as GLOBAL_CONTEXT } from './global-context.ts';
import { ConfigError } from '../commerce/config.ts';
import {
  createPublicRatingSource,
  readBookIndexCohortPublicRatings,
  readPublicRatingSnapshotInTransaction,
} from '../rating/search-rating-reads.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import { searchNativePorts } from './native-bindings.ts';
import type { SearchNativePorts } from './native-ports.ts';
import {
  normalizePublicRatingFigure,
  type PublicRatingFigure,
  type PublicRatingSnapshot,
  type PublicRatingSource,
} from './rating-source.ts';
import { withPublicRatings } from './rating-subject-source.ts';
import type { SubjectSnapshot, SubjectSource } from './source.ts';
import type { CreditSearchSource } from './credit-search.ts';
import { registerBookIndexReader, projectIndexCredits } from './credit-index.ts';
import { SearchUnavailableError } from './operation-outcomes.ts';

/** One native composition for API disclosure, default indexing and generation replay. */
export function createRatedSubjectSource(
  pool: Pool,
  routeKey: Uint8Array,
  creditSearch?: CreditSearchSource,
  nativePorts: SearchNativePorts = searchNativePorts(),
): {
  source: SubjectSource & SubjectSourceKeyPages & { canonicalNames: SubjectCanonicalNames };
  ratings: PublicRatingSource;
} {
  if (!(routeKey instanceof Uint8Array) || routeKey.byteLength !== 32) throw new ConfigError('KERNEL_ROUTE_KEY');
  const ratings = createPublicRatingSource(pool);
  const semantic = nativePorts.subjectSource(pool, routeKey);
  const native = creditSearch === undefined ? semantic : { ...semantic, creditSearch };
  const decorate = (
    capture?: (emptyBookCredit?: object) => void,
    indexing = false,
    orderedProperties?: ReadonlySet<string>,
  ) =>
    withPublicRatings(
      native,
      ratings,
      { questionId: STANDARD_QUESTION_ID, populationId: GLOBAL_CONTEXT.id },
      async (partition, ids) => {
        let rating: PublicRatingSnapshot | undefined;
        capture?.();
        const subjects = await semantic.read(
          partition,
          ids,
          async (client, observation) => {
            if (nativePorts.currentReadSnapshot(pool) !== client) return;
            rating = await readPublicRatingSnapshotInTransaction(client, partition, ids, observation);
            capture?.(observation?.emptyBookCredit);
          },
          capture !== undefined,
          indexing,
          orderedProperties,
        );
        // Historical producers can deliver a complete snapshot without an in-transaction observer.
        return [subjects, rating ?? (await ratings.read(partition, ids))];
      },
    );
  const rated = decorate();
  const indexBatch = decorate(undefined, true);
  const keywordReader = native.prepareBookKeywords;
  const readCandidateTerms = native.readCandidateTerms?.bind(native);

  const forOrderedSelection: NonNullable<SubjectSource['forOrderedSelection']> = function (
    this: SubjectSource,
    properties,
  ) {
    if (this.read !== rated.read) return null;
    const { read } = decorate(undefined, false, properties);
    return {
      read,
      ...(readCandidateTerms &&
        this.readCandidateTerms === readCandidateTerms && {
          readCandidateTerms: (ids, deadline) => readCandidateTerms(ids, deadline, properties),
        }),
    };
  };

  const readCollectionCandidates: NonNullable<SubjectSource['readCollectionCandidates']> = async function (
    this: SubjectSource,
    input,
    projection,
    deadline,
  ) {
    if (
      this.read !== rated.read ||
      !semantic.readCollectionCandidates ||
      (projection.keyword !== undefined && this.prepareRelationFacets !== rated.prepareRelationFacets)
    )
      return null;
    const ids = [...input];
    let figures: Map<string, PublicRatingFigure> | undefined;
    const page = await semantic.readCollectionCandidates(ids, projection, deadline, async (client) => {
      if (nativePorts.currentReadSnapshot(pool) !== client)
        throw new SearchUnavailableError('Collection rating snapshot changed');
      figures = await readBookIndexCohortPublicRatings(client, ids);
      return [...figures.values()];
    });
    if (!page || !projection.global) return page;
    if (!figures) throw new SearchUnavailableError('Missing Collection rating snapshot');
    const allowed = new Set(ids);
    for (const id of figures.keys()) if (!allowed.has(id)) throw new TypeError('Unexpected Collection rating subject');
    for (const { subjects } of page.snapshots.values()) {
      for (const subject of subjects) {
        delete subject.publicRating;
        const figure = figures.get(subject.id);
        if (figure)
          subject.publicRating = normalizePublicRatingFigure(figure, {
            questionId: STANDARD_QUESTION_ID,
            populationId: GLOBAL_CONTEXT.id,
            subjectId: subject.id,
          });
      }
    }
    return page;
  };

  async function readForIndex(this: SubjectSource, partition: number, ids: readonly string[]) {
    const credit = this.creditSearch;
    if (
      ids.length !== 1 ||
      this.read !== rated.read ||
      credit !== creditSearch ||
      !credit?.confirmEmptyBookForIndex ||
      nativePorts.currentReadSnapshot(pool)
    )
      return projectIndexCredits(
        this,
        partition,
        await (this.read === rated.read ? indexBatch : this).read(partition, ids),
      );

    let opening: object | undefined;
    const snapshot = await decorate((captured) => {
      opening = captured;
    }).read(partition, ids);
    const id = ids[0]!;
    const confirmed =
      opening === undefined ? undefined : await credit.confirmEmptyBookForIndex(pool, partition, id, opening);
    if (confirmed === undefined) return projectIndexCredits(this, partition, snapshot);
    if (!confirmed) throw new SearchUnavailableError('Credit index observation changed');
    return { ...snapshot, creditSearch: new Map([[id, { state: 'complete' as const, names: [] }]]) };
  }
  async function readBookIndexCohort(this: SubjectSource, ids: readonly string[], birth?: true) {
    const result = new Map<string, SubjectSnapshot>();
    const credit = this.creditSearch;
    if (
      this.read !== rated.read ||
      credit !== creditSearch ||
      !credit?.confirmEmptyBookIndexCohort ||
      nativePorts.currentReadSnapshot(pool)
    )
      return result;
    let figures = new Map<string, PublicRatingFigure>();
    const candidates = await semantic.readBookIndexSources(
      ids,
      async (client, admitted) => {
        figures = await readBookIndexCohortPublicRatings(client, admitted);
      },
      birth && this.readForIndex === readForIndex && this.readBookIndexCohort === readBookIndexCohort
        ? true
        : undefined,
    );
    if (!candidates.size) return result;
    const confirmed = await credit.confirmEmptyBookIndexCohort(
      pool,
      new Map([...candidates].map(([id, candidate]) => [id, candidate.emptyCredit])),
    );
    if (!confirmed) return result;
    for (const id of confirmed) {
      const candidate = candidates.get(id);
      if (!candidate) continue;
      const [subject] = candidate.snapshot.subjects;
      const rating = figures.get(id);
      if (!subject) continue;
      result.set(id, {
        ...candidate.snapshot,
        subjects: [
          rating === undefined
            ? subject
            : {
                ...subject,
                publicRating: normalizePublicRatingFigure(rating, {
                  questionId: STANDARD_QUESTION_ID,
                  populationId: GLOBAL_CONTEXT.id,
                  subjectId: id,
                }),
              },
        ],
        creditSearch: new Map([[id, { state: 'complete', names: [] }]]),
      });
    }
    return result;
  }

  return {
    source: registerBookIndexReader(pool, {
      ...rated,
      // This native closure ignores receiver and has its own Semantic owner binding.
      ...(keywordReader &&
        ownsNativeBookKeywordReader(pool, routeKey, keywordReader) && { prepareBookKeywords: keywordReader }),
      readForIndex,
      forOrderedSelection,
      readCollectionCandidates,
      async readTitleCards(ids, projection, deadline) {
        if (
          this.read !== rated.read ||
          this.prepareRelationFacets !== rated.prepareRelationFacets ||
          nativePorts.currentReadSnapshot(pool)
        )
          return null;
        return semantic.readTitleCards?.(ids, projection, deadline) ?? null;
      },
      readTitleSubjects(partition, ids) {
        // Same rated Source, with the existing split of saturated multi-holder relation windows.
        return (this.read === rated.read ? indexBatch : this).read(partition, ids);
      },
      ...(creditSearch?.confirmEmptyBookIndexCohort && { readBookIndexCohort }),
      canonicalNames: native.canonicalNames,
      readSubjectKeyPage: native.readSubjectKeyPage.bind(native),
      ...(native.readCatalogueTextCandidate
        ? { readCatalogueTextCandidate: native.readCatalogueTextCandidate.bind(native) }
        : {}),
      ...(native.readBookCandidateNames ? { readBookCandidateNames: native.readBookCandidateNames.bind(native) } : {}),
      ...(native.readAnchors ? { readAnchors: native.readAnchors.bind(native) } : {}),
      ...(native.readBookAnchorsOnSnapshot
        ? { readBookAnchorsOnSnapshot: native.readBookAnchorsOnSnapshot.bind(native) }
        : {}),
      ...(readCandidateTerms && { readCandidateTerms }),
      ...(native.readBookCharacterCandidates && {
        readBookCharacterCandidates: native.readBookCharacterCandidates.bind(native),
      }),
      ...(native.readBookFilterCandidates
        ? { readBookFilterCandidates: native.readBookFilterCandidates.bind(native) }
        : {}),
      ...(native.creditSearch ? { creditSearch: native.creditSearch } : {}),
    }),
    ratings,
  };
}
