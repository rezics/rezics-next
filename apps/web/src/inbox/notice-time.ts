import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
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
  const times = new Map<string, { time: string; reference?: string }>();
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
    const replies = notices.filter(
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
    for (const notice of notices) {
      const time = clock.format(new Date(notice.createdAt));
      const ids = notice.postId && peers.get(notice.postId);
      times.set(
        notice.id,
        notice.postId && ids ? { time, reference: shortenIdentifier(notice.postId, ids) } : { time },
      );
    }
  }
  return times;
}
