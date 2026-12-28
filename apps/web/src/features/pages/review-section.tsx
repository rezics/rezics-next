import { createContext, useContext, useId, useLayoutEffect, type ReactNode } from 'react';
import { LITERARY_REVIEW_PREVIEW_LIMIT, PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { useRouter } from '@tanstack/react-router';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ReviewSummary, useReviewSummary } from '../../about-post';
import { m } from '../../paraglide/messages.js';
import { OwnRatingReviews } from '../../threads/own-rating-reviews';
import { websiteSignInHref } from '../../session/return-target';
import { formatCount } from '../count';
import { AdvancedRatings } from './advanced-ratings';
import { SubjectRatingContext } from './book-ratings-authoring';
import { FollowedReviewFilter, reviewFilterNavigation } from './followed-reviews';
import { OverviewContext } from './overview-context';
import { headingClass, OverviewTitle } from './overview-section';
import { READING_REVIEW_PREVIEW_LIMIT, ReadingDomainContext } from './reading-overview';
import { ReviewFilters } from './review-filters';
import { ReviewIntroduction, ReviewRatings, useReviewRatingSources, type ReviewSources } from './review-ratings';
import { communityWindowCount, type CommunityRegion, type SubjectCommunity } from './subject-community';
import {
  CommunityDirectoryLink,
  CommunityFeed,
  CommunityFrame,
  CommunityOrder,
  actionClass,
} from './subject-community-feed';
import { useSubjectCommunityReading } from './subject-community-lifetime';
import {
  ADVANCED_RATINGS,
  followReviewLink,
  placedReviewsHref,
  subjectPublicationHref,
} from './subject-community-navigation';
import { useCommunityWindow, type CommunityWindowProps } from './subject-community-window';
import { SelectedReviewQuestion, useSelectedReviewQuestion } from './subject-review-criteria';
import {
  focusFirstReview,
  rememberOwnReviewReturn,
  restoreBookReviewReturn,
  revealBookReviewReturn,
} from './subject-review-history';
import { reviewThemesForWindow } from './subject-review-themes';
import { StreamHeading } from './view-heading';
import type { BookReviewStarFilter } from './work-rating-distribution';
import { WorkRatings } from './work-ratings';
import { WorkRatingSourcesProvider } from './work-rating-sources';

export type ReviewSectionProps = CommunityWindowProps & { placement: 'overview' | 'page' };

/** One Subject ReviewList, from the score through the last admitted row.
 * The caller supplies the native window and destination. Placement never changes the request or grants access.
 */
export function ReviewSection({ placement, ...props }: ReviewSectionProps) {
  const overview = useContext(OverviewContext);
  const owner = overview?.reviewNode;
  const primary = !owner || owner === props.id;
  const literary = useLiteraryReviews();
  const limit =
    placement === 'overview' ? (literary ? LITERARY_REVIEW_PREVIEW_LIMIT : READING_REVIEW_PREVIEW_LIMIT) : undefined;
  const visit = useCommunityWindow(props, 'review', placement, limit);
  const {
    id,
    subject,
    locale,
    community,
    reading,
    updatingReading,
    currentHref,
    region,
    publicRegion,
    following,
    router,
    section,
    heading,
    headingLevel,
    rowHeadingLevel,
    signedIn,
    personal,
    selection,
    paged,
    threads,
    rows,
    next,
    href,
    links,
    order,
    returnTo,
  } = visit;
  const options = { locale: locale as never };
  const ratingSources = useReviewRatingSources();
  const summary = useReviewSummary(
    id,
    subject.id,
    !following.active &&
      reading.available &&
      !updatingReading &&
      region.state === 'ready' &&
      region.context.subjectId === subject.id &&
      !region.request?.cursor &&
      !region.request?.reviewQuery
      ? region.context.place.id
      : undefined,
  );

  // The summary can settle after the original controls return when a reader clears a filter.
  function revealFocusedControl() {
    const active = section.current?.querySelector<HTMLElement>(
      '[data-slot="followed-reviews"]:focus, [data-slot="sort-selector"]:focus, [data-review-criteria]:focus, [data-review-theme]:focus, [data-review-more]:focus, [data-own-reviews]:focus',
    );
    if (active) revealBookReviewReturn(active);
  }
  useLayoutEffect(revealFocusedControl, [following.active]);

  // This effect must run after useCommunityWindow has mounted the observation.
  useLayoutEffect(() => {
    if (!currentHref || !section.current || !heading.current || !reading.isCurrent()) return;
    if (region.state === 'loading' || updatingReading) return;
    const target = restoreBookReviewReturn(
      currentHref,
      section.current,
      heading.current,
      summary ? 'pending' : undefined,
    );
    if (!target || !router) return;
    const stop = router.subscribe('onRendered', ({ toLocation }) => {
      if (toLocation.publicHref !== currentHref) return;
      stop();
      if (reading.isCurrent()) revealBookReviewReturn(target);
    });
    return stop;
  }, [region.state, updatingReading, currentHref, reading.key, reading.available, router, summary]);

  const entry = reviewEntry(publicRegion, community?.reader, signedIn);
  const population = overview?.context?.population;
  const reviewPlaceName =
    publicRegion.state === 'ready' && publicRegion.context?.place.kind === 'realm'
      ? publicRegion.context.place.title
      : population?.kind === 'realm' && publicRegion.request?.place === population.id
        ? population.title
        : undefined;
  const placed = !!reviewPlaceName || selection?.has('reviewPlace');
  const fallback = population?.kind === 'global' && selection?.has('realm');
  const offerByReviews = paged || placed || fallback;
  const title = reviewPlaceName
    ? m.work_reviews_in({ place: reviewPlaceName }, options)
    : fallback
      ? m.work_global_reviews({}, options)
      : !paged
        ? literary
          ? m.subject_book_community_reviews({}, options)
          : m.work_reviews_heading({}, options)
        : m.subject_reviews({}, options);
  const pageQuestion =
    region.request?.place !== PAGE_GLOBAL_CONTEXT
      ? undefined
      : ratingSources?.question.kind === 'ready'
        ? ratingSources.question.value
        : undefined;
  const citedQuestion = threads.find((thread) => thread.card?.citation.state === 'available')?.card?.citation;
  const editionQuestion = publicRegion.state === 'ready' ? publicRegion.editionQuestion : undefined;
  const reviewQuestion =
    pageQuestion ??
    (editionQuestion === undefined && citedQuestion?.state === 'available' ? citedQuestion.question : undefined);
  const globalQuestion = useSelectedReviewQuestion(
    primary && paged && publicRegion.state === 'ready' && editionQuestion === undefined
      ? publicRegion.request?.reviewQuery?.ratingQuestionId
      : undefined,
    locale,
  );
  const selectedQuestion = editionQuestion === undefined ? globalQuestion : (editionQuestion ?? undefined);
  const total =
    !following.active && region.state === 'ready' && !region.request?.cursor
      ? communityWindowCount(threads.length, next, region.reviewTotal)
      : undefined;
  const count = threads.length > 0 ? total : undefined;
  const invitation = primary &&
    entry &&
    reading.available &&
    publicRegion.state === 'ready' &&
    publicRegion.context.subjectId === subject.id &&
    (paged ||
      signedIn ||
      (!community?.reader && (personal?.session === 'signed-out' || (!personal && entry.guest)))) && (
      <WriteReviewLink
        locale={locale}
        subjectId={subject.id}
        placeId={entry.placeId}
        returnTo={returnTo}
        guest={entry.guest}
        current={community?.reader ? reading.privateActionsCurrent : reading.isCurrent}
      />
    );
  const completeWindow = count?.relation === 'exact' && count.value === rows.length;
  const article = summary && !summary.pending && region.state === 'ready' && (
    <ReviewSummary
      context={region.context}
      headingLevel={rowHeadingLevel}
      onSettled={() => {
        revealFocusedControl();
        if (!currentHref || !section.current || !heading.current || !reading.isCurrent()) return;
        const target = restoreBookReviewReturn(currentHref, section.current, heading.current, 'settled');
        if (target) section.current.scrollIntoView({ block: 'start', behavior: 'instant' });
      }}
    />
  );
  const themes = reviewThemesForWindow(visit);
  function readReviews() {
    if (section.current) focusFirstReview(section.current);
  }
  const hasList =
    following.active ||
    (publicRegion.state === 'ready' &&
      (publicRegion.threads.length > 0 ||
        publicRegion.next ||
        publicRegion.request?.cursor ||
        publicRegion.request?.reviewQuery));
  const controls = (
    <>
      {hasList && <FollowedReviewFilter filter={following} locale={locale} />}
      {hasList && <CommunityOrder visit={visit} title={title} />}
      {paged &&
        primary &&
        signedIn &&
        reading.available &&
        !updatingReading &&
        publicRegion.state === 'ready' &&
        publicRegion.context.subjectId === subject.id && (
          <OwnRatingReviews
            key={reading.key}
            subjectId={subject.id}
            locale={locale}
            returnTo={returnTo}
            onVisit={() => {
              if (currentHref && section.current && reading.isCurrent())
                rememberOwnReviewReturn(currentHref, section.current);
            }}
          />
        )}
    </>
  );
  const header = (trigger?: ReactNode) => (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2">
        <StreamHeading ref={heading} tabIndex={-1} level={headingLevel} id={`${id}-title`} className={headingClass}>
          <OverviewTitle
            title={title}
            href={!paged && region.state === 'ready' ? href : undefined}
            link={CommunityDirectoryLink}
          />
        </StreamHeading>
        {placed && (
          <a
            className={cn(actionClass, 'inline-flex min-h-10 items-center underline underline-offset-4')}
            href={placedReviewsHref(href, PAGE_GLOBAL_CONTEXT)}
            onClick={(event) => followReviewLink(router, true, event)}
          >
            {m.work_global_reviews({}, options)}
          </a>
        )}
        {!paged && controls}
      </div>
      {trigger ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {trigger}
          {invitation}
        </div>
      ) : (
        offerByReviews && invitation
      )}
    </div>
  );
  // Readers can clear a filter after a list failure. Only a ready response supplies rows or creation advice.
  const canRecover =
    publicRegion.state === 'unavailable' &&
    reading.available &&
    !updatingReading &&
    publicRegion.request?.threadKind === 'review' &&
    publicRegion.request.id === subject.id;
  const filters = (
    <ReviewFilters
      key={JSON.stringify([locale, region.request?.reviewQuery?.q])}
      href={href}
      region={publicRegion}
      readReviews={rows.length && region.state === 'ready' && !updatingReading ? readReviews : undefined}
      summary={article}
      themes={themes}
      question={reviewQuestion?.lifecycle?.state !== 'retired' ? reviewQuestion : undefined}
      locale={locale}
      listControls={controls}
      sources={ratingSources}
    />
  );
  const list = (
    <CommunityFrame visit={visit}>
      {paged && primary && (publicRegion.state === 'ready' || canRecover) ? (
        personal?.reviews &&
        reading.available &&
        !updatingReading &&
        (personal.session === 'signed-out' || (personal.session === 'signed-in' && reading.viewer)) ? (
          <AdvancedRatings
            key={JSON.stringify([reading.key, personal.binding?.key])}
            linked={(currentHref?.split('#')[1] ?? router?.state.location.hash) === ADVANCED_RATINGS}
            control={personal}
            header={header}
            href={href}
            title={subject.label}
            visit={{
              subjectId: subject.id,
              locale,
              domain: personal.reviews.domain,
              realm:
                publicRegion.state === 'ready' && publicRegion.context.place.kind === 'realm'
                  ? publicRegion.context.place.id
                  : undefined,
              expectedReader: reading.viewer?.subject ?? null,
            }}
          >
            {filters}
          </AdvancedRatings>
        ) : (
          <>
            {header()}
            {filters}
          </>
        )
      ) : (
        <>
          {paged && header()}
          <ReviewIntroduction themes={themes} summary={article} />
          {paged && controls}
        </>
      )}
      {!paged && header()}
      {count && (!completeWindow || (paged && region.request?.reviewQuery)) && (
        <p data-slot="book-review-window" role="status" className="text-sm text-muted-foreground tabular-nums">
          {completeWindow
            ? exactReviewCount(count.value, locale)
            : (literary ? m.subject_book_review_window : m.work_review_window)(
                {
                  first: new Intl.NumberFormat(locale).format(1),
                  last: new Intl.NumberFormat(locale).format(rows.length),
                  count: formatCount(count, locale),
                },
                options,
              )}
        </p>
      )}
      <CommunityFeed
        key={
          paged && overview ? JSON.stringify([overview.reader.spoilerLevel, overview.reader.suitability]) : undefined
        }
        visit={visit}
        literary={literary}
        hasInvitation={!!entry}
      />
    </CommunityFrame>
  );
  if (paged || !primary)
    return <SelectedReviewQuestion.Provider value={selectedQuestion}>{list}</SelectedReviewQuestion.Provider>;
  // Only an exact unfiltered count for this audience belongs beside the public vote count.
  const reviewCount =
    total?.relation === 'exact' && region.request?.place === PAGE_GLOBAL_CONTEXT && !region.request.reviewQuery
      ? exactReviewCount(total.value, locale)
      : undefined;
  return (
    <ReviewOverview
      subjectId={subject.id}
      reviewsHref={href}
      reviewCount={reviewCount}
      linkedReviewPlace={publicRegion.request?.place}
      locale={locale}
      invitation={offerByReviews ? null : invitation}
      sources={ratingSources}
      starFilter={
        publicRegion.state === 'ready' && publicRegion.request?.place === PAGE_GLOBAL_CONTEXT
          ? {
              href: (stars) => {
                const target = new URL(links.ordered(order), 'https://rezics.invalid');
                target.searchParams.set('stars', String(stars));
                return target.pathname + target.search;
              },
              onClick: (event) => followReviewLink(router, true, event, reviewFilterNavigation(router)),
            }
          : undefined
      }
    >
      {list}
    </ReviewOverview>
  );
}

/** A reading Overview can offer rating questions even without a ReviewList. */
export function RatingsOnly({ subjectId, locale }: { subjectId: string; locale: string }) {
  const sources = useReviewRatingSources();
  return <ReviewOverview subjectId={subjectId} locale={locale} sources={sources} />;
}

function ReviewOverview({
  subjectId,
  locale,
  invitation,
  sources,
  starFilter,
  reviewsHref,
  linkedReviewPlace,
  reviewCount,
  children,
}: {
  subjectId: string;
  locale: string;
  invitation?: ReactNode;
  sources: ReviewSources;
  starFilter?: BookReviewStarFilter | undefined;
  reviewCount?: string | undefined;
  linkedReviewPlace?: string | undefined;
  reviewsHref?: string | undefined;
  children?: ReactNode;
}) {
  const domain = useContext(ReadingDomainContext);
  const headingId = useId();
  const options = { locale: locale as never };
  const showHeading = Boolean(useContext(SubjectRatingContext) || invitation);
  const page = useContext(OverviewContext);
  const population = page?.context?.population;
  // Mixed overviews replace the panel when preferences resolve. A suggestion, draft or disclosure
  // opened on the retiring panel would be lost, and the replacement could draw a second prompt.
  const ready = !page?.readerPreferencesPending;
  const realm = population?.kind === 'realm' ? population.id : undefined;
  const body = (
    <div data-slot="subject-ratings-and-reviews" className="min-w-0 space-y-6 empty:hidden sm:space-y-8">
      {showHeading && (
        <section
          id="book-ratings-and-reviews"
          data-slot="book-ratings-authoring"
          aria-labelledby={headingId}
          tabIndex={-1}
          className="flex min-w-0 scroll-mt-32 flex-wrap items-center justify-between gap-x-4 gap-y-2"
        >
          <h2 id={headingId} className={headingClass + ' max-sm:text-xl'}>
            {domain === 'book' ? m.subject_book_ratings_authoring({}, options) : m.work_ratings_title({}, options)}
          </h2>
          {invitation}
        </section>
      )}
      {!realm && !(domain && page?.realm) && (!linkedReviewPlace || linkedReviewPlace === PAGE_GLOBAL_CONTEXT) && (
        <ReviewRatings
          onOverview
          reviewCount={reviewCount}
          locale={locale}
          subjectId={subjectId}
          sources={sources}
          starFilter={starFilter}
        />
      )}
      {domain && ready && (
        <WorkRatings
          overallOnCover
          key={JSON.stringify([subjectId, realm, locale])}
          subjectId={subjectId}
          domain={domain}
          locale={locale}
          realm={realm}
          reviewsHref={reviewsHref ?? page?.reviewsHref}
          underReviewHeading={showHeading}
          reviewCount={reviewCount}
          linkedReviewPlace={linkedReviewPlace}
        />
      )}
      {children}
    </div>
  );
  return domain && ready ? (
    <WorkRatingSourcesProvider subjectId={subjectId} locale={locale} domain={domain} realm={realm}>
      {body}
    </WorkRatingSourcesProvider>
  ) : (
    body
  );
}

function exactReviewCount(value: number, locale: string) {
  const options = { locale: locale as never };
  return value === 1
    ? m.subject_review_profile_one_review({}, options)
    : m.subject_review_profile_reviews({ count: new Intl.NumberFormat(locale).format(value) }, options);
}

export function BookReviewCount({
  community,
  reviewNode,
  subjectId,
  queryKey,
  locale,
}: {
  community: SubjectCommunity;
  reviewNode: string;
  subjectId: string;
  queryKey: readonly unknown[] | undefined;
  locale: string;
}) {
  const region = community.nodes ? community.nodes[reviewNode] : community.regions.review;
  const reading = useSubjectCommunityReading({
    source: community.sourceKey ?? community,
    descriptor: JSON.stringify([subjectId, community.contextId, reviewNode, locale]),
    reader: community.reader ?? null,
    queryKey: queryKey ?? community.queryKey,
  });
  if (
    !reading.available ||
    region?.state !== 'ready' ||
    region.context.place.kind !== 'global' ||
    region.context.subjectId !== subjectId ||
    region.request?.cursor ||
    region.request?.reviewQuery
  )
    return null;
  const count = communityWindowCount(region.threads.length, region.next, region.reviewTotal);
  if (count?.relation !== 'exact') return null;
  return <span> · {exactReviewCount(count.value, locale)}</span>;
}

export const BookReviewsContext = createContext(false);

function useLiteraryReviews() {
  const fullView = useContext(BookReviewsContext);
  const domain = useContext(ReadingDomainContext);
  return fullView || domain === 'book';
}

// The shared Global page reads reviews anonymously, even for signed-in readers.
// This link only starts a visit. The composer checks the current account's publication advice.
function reviewEntry(region: CommunityRegion, reader: string | null | undefined, signedIn: boolean) {
  if (region.state !== 'ready' || region.entry?.state !== 'current') return;
  const { action } = region.entry;
  if (action !== 'allowed' && action !== 'sign-in') return;
  const { place } = region.context;
  const memberOnPublicPage = signedIn && !reader && place.kind === 'global';
  return { placeId: place.id, guest: !memberOnPublicPage && (action === 'sign-in' || reader === null) };
}

function WriteReviewLink({
  subjectId,
  locale,
  placeId,
  returnTo,
  guest,
  current,
}: {
  subjectId: string;
  locale: string;
  placeId: string;
  returnTo: string | undefined;
  guest: boolean;
  current: () => boolean;
}) {
  const literary = useLiteraryReviews();
  const router = useRouter({ warn: false });
  const options = { locale: locale as never };
  const composer = subjectPublicationHref({
    locale,
    placeId,
    subjectId,
    kind: 'review',
    ...(returnTo ? { returnTo } : {}),
  });
  return (
    <a
      id="write-review"
      data-slot="book-write-review"
      href={guest ? websiteSignInHref(composer) : composer}
      className={cn(
        buttonVariants({ size: 'lg' }),
        'ui-control-lg h-auto min-h-11 max-w-full scroll-mt-32 px-3 py-2 text-center text-sm font-semibold whitespace-normal wrap-anywhere sm:px-5 sm:text-base',
      )}
      onClick={(event) => {
        if (!current()) event.preventDefault();
        else if (!guest) followReviewLink(router, true, event);
      }}
    >
      {literary ? m.subject_book_review_write({}, options) : m.subject_community_review({}, options)}
    </a>
  );
}
