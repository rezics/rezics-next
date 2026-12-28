import { collectionProfile } from '@rezics/definitions/contract';
import { bundledCollectionProfile } from '@rezics/definitions/bundled-display';
import { CollectionDesignationControl } from '../catalogue/collection-designation';
import { footprintTargetHref } from '../../footprint/target-href';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import { SubjectConnections } from './subject-connections-view';
import { contextHref } from './context-navigation';
import { PendingPage } from '../../shell/pending';
import { subjectReaderPartition, useSubjectReaderRefresh } from './context-reader';
import { useLocation, useRouter, type RouteApi } from '@tanstack/react-router';
import { useQuery, type InferDataFromTag } from '@tanstack/react-query';
import { useContext, type ComponentProps, type ReactNode } from 'react';
import { ReadingUpdateContext } from '../../shell/reading-continuity';
import { SubjectPage, type SubjectActionsInput } from './subject';
import { subjectBody } from './subject-read';
import { pageRelationProperties, subjectPageTitle, subjectPageType } from './subject-page-summary';
import { SubjectLink, subjectPageMessages, viewTabLabels } from './route-support';
import { SubjectHeaderActions } from './subject-reactions-view';
import { subjectHref } from '../../subject/subject-href';
import { RatingsContext, RatingsRecoveryContext, RatingPopulationsContext } from './subject-ratings-view';
import { RatingControlContext } from './rating-control-context';
import type { RatingSources, RatingSource } from './subject-ratings';
import { SubjectRatingPopulations } from './subject-rating-populations-view';
import { useSubjectPersonalReader } from './subject-personal-reader';
import { useSubjectReactionReader } from './subject-reaction-reader';
import {
  subjectLabelUndoFromSearch,
  subjectLibraryQuery,
  subjectPageQuery,
  subjectRatingQuery,
  subjectRelationsQuery,
  subjectReactionsQuery,
} from './subject-queries';
import { ClassificationReaderContext } from './subject-classification-assessment-view';
import { subjectCatalogueTagDefinitions } from './subject-catalogue-metadata/index';
import { pageHeadContext } from '../../shell/head-context';
import { useSession } from '../../session/query';
import { useOperationAdmission } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { getLocale, type Locale } from '../../paraglide/runtime.js';

type OverviewRoute = RouteApi<'/subjects/$id_/$slug'>;
type OverviewRead = Pick<NonNullable<ReturnType<typeof subjectBody>>, 'subject' | 'related' | 'summary'>;
type LibraryData = InferDataFromTag<unknown, ReturnType<typeof subjectLibraryQuery>['queryKey']>;

/** Keep all reader observations on this visit. The route binds the other features' presentation. */
export function SubjectOverviewReader({
  data,
  search,
  reportCover,
  posterPath,
  renderFootprintUsage,
  renderLibrarySlot,
}: {
  data: ReturnType<OverviewRoute['useLoaderData']>;
  search: ReturnType<OverviewRoute['useSearch']>;
  reportCover: (
    subject: Pick<OverviewRead['subject'], 'id' | 'statements'>,
    cover: NonNullable<OverviewRead['summary']>['cover'] | undefined,
  ) => ComponentProps<typeof SubjectHeaderActions>['coverReport'];
  posterPath: (page: { id: string; locale: Locale }) => string;
  renderFootprintUsage: (id: string) => ReactNode;
  renderLibrarySlot: (
    subject: SubjectActionsInput,
    source: { locale: Locale; library: LibraryData | undefined; edition: OverviewRead | undefined },
  ) => ReactNode;
}) {
  const { tabs, verification, reader: initialReader, page } = data;
  const { realm, slot, ratingFailure, ratingResult, labelResult, node, streamProperty, streamDirection } = search;
  const browserSession = useSession();
  const { state: session } = browserSession;
  const readerKey = subjectReaderPartition(realm ?? page.requestedBoard, initialReader, browserSession);
  const locale = getLocale();
  const currentReader = useSubjectReaderRefresh(initialReader, readerKey);
  const id = page.subject!;
  const coverRead = subjectBody(page);
  const definitions = coverRead && subjectCatalogueTagDefinitions(coverRead.subject, page.catalogue);
  const profile =
    coverRead &&
    (definitions
      ? collectionProfile(definitions, coverRead.subject.type)
      : bundledCollectionProfile(coverRead.subject.type));
  const coverReport = coverRead && reportCover(coverRead.subject, coverRead.summary?.cover);
  // The region checks this exact loader source. Observe it without starting a second read.
  useQuery({
    ...subjectPageQuery(id, locale, 'overview', data.realm, initialReader, page.requestedBoard),
    enabled: false,
    notifyOnChangeProps: [],
  });
  const labelUndo = subjectLabelUndoFromSearch(search);
  const frame = data.type ?? {};
  const relationsQuery = useQuery(subjectRelationsQuery(pageRelationProperties(page), locale));
  const relations = relationsQuery.data ?? {};
  const [questionQuery, figureQuery, globalQuery, statisticsQuery] = [
    useQuery(subjectRatingQuery(id, locale, 'question')),
    useQuery(subjectRatingQuery(id, locale, 'figure')),
    useQuery(subjectRatingQuery(id, locale, 'global')),
    useQuery(subjectRatingQuery(id, locale, 'statistics')),
  ];
  const publicRatings: RatingSources = {
    question: questionQuery.data?.question ?? (questionQuery.isError ? { kind: 'failed' } : { kind: 'idle' }),
    figure: figureQuery.data?.figure ?? (figureQuery.isError ? { kind: 'failed' } : { kind: 'idle' }),
    global: globalQuery.data?.global ?? (globalQuery.isError ? { kind: 'failed' } : { kind: 'idle' }),
    statistics: statisticsQuery.data?.statistics ?? (statisticsQuery.isError ? { kind: 'failed' } : { kind: 'idle' }),
  };
  const retryRatingSource = (source: RatingSource) => {
    const request = {
      question: questionQuery,
      figure: figureQuery,
      global: globalQuery,
      statistics: statisticsQuery,
    }[source];
    void request.refetch().catch(() => {});
  };
  const { data: library } = useQuery({
    ...subjectLibraryQuery(id, locale, slot === 'collections', labelResult, labelUndo, subjectPageType(page)),
    enabled: session === 'signed-in',
  });
  const ratingAdmission = useOperationAdmission('rating.vote_get');
  const personal = useSubjectPersonalReader({
    subjectId: id,
    locale,
    view: 'overview',
    session: browserSession,
    enabled: currentReader,
    includeOwnRating: ratingAdmission === 'available' && ratingTargetGrain(coverRead?.subject.type) === 'work',
  });
  const reader = personal.reader;
  const ownRating =
    ratingAdmission === 'denied' || ratingAdmission === 'unavailable'
      ? { reader: personal.readerId, kind: 'unavailable' as const }
      : personal.ownRating;
  const ratings = publicRatings;
  const location = useLocation();
  const currentHref = useContext(ReadingUpdateContext) ? data.currentHref : location.publicHref;
  const returnTo = contextHref(currentHref.split(/[?#]/, 1)[0]!, realm);
  const router = useRouter();
  const nonce = router.options.ssr?.nonce;
  const share = data.shareCard?.kind === 'ready' ? data.shareCard.page : undefined;
  const inventory = useOperationAdmission('classification_ballot.own_page');
  if (!currentReader) return <PendingPage />;
  return (
    <ClassificationReaderContext.Provider
      value={{
        title: subjectPageTitle(page, locale),
        session,
        reader: personal.sessionReady ? personal.readerId : null,
        csrfToken: browserSession.csrfToken,
        inventory: inventory === 'available',
        fallback:
          coverRead && !realm && !page.account && !coverRead.account
            ? {
                subject: coverRead.subject,
                related: coverRead.related,
                definitions: definitions || undefined,
                locale,
                spoilerThreshold: reader.spoilerLevel,
                currentHref: returnTo,
              }
            : undefined,
      }}
    >
      <RatingControlContext.Provider
        value={{
          subjectId: id,
          locale,
          returnTo: session === 'signed-out' ? currentHref : returnTo,
          session,
          own: ownRating,
          ownRatingRetry: personal.ownRatingRetry,
          ...(personal.binding ? { binding: personal.binding } : {}),
          ...(ratingResult ? { result: ratingResult } : ratingFailure ? { result: 'rejected' as const } : {}),
        }}
      >
        <RatingsRecoveryContext.Provider value={retryRatingSource}>
          <RatingPopulationsContext.Provider
            value={
              ratings.question.kind === 'ready' ? (
                <SubjectRatingPopulations
                  subjectId={id}
                  question={ratings.question.value}
                  locale={locale}
                  session={browserSession}
                  enabled={currentReader}
                />
              ) : null
            }
          >
            <RatingsContext.Provider value={ratings}>
              <SubjectPage
                readerPreferencesPending={personal.preferencesLoading}
                communityQueryKey={data.communityQueryKey}
                page={page}
                selectedNode={node}
                selectedStreamProperty={streamProperty}
                selectedStreamDirection={streamDirection}
                currentHref={currentHref}
                readingAdmission={JSON.stringify([
                  browserSession.state,
                  browserSession.subject,
                  browserSession.csrfToken,
                ])}
                refreshCommunityAdvice={() => router.invalidate()}
                recoverCatalogueFileReader={() => router.invalidate()}
                recoverMusicReleaseReader={() => router.invalidate()}
                returnTo={search.via}
                fileSource={search.fileSource}
                verification={verification}
                connections={
                  currentReader ? (
                    <SubjectConnections page={page} viewer={browserSession} returnTo={search.via} />
                  ) : undefined
                }
                locale={getLocale()}
                messages={subjectPageMessages()}
                reader={reader}
                {...(frame.label ? { typeLabel: frame.label } : {})}
                {...(frame.ratio ? { ratio: frame.ratio } : {})}
                relations={relations}
                link={SubjectLink}
                tabs={tabs}
                tabLabels={viewTabLabels()}
                invitation={m.subject_empty()}
                {...(nonce !== undefined ? { nonce } : {})}
                renderJsonLd={false}
                bookActions={{
                  title: share?.title ?? subjectPageTitle(page, locale),
                  footprintHref: session === 'signed-in' ? footprintTargetHref(locale, id, 'add') : undefined,
                  share: share?.book
                    ? {
                        href: new URL(share.book.href, pageHeadContext(share.book.href).origin).href,
                        ...(share.book.detail ? { detail: share.book.detail } : {}),
                        poster: share.book.edition ? undefined : posterPath(share),
                        title: share.title,
                      }
                    : undefined,
                }}
                designation={
                  coverRead &&
                  !realm &&
                  !page.requestedBoard &&
                  !page.account &&
                  !coverRead.account &&
                  coverRead.subject.id === id &&
                  coverRead.subject.context === PAGE_GLOBAL_CONTEXT &&
                  profile && (
                    <CollectionDesignationControl
                      source="subjects"
                      id={id}
                      targetRevision={coverRead.subject.revision}
                      viewer={session === 'signed-in' ? (browserSession.subject ?? null) : null}
                      csrf={session === 'signed-in' ? (browserSession.csrfToken ?? null) : null}
                    />
                  )
                }
                supplementaryActions={
                  <OverviewHeaderActions
                    panelTarget={subjectPageTitle(page, locale)}
                    id={id}
                    canonicalHref={subjectHref({ id, label: subjectPageTitle(page, locale) }, locale).href}
                    locale={locale}
                    session={browserSession}
                    returnTo={returnTo}
                    verification={verification}
                    {...(coverReport ? { coverReport } : {})}
                    secondaryActions={session === 'signed-in' && renderFootprintUsage(id)}
                  />
                }
                actions={(subject) =>
                  renderLibrarySlot(subject, {
                    locale,
                    library,
                    edition:
                      subject.type === 'bf:Instance' &&
                      !realm &&
                      !page.requestedBoard &&
                      !page.account &&
                      coverRead?.subject.id === subject.id &&
                      coverRead.subject.context === PAGE_GLOBAL_CONTEXT
                        ? coverRead
                        : undefined,
                  })
                }
              />
            </RatingsContext.Provider>
          </RatingPopulationsContext.Provider>
        </RatingsRecoveryContext.Provider>
      </RatingControlContext.Provider>
    </ClassificationReaderContext.Provider>
  );
}

/** Reaction reads are scoped to the optional community tools. */
function OverviewHeaderActions({
  id,
  locale,
  session,
  ...props
}: Pick<
  ComponentProps<typeof SubjectHeaderActions>,
  'panelTarget' | 'canonicalHref' | 'verification' | 'coverReport' | 'returnTo' | 'secondaryActions'
> & {
  id: string;
  locale: string;
  session: ReturnType<typeof useSession>;
}) {
  const signedIn = session.state === 'signed-in';
  const counts = useQuery(subjectReactionsQuery(id, locale));
  const selected = useSubjectReactionReader({ subjectId: id, locale, view: 'overview', session, enabled: true });
  return (
    <SubjectHeaderActions
      {...props}
      id={id}
      locale={locale}
      reactions={counts.data ? { ...counts.data, value: selected.ownReaction?.value ?? null } : null}
      publicRecovery={{ pending: counts.isFetching, retry: () => void counts.refetch() }}
      signedIn={signedIn}
      personalReady={!signedIn || selected.ready}
      reactionOrigin={selected.origin}
      reactionRecovery={{
        failed: selected.recoveryFailed,
        pending: selected.recoveryPending,
        retry: selected.retryOwnReaction,
      }}
    />
  );
}
