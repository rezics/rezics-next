import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ContentItemFrame, ContentItemHeading, ContentItemTitleLink } from '@rezics/ui/content-item';
import { ListRowControl } from '@rezics/ui/list-row';
import { cn } from '@rezics/ui/utils';
import { createPortal } from 'react-dom';
import { Button } from '@rezics/ui/shadcn/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@rezics/ui/shadcn/tooltip';
import { ChevronUp, Star } from 'lucide-react';
import { NativeTextDisclosure } from '@rezics/ui/native-disclosure';
import { DocumentBody } from '../../document-body';
import { NativeDocumentImage } from '../../threads/document-media-image';
import { m } from '../../paraglide/messages.js';
import { conversationActivity, threadActivity } from '../../threads/activity';
import { isMentionHandle } from '../../kernel/mention-handles';
import { PostAuthorFollow } from '../../threads/post-author-follow';
import { PostImageGallery } from '../../threads/post-image-gallery';
import type { CommunityThread } from './subject-community';
import { SpoilerBlur } from './values';
import { Byline, fullDateTime, timeText } from '../../threads/byline';
import type { PageAuthor } from '../../identity/read-contract';
import { documentExcerpt } from './document-excerpt';
import { linkClass } from './shared';
import { BookRatingMarks } from './book-rating-stars';
import { standardBookReviewRating } from '@rezics/composition';

type ReviewProfile = {
  authorId: string;
  reviewCount?: number;
  followerCount?: number;
};

export const SubjectReviewProfileContext = createContext<Readonly<Record<string, ReviewProfile>> | undefined>(
  undefined,
);

const disclosureClass =
  'w-fit cursor-pointer rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11';

const reviewPreviewClass =
  'line-clamp-6 max-w-prose text-base leading-relaxed whitespace-pre-line wrap-anywhere text-foreground';

function reviewPreview(thread: CommunityThread) {
  const text = thread.reviewBody
    ? documentExcerpt(thread.reviewBody, 1040, { maxParagraphs: Infinity, paragraphSeparator: '\n', plain: true })
    : { text: thread.summary, complete: !thread.reviewBodyTruncated };
  // Empty paragraphs and embedded blank lines share the same six-line preview budget.
  const previewText = text.text.replace(/\n\s*\n/gu, '\n');
  return { previewText, complete: text.complete };
}

function ReviewPassage({
  thread,
  locale,
  children,
  retainDisclosure,
  actionEnd,
}: {
  thread: CommunityThread;
  locale: string;
  children: ReactNode;
  retainDisclosure: boolean;
  actionEnd: RefObject<HTMLDivElement | null>;
}) {
  const { previewText, complete } = reviewPreview(thread);
  const fullRef = useRef<HTMLDivElement>(null);
  const [collapseTarget, setCollapseTarget] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (fullRef.current?.closest('details')?.open) setCollapseTarget(actionEnd.current);
  }, [actionEnd]);
  useLayoutEffect(() => {
    if (collapseTarget) fullRef.current?.focus({ preventScroll: true });
  }, [collapseTarget]);
  const previewRef = useRef<HTMLParagraphElement>(null);
  const [clipped, setClipped] = useState<boolean>();
  const canFit = complete && !retainDisclosure;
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
  }, [previewText]);
  const options = { locale: locale as never };
  const collapseLabel = m.disclosure_show_less({}, options);
  return (
    <NativeTextDisclosure
      lang={thread.nativeCard?.presentation?.language ?? undefined}
      moreLabel={m.disclosure_show_more({}, options)}
      lessLabel={<ChevronUp aria-label={collapseLabel} className="size-4" />}
      onOpenChange={(open) => setCollapseTarget(open ? actionEnd.current : null)}
      className={cn(
        canFit && clipped === false && '[&>details:not([open])]:hidden',
        collapseTarget && '[&>details[open]>summary]:hidden!',
      )}
      preview={
        previewText ? (
          <p
            ref={previewRef}
            data-content-item-slot="preview"
            data-slot="subject-review-excerpt"
            className={cn(
              reviewPreviewClass,
              clipped && '[mask-image:linear-gradient(to_bottom,black_91%,transparent)]',
            )}
          >
            {previewText}
          </p>
        ) : null
      }
    >
      <div ref={fullRef} tabIndex={-1} className="outline-none">
        {children}
      </div>
      {collapseTarget &&
        createPortal(
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger
                render={<Button type="button" variant="ghost" size="icon-sm" />}
                aria-label={collapseLabel}
                onClick={() => {
                  const details = fullRef.current?.closest('details');
                  if (!details) return;
                  details.open = false;
                  details.querySelector('summary')?.focus();
                }}
              >
                <ChevronUp aria-hidden="true" />
              </TooltipTrigger>
              <TooltipContent>{collapseLabel}</TooltipContent>
            </Tooltip>
          </TooltipProvider>,
          collapseTarget,
        )}
    </NativeTextDisclosure>
  );
}

function SubjectReviewBody({
  thread,
  href,
  locale,
  actionEnd,
}: {
  thread: CommunityThread;
  href: string;
  locale: string;
  actionEnd: RefObject<HTMLDivElement | null>;
}) {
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
        <a data-book-review-return="excerpt" className={disclosureClass} href={href}>
          {m.home_card_open({ title: thread.title ?? m.threads_untitled({}, options) }, options)}
        </a>
      )}
    </div>
  );
  const content = (
    <ReviewPassage
      actionEnd={actionEnd}
      thread={thread}
      locale={locale}
      retainDisclosure={!!media?.length || !!thread.reviewBodyTruncated}
    >
      {full}
    </ReviewPassage>
  );

  if (!native?.presentation?.spoiler) return content;
  const { previewText } = reviewPreview(thread);
  return (
    <SpoilerBlur
      label={m.subject_spoiler_show({}, options)}
      hideLabel={m.subject_spoiler_hide({}, options)}
      defer
      placeholder={previewText ? <p className={reviewPreviewClass}>{previewText}</p> : null}
    >
      {content}
    </SpoilerBlur>
  );
}

export function SubjectReviewRow({
  followReader,
  thread,
  author,
  href,
  locale,
  now,
  actions,
  headingLevel,
}: {
  followReader?: { viewerId: string | null; isCurrent: () => boolean } | undefined;
  thread: CommunityThread;
  author?: PageAuthor | undefined;
  href: string;
  locale: string;
  now: string;
  actions: ReactNode;
  headingLevel: 2 | 3;
}) {
  const actionEnd = useRef<HTMLDivElement>(null);
  const suppliedProfile = useContext(SubjectReviewProfileContext)?.[thread.id];
  const profile =
    author && author.state !== 'deleted' && author.handle && author.id === suppliedProfile?.authorId
      ? suppliedProfile
      : undefined;
  const options = { locale: locale as never };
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
      className="@container/review relative flex min-w-0 flex-wrap gap-x-7 gap-y-4 py-3 sm:py-4"
    >
      <div
        data-slot="community-native-author"
        className="flex w-full min-w-0 flex-wrap items-start justify-between gap-3 self-start @min-[38rem]/review:w-52 @min-[38rem]/review:flex-col"
      >
        <Byline
          author={author}
          createdAt={thread.createdAt}
          now={now}
          showTime={false}
          locale={locale}
          className="flex-[1_1_12rem] @min-[38rem]/review:w-full @min-[38rem]/review:flex-auto @min-[38rem]/review:flex-col @min-[38rem]/review:items-start [&_[data-slot=avatar]]:size-11"
        >
          {stats.length > 0 && (
            <span data-slot="subject-review-profile-stats" className="block break-words text-xs">
              {stats.join(' · ')}
            </span>
          )}
        </Byline>
        {followReader &&
        author &&
        thread.nativeCard?.author !== null &&
        author.id === thread.authorId &&
        author.state !== 'deleted' &&
        isMentionHandle(author.handle) ? (
          <PostAuthorFollow label {...followReader} authorId={author.id} handle={author.handle} />
        ) : null}
      </div>
      <div data-slot="subject-review-content" className="w-full min-w-0 space-y-3 @min-[38rem]/review:flex-1">
        <div
          data-slot="subject-review-metadata"
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"
        >
          <SubjectReviewScore thread={thread} locale={locale} />
          <time
            className="ms-auto text-sm text-muted-foreground"
            dateTime={thread.publishedAt ?? thread.createdAt}
            title={fullDateTime(thread.publishedAt ?? thread.createdAt, locale)}
          >
            {timeText(thread.publishedAt ?? thread.createdAt, now, locale)}
          </time>
        </div>
        {thread.title && (
          <ContentItemHeading
            level={headingLevel}
            className="min-w-0 text-base leading-snug font-semibold wrap-anywhere"
          >
            <ContentItemTitleLink
              data-book-review-return=""
              stretch={false}
              className={`${linkClass} inline-flex items-center underline-offset-4 hover:underline pointer-coarse:min-h-11`}
              href={href}
            >
              {thread.title}
            </ContentItemTitleLink>
          </ContentItemHeading>
        )}
        <SubjectReviewBody
          actionEnd={actionEnd}
          key={thread.postRevisionId ?? thread.summary}
          thread={thread}
          href={href}
          locale={locale}
        />
        {!thread.title && (
          <a data-book-review-return="" className={`${linkClass} inline-block text-sm`} href={href}>
            {m.board_feed_open_thread({}, options)}
          </a>
        )}
        <ListRowControl
          data-content-item-slot="actions"
          className="flex w-full min-w-0 items-center gap-2 [&:has(>div:only-child:empty)]:hidden"
        >
          {actions}
          <div ref={actionEnd} className="ms-auto shrink-0 empty:hidden" />
        </ListRowControl>
      </div>
    </ContentItemFrame>
  );
}

function SubjectReviewScore({ thread, locale }: { thread: CommunityThread; locale: string }) {
  const options = { locale: locale as never };
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const stars = thread.bookRating ?? standardBookReviewRating(thread.voteCitation);
  if (stars !== undefined) {
    return (
      <span data-slot="review-score" title={`${number.format(stars)} / ${number.format(5)}`}>
        <BookRatingMarks value={stars} className="text-lg" />
        <span className="sr-only">
          {m.thread_provenance_rating({}, options)} {number.format(stars)} / {number.format(5)}
        </span>
      </span>
    );
  }
  const citation = thread.card?.citation;
  const recorded = citation?.state === 'available' ? citation.recorded : thread.voteCitation;
  if (!recorded) return null;
  const units = number.format(recorded.units);
  if (citation?.state !== 'available') {
    return (
      <span data-slot="review-score" className="text-sm tabular-nums">
        {m.home_feed_review_cited_units({ units }, options)}
      </span>
    );
  }
  const scale = number.format(citation.question.scale.max);
  return (
    <span
      data-slot="review-score"
      title={m.thread_provenance_rating({}, options)}
      className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold tabular-nums [&_svg]:text-brand"
    >
      <Star aria-hidden="true" className="size-3.5 fill-current" />
      <span className="sr-only">{m.thread_provenance_rating({}, options)}</span>
      <span>
        {units}
        <span className="font-normal"> / {scale}</span>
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
