import type { PreferencePageKind } from '@rezics/client';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';

type NotificationKind = PreferencePageKind['kind'];
export type NotificationPreferenceKind = Exclude<NotificationKind, 'moderation_decision'>;

// Keep Settings, native recovery and Inbox links on the same localized vocabulary.
// Only the account's current page determines which switches to show or edit.
const labels = {
  reply: m.settings_notification_reply,
  mention: m.settings_notification_mention,
  thread_watch: m.settings_notification_thread_watch,
  answer_change: m.settings_notification_answer_change,
  status_change: m.settings_notification_status_change,
  publication_activity: m.settings_notification_publication_activity,
  discussion_view: m.settings_notification_discussion_view,
  geo_subscription: m.settings_notification_geo_subscription,
  moderation_decision: m.settings_notification_moderation_decision,
} satisfies Record<NotificationKind, () => string>;

export function isNotificationKind(kind: string): kind is NotificationKind {
  return Object.hasOwn(labels, kind);
}

export function notificationName(kind: string): string {
  return isNotificationKind(kind) ? labels[kind]() : kind;
}

/** The hash selects the Settings section. The query addresses its existing optional switch. */
export function notificationPreferenceHref(kind: NotificationPreferenceKind): string {
  return localizeHref(`/settings?notification=${kind}#notifications`);
}

export function notificationPreferenceTarget(href: string): NotificationPreferenceKind | undefined {
  const url = new URL(href, 'https://rezics.local');
  if (url.hash !== '#notifications') return undefined;
  const kinds = url.searchParams.getAll('notification');
  const kind = kinds[0];
  return kinds.length === 1 && kind && isNotificationKind(kind) && kind !== 'moderation_decision' ? kind : undefined;
}
