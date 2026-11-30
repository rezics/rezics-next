import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import type { InboxNotice } from './inbox-decode';

type NoticeReason = {
  text: string;
  preference?: { href: string; label: string };
};

function optionalNotice(text: string, label: string, hasDestination: boolean): NoticeReason {
  return hasDestination ? { text, preference: { href: localizeHref('/settings#notifications'), label } } : { text };
}

/** Delivery reason comes from the native kind, independent of current target disclosure or preferences. */
export function inboxNoticeReason(
  notice: Pick<InboxNotice, 'kind' | 'watch'>,
  hasDestination: boolean,
): NoticeReason | undefined {
  if (notice.kind === 'thread_watch' || notice.watch === 'thread')
    return optionalNotice(m.inbox_thread_activity_text(), m.settings_notification_thread_watch(), hasDestination);
  if (notice.kind === 'board_activity' || notice.watch === 'board')
    return optionalNotice(m.inbox_board_activity_text(), m.settings_notification_board_activity(), hasDestination);
  switch (notice.kind) {
    case 'reply':
      return optionalNotice(m.inbox_notice_reason_reply(), m.settings_notification_reply(), hasDestination);
    case 'mention':
      return optionalNotice(m.inbox_notice_reason_mention(), m.settings_notification_mention(), hasDestination);
    case 'moderation_decision':
      return { text: m.settings_notification_moderation_always_on() };
    default:
      return undefined;
  }
}

export function InboxNoticeReason({ reason }: { reason: NoticeReason }) {
  return (
    <>
      <p>{reason.text}</p>
      {reason.preference ? (
        <a
          href={reason.preference.href}
          data-inbox-notice-preference=""
          className="inline-flex min-h-11 max-w-full items-center rounded-sm underline underline-offset-4 wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span>
            {m.inbox_notification_preferences()} · {reason.preference.label}
          </span>
        </a>
      ) : null}
    </>
  );
}
