import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import type { ResolvedNotice } from './inbox-decode';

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
export function renderInboxCatchUp(
  items: readonly ResolvedNotice[],
  groupConversations: boolean,
  renderNotice: (notice: ResolvedNotice) => ReactNode,
): ReactNode[] {
  if (!groupConversations) return items.map(renderNotice);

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

  return entries.map((entry) => {
    if (!('notices' in entry)) return renderNotice(entry);
    const first = entry.notices[0]!;
    if (entry.notices.length === 1) return renderNotice(first);
    const title = first.target?.threadTitle?.trim() || m.conversation_discussion();
    const unread = entry.notices.filter((notice) => notice.unread).length;
    const unreadLabel =
      unread === 0
        ? m.inbox_unread_none()
        : unread === 1
          ? m.inbox_notice_unread()
          : m.inbox_unread_count({ count: String(unread) });
    const contextId = `inbox-conversation-${encodeURIComponent(entry.threadId)}`;
    return (
      <li key={`conversation:${entry.threadId}`} className="min-w-0">
        <p id={contextId} className="px-3 pt-3 wrap-anywhere sm:px-4">
          <span className="font-semibold">{title}</span>{' '}
          <span className="text-sm text-muted-foreground">{unreadLabel}</span>
        </p>
        <details data-inbox-conversation="">
          <NativeDisclosureSummary
            aria-describedby={contextId}
            className="mx-3 my-1 text-sm text-primary sm:mx-4"
            moreLabel={m.disclosure_show_more()}
            lessLabel={m.disclosure_show_less()}
          />
          <ol aria-label={title} className="divide-y divide-border border-t border-border">
            {entry.notices.map(renderNotice)}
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
