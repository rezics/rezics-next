import { ContentItem, ContentItemHeading } from '@rezics/ui/content-item';
import { CircleCheckIcon, MessageCircleQuestionIcon, PinIcon } from 'lucide-react';
import { FeedRows } from '../features/feed/feed-results';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceMoreActions } from '../report/content-actions';
import type { VerificationConfig } from '../report/turnstile';
import type { BoardQuestionStatus } from './board-question-status';
import { Byline } from './byline';
import type { DiscussionPage } from './publication-discussions';
import { threadLocation } from './thread-href';

export function QuestionStatus({ status }: { status: BoardQuestionStatus }) {
  const answered = status === 'answered';
  const Icon = answered ? CircleCheckIcon : MessageCircleQuestionIcon;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium">
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {answered
        ? m.board_question_answered()
        : status === 'no-public-replies'
          ? m.board_question_no_public_replies()
          : m.board_question_unaccepted()}
    </span>
  );
}

type ReadyPage = Extract<DiscussionPage, { state: 'ready' }>;

/** One native window, with independent destinations for reading, profile navigation and sharing. */
export function DiscussionRows({
  page,
  returnHref,
  verification,
}: {
  page: ReadyPage;
  returnHref: string;
  verification: VerificationConfig;
}) {
  const locale = getLocale();
  const questions = new Map(page.questions.map(({ threadId, status }) => [threadId, status]));
  function row(thread: ReadyPage['threads'][number], pinned: boolean) {
    const status = questions.get(thread.id);
    return (
      <ContentItem
        key={thread.id}
        id={`discussion-${thread.id}`}
        density="compact"
        railPlacement="beside"
        primaryLinkDataSlot="discussion"
        headingLevel={pinned ? 3 : 2}
        title={thread.title ?? m.threads_untitled()}
        href={threadLocation(locale, thread, undefined, undefined, undefined, returnHref)}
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
            />
            {status ? <QuestionStatus status={status} /> : null}
          </>
        }
        preview={
          thread.excerpt ? (
            <p className="line-clamp-2 text-sm leading-5 text-muted-foreground sm:line-clamp-1">{thread.excerpt}</p>
          ) : undefined
        }
        actions={
          <ResourceMoreActions
            target={{ kind: 'thread', id: thread.id }}
            canonicalHref={threadLocation(locale, thread)}
            {...(thread.revisionId ? { revisionId: thread.revisionId, verification } : {})}
          />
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
