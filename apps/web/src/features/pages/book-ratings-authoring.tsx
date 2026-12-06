import { useContext, useId, type ContextType } from 'react';
import { UserRound } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { websiteSignInHref } from '../../session/return-target';
import { WriteReviewAction } from '../../subject/write-review';
import { BookRatingStars } from './book-rating-stars';
import { OverviewSection } from './overview-section';
import { SubjectRatingControl } from './rating-control';
import { useSubjectCommunityReading } from './subject-community-lifetime';
import { communityEntryHref, communityRegionReturnTo, subjectPublicationHref } from './subject-community-navigation';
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
  if (
    !ready.request?.board &&
    (entry.state === 'not_selected' ||
      (entry.state === 'current' && ready.context.place.id === GLOBAL && entry.action === 'allowed'))
  ) {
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
  if (entry.state !== 'current' || entry.board?.id !== ready.request?.board) return null;
  const permitted = entry.action === 'allowed' && session === 'signed-in' && community?.reader != null;
  const signIn = entry.action === 'sign-in' && session === 'signed-out';
  if (!permitted && !signIn) return null;
  const composer = entry.board
    ? communityEntryHref({
        locale,
        boardId: entry.board.id,
        subjectId,
        subjectLabel: subjectTitle,
        ...(regionalReturn ? { returnTo: regionalReturn } : {}),
      })
    : subjectPublicationHref({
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

/** Present the current rating owner and review entry together on the literary Overview. */
export function BookRatingsAuthoring(props: BookRatingsAuthoringProps) {
  const { subjectId, locale, returnTo, avatarUrl } = props;
  const native = useContext(RatingsContext);
  const preview = useContext(RatingsPreviewContext);
  const control = useContext(RatingControlContext);
  const recover = useContext(RatingsRecoveryContext);
  const headingId = useId();
  const personal = control?.subjectId === subjectId && control.locale === locale ? control : undefined;
  const data = preview === undefined ? native : preview;
  const question = data ? ('figures' in data ? suppliedRatingSources(data) : data).question : undefined;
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
      <div className="flex min-w-0 flex-col items-center gap-4 px-2 py-8 text-center sm:gap-5 sm:py-10">
        <Avatar aria-hidden="true" className="size-12">
          {personal?.session === 'signed-in' && avatarUrl && <AvatarImage alt="" src={avatarUrl} />}
          <AvatarFallback>
            <UserRound className="size-6" />
          </AvatarFallback>
        </Avatar>
        <p className="font-work-title text-2xl leading-tight font-semibold text-balance sm:text-3xl">
          {m.subject_book_rating_invitation({}, options)}
        </p>
        <div
          data-slot="book-ratings-actions"
          className="flex w-full min-w-0 flex-wrap items-start justify-center gap-x-7 gap-y-3"
        >
          <div className="min-w-0 max-w-sm">
            {question?.kind === 'ready' && personal ? (
              <SubjectRatingControl
                bookStars
                hideQuestionLabel
                question={question.value}
                locale={locale}
                own={personal.own}
                returnTo={personal.returnTo}
                session={personal.session}
                subjectId={subjectId}
                {...(personal.binding ? { binding: personal.binding } : {})}
                {...(personal.result !== undefined
                  ? { initialResult: personal.result }
                  : personal.failure
                    ? { initialFailure: true }
                    : {})}
              />
            ) : (
              <>
                <BookRatingStars
                  state={{ kind: question?.kind === 'idle' || question === undefined ? 'unknown' : 'unavailable' }}
                  locale={locale}
                  returnTo={returnTo}
                />
                {question && question.kind !== 'ready' && question.kind !== 'idle' && (
                  <RatingSourceStatus
                    showLabel={false}
                    source="question"
                    locale={locale}
                    outcome={question}
                    owner={{ subject: subjectId }}
                    retry={recover ? () => recover('question') : undefined}
                  />
                )}
              </>
            )}
          </div>
          <div className="min-w-0 max-w-sm">
            <BookReviewAuthoringAction {...props} session={personal?.session} />
          </div>
        </div>
      </div>
    </OverviewSection>
  );
}
