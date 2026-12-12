import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import type { ResolvedNotice } from './inbox-decode';
import { inboxNoticeSummary } from './notice-summary';

type Conversation = { threadId: string; notices: ResolvedNotice[] };

function admittedThread(notice: ResolvedNotice): string | undefined {
  if (
    (notice.kind !== 'reply' && notice.kind !== 'mention' && notice.kind !== 'thread_watch') ||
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
  renderNotice: (notice: ResolvedNotice, groupTitle?: string) => ReactNode,
): ReactNode[] {
  return entries.map((entry) => {
    if (!('notices' in entry)) return renderNotice(entry);
    const first = entry.notices[0]!;
    if (entry.notices.length === 1) return renderNotice(first);
    const groupTitle = first.target?.threadTitle?.trim();
    const title = groupTitle || m.conversation_discussion();
    const unread = entry.notices.filter((notice) => notice.unread);
    const preview = unread[0] ?? first;
    const summary = inboxNoticeSummary(preview) ?? preview.text;
    const unreadLabel =
      unread.length === 0
        ? m.inbox_unread_none()
        : unread.length === 1
          ? m.inbox_notice_unread()
          : m.inbox_unread_count({ count: String(unread.length) });
    return (
      <li key={`conversation:${entry.threadId}`} className="min-w-0">
        <details data-inbox-conversation="" className="group/conversation">
          <NativeDisclosureSummary className="flex min-h-11 cursor-pointer scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] items-center gap-3 rounded-md px-2 py-3 text-sm wrap-anywhere no-underline hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <bdi className="text-base font-semibold">{title}</bdi>
                <span className={unread.length ? 'font-medium text-primary' : 'text-muted-foreground'}>
                  {unreadLabel}
                </span>
              </span>
              {summary ? (
                <span className="mt-1 line-clamp-2 max-w-prose text-muted-foreground group-open/conversation:hidden">
                  <bdi>{summary}</bdi>
                </span>
              ) : null}
            </span>
            <ChevronDown
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground group-open/conversation:rotate-180"
            />
          </NativeDisclosureSummary>
          <ol aria-label={title} className="ms-2 space-y-1 border-s ps-2 sm:ms-4 sm:ps-3">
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
