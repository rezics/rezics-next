import { footprintTargetHref } from '../../footprint/target-href';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import { saveLinkFacts } from '../../library/save-link-target';
import { SubjectConnections } from '../../features/pages/subject-connections-view';
import { contextHref } from '../../features/pages/context-navigation';
import { PendingPage } from '../../shell/pending';
import { subjectReaderPartition, useSubjectReaderRefresh } from '../../features/pages/context-reader';
import { Link, useLocation, useRouter } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useContext, type ComponentProps } from 'react';
import { ReadingUpdateContext } from '../../shell/reading-continuity';
import { SubjectPage } from '../../features/pages/subject';
import { subjectBody } from '../../features/pages/subject-read';
import { subjectFrame } from '../../features/pages/subject-frame-model';
import { pageRelationProperties, subjectPageTitle, subjectPageType } from '../../features/pages/subject-page-summary';
import { SubjectLink, subjectPageMessages, viewTabLabels } from '../../features/pages/route-support';
import { SubjectHeaderActions } from '../../features/pages/subject-reactions-view';
import { subjectHref } from '../../subject/subject-href';
import {
  RatingsContext,
  RatingsRecoveryContext,
  RatingPopulationsContext,
} from '../../features/pages/subject-ratings-view';
import { RatingControlContext } from '../../features/pages/rating-control-context';
import type { RatingSources, RatingSource } from '../../features/pages/subject-ratings';
import { SubjectRatingPopulations } from '../../features/pages/subject-rating-populations-view';
import { useSubjectPersonalReader } from '../../features/pages/subject-personal-reader';
import { useSubjectReactionReader } from '../../features/pages/subject-reaction-reader';
import {
  subjectLabelUndoFromSearch,
  subjectLibraryQuery,
  subjectPageQuery,
  subjectRatingQuery,
  subjectRelationsQuery,
  subjectReactionsQuery,
} from '../../features/pages/subject-queries';
import { SubjectLibrarySlot, subjectSlotName } from '../../library/subject-slot-view';
import { ClassificationReaderContext } from '../../features/pages/subject-classification-assessment-view';
import { subjectCatalogueTagDefinitions } from '../../features/pages/subject-catalogue-metadata/index';
import { shareCardPath } from '../../media/share-card';
import { catalogueCoverReport } from '../../moderation/cover-evidence';
import { pageHeadContext } from '../../shell/head-context';
import { useSession } from '../../session/query';
import { useOperationAdmission } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { Route } from './$id_.$slug';

/** The ordinary route's browser consumer, with its loader result kept at the existing BFF boundary. */
export function SubjectOverview({
  data,
  search,
}: {
  data: ReturnType<typeof Route.useLoaderData>;
  search: ReturnType<typeof Route.useSearch>;
}) {
  const { tabs, verification, reader: initialReader, page } = data;
  const { realm, slot, ratingFailure, ratingResult, labelResult, undoKey, node, streamProperty, streamDirection } =
    search;
  const browserSession = useSession();
  const { state: session } = browserSession;
  const readerKey = subjectReaderPartition(realm ?? page.requestedBoard, initialReader, browserSession);
  const locale = getLocale();
  const currentReader = useSubjectReaderRefresh(initialReader, readerKey);
  const id = page.subject!;
  const coverRead = subjectBody(page);
  const coverReport = coverRead && catalogueCoverReport(coverRead.subject, coverRead.summary?.cover);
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
                definitions: subjectCatalogueTagDefinitions(coverRead.subject, page.catalogue),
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
                        poster: share.book.edition ? undefined : shareCardPath(share, 'poster'),
                        title: share.title,
                      }
                    : undefined,
                }}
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
                    secondaryActions={
                      session === 'signed-in' &&
                      (subjectPageType(page) === 'schema:SoftwareApplication' ||
                        subjectPageType(page) === 'schema:ProductModel') && (
                        <Link
                          to="/my/footprints"
                          search={
                            subjectPageType(page) === 'schema:SoftwareApplication'
                              ? { softwareId: id }
                              : { deviceId: id }
                          }
                          className="inline-flex items-center rounded-md border px-3 py-2 text-sm"
                        >
                          {m.footprint_usage()}
                        </Link>
                      )
                    }
                  />
                }
                actions={(subject) => (
                  <SubjectLibrarySlot
                    allowLike={subject.allowLike}
                    editionFacts={
                      subject.type === 'bf:Instance' &&
                      !realm &&
                      !page.requestedBoard &&
                      !page.account &&
                      coverRead?.subject.id === subject.id &&
                      coverRead.subject.context === PAGE_GLOBAL_CONTEXT
                        ? saveLinkFacts(coverRead, locale)
                        : undefined
                    }
                    {...(subject.type === 'schema:Book' || subject.type === 'schema:BookSeries'
                      ? { presentation: 'book' as const }
                      : { presentation: 'detail' as const })}
                    subject={{
                      id: subject.id,
                      type: subject.type,
                      ...subjectSlotName(subjectFrame(page, subject.locale), subject.locale),
                    }}
                    locale={subject.locale}
                    documentLabels={data.documentLabels}
                    data={
                      library ?? {
                        session: 'signed-out',
                        csrfToken: null,
                        entryAvailable: false,
                        entry: null,
                        publicCollections: null,
                        publicCollectionsNext: null,
                        collectionsLoaded: false,
                        collections: null,
                        labels: null,
                      }
                    }
                    {...(library && undoKey ? { data: { ...library, labelUndoKey: undoKey } } : {})}
                  />
                )}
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
