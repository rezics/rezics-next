import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ContentItemHeading, ContentItemTitleLink } from '@rezics/ui/content-item';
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
      moreLabel={m.subject_summary_expand({}, options)}
      lessLabel={m.subject_summary_collapse({}, options)}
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
}: {
  thread: CommunityThread;
  author?: PageAuthor | undefined;
  href: string;
  locale: string;
  now: string;
  details: ReactNode;
  actions: ReactNode;
}) {
  const options = { locale: locale as never };
  return (
    <article
      data-slot="subject-review"
      className="grid min-w-0 gap-4 py-6 md:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] md:gap-7 md:py-8 lg:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]"
    >
      <div data-slot="community-native-author" className="min-w-0 self-start">
        <Byline author={author} createdAt={thread.createdAt} now={now} showTime={false} locale={locale} />
      </div>
      <div data-slot="subject-review-content" className="min-w-0 space-y-3">
        <div
          data-slot="subject-review-metadata"
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"
        >
          <SubjectReviewScore thread={thread} locale={locale} />
          <time
            className="ms-auto text-sm text-muted-foreground"
            dateTime={thread.createdAt}
            title={fullDateTime(thread.createdAt, locale)}
          >
            {timeText(thread.createdAt, now, locale)}
          </time>
        </div>
        <ContentItemHeading level={3} className="min-w-0 text-base leading-snug font-semibold wrap-anywhere">
          <ContentItemTitleLink
            stretch={false}
            className={`${linkClass} inline-flex items-center underline-offset-4 hover:underline pointer-coarse:min-h-11`}
            href={href}
          >
            {thread.title || m.threads_untitled({}, options)}
          </ContentItemTitleLink>
        </ContentItemHeading>
        <SubjectReviewBody key={thread.postRevisionId ?? thread.summary} thread={thread} href={href} locale={locale} />
        {details}
        {actions}
      </div>
    </article>
  );
}

function SubjectReviewScore({ thread, locale }: { thread: CommunityThread; locale: string }) {
  const citation = thread.card?.citation;
  const recorded = citation?.state === 'available' ? citation.recorded : thread.voteCitation;
  if (!recorded) return null;
  const options = { locale: locale as never };
  const number = new Intl.NumberFormat(locale);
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

export function subjectReviewReplyCount(thread: CommunityThread) {
  const activity = conversationActivity(thread.nativeCard?.comments);
  if (activity.state === 'current') return activity.count;
  const legacy = thread.nativeCard || !thread.card?.activity ? null : threadActivity(thread.card.activity);
  return legacy?.replyCount != null ? { kind: 'exact' as const, value: legacy.replyCount } : undefined;
}
