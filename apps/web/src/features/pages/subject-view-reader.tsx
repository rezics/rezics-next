import { literaryReaderType, type PageContinuation } from '@rezics/composition';
import { getRouteApi, useLocation, useRouter } from '@tanstack/react-router';
import { ReadingUpdateContext } from '../../shell/reading-continuity';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { subjectViewPagesQuery } from './subject-queries';
import { subjectVisitReturn } from './subject-visit-navigation';
import { ClassificationReaderContext } from './subject-classification-assessment-view';
import { useOperationAdmission } from '../../kernel/exposure';
import { SubjectCommunityRealmSettings } from '../../community/subject-community-realm-settings';
import { PendingPage } from '../../shell/pending';
import { subjectReaderPartition, useSubjectReaderRefresh } from './context-reader';
import { useSubjectPersonalReader } from './subject-personal-reader';
import { useQuery } from '@tanstack/react-query';
import { useContext, useState } from 'react';
import { RatingControlContext } from './rating-control-context';
import { workQuestionDomain } from './work-question-domain';
import { useReaderVisit } from '../../reader/lifetime';
import { SubjectLink, subjectPageMessages, viewTabLabels } from './route-support';
import { WorkFranchiseReading } from './showcase-work';
import { SubjectFrame, SubjectViewPage } from './subject-frame';
import { SubjectDiscussionView } from './subject-discussion-view';
import { SubjectLibraryLeaf } from './subject-library-leaf';
import { subjectHref } from '../../subject/subject-href';
import { useSession } from '../../session/query';
import { subjectReviewRequested } from './subject-review-arrival';
import { SubjectCandidateCuration } from './subject-candidate-curation';

const Route = getRouteApi('/subjects/$id_/$slug_/$view');
type SubjectRouteData = ReturnType<typeof Route.useLoaderData>;

export function SubjectCommunityReader({ data }: { data: Extract<SubjectRouteData, { kind: 'community' }> }) {
  const session = useSession();
  const router = useRouter();
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const locale = getLocale();
  const currentReader = subjectReaderPartition(data.frame.id, data.read.reader, session);
  const admitted = useSubjectReaderRefresh(data.read.reader, currentReader);
  const location = useLocation();
  const visitKey = JSON.stringify([location.state.__TSR_key, location.publicHref, data.read.reader, data.read.now]);
  const visit = useReaderVisit(visitKey, locale, getLocale);
  const identified = session.state === 'signed-in' || session.state === 'signed-out';
  if (!admitted) return <PendingPage />;
  return (
    <SubjectDiscussionView
      read={data.read}
      rowActions={
        identified && visit.isCurrent()
          ? {
              reader: data.read.reader,
              origin: { key: visitKey, isCurrent: visit.isCurrent },
              verification: data.read.verification,
            }
          : undefined
      }
      view={data.view}
      base={data.href}
      visitHref={data.visitHref}
      routeHash={location.hash}
      subjectId={data.frame.id}
      selectedRealm={data.authoringRealm}
      locale={locale}
      onRetry={() => router.invalidate()}
      settings={
        data.view === 'discussion' && session.state === 'signed-in' ? (
          <SubjectCommunityRealmSettings
            subjectId={data.frame.id}
            realms={data.read.realms?.state === 'ready' ? data.read.realms.items : []}
            onSaved={async () => {
              if (search.communityCursor || search.realmsCursor) {
                await navigate({
                  search: (previous) => ({ ...previous, communityCursor: undefined, realmsCursor: undefined }),
                  resetScroll: false,
                  replace: true,
                });
              } else await router.invalidate();
            }}
          />
        ) : undefined
      }
      frame={
        <SubjectFrame
          frame={data.frame}
          locale={locale}
          link={SubjectLink}
          unlabelled={m.subject_value_unlabelled()}
          coverLabels={{
            withheld: m.subject_cover_withheld(),
            reveal: m.subject_cover_reveal(),
            credit: m.subject_cover_credit(),
            via: m.subject_cover_via(),
          }}
          {...(data.type.label ? { typeLabel: data.type.label } : {})}
          {...(data.type.ratio ? { ratio: data.type.ratio } : {})}
          tabs={data.tabs}
          tabLabels={viewTabLabels()}
          view="discussion"
          {...(data.view === 'questions' ? { activeTab: 'questions' } : {})}
          library={<SubjectLibraryLeaf frame={data.frame} locale={locale} session={session} />}
        />
      }
    />
  );
}

export function ComposedSubjectViewReader({
  data,
  subjectViewLabel,
}: {
  data: Extract<SubjectRouteData, { kind: 'composed' }>;
  subjectViewLabel: (view: unknown) => string;
}) {
  const {
    type,
    frame,
    tabs,
    view,
    cursor,
    nextHref,
    realm,
    node,
    streamProperty,
    streamDirection,
    relations,
    reader: initialReader,
    page,
    detailIdentity,
    verification,
    communityQueryKey,
    currentHref: readingHref,
  } = data;
  const browserSession = useSession();
  const search = Route.useSearch();
  const readerKey = subjectReaderPartition(
    realm ?? data.reviewPlace ?? page.requestedBoard,
    initialReader,
    browserSession,
  );
  const currentReader = useSubjectReaderRefresh(initialReader, readerKey);
  const ratingAdmission = useOperationAdmission('rating.vote_get');
  const domain = view === 'reviews' && !page.account && frame.id === page.subject
    ? workQuestionDomain(frame.type, frame.summary?.types) : undefined;
  const [ratingSubject, readRating] = useState<string>();
  const personal = useSubjectPersonalReader({
    subjectId: page.subject!,
    locale: getLocale(),
    view,
    session: browserSession,
    enabled: currentReader,
    includeOwnRating: !!domain && ratingSubject === frame.id && ratingAdmission === 'available',
  });
  const reader = personal.reader;
  const location = useLocation();
  const currentHref = useContext(ReadingUpdateContext) ? readingHref : location.publicHref;
  const bookReviews = view === 'reviews' && literaryReaderType(frame.type, frame.summary?.types);
  const navigate = Route.useNavigate();
  const nonce = useRouter().options.ssr?.nonce;
  const locale = getLocale();
  // The region checks this exact loader source. Observe it without starting a second read.
  useQuery({
    ...subjectViewPagesQuery(
      page.subject!,
      locale,
      view,
      cursor,
      realm,
      node,
      initialReader,
      page.requestedBoard,
      page.reviewQuery,
      undefined,
      undefined,
      page.sort,
      data.reviewPlace,
    ),
    queryKey: communityQueryKey,
    enabled: false,
    notifyOnChangeProps: [],
  });
  const onWorkContinue = (continuation: PageContinuation) => {
    void navigate({
      search: (previous) => ({ ...previous, node: continuation.node, cursor: continuation.cursor }),
      hash: '#work-franchise',
      resetScroll: false,
    });
  };
  const inventory = useOperationAdmission('classification_ballot.own_page');
  if (!currentReader) return <PendingPage />;
  const content = (
    <SubjectViewPage
      readerPreferencesPending={personal.preferencesLoading}
      communityQueryKey={communityQueryKey}
      page={page}
      detailIdentity={detailIdentity}
      detailNavigation={
        view === 'details' || view === 'characters'
          ? {
              base: subjectHref({ id: frame.id, label: frame.title.text }, locale).href,
              locale,
              tabs,
              labels: viewTabLabels(),
              realm,
              returnTo: subjectVisitReturn(search.via, locale),
            }
          : undefined
      }
      currentHref={currentHref}
      readingAdmission={JSON.stringify([browserSession.state, browserSession.subject, browserSession.csrfToken])}
      selectedNode={node}
      selectedStreamProperty={streamProperty}
      selectedStreamDirection={streamDirection}
      selectedCursor={cursor}
      onWorkContinue={onWorkContinue}
      finiteWorkRegionReader={WorkFranchiseReading}
      {...(relations ? { relations } : {})}
      {...(search.via ? { returnTo: search.via } : {})}
      subjectLabel={frame.title.text}
      curation={
        view === 'details' && !realm && subjectReviewRequested(location.publicHref, page.subject!, locale) ? (
          <SubjectCandidateCuration id={page.subject!} locale={locale} />
        ) : undefined
      }
      locale={locale}
      messages={subjectPageMessages()}
      {...(verification ? { verification } : {})}
      reader={reader}
      {...(type.label ? { typeLabel: type.label } : {})}
      {...(type.ratio ? { ratio: type.ratio } : {})}
      link={SubjectLink}
      view={view}
      bookReviews={bookReviews}
      label={subjectViewLabel(view)}
      {...(nextHref ? { nextHref } : {})}
      frame={
        <SubjectFrame
          frame={frame}
          realm={realm}
          locale={locale}
          link={SubjectLink}
          reader={reader}
          coverLabels={{
            withheld: m.subject_cover_withheld(),
            reveal: m.subject_cover_reveal(),
            credit: m.subject_cover_credit(),
            via: m.subject_cover_via(),
          }}
          unlabelled={m.subject_value_unlabelled()}
          {...(type.label ? { typeLabel: type.label } : {})}
          {...(type.ratio ? { ratio: type.ratio } : {})}
          tabs={tabs}
          tabLabels={viewTabLabels()}
          view={view}
          {...(search.via ? { returnTo: search.via } : {})}
          library={<SubjectLibraryLeaf frame={frame} locale={locale} session={browserSession} />}
        />
      }
      {...(nonce !== undefined ? { nonce } : {})}
      renderJsonLd={false}
    />
  );
  if (domain) return (
    <RatingControlContext.Provider value={{
      subjectId: frame.id, locale, returnTo: currentHref, session: browserSession.state,
      own: personal.ownRating,
      ...(personal.binding ? { binding: personal.binding } : {}),
      reviews: { domain, readOverall: () => readRating(frame.id) },
    }}>
      {content}
    </RatingControlContext.Provider>
  );
  if (view !== 'details') return content;
  return (
    <ClassificationReaderContext.Provider
      value={{
        session: browserSession.state,
        reader: personal.sessionReady ? personal.readerId : null,
        csrfToken: browserSession.csrfToken,
        inventory: inventory === 'available',
      }}
    >
      {content}
    </ClassificationReaderContext.Provider>
  );
}
