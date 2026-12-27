import { ActivityTime } from '@rezics/ui/relative-time';
import { getLocale } from '../paraglide/runtime.js';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { AtSign, ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import type { ResolvedNotice } from './inbox-decode';
import { InboxActorLabel, InboxNoticeActorVisual, inboxNoticeActorPresentation } from './inbox-notice-actor';
import type { InboxContentPort } from './ports/content';
import { inboxNoticeSummary } from './notice-summary';

type Conversation = { threadId: string; notices: ResolvedNotice[] };

function admittedThread(notice: ResolvedNotice): string | undefined {
  if (
    !['reply', 'mention', 'thread_watch', 'answer_change', 'status_change', 'discussion_view'].includes(notice.kind) ||
    notice.unavailable ||
    !notice.href ||
    notice.reportId ||
    notice.decisionId
  )
    return;
  const { target, actions } = notice;
  const open = actions?.open;
  if (
    !target ||
    target.state !== 'available' ||
    !target.threadId ||
    target.threadId !== notice.threadId ||
    (open?.kind !== 'thread' && open?.kind !== 'thread_post') ||
    open.threadId !== target.threadId ||
    (open.kind === 'thread_post' && (open.postId !== target.postId || open.postId !== notice.postId))
  )
    return;
  return open.threadId;
}

/** Group the admitted page in native order and keep each member's original notice row. */
export function inboxCatchUpEntries(
  items: readonly ResolvedNotice[],
  groupConversations: boolean,
): readonly (ResolvedNotice | Conversation)[] {
  if (!groupConversations) return items;

  const conversations = new Map<string, Conversation>();
  const entries: (ResolvedNotice | Conversation)[] = [];
  for (const notice of items) {
    const threadId = admittedThread(notice);
    if (!threadId) {
      entries.push(notice);
      continue;
    }
    const existing = conversations.get(threadId);
    if (existing) {
      existing.notices.push(notice);
      continue;
    }
    const conversation = { threadId, notices: [notice] };
    conversations.set(threadId, conversation);
    entries.push(conversation);
  }

  return entries;
}

export function renderInboxCatchUp(
  entries: readonly (ResolvedNotice | Conversation)[],
  initials: InboxContentPort['initials'],
  sources: ReadonlyMap<string, string>,
  renderNotice: (notice: ResolvedNotice, groupTitle?: string) => ReactNode,
): ReactNode[] {
  return entries.map((entry) => {
    if (!('notices' in entry)) return renderNotice(entry);
    const first = entry.notices[0]!;
    if (entry.notices.length === 1) return renderNotice(first);
    const groupTitle = first.target?.threadTitle?.trim();
    const title = groupTitle || m.conversation_discussion();
    const source = sources.get(entry.threadId);
    const unread = entry.notices.filter((notice) => notice.unread);
    const preview = unread[0] ?? first;
    const summary = inboxNoticeSummary(preview) ?? preview.text;
    const actor = inboxNoticeActorPresentation(preview, initials);
    const unreadLabel =
      unread.length === 0
        ? m.inbox_unread_none()
        : unread.length === 1
          ? m.inbox_notice_unread()
          : m.inbox_unread_count({ count: String(unread.length) });
    return (
      <li key={`conversation:${entry.threadId}`} className="min-w-0">
        <details data-inbox-conversation="" className="group/conversation">
          <NativeDisclosureSummary className="flex min-h-11 cursor-pointer scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] items-center gap-2.5 sm:gap-3 rounded-md px-1 py-3 text-sm wrap-anywhere sm:px-3 no-underline hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
            <span className="flex w-8 shrink-0 justify-center self-start mt-0.5 group-open/conversation:hidden">
              <InboxNoticeActorVisual presentation={actor} notice={preview} fallbackClassName="text-muted-foreground" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-x-2">
                <bdi className={`min-w-0 text-base leading-snug ${unread.length ? 'font-semibold' : 'font-medium'}`}>
                  {title}
                </bdi>
                {unread.some((notice) => notice.kind === 'mention') ? (
                  <AtSign
                    role="img"
                    aria-label={m.inbox_kind_mention()}
                    className="size-4 shrink-0 self-start mt-0.5 text-foreground"
                  />
                ) : null}
                {unread.length ? (
                  <span
                    aria-hidden="true"
                    className="inline-flex min-w-5 shrink-0 justify-center rounded-full bg-primary px-1.5 text-xs leading-5 font-semibold text-primary-foreground"
                  >
                    {unread.length}
                  </span>
                ) : null}
                <span className="sr-only">{unreadLabel}</span>
              </span>
              {source ? <bdi className="block text-muted-foreground">{source}</bdi> : null}
              {summary ? (
                <span className="line-clamp-2 max-w-prose text-muted-foreground group-open/conversation:hidden">
                  <span className="me-2 inline-block max-w-full align-top">
                    <InboxActorLabel actor={actor} />
                  </span>
                  <bdi className="inline-block max-w-full align-top">{summary}</bdi>
                  <span className="ms-2 text-xs">
                    <ActivityTime value={preview.createdAt} locale={getLocale()} />
                  </span>
                </span>
              ) : null}
            </span>
            <ChevronDown
              aria-hidden="true"
              className="size-11 shrink-0 p-3.5 text-muted-foreground group-open/conversation:rotate-180"
            />
          </NativeDisclosureSummary>
          <ol
            aria-label={[title, source].filter(Boolean).join(' · ')}
            className="ms-2 space-y-1 border-s ps-2 sm:ms-4 sm:ps-3"
          >
            {entry.notices.map((notice) => renderNotice(notice, groupTitle))}
          </ol>
        </details>
      </li>
    );
  });
}

export function revealInboxConversation(row: HTMLElement | undefined): void {
  const conversation = row?.closest<HTMLDetailsElement>('details[data-inbox-conversation]');
  if (conversation) conversation.open = true;
}
