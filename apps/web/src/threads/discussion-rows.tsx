import { ContentItem, ContentItemHeading } from '@rezics/ui/content-item';
import { ArrowRightIcon, PinIcon } from 'lucide-react';
import { FeedRows } from '../features/feed/feed-results';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceMoreActions } from '../report/content-actions';
import type { VerificationConfig } from '../report/turnstile';
import { ConversationKind } from './conversation-presentation';
import { useDiscussionOpening } from './discussion-trail';
import { DiscussionRowActions } from './discussion-row-actions';
import { exactRevisionHref } from './exact-revision-href';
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
  realm = false,
  answeredOnly,
  actions,
}: {
  page: Pick<ReadyPage, 'pinnedThreads' | 'threads' | 'authors' | 'now' | 'next'> & {
    questions?: ReadyPage['questions'];
  };
  realm?: boolean;
  answeredOnly: boolean;
  returnHref: string;
  verification?: VerificationConfig;
  actions?: { reader: string | null; origin: { key: string; isCurrent: () => boolean } } | null;
}) {
  const rememberOpening = useDiscussionOpening(returnHref);
  const locale = getLocale();
  const questions = new Map(page.questions?.map((question) => [question.threadId, question]));
  function row(thread: ReadyPage['threads'][number], pinned: boolean) {
    const question = questions.get(thread.id);
    const answer = question?.status === 'answered' ? question.answer : undefined;
    const title = thread.title ?? m.threads_untitled();
    const href = threadLocation(locale, thread, undefined, undefined, undefined, returnHref);
    return (
      <ContentItem
        key={thread.id}
        id={`discussion-${thread.id}`}
        onClick={rememberOpening}
        density="compact"
        railPlacement="beside"
        primaryLinkDataSlot={realm ? thread.id : 'discussion'}
        headingLevel={pinned ? 3 : 2}
        title={title}
        href={href}
        className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] py-3 [overflow-wrap:anywhere]
          [&_[data-content-item-slot=title]]:text-base [&_[data-content-item-slot=title]]:leading-snug sm:[&_[data-content-item-slot=title]]:text-[17px]
          [&_[data-content-item-slot=metadata]]:mt-1 [&_[data-content-item-slot=preview]]:mt-1
          [&>div:has([data-slot=discussion-row-actions])]:grid-cols-[minmax(0,1fr)_auto_auto] [&>div:has([data-slot=discussion-row-actions])]:gap-x-1
          [&_div:has(>[data-content-item-slot=actions])]:contents [&_[data-content-item-slot=actions]]:contents [&_[data-slot=discussion-row-actions]]:contents
          max-sm:[&_div:has(>[data-content-item-slot=title])]:contents
          max-sm:[&_[data-content-item-slot=metadata]]:col-span-full max-sm:[&_[data-content-item-slot=metadata]]:order-1
          max-sm:[&_[data-content-item-slot=preview]]:col-span-full max-sm:[&_[data-content-item-slot=preview]]:order-2
          [&_[data-slot=content-action-feedback]]:order-last [&_[data-slot=content-action-feedback]]:mt-2"
        metadata={
          <>
            <Byline
              publishedByDelegate={thread.publishedByDelegate}
              peers={page.authors}
              locale={locale}
              author={page.authors?.[thread.authorId]}
              createdAt={thread.createdAt}
              now={page.now}
              className="gap-1.5 text-[13px]"
              size="sm"
            />
            {answer ? (
              <a
                href={exactRevisionHref(answer, locale)}
                data-history-return-key={`accepted-${answer.postId}-${answer.revisionId}`}
                className="ui-touch-target inline-flex min-h-8 items-center gap-1 text-[13px] font-semibold text-foreground underline-offset-4 hover:underline focus-visible:underline"
              >
                {answeredOnly ? m.rw_discussion_answer_jump() : <QuestionStatus status="answered" />}
                <span className="sr-only"> · {title}</span>
                <ArrowRightIcon aria-hidden className="size-3.5 shrink-0 rtl:rotate-180" />
              </a>
            ) : question ? (
              <QuestionStatus status={question.status} />
            ) : thread.question ? (
              <ConversationKind kind="discussion" question />
            ) : null}
          </>
        }
        preview={
          (!answeredOnly || !answer || !thread.title?.trim()) &&
          thread.excerpt &&
          thread.excerpt.trim() !== thread.title?.trim() ? (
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
          ) : realm ? undefined : (
            <ResourceMoreActions
              contentTitle={title}
              target={{ kind: 'thread', id: thread.id }}
              canonicalHref={threadLocation(locale, thread)}
              {...(thread.revisionId && verification ? { revisionId: thread.revisionId, verification } : {})}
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
        <FeedRows as="ol" aria-label={realm ? m.rw_discover_all() : m.board_directory_discussion()}>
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
