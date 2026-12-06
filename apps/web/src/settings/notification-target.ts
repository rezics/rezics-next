import { localizeHref } from '../paraglide/runtime.js';

const notificationPreferenceKinds = ['reply', 'mention', 'thread_watch', 'publication_activity', 'geo_subscription'] as const;
export type NotificationPreferenceKind = (typeof notificationPreferenceKinds)[number];

/** The hash selects the Settings section. The query addresses its existing optional switch. */
export function notificationPreferenceHref(kind: NotificationPreferenceKind): string {
  return localizeHref(`/settings?notification=${kind}#notifications`);
}

export function notificationPreferenceTarget(href: string): NotificationPreferenceKind | undefined {
  const url = new URL(href, 'https://rezics.local');
  if (url.hash !== '#notifications') return undefined;
  const kinds = url.searchParams.getAll('notification');
  return kinds.length === 1 ? notificationPreferenceKinds.find((kind) => kind === kinds[0]) : undefined;
}
