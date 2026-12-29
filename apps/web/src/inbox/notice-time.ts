import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import type { ResolvedNotice } from './inbox-decode';

export function inboxNoticeDateFormat(locale: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'full',
    timeStyle: 'long',
    timeZone: 'UTC',
  });
}

/** A compact age can repeat across dates. Compare only the labels this reader sees. */
export function repeatedNoticeTimes(
  items: readonly ResolvedNotice[],
  locale: string,
  visible: (item: ResolvedNotice) => readonly unknown[],
) {
  const matching = Map.groupBy(items, (item) => JSON.stringify(visible(item)));
  const times = new Map<string, { day?: string; time?: string; reference?: string }>();
  const calendar = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const clock = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    hourCycle: 'h23',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  });
  for (const notices of matching.values()) {
    if (notices.length < 2) continue;
    const days = Map.groupBy(notices, (notice) => new Date(notice.createdAt).toISOString().slice(0, 10));
    for (const sameDay of days.values()) {
      const replies = sameDay.filter(
        (notice) =>
          (notice.kind === 'reply' || notice.kind === 'thread_watch') &&
          notice.target?.state === 'available' &&
          notice.postId &&
          notice.href,
      );
      const peers = identityPeers(
        replies,
        (notice) => notice.postId!,
        (notice) => [notice.threadId, clock.format(new Date(notice.createdAt))],
      );
      for (const notice of sameDay) {
        const at = new Date(notice.createdAt);
        const ids = notice.postId && peers.get(notice.postId);
        times.set(notice.id, {
          ...(days.size > 1 && { day: calendar.format(at) }),
          ...(sameDay.length > 1 && { time: clock.format(at) }),
          ...(notice.postId && ids && { reference: shortenIdentifier(notice.postId, ids) }),
        });
      }
    }
  }
  return times;
}
