import { useContext, useId, type ReactNode } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ChevronDown, UserRound } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import type { PageAuthor } from '../../identity/read-contract';
import { m } from '../../paraglide/messages.js';
import { coverSrc } from '../../media/cover-src';
import { ReadingDomainContext } from './reading-overview';
import { SubjectRatingContext } from './book-ratings-authoring';
import { BookFriendsFollowing } from './book-audience';
import { OverviewContext } from './overview-context';
import { OverviewSection } from './overview-section';
import { RatingControlContext } from './subject-ratings-view';
import { WorkRatings } from './work-ratings';
import { WorkRatingSourcesProvider } from './work-rating-sources';

/** Public identity already admitted by the community read. Never request a profile for this prompt. */
function ReviewerPortrait({ src, literary }: { src?: string | undefined; literary: boolean }) {
  return (
    <Avatar aria-hidden="true" className="size-14 after:hidden">
      {src && <AvatarImage src={src} alt="" loading="lazy" />}
      <AvatarFallback className="overflow-hidden bg-muted text-muted-foreground">
        {literary ? (
          <svg viewBox="0 0 80 80" fill="currentColor" className="size-full" aria-hidden="true">
            <circle cx="40" cy="26" r="14" />
            <path d="M10 74c1-14 7-24 17-30l13 6 13-6c10 6 16 16 17 30z" />
            <g stroke="var(--muted)" strokeWidth="3" strokeLinejoin="round">
              <path d="M40 51Q30 43 15 43v24q15 0 25 8 10-8 25-8V43q-15 0-25 8Z" />
              <path d="M40 51v24" />
            </g>
          </svg>
        ) : (
          <UserRound className="size-8" aria-hidden="true" />
        )}
      </AvatarFallback>
    </Avatar>
  );
}

function RatingInvitation({
  locale,
  author,
  invitation,
}: {
  locale: string;
  author?: PageAuthor | undefined;
  invitation?: ReactNode;
}) {
  const headingId = useId();
  const options = { locale: locale as never };
  const rating = useContext(SubjectRatingContext);
  const literary = useContext(ReadingDomainContext) === 'book';
  const subject = useContext(OverviewContext)?.subjectLabel;
  if (!rating && !invitation) return null;
  const avatar = author && author.state !== 'deleted' && 'avatar' in author ? author.avatar : null;
  const variant = avatar?.variants.find((item) => item.format === 'webp' && item.width >= 56) ?? avatar?.variants[0];
  const portrait = avatar && variant ? coverSrc(avatar.media, variant.format, variant.width) : undefined;
  return (
    <OverviewSection
      id="book-ratings-and-reviews"
      data-slot="book-ratings-authoring"
      tabIndex={-1}
      headingId={headingId}
      title={literary ? m.subject_book_ratings_authoring({}, options) : m.work_ratings_title({}, options)}
      className="scroll-mt-32"
    >
      <div className="flex min-w-0 flex-col items-center gap-3 text-center">
        {literary && subject && (
          <p dir="auto" className="max-w-prose font-work-title text-lg font-semibold text-balance wrap-anywhere">
            {subject}
          </p>
        )}
        <ReviewerPortrait src={portrait} literary={literary} />
        <h3 className="text-xl leading-snug font-semibold tracking-tight text-balance wrap-anywhere sm:text-2xl">
          {literary ? m.subject_book_review_prompt({}, options) : m.work_review_prompt({}, options)}
        </h3>
        <div
          data-slot="book-ratings-actions"
          className="flex w-full min-w-0 flex-wrap items-center justify-center gap-x-7 gap-y-4"
        >
          {rating && (
            <div className="w-60 min-w-0 max-w-full">
              {literary ? (
                <NativeDisclosure
                  label={
                    <span className="inline-flex items-center gap-1">
                      {m.subject_rating_control_label({}, options)}
                      <ChevronDown aria-hidden="true" className="size-4 group-open/disclosure:rotate-180" />
                    </span>
                  }
                >
                  {rating}
                </NativeDisclosure>
              ) : (
                rating
              )}
            </div>
          )}
          {invitation}
        </div>
      </div>
    </OverviewSection>
  );
}

/** The mounted review window supplies the invitation, the return address and the published rows together. */
export function SubjectRatingsAndReviews({
  subjectId,
  locale,
  author,
  invitation,
  children,
}: {
  subjectId: string;
  locale: string;
  author?: PageAuthor | undefined;
  invitation?: ReactNode;
  children?: ReactNode;
}) {
  const domain = useContext(ReadingDomainContext);
  const page = useContext(OverviewContext);
  const realm = page?.realm;
  return (
    <div data-slot="subject-ratings-and-reviews" className="min-w-0 space-y-9 empty:hidden sm:space-y-11">
      <RatingInvitation locale={locale} author={author} invitation={invitation} />
      {domain && domain !== 'book' && (
        <NativeDisclosure label={m.work_rating_explore({}, { locale: locale as never })}>
          <WorkRatingSourcesProvider subjectId={subjectId} locale={locale} domain={domain} realm={realm}>
            <RatingControlContext value={null}>
              <WorkRatings
                anchor="work-rating-sources"
                key={JSON.stringify([subjectId, realm, locale])}
                subjectId={subjectId}
                domain={domain}
                locale={locale}
                realm={realm}
                reviewsHref={page?.reviewsHref}
              />
            </RatingControlContext>
          </WorkRatingSourcesProvider>
        </NativeDisclosure>
      )}
      {domain === 'book' && <BookFriendsFollowing subjectId={subjectId} />}
      {children}
    </div>
  );
}
