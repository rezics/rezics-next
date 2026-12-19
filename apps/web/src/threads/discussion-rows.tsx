import { ContentItem, ContentItemHeading } from '@rezics/ui/content-item';
import { PinIcon } from 'lucide-react';
import { FeedRows } from '../features/feed/feed-results';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceMoreActions } from '../report/content-actions';
import type { VerificationConfig } from '../report/turnstile';
import { ConversationKind } from './conversation-presentation';
import { DiscussionRowActions } from './discussion-row-actions';
import { QuestionStatus } from './question-status';
import { Byline } from './byline';
import type { DiscussionPage } from './publication-discussions';
import { threadLocation } from './thread-href';

type ReadyPage = Extract<DiscussionPage, { state: 'ready' }>;

/** One native window, with independent destinations for reading, profile navigation and sharing. */
export function DiscussionRows({
  page,
  returnHref,
  verification,
  actions,
}: {
  page: ReadyPage;
  returnHref: string;
  verification: VerificationConfig;
  actions?: { reader: string | null; origin: { key: string; isCurrent: () => boolean } } | null;
}) {
  const locale = getLocale();
  const questions = new Map(page.questions.map(({ threadId, status }) => [threadId, status]));
  function row(thread: ReadyPage['threads'][number], pinned: boolean) {
    const status = questions.get(thread.id);
    const href = threadLocation(locale, thread, undefined, undefined, undefined, returnHref);
    return (
      <ContentItem
        key={thread.id}
        id={`discussion-${thread.id}`}
        density="compact"
        railPlacement="beside"
        primaryLinkDataSlot="discussion"
        headingLevel={pinned ? 3 : 2}
        title={thread.title ?? m.threads_untitled()}
        href={href}
        className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] py-3 [overflow-wrap:anywhere] [&_[data-content-item-slot=metadata]]:mt-1 [&_[data-content-item-slot=preview]]:mt-1 [&_[data-content-item-slot=title]]:text-base [&_[data-content-item-slot=title]]:leading-snug sm:[&_[data-content-item-slot=title]]:text-[17px]"
        metadata={
          <>
            <Byline
              locale={locale}
              author={page.authors?.[thread.authorId]}
              createdAt={thread.createdAt}
              now={page.now}
              className="gap-1.5 text-[13px]"
              size="sm"
              compact
            />
            {status ? (
              <QuestionStatus status={status} />
            ) : thread.question ? (
              <ConversationKind kind="discussion" question />
            ) : null}
          </>
        }
        preview={
          thread.excerpt && thread.excerpt.trim() !== thread.title?.trim() ? (
            <p className="line-clamp-2 text-sm leading-5 text-muted-foreground sm:line-clamp-1">{thread.excerpt}</p>
          ) : undefined
        }
        actions={
          actions ? (
            <DiscussionRowActions
              key={actions.origin.key}
              thread={thread}
              href={href}
              verification={verification}
              origin={actions.origin}
              reader={actions.reader}
            />
          ) : (
            <ResourceMoreActions
              target={{ kind: 'thread', id: thread.id }}
              canonicalHref={threadLocation(locale, thread)}
              {...(thread.revisionId ? { revisionId: thread.revisionId, verification } : {})}
            />
          )
        }
      />
    );
  }

  return (
    <>
      {page.pinnedThreads.length ? (
        <section aria-labelledby="pinned-discussions" className="border-b-2 pb-1">
          <ContentItemHeading
            level={2}
            id="pinned-discussions"
            className="flex items-center gap-2 pt-4 text-sm font-semibold text-muted-foreground"
          >
            <PinIcon aria-hidden="true" className="size-4" />
            {m.board_pin_section_heading()}
          </ContentItemHeading>
          <FeedRows aria-labelledby="pinned-discussions">{page.pinnedThreads.map((item) => row(item, true))}</FeedRows>
        </section>
      ) : null}
      {page.threads.length ? (
        <FeedRows as="ol" aria-label={m.board_directory_discussion()}>
          {page.threads.map((item) => row(item, false))}
        </FeedRows>
      ) : page.next || !page.pinnedThreads.length ? (
        <p role="status" className="py-8 text-sm text-muted-foreground">
          {page.next ? m.board_threads_page_empty() : m.subject_threads_empty()}
        </p>
      ) : null}
    </>
  );
}
