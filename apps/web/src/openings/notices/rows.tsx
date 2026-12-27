import type { OpeningNotice } from '@rezics/openings';
import { ListRow, ListRowControl, ListRowLink } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { CalendarDays, CalendarX2, ClipboardCheck, Ticket, X } from 'lucide-react';
import type { MouseEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { href } from '../shared';

function action(kind: OpeningNotice['kind']) {
  switch (kind) {
    case 'poll':
      return { label: m.opening_notice_poll(), icon: CalendarDays };
    case 'confirm':
      return { label: m.opening_notice_confirm(), icon: Ticket };
    case 'ready':
      return { label: m.opening_notice_ready(), icon: ClipboardCheck };
    case 'booked':
      return { label: m.opening_notice_booked(), icon: Ticket };
    case 'cancelled':
      return { label: m.opening_notice_cancelled(), icon: CalendarX2 };
    case 'released':
      return { label: m.opening_notice_released(), icon: CalendarX2 };
    case 'fulfilled':
      return { label: m.opening_fulfilled(), icon: ClipboardCheck };
  }
}

function destination({ kind, id, roundId }: OpeningNotice) {
  return kind === 'poll' || kind === 'confirm' || kind === 'ready'
    ? href({ id })
    : href({ id, view: 'history', roundId });
}

export function NoticeList({
  notices,
  open,
  dismiss,
  busy,
}: {
  notices: OpeningNotice[];
  open: (event: MouseEvent<HTMLAnchorElement>) => void;
  dismiss: ((notice: OpeningNotice) => void) | undefined;
  busy: boolean;
}) {
  const clock = new Intl.DateTimeFormat(getLocale(), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });
  const peers = identityPeers(
    notices,
    (n) => n.id,
    (n) => [n.title, n.venue, n.kind, clock.format(n.deadline ?? n.createdAt)],
  );
  return (
    <ol aria-label={m.opening_title()} className="min-w-0 space-y-1">
      {notices.map((notice) => {
        const { noticeId, title, venue, id, deadline, createdAt, kind } = notice;
        const { label, icon: Icon } = action(kind);
        const ids = peers.get(id);
        const identity = [title, venue, ids && shortenIdentifier(id, ids)].filter(Boolean).join(' · ');
        const instant = deadline ?? createdAt;
        const time = [deadline !== undefined ? m.opening_deadline() : m.library_updated(), clock.format(instant)].join(
          ' ',
        );
        return (
          <ListRow
            key={noticeId}
            className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2.5 rounded-lg px-1 py-2.5 sm:gap-3 sm:px-3"
          >
            <Icon aria-hidden className="mt-0.5 size-5 text-muted-foreground" />
            <div className="grid min-w-0 items-baseline gap-x-3 gap-y-0.5 wrap-anywhere md:grid-cols-[minmax(0,1fr)_auto]">
              <ListRowLink
                href={destination(notice)}
                data-history-return-key={noticeId}
                aria-label={[label, identity, time].join('. ')}
                onClick={open}
              />
              <span className="font-semibold leading-snug">{label}</span>
              <span className="text-sm">
                <bdi>{title}</bdi>
                <span className="text-muted-foreground">
                  {' '}
                  · <bdi>{venue}</bdi>
                  {ids && ' · ' + shortenIdentifier(id, ids)}
                </span>
              </span>
              <time
                dateTime={new Date(instant).toISOString()}
                className="text-sm text-muted-foreground md:col-start-2 md:row-start-1"
              >
                {time}
              </time>
            </div>
            {dismiss && (
              <ListRowControl>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 text-muted-foreground"
                  aria-label={[m.opening_notice_dismiss(), label, identity].join(' · ')}
                  title={m.opening_notice_dismiss()}
                  aria-disabled={busy || undefined}
                  onClick={() => !busy && dismiss(notice)}
                >
                  <X aria-hidden className="size-4" />
                </Button>
              </ListRowControl>
            )}
          </ListRow>
        );
      })}
    </ol>
  );
}
