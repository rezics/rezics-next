import { useState } from 'react';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { advanceTrail } from '../search/visited-pages';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { SavedItemVisual } from '../favorites/saved-item';
import { useRecordVisit } from '../library/record-visit';
import type { RecordAudience } from '../library/record-audience';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { subjectHref } from '../subject/subject-href';
import { LikeAction } from './like-action';
import { readLikes } from './likes';
import { threadLocation } from './thread-href';

type Props = { accountId?: string; audience: 'all' | RecordAudience };

export function LikeRecords({ accountId, audience }: Props) {
  const session = useSession();
  const subject = session.state === 'signed-in' ? session.subject : null;
  if (accountId === undefined && !subject)
    return <p role="status">{session.state === 'unknown' ? m.candidate_loading() : m.reaction_forbidden()}</p>;
  return (
    <Likes
      key={JSON.stringify([accountId, audience, subject])}
      audience={audience}
      {...(accountId === undefined ? { subject: subject! } : { accountId })}
    />
  );
}

function Likes({ accountId, audience, subject }: Props & { subject?: string }) {
  const locale = getLocale();
  const { pages, setPages, positions, address, readWindow, returnTo, remember, initialOffset } = useRecordVisit();
  const [offset, setOffset] = useState(initialOffset);
  const trail = {
    page: offset + 1,
    prior: [...(pages.length === offset && offset > 0 ? [undefined] : []), ...pages.slice(0, -1)],
  };
  const cursor = pages.at(-1);
  const query = useQuery({
    queryKey: ['content-likes', locale, accountId, subject, audience, cursor],
    queryFn: ({ signal }) =>
      readWindow(
        signal,
        { offset, cursor, prior: trail.prior },
        (cursor) =>
          readLikes({
            data: {
              ...(accountId !== undefined
                ? { accountId, audience: 'public' as const }
                : { subject: subject!, ...(audience !== 'all' && { audience }) }),
              ...(cursor && { cursor }),
            },
            signal,
          }),
        (page) => !page.entries.length,
        (page) => page.nextCursor,
      ),
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  // A fresh owner read replaces the list while loading. Follow the edited record or its nearest survivor.
  function restoreFocus(container: HTMLElement | null) {
    const target = returnTo.current;
    if (!container || !target) return;
    returnTo.current = null;
    const active = document.activeElement;
    if (active && active !== document.body && active.id !== 'main-content') return;
    const links = container.querySelectorAll('li a[data-liked-source]');
    const index = query.data?.entries.findIndex((entry) => entry.targetId === target.id) ?? -1;
    const link = links.item(index >= 0 ? index : Math.min(target.index, links.length - 1));
    const destination = link instanceof HTMLElement ? link : container;
    destination.focus({ preventScroll: true });
    destination.scrollIntoView({ block: 'nearest' });
  }
  const current = address(offset, cursor);
  if (query.isError)
    return (
      <div ref={restoreFocus} tabIndex={-1} role="alert" className="flex flex-wrap items-center gap-2">
        {m.library_diary_unavailable()}
        <Button type="button" disabled={query.isFetching} variant="outline" onClick={() => void query.refetch()}>
          {m.library_window_retry()}
        </Button>
        {current && (
          <Button
            type="button"
            variant="outline"
            disabled={query.isFetching}
            onClick={() => {
              positions.current.clear();
              if (!cursor) return void query.refetch();
              setPages([]);
              setOffset(0);
            }}
          >
            {m.footprint_first()}
          </Button>
        )}
      </div>
    );
  if (!query.data || query.isFetching) return <p role="status">{m.candidate_loading()}</p>;
  const { entries, nextCursor: next } = query.data;
  return (
    <div ref={restoreFocus} tabIndex={-1} className="space-y-4">
      {!!entries.length && (
        <ul className="divide-y">
          {entries.map((entry, index) => {
            const subjectTarget = entry.targetKind === 'subject';
            const type = subjectTarget
              ? (entry.subject?.typeLabel ?? m.home_card_kind_subject())
              : entry.targetKind === 'post'
                ? m.own_drafts_post()
                : m.own_drafts_thread();
            const title = entry.title || (subjectTarget ? m.subject_value_unlabelled() : m.threads_untitled());
            const peers = entries.filter((row) => row.targetKind === entry.targetKind && row.title === entry.title);
            const detail =
              peers.length > 1
                ? type +
                  ' · ' +
                  shortenIdentifier(
                    entry.targetId,
                    peers.map((row) => row.targetId),
                  )
                : type;
            const visual = (
              <SavedItemVisual
                target={
                  subjectTarget
                    ? {
                        family: 'subject',
                        id: entry.targetId,
                        title: entry.title,
                        subject: entry.subject,
                      }
                    : {
                        threadId: entry.threadId!,
                        family: entry.targetKind === 'post' ? 'post' : 'thread',
                        id: entry.targetId,
                        title: entry.title,
                      }
                }
              />
            );
            const href = subjectTarget
              ? subjectHref({ id: entry.targetId, label: entry.title ?? '' }, locale).href
              : threadLocation(
                  locale,
                  { id: entry.threadId!, title: entry.title },
                  undefined,
                  entry.targetKind === 'post' ? entry.targetId : undefined,
                );
            return (
              <li key={entry.targetId} className="flex flex-wrap items-center gap-3 py-3">
                {visual}
                <div className="min-w-0 flex-1">
                  <a
                    data-liked-source=""
                    href={href}
                    aria-label={title + ' · ' + detail}
                    dir="auto"
                    onClick={subject ? (event) => remember(event, { id: entry.targetId, index }, offset) : undefined}
                    className="font-semibold leading-6 wrap-anywhere underline-offset-4 hover:underline focus-visible:underline"
                  >
                    {title}
                  </a>
                  <p className="text-sm text-muted-foreground wrap-anywhere">{detail}</p>
                </div>
                {subject && (
                  <LikeAction
                    target={{ kind: entry.targetKind, id: entry.targetId }}
                    record={{ visual, audience: entry.audience, title: title + ' · ' + detail }}
                    onChange={() => {
                      returnTo.current = { id: entry.targetId, index };
                      void query.refetch();
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!entries.length && (
        <p role="status" className="text-muted-foreground">
          {next ? m.search_recovery_sparse() : m.like_records_empty()}
        </p>
      )}
      <VisitedPageNavigation
        section={m.library_manage_likes()}
        current={current}
        offered={next}
        trail={trail}
        onSelect={(target, move) => {
          const path = advanceTrail(trail, current, target, move, 19);
          positions.current.clear();
          setPages(target ? [...path.prior.filter((item): item is string => !!item), target] : []);
          setOffset((path.page ?? 1) - 1);
        }}
      />
    </div>
  );
}
