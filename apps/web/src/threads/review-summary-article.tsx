import type { ComponentProps } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { fullDateTime, timeText } from './byline-time';
import { exactRevisionHref } from './exact-revision-href';
import { RevisionArticle } from './exact-revision-view';
import { PostHistory } from './post-history';

/** The caller admits the revision. Keep every reading tool bound to the text on screen. */
export function ReviewSummaryArticle({
  headingLevel,
  ...article
}: Omit<ComponentProps<typeof RevisionArticle>, 'summaryHeading'> & { headingLevel: 2 | 3 }) {
  const locale = getLocale();
  const { page, identity, readingIdentity } = article;
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const date = page.revision.revisedAt ?? page.revision.createdAt;
  return (
    <article data-slot="review-summary-post" className="post-reading-frame min-w-0 max-w-prose space-y-2 wrap-anywhere">
      <RevisionArticle
        {...article}
        summaryHeading={
          <header className="flex grow flex-wrap items-baseline gap-x-3 gap-y-1">
            <Heading className="text-base font-semibold">{m.subject_review_editorial()}</Heading>
            <time className="text-xs text-muted-foreground" dateTime={date} title={fullDateTime(date, locale)}>
              {timeText(date, page.now, locale)}
            </time>
          </header>
        }
      />
      <div className="flex flex-wrap items-center gap-x-3">
        <a
          className="inline-flex ui-control items-center text-sm text-primary underline-offset-4 underline focus-visible:outline-2 focus-visible:outline-ring"
          href={exactRevisionHref(identity, locale)}
        >
          {m.subject_review_summary_post()}
        </a>
        <PostHistory
          className="contents"
          postId={identity.postId}
          threadId={page.thread.id}
          exposure={readingIdentity}
        />
        <span className="text-xs text-muted-foreground">
          {m.thread_history_licence()} {page.revision.licence}
        </span>
      </div>
    </article>
  );
}
