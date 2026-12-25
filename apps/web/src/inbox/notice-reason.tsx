import { Settings2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { inboxLinkVisit } from './inbox-return';
import { m } from '../paraglide/messages.js';
import { notificationPreferenceHref, type NotificationPreferenceKind } from '../settings/notification-target';
import type { InboxNotice } from './inbox-decode';

type NoticeReason = {
  text: string;
  preference?: { href: string; label: string };
};

function optionalNotice(
  kind: NotificationPreferenceKind,
  text: string,
  label: string,
  hasDestination: boolean,
): NoticeReason {
  return hasDestination ? { text, preference: { href: notificationPreferenceHref(kind), label } } : { text };
}

/** Delivery reason comes from the native kind, independent of current target disclosure or preferences. */
export function inboxNoticeReason(
  notice: Pick<InboxNotice, 'kind' | 'watch'>,
  hasDestination: boolean,
): NoticeReason | undefined {
  if (notice.kind === 'moderation_decision') return { text: m.settings_notification_moderation_always_on() };
  if (notice.kind === 'thread_watch' || notice.watch === 'thread')
    return optionalNotice(
      'thread_watch',
      m.inbox_thread_activity_text(),
      m.settings_notification_thread_watch(),
      hasDestination,
    );
  if (notice.kind === 'publication_activity' || notice.watch === 'board')
    return optionalNotice(
      'publication_activity',
      m.inbox_publication_activity_text(),
      m.settings_notification_publication_activity(),
      hasDestination,
    );
  switch (notice.kind) {
    case 'geo_subscription':
      return optionalNotice(
        'geo_subscription',
        m.inbox_geo_subscription_reason(),
        m.settings_notification_geo_subscription(),
        hasDestination,
      );
    case 'reply':
      return optionalNotice('reply', m.inbox_notice_reason_reply(), m.settings_notification_reply(), hasDestination);
    case 'mention':
      return optionalNotice(
        'mention',
        m.inbox_notice_reason_mention(),
        m.settings_notification_mention(),
        hasDestination,
      );
    default:
      return undefined;
  }
}

export function InboxNoticeReason({
  reason,
  details,
  onOpen,
  children,
}: {
  reason: NoticeReason;
  details?: ReactNode;
  onOpen?: ((href: string) => void) | undefined;
  children?: ReactNode;
}) {
  return (
    <div className="min-w-0 wrap-anywhere">
      {details || !reason.preference ? <p>{reason.text}</p> : null}
      {details || reason.preference || children ? (
        <div className="mt-1 flex min-w-0 flex-wrap items-start gap-x-3 text-foreground">
          {details}
          {reason.preference ? (
            <a
              href={reason.preference.href}
              onClick={inboxLinkVisit(reason.preference.href, onOpen)}
              data-inbox-notice-preference=""
              aria-label={`${m.inbox_notification_preferences()} · ${reason.preference.label}`}
              className="inline-flex min-h-11 min-w-11 max-w-full items-center gap-1.5 rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Settings2 aria-hidden="true" className="size-4 shrink-0" />
              <span className="min-w-0">{details ? m.inbox_notification_preferences() : reason.preference.label}</span>
            </a>
          ) : null}
          {children}
        </div>
      ) : null}
    </div>
  );
}
