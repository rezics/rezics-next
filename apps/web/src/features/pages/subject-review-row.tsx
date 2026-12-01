import { Star } from 'lucide-react';
import { DocumentBody } from '../../document-body';
import { NativeDocumentImage } from '../../threads/document-media-image';
import { m } from '../../paraglide/messages.js';
import { conversationActivity, threadActivity } from '../../threads/activity';
import { PostImageGallery } from '../../threads/post-image-gallery';
import type { CommunityThread } from './subject-community';
import { SpoilerGate } from './values';

const disclosureClass =
  'w-fit cursor-pointer rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11';

export function SubjectReviewBody({ thread, href, locale }: { thread: CommunityThread; href: string; locale: string }) {
  const native = thread.nativeCard;
  if (native && !native.presentation) return null;
  const options = { locale: locale as never };
  const media = native?.media.length ? native.media : thread.card?.media;
  const body = thread.reviewBody;
  if (!body && !thread.summary && !media?.length && !thread.reviewBodyTruncated) return null;

  const previewClass = 'max-w-prose break-words text-sm leading-6 text-muted-foreground sm:text-base';
  const content = (
    <div lang={native?.presentation?.language ?? undefined} className="group/review-preview min-w-0">
      {thread.summary && (
        <p
          data-content-item-slot="preview"
          className={`${previewClass} line-clamp-2 group-has-[details[open]]/review-preview:hidden`}
        >
          {thread.summary}
        </p>
      )}
      <details className="group/review-body mt-1">
        <summary className={disclosureClass}>
          <span className="group-open/review-body:hidden">{m.subject_summary_expand({}, options)}</span>
          <span className="hidden group-open/review-body:inline">{m.subject_summary_collapse({}, options)}</span>
        </summary>
        <div className="mt-3 space-y-3">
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
      </details>
    </div>
  );

  return native?.presentation?.spoiler ? (
    <SpoilerGate label={m.subject_spoiler_show({}, options)} hideLabel={m.subject_spoiler_hide({}, options)}>
      {content}
    </SpoilerGate>
  ) : (
    content
  );
}

export function SubjectReviewScore({ thread, locale }: { thread: CommunityThread; locale: string }) {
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
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-sm font-semibold text-amber-950 tabular-nums dark:bg-amber-950 dark:text-amber-100"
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
