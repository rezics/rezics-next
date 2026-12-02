import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ContentItemFrame, ContentItemHeading, ContentItemTitleLink } from '@rezics/ui/content-item';
import { ListRowControl } from '@rezics/ui/list-row';
import { cn } from '@rezics/ui/utils';
import { Star } from 'lucide-react';
import { NativeTextDisclosure } from '@rezics/ui/native-disclosure';
import { DocumentBody } from '../../document-body';
import { NativeDocumentImage } from '../../threads/document-media-image';
import { m } from '../../paraglide/messages.js';
import { conversationActivity, threadActivity } from '../../threads/activity';
import { PostImageGallery } from '../../threads/post-image-gallery';
import type { CommunityThread } from './subject-community';
import { SpoilerGate } from './values';
import { Byline, fullDateTime, timeText } from '../../threads/byline';
import type { PageAuthor } from '../../identity/read-contract';
import { documentExcerpt } from './document-excerpt';
import { linkClass } from './shared';
import { BookRatingMarks } from './book-rating-stars';
import { QUESTION, validRatingUnits, type RatingQuestion } from './subject-ratings';

type ReviewProfile = {
  authorId: string;
  reviewCount?: number;
  followerCount?: number;
  follow?: ReactNode;
  tags?: readonly string[];
};

export const SubjectReviewProfileContext = createContext<Readonly<Record<string, ReviewProfile>> | undefined>(
  undefined,
);

const disclosureClass =
  'w-fit cursor-pointer rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11';

function ReviewPassage({
  thread,
  locale,
  children,
  retainDisclosure,
}: {
  thread: CommunityThread;
  locale: string;
  children: ReactNode;
  retainDisclosure: boolean;
}) {
  const text = thread.reviewBody
    ? documentExcerpt(thread.reviewBody, 1040, { maxParagraphs: Infinity, paragraphSeparator: '\n\n', plain: true })
    : { text: thread.summary, complete: !thread.reviewBodyTruncated };
  const previewRef = useRef<HTMLParagraphElement>(null);
  const [clipped, setClipped] = useState<boolean>();
  const canFit = text.complete && !retainDisclosure;
  useLayoutEffect(() => {
    const preview = previewRef.current;
    if (!preview) return;
    const measure = () => {
      // The shared disclosure hides this node while open. Keep its last visible measurement.
      if (preview.clientWidth > 0) setClipped(preview.scrollHeight > preview.clientHeight + 1);
    };
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(measure);
    observer.observe(preview);
    return () => observer.disconnect();
  }, [text.text]);
  const options = { locale: locale as never };
  return (
    <NativeTextDisclosure
      lang={thread.nativeCard?.presentation?.language ?? undefined}
      moreLabel={m.disclosure_show_more({}, options)}
      lessLabel={m.disclosure_show_less({}, options)}
      className={canFit && clipped === false ? '[&>details:not([open])]:hidden' : undefined}
      preview={
        text.text ? (
          <p
            ref={previewRef}
            data-content-item-slot="preview"
            data-slot="subject-review-excerpt"
            className={cn(
              'line-clamp-6 max-w-prose text-base leading-relaxed whitespace-pre-line wrap-anywhere text-foreground',
              clipped && '[mask-image:linear-gradient(to_bottom,black_91%,transparent)]',
            )}
          >
            {text.text}
          </p>
        ) : null
      }
    >
      {children}
    </NativeTextDisclosure>
  );
}

function SubjectReviewBody({ thread, href, locale }: { thread: CommunityThread; href: string; locale: string }) {
  const native = thread.nativeCard;
  if (native && !native.presentation) return null;
  const options = { locale: locale as never };
  const media = native?.media.length ? native.media : thread.card?.media;
  const body = thread.reviewBody;
  if (!body && !thread.summary && !media?.length && !thread.reviewBodyTruncated) return null;

  const previewClass = 'max-w-prose break-words text-sm leading-6 text-muted-foreground sm:text-base';
  const full = (
    <div className="space-y-3">
      {body ? (
        <DocumentBody
          document={body}
          locale={locale}
          className="mx-0! min-w-0 max-w-prose overflow-x-auto wrap-anywhere"
          renderImage={({ mediaId, alt, decorative }) => {
            const photo = media?.find(({ image }) => image.id === mediaId);
            return photo ? (
              <NativeDocumentImage
                image={photo.image}
                alt={decorative ? '' : alt}
                locale={locale}
                feedHref={href}
                inspectable={false}
              />
            ) : null;
          }}
        />
      ) : (
        <>
          {thread.summary && <p className={previewClass}>{thread.summary}</p>}
          {media?.length ? <PostImageGallery images={media} href={href} locale={locale} /> : null}
        </>
      )}
      {thread.reviewBodyTruncated && (
        <a className={disclosureClass} href={href}>
          {m.home_card_open({ title: thread.title ?? m.threads_untitled({}, options) }, options)}
        </a>
      )}
    </div>
  );
  const content = (
    <ReviewPassage thread={thread} locale={locale} retainDisclosure={!!media?.length || !!thread.reviewBodyTruncated}>
      {full}
    </ReviewPassage>
  );

  return native?.presentation?.spoiler ? (
    <SpoilerGate label={m.subject_spoiler_show({}, options)} hideLabel={m.subject_spoiler_hide({}, options)}>
      {content}
    </SpoilerGate>
  ) : (
    content
  );
}

export function SubjectReviewRow({
  thread,
  author,
  href,
  locale,
  now,
  details,
  actions,
  book = false,
  bookQuestion,
  headingLevel,
}: {
  thread: CommunityThread;
  author?: PageAuthor | undefined;
  href: string;
  locale: string;
  now: string;
  details: ReactNode;
  actions: ReactNode;
  book?: boolean;
  bookQuestion?: RatingQuestion | undefined;
  headingLevel: 2 | 3;
}) {
  const suppliedProfile = useContext(SubjectReviewProfileContext)?.[thread.id];
  const profile =
    author && author.state !== 'deleted' && author.handle && author.id === suppliedProfile?.authorId
      ? suppliedProfile
      : undefined;
  const options = { locale: locale as never };
  const { lastActivityAt } = subjectCommunityActivity(thread);
  const count = new Intl.NumberFormat(locale);
  const stats = [
    profile?.reviewCount === undefined
      ? null
      : m.subject_review_profile_reviews({ count: count.format(profile.reviewCount) }, options),
    profile?.followerCount === undefined
      ? null
      : m.subject_review_profile_followers({ count: count.format(profile.followerCount) }, options),
  ].filter((value) => value !== null);
  return (
    <ContentItemFrame
      data-slot="subject-review"
      className="grid min-w-0 gap-4 py-3 sm:py-4 md:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] md:gap-7 lg:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]"
    >
      <div
        data-slot="community-native-author"
        className="flex min-w-0 flex-wrap items-start justify-between gap-3 self-start md:flex-col"
      >
        <Byline
          author={author}
          createdAt={thread.createdAt}
          now={now}
          showTime={false}
          locale={locale}
          className="flex-[1_1_9rem] md:w-full md:flex-auto md:flex-col md:items-start [&_[data-slot=avatar]]:size-11"
        >
          {stats.length > 0 && (
            <span data-slot="subject-review-profile-stats" className="block break-words text-xs">
              {stats.join(' · ')}
            </span>
          )}
        </Byline>
        {profile?.follow && (
          <div
            data-slot="subject-review-profile-follow"
            className="max-w-full shrink-0 [&_button]:min-h-11 [&_button]:min-w-28"
          >
            {profile.follow}
          </div>
        )}
      </div>
      <div data-slot="subject-review-content" className="min-w-0 space-y-3">
        <div
          data-slot="subject-review-metadata"
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"
        >
          <SubjectReviewScore thread={thread} locale={locale} book={book} bookQuestion={bookQuestion} />
          <time
            className="ms-auto text-sm text-muted-foreground"
            dateTime={thread.createdAt}
            title={fullDateTime(thread.createdAt, locale)}
          >
            {timeText(thread.createdAt, now, locale)}
          </time>
        </div>
        {thread.title && (
          <ContentItemHeading
            level={headingLevel}
            className="min-w-0 text-base leading-snug font-semibold wrap-anywhere"
          >
            <ContentItemTitleLink
              stretch={false}
              className={`${linkClass} inline-flex items-center underline-offset-4 hover:underline pointer-coarse:min-h-11`}
              href={href}
            >
              {thread.title}
            </ContentItemTitleLink>
          </ContentItemHeading>
        )}
        <SubjectReviewBody key={thread.postRevisionId ?? thread.summary} thread={thread} href={href} locale={locale} />
        {profile?.tags?.length ? (
          <ul
            data-slot="subject-review-tags"
            className="flex flex-wrap gap-x-3 gap-y-1 text-sm font-medium text-muted-foreground"
          >
            {profile.tags.map((tag) => (
              <li key={tag}>{tag}</li>
            ))}
          </ul>
        ) : null}
        {!thread.title && (
          <a className={`${linkClass} inline-block text-sm`} href={href}>
            {m.board_feed_open_thread({}, options)}
          </a>
        )}
        {actions ? <ListRowControl data-content-item-slot="actions">{actions}</ListRowControl> : null}
        {lastActivityAt ? (
          <p data-slot="conversation-activity" className="text-sm text-muted-foreground">
            <time dateTime={lastActivityAt} title={fullDateTime(lastActivityAt, locale)}>
              {m.board_thread_last_activity({ time: timeText(lastActivityAt, now, locale) }, options)}
            </time>
          </p>
        ) : null}
        {details}
      </div>
    </ContentItemFrame>
  );
}

function SubjectReviewScore({
  thread,
  locale,
  book,
  bookQuestion,
}: {
  thread: CommunityThread;
  locale: string;
  book: boolean;
  bookQuestion?: RatingQuestion | undefined;
}) {
  const citation = thread.card?.citation;
  const recorded = citation?.state === 'available' ? citation.recorded : thread.voteCitation;
  if (!recorded) return null;
  const options = { locale: locale as never };
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const question = citation?.state === 'available' ? citation.question : bookQuestion;
  if (
    book &&
    question?.id === QUESTION &&
    recorded.questionId === question.id &&
    question.scale.max > question.scale.min &&
    recorded.revision === question.revision &&
    validRatingUnits(recorded.units, question.scale)
  ) {
    const { min, max } = question.scale;
    const stars = (5 * (recorded.units - min)) / (max - min);
    return (
      <span data-slot="review-score" title={`${number.format(stars)} / ${number.format(5)}`}>
        <BookRatingMarks value={stars} className="text-lg" />
        <span className="sr-only">
          {m.thread_provenance_rating({}, options)} {number.format(stars)} / {number.format(5)}
        </span>
      </span>
    );
  }
  const units = number.format(recorded.units);
  const scale = citation?.state === 'available' ? number.format(citation.question.scale.max) : null;
  return (
    <span
      data-slot="review-score"
      title={m.thread_provenance_rating({}, options)}
      className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold tabular-nums [&_svg]:text-brand"
    >
      <Star aria-hidden="true" className="size-3.5 fill-current" />
      <span className="sr-only">
        {scale ? m.thread_provenance_rating({}, options) : m.home_feed_review_cited_units({ units }, options)}
      </span>
      <span aria-hidden={!scale || undefined}>
        {units}
        {scale && <span className="font-normal"> / {scale}</span>}
      </span>
    </span>
  );
}

function subjectCommunityActivity(thread: CommunityThread) {
  const activity = conversationActivity(thread.nativeCard?.comments);
  if (activity.state === 'current') return activity;
  const legacy = thread.nativeCard || !thread.card?.activity ? null : threadActivity(thread.card.activity);
  return {
    count: legacy?.replyCount == null ? undefined : { kind: 'exact' as const, value: legacy.replyCount },
    lastActivityAt: legacy?.lastActivityAt ?? null,
  };
}

export function subjectReviewReplyCount(thread: CommunityThread) {
  return subjectCommunityActivity(thread).count;
}
