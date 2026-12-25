import type { ResolvedNotice } from './inbox-decode';

export function inboxNoticeDateFormat(locale: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'full',
    timeStyle: 'long',
    timeZone: 'UTC',
  });
}

/** A date alone cannot distinguish same-day updates with the same visible source and event. */
export function repeatedNoticeTimes(items: readonly ResolvedNotice[], locale: string) {
  const matching = Map.groupBy(items, (item) =>
    JSON.stringify([
      item.kind,
      item.actor?.displayName,
      item.target?.state === 'available' ? item.target.threadTitle : null,
      item.summary,
      new Date(item.createdAt).toISOString().slice(0, 10),
    ]),
  );
  const times = new Map<string, string>();
  const clock = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  });
  for (const notices of matching.values()) {
    if (notices.length < 2) continue;
    for (const notice of notices) times.set(notice.id, clock.format(new Date(notice.createdAt)));
  }
  return times;
}
