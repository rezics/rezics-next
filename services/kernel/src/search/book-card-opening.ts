import { isDeepStrictEqual } from 'node:util';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPublicFigureViews } from '../rating/public-figure-http.ts';
import type { AccessClient, ReadDecisions } from '../request/access.ts';
import type { BookCardPublication } from '../semantic/book-card-publication.ts';
import type {
  CopyWorkListPresentationDependencies,
  CopyWorkListPresentationResult,
  CopyWorkListPresentationVisit,
} from '../semantic/copy-work-reader-port.ts';
import { openingBookTermMembership } from '../semantic/search-candidate-page.ts';
import type { BookPageSummaries, SubjectSummary } from '../semantic/summaries.ts';
import { createSemanticCopyWorkEvidencePort } from './composition.ts';
import type { DiscoveryPage, DiscoveryUnionHit } from './discovery.ts';
import { openPublishedBookCards, prepareBookCardMembership } from './native-bindings.ts';
import {
  BookCardPresentationStale,
  type BookPageDisclosureCheck,
  type BookPagePresentationClose,
} from './public-filter-coverage-page.ts';
import type { SubjectSnapshot } from './source.ts';
import { boundWorkContexts } from './work-context.ts';

export type BookCardPublicationReader = ((
  client: AccessClient,
  originals: readonly string[],
  languages: readonly string[],
) => Promise<ReadonlyMap<string, BookCardPublication>>) & {
  discard?(client: AccessClient, publications: ReadonlyMap<string, BookCardPublication>): Promise<void>;
  supportsLanguages?(languages: readonly string[]): boolean;
};

type StagedCardPage = Readonly<{
  summaries: ReadonlyMap<string, SubjectSummary | null>;
  facts: CopyWorkListPresentationResult;
  prepare(): Promise<(client: AccessClient) => Promise<boolean>>;
}>;

export type PreparedBookCardOpening = Readonly<{
  kind: 'prepared';
  ids: readonly string[];
  selection: BookPageSummaries & { retainCandidateClose(check: BookPageDisclosureCheck): void };
  stage(hits: readonly DiscoveryUnionHit[]): {
    close: BookPagePresentationClose;
    afterFinish(page: DiscoveryPage): DiscoveryPage;
  };
}>;

function restart(): never {
  throw new ProblemError('search_restart_required');
}

function isBookHit(hit: DiscoveryUnionHit): hit is Extract<DiscoveryUnionHit, { summary: { kind: 'subject' } }> {
  return hit.key.owner === 'semantic' && hit.key.kind === 'schema:Book' && hit.summary.kind === 'subject';
}

/** The ranked window chooses originals. Stored packets supply presentation only. */
export async function openPreparedBookCardPage(input: {
  deps: CopyWorkListPresentationDependencies;
  originals: readonly string[];
  limit: number;
  languages: readonly string[];
  openingTerms?: ReadonlyMap<number, SubjectSnapshot>;
  snapshot?: Readonly<{ client: AccessClient; decisions: Promise<ReadDecisions> }>;
  read: BookCardPublicationReader;
  readStock(): Promise<{
    selection: BookPageSummaries;
    list(ids: readonly string[]): Promise<CopyWorkListPresentationVisit>;
  }>;
}): Promise<PreparedBookCardOpening | undefined> {
  const { deps, originals, languages, openingTerms, read, snapshot } = input;
  if (
    !originals.length ||
    originals.length > Math.min(input.limit + 1, 100) ||
    new Set(originals).size !== originals.length ||
    read.supportsLanguages?.(languages) === false
  )
    return;
  const alreadyAdmitted = openingTerms && openingBookTermMembership(openingTerms, deps, originals);
  if (snapshot && !alreadyAdmitted) return;
  const checkOpening = alreadyAdmitted ? undefined : await prepareBookCardMembership(deps, originals);
  if (!alreadyAdmitted && !checkOpening) return;
  const ids = originals.slice(0, input.limit);
  const lookahead = originals[input.limit];
  const evidence = createSemanticCopyWorkEvidencePort();
  const load = async (client: AccessClient) => {
    const publications = await read(client, ids, languages);
    const opening = openPublishedBookCards(deps, ids, { languages, workContext: true }, evidence, publications);
    if (opening && (!checkOpening || (await checkOpening(client)))) return { opening, publications };
  };
  const prepared = await (snapshot ? load(snapshot.client) : withBoundedReadConnection(deps.pool, deps.deadline, load));
  if (!prepared) return;
  const summaries = new Map<string, SubjectSummary | null>(prepared.opening.summaries);
  if (lookahead) summaries.set(lookahead, null);
  let candidateClose: BookPageDisclosureCheck | undefined;
  return {
    kind: 'prepared',
    ids,
    selection: {
      summaries,
      ...(lookahead ? { lookahead } : {}),
      retainCandidateClose(check) {
        if (candidateClose) throw new TypeError('Book candidate close already belongs to this window');
        candidateClose = check;
      },
    },
    stage(hits) {
      if (
        !hits.every(isBookHit) ||
        !isDeepStrictEqual(
          hits.map(({ key }) => key.id),
          ids,
        )
      )
        return restart();
      let current: StagedCardPage = prepared.opening;
      let recovered = false;
      let figures: Awaited<ReturnType<typeof readPublicFigureViews>> | undefined;
      let staleCards: Map<string, BookCardPublication> | undefined;
      const discard = read.discard;
      const markStaleCover = discard
        ? (original: string) => {
            const publication = prepared.publications.get(original);
            if (publication) (staleCards ??= new Map()).set(original, publication);
          }
        : undefined;
      const close: BookPagePresentationClose = async () => {
        figures = undefined;
        staleCards = undefined;
        // The rebuilt Summary checks the complete prefix and lookahead on FINAL.
        const check = recovered
          ? await current.prepare()
          : await prepared.opening.prepare(
              lookahead === undefined ? undefined : { id: lookahead, changed: restart },
              markStaleCover,
              snapshot,
            );
        return async (client, confirmOriginalAnchors, activation, identityClose) => {
          if (alreadyAdmitted && !candidateClose) return restart();
          await candidateClose?.(client, confirmOriginalAnchors, activation, identityClose);
          if (!(await check(client))) {
            if (recovered) return restart();
            throw new BookCardPresentationStale();
          }
          const figureIds = ids.filter((id) => current.summaries.get(id)?.creativeWork);
          const accepted = await readPublicFigureViews(client, figureIds);
          if (accepted && figureIds.some((id) => !accepted.has(id))) return restart();
          figures = accepted;
        };
      };
      close.recover = async () => {
        // Cover evidence identifies the stale packets. Other failures still use page-wide eviction.
        const evict =
          discard &&
          withBoundedCommandConnection(deps.pool, Math.min(deps.deadline, Date.now() + 50), (client) =>
            discard(client, staleCards ?? prepared.publications),
          ).catch(() => {});
        const rebuild = async () => {
          const { selection, list } = await input.readStock();
          if (
            selection.lookahead !== lookahead ||
            ids.some((id) => selection.summaries.get(id)?.type !== 'schema:Book')
          )
            return restart();
          const prepareSummary = selection.prepareClose;
          const native = (await list(ids)).nativeClose?.();
          if (!prepareSummary || !native || ids.some((id) => !native.provisional.get(id))) return restart();
          return { selection, prepareSummary, native };
        };
        const [{ selection, prepareSummary, native }] = await Promise.all([rebuild(), evict]);
        current = {
          summaries: selection.summaries,
          facts: native.provisional,
          async prepare() {
            const [summary, list] = await Promise.allSettled([prepareSummary(), native.prepare()]);
            if (summary.status === 'rejected') throw summary.reason;
            if (list.status === 'rejected') throw list.reason;
            return async (client) => (await summary.value(client)) && (await list.value(client));
          },
        };
        recovered = true;
      };
      return {
        close,
        afterFinish(finished) {
          const accepted = figures;
          if (accepted === undefined || finished.hits.length !== ids.length) return restart();
          const contexts = boundWorkContexts(ids.map((id) => current.facts.get(id)?.workContext));
          return {
            ...finished,
            hits: finished.hits.map((hit, index) => {
              if (!isBookHit(hit) || hit.key.id !== ids[index]) return restart();
              const id = hit.key.id;
              const summary = current.summaries.get(id);
              const list = current.facts.get(id);
              const figure = accepted?.get(id)?.figure;
              if (!summary || !list) return restart();
              const workContext = contexts[index];
              return {
                ...hit,
                summary: { ...hit.summary, value: { ...summary, label: hit.summary.value.label } },
                facts: structuredClone(list.facts),
                ...(workContext ? { workContext } : {}),
                ...(figure && summary.creativeWork ? { figure: { ...figure, scale: { ...figure.scale } } } : {}),
              };
            }),
          };
        },
      };
    },
  };
}
