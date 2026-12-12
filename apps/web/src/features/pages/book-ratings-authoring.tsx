import { createContext, useContext, useId, type ContextType, type ReactNode } from 'react';
import { Avatar, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { websiteSignInHref } from '../../session/return-target';
import { WriteReviewAction } from '../../subject/write-review';
import { BookRatingStars } from './book-rating-stars';
import { OverviewSection } from './overview-section';
import { SubjectRatingControl } from './rating-control';
import { useSubjectCommunityReading } from './subject-community-lifetime';
import { communityRegionReturnTo, subjectPublicationHref } from './subject-community-navigation';
import { SubjectCommunityContext, useSubjectCommunity } from './subject-community-view';
import { GLOBAL, suppliedRatingSources } from './subject-ratings';
import {
  RatingControlContext,
  RatingSourceStatus,
  RatingsContext,
  RatingsPreviewContext,
  RatingsRecoveryContext,
} from './subject-ratings-view';

type BookRatingsAuthoringProps = {
  subjectId: string;
  subjectTitle: string;
  locale: string;
  returnTo: string;
  reviewNode?: string | undefined;
  avatarUrl?: string | undefined;
};

function BookReviewAuthoringAction({
  subjectId,
  subjectTitle,
  locale,
  returnTo,
  reviewNode,
  session,
}: Omit<BookRatingsAuthoringProps, 'avatarUrl'> & {
  session: NonNullable<ContextType<typeof RatingControlContext>>['session'] | undefined;
}) {
  const community = useContext(SubjectCommunityContext);
  const region = useSubjectCommunity('review', reviewNode)?.region;
  const ready = region?.state === 'ready' && region.context?.subjectId === subjectId ? region : undefined;
  const entry = ready?.entry;
  const descriptor = JSON.stringify([subjectId, locale, returnTo, reviewNode, ready?.request, entry]);
  const reading = useSubjectCommunityReading({
    source: community?.sourceKey ?? descriptor,
    reader: community?.reader ?? null,
    queryKey: community?.queryKey,
    descriptor,
  });
  if (!reading.available || !ready || !entry || (session !== 'signed-in' && session !== 'signed-out')) return null;
  const options = { locale: locale as never };
  const writeLabel = m.thread_review_write({}, options);
  const actionClass = cn(buttonVariants(), 'h-auto min-h-11 max-w-full py-2 whitespace-normal wrap-anywhere');
  const regionalReturn = communityRegionReturnTo({
    currentHref: returnTo,
    locale,
    id: reviewNode ?? 'reviews',
    subjectId,
    kind: 'review',
    paged: false,
    region: ready,
  });
  if (entry.state === 'current' && ready.context.place.id === GLOBAL && entry.action === 'allowed') {
    return session === 'signed-in' ? (
      <WriteReviewAction
        prominent
        subjectId={subjectId}
        subjectTitle={subjectTitle}
        session={session}
        locale={locale}
        returnTo={regionalReturn ?? returnTo}
      />
    ) : (
      <a className={actionClass} href={websiteSignInHref(returnTo)} aria-label={m.thread_review_sign_in({}, options)}>
        {writeLabel}
      </a>
    );
  }
  if (entry.state !== 'current') return null;
  const permitted = entry.action === 'allowed' && session === 'signed-in' && community?.reader != null;
  const signIn = entry.action === 'sign-in' && session === 'signed-out';
  if (!permitted && !signIn) return null;
  const composer = subjectPublicationHref({
    locale,
    placeId: ready.context.place.id,
    subjectId,
    kind: 'review',
    ...(regionalReturn ? { returnTo: regionalReturn } : {}),
  });
  return (
    <a
      className={actionClass}
      href={signIn ? websiteSignInHref(composer) : composer}
      aria-label={signIn ? m.thread_review_sign_in({}, options) : undefined}
      onClick={(event) => {
        if (!(signIn ? reading.isCurrent() : reading.privateActionsCurrent())) event.preventDefault();
      }}
    >
      {writeLabel}
    </a>
  );
}

const BookRatingContext = createContext<ReactNode>(null);

/** The cover and the reviews share one command lifetime, including retries and reader changes. */
export function BookRatingProvider({
  subjectId,
  locale,
  returnTo,
  children,
}: Pick<BookRatingsAuthoringProps, 'subjectId' | 'locale' | 'returnTo'> & { children: ReactNode }) {
  const native = useContext(RatingsContext);
  const preview = useContext(RatingsPreviewContext);
  const control = useContext(RatingControlContext);
  const recover = useContext(RatingsRecoveryContext);
  const personal = control?.subjectId === subjectId && control.locale === locale ? control : undefined;
  const data = preview === undefined ? native : preview;
  const question = data ? ('figures' in data ? suppliedRatingSources(data) : data).question : undefined;
  const render = (rating: ReactNode) => {
    const stars = rating ?? (
      <BookRatingStars
        state={{ kind: !question || question.kind === 'idle' ? 'unknown' : 'unavailable' }}
        locale={locale}
        returnTo={returnTo}
      />
    );
    const content =
      question && question.kind !== 'idle' ? (
        <RatingSourceStatus
          showLabel={false}
          source="question"
          locale={locale}
          outcome={question}
          owner={{ subject: subjectId }}
          retry={recover ? () => recover('question') : undefined}
        >
          {stars}
        </RatingSourceStatus>
      ) : (
        stars
      );
    return <BookRatingContext.Provider value={content}>{children}</BookRatingContext.Provider>;
  };
  if (!personal) return render(null);
  return (
    <SubjectRatingControl
      bookStars
      hideQuestionLabel
      question={question?.kind === 'ready' ? question.value : undefined}
      locale={locale}
      own={personal.own}
      returnTo={personal.returnTo}
      session={personal.session}
      subjectId={subjectId}
      render={render}
      {...(personal.binding ? { binding: personal.binding } : {})}
      {...(personal.result !== undefined
        ? { initialResult: personal.result }
        : personal.failure
          ? { initialFailure: true }
          : {})}
    />
  );
}

export function BookPersonalRating() {
  return useContext(BookRatingContext);
}

export function BookRatingsAuthoring(props: BookRatingsAuthoringProps) {
  const { subjectId, locale, avatarUrl } = props;
  const control = useContext(RatingControlContext);
  const headingId = useId();
  const personal = control?.subjectId === subjectId && control.locale === locale ? control : undefined;
  const options = { locale: locale as never };
  return (
    <OverviewSection
      id="book-ratings-and-reviews"
      data-slot="book-ratings-authoring"
      tabIndex={-1}
      headingId={headingId}
      title={m.subject_book_ratings_authoring({}, options)}
      headingClassName="font-work-title"
      className="scroll-mt-24 space-y-0 border-t border-border pt-6 sm:pt-8"
    >
      <div className="flex min-w-0 items-start gap-4 py-5 sm:gap-5">
        {personal?.session === 'signed-in' && avatarUrl ? (
          <Avatar aria-hidden="true" className="size-12">
            <AvatarImage alt="" src={avatarUrl} />
          </Avatar>
        ) : null}
        <div data-slot="book-ratings-actions" className="flex w-full min-w-0 flex-wrap items-start gap-x-7 gap-y-3">
          <div className="min-w-0 max-w-sm empty:hidden">
            <BookPersonalRating />
          </div>
          <div className="min-w-0 max-w-sm">
            <BookReviewAuthoringAction {...props} session={personal?.session} />
          </div>
        </div>
      </div>
    </OverviewSection>
  );
}
