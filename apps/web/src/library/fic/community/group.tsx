import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers } from '@rezics/ui/short-identifier';
import { ChevronRight, Pin } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../resource-identifier';
import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { advanceTrail, startTrail } from '../../../search/visited-pages';
import { csrfHeaders } from '../../../session/browser-state';
import { threadLocation } from '../../../threads/thread-href';
import { formatFicPoint } from '../point';
import { control, useFic } from '../visit';
import { readFicGroup, type FicGroup } from './actions';
import type { Copy } from './copy';

const first = () => ({ cursor: undefined as string | undefined, trail: startTrail(undefined) });
type Window = ReturnType<typeof first>;
type GroupProps = {
  realmId: string;
  viewer: string;
  isCurrent: () => boolean;
  labels: Copy;
  actions: ReactNode;
};

/** Each visit owns just one authorized page. A hidden group keeps only its position. */
export function GroupBoard({ realmId, viewer, isCurrent, labels, actions }: GroupProps) {
  const { group, active, openPost } = useFic();
  const locale = getLocale();
  const [visit, move] = useState(first);
  const heading = useRef<HTMLHeadingElement>(null);
  const [answer, show] = useState<{ visit: Window; current: () => boolean; page: FicGroup }>();
  const { cursor, trail } = visit;
  const page =
    active && answer?.visit === visit && answer.current === isCurrent && isCurrent() ? answer.page : undefined;
  useEffect(() => {
    let controller: AbortController | undefined;
    function clear() {
      controller?.abort();
      show(undefined);
    }
    function read() {
      clear();
      if (!active || document.hidden || !isCurrent()) return;
      controller = new AbortController();
      const { signal } = controller;
      void readFicGroup({
        data: { realmId, viewer, locale, ...(cursor && { cursor }) },
        headers: csrfHeaders(),
        signal,
      })
        .catch(() => null)
        .then((result) => {
          if (!signal.aborted && isCurrent()) show({ visit, current: isCurrent, page: result });
        });
    }
    read();
    if (!active) return;
    document.addEventListener('visibilitychange', read);
    window.addEventListener('pageshow', read);
    window.addEventListener('pagehide', clear);
    return () => {
      controller?.abort();
      document.removeEventListener('visibilitychange', read);
      window.removeEventListener('pageshow', read);
      window.removeEventListener('pagehide', clear);
    };
  }, [viewer, locale, realmId, visit, active, isCurrent]);
  if (!active) return null;
  const ready = page?.state === 'ready' ? page : undefined;
  const peers = identityPeers(
    ready?.rows ?? [],
    (row) => row.post.postId,
    (row) => [row.post.kind, row.author],
  );
  return (
    <section className="max-w-2xl min-w-0 space-y-4">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground">{labels.group}</p>
          <Button type="button" variant="link" className={control} onClick={() => group()}>
            {m.realm_publication_change()}
          </Button>
        </div>
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-20 text-xl font-semibold tracking-tight">
          {ready ? (
            <a className="text-destination hover:underline" href={'/' + locale + '/realms/' + realmId}>
              <bdi>{ready.group.title}</bdi>
            </a>
          ) : (
            labels.browse
          )}
        </h2>
      </header>
      {page === undefined ? (
        <p role="status">{m.access_loading()}</p>
      ) : !ready ? (
        <div className="space-y-2">
          <p role="alert">{page?.state === 'restart' ? labels.changed : labels.groupUnavailable}</p>
          {page?.state !== 'restart' && (
            <Button
              type="button"
              className={control}
              onClick={() => {
                move({ ...visit });
                heading.current?.focus();
              }}
            >
              {labels.retry}
            </Button>
          )}
          {cursor && (
            <Button
              type="button"
              variant="outline"
              className={control}
              onClick={() => {
                move(first());
                heading.current?.focus();
              }}
            >
              {m.library_collections_first_page()}
            </Button>
          )}
        </div>
      ) : (
        <>
          {ready.group.publishing && actions}
          <div className="space-y-1">
            <h3 className="text-base font-semibold">{labels.openings}</h3>
            <p className="leading-relaxed text-muted-foreground">{labels.openingScope}</p>
          </div>
          {ready.rows.length ? (
            <ul className="min-w-0 divide-y border-y">
              {ready.rows.map(({ post, author, pinned, latest }) => (
                <li key={post.postId} className="min-w-0 py-2">
                  <button
                    type="button"
                    data-fic-return={post.postId}
                    className="group ui-control flex w-full min-w-0 items-center justify-between gap-2 text-start"
                    onClick={() => {
                      if (isCurrent()) openPost(post.postId);
                    }}
                  >
                    <span className="min-w-0 space-y-1">
                      <span className="flex flex-wrap items-center gap-x-2 font-medium">
                        {pinned && (
                          <span>
                            <Pin aria-hidden className="size-4" />
                            <span className="sr-only">{m.board_pin_pinned()}</span>
                          </span>
                        )}
                        <span className="text-base group-hover:underline">{labels[post.kind]}</span> ·
                        <bdi>{author ?? m.lifecycle_unnamed_account()}</bdi>
                      </span>
                      <time className="block text-muted-foreground" dateTime={post.createdAt}>
                        {new Date(post.createdAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
                      </time>
                      {post.waiting && (
                        <span className="block text-muted-foreground">
                          {labels.boundary} · <bdi>{formatFicPoint(post.waiting, locale)}</bdi>
                        </span>
                      )}
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                  <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                    {latest && (
                      <a
                        className="ui-control inline-flex items-center text-destination underline underline-offset-4"
                        href={threadLocation(locale, { id: post.threadId }, undefined, latest)}
                      >
                        {m.discussion_latest_reply()}
                      </a>
                    )}
                    {peers.has(post.postId) && (
                      <ResourceIdentifier
                        value={post.postId}
                        label={labels[post.kind]}
                        peers={peers.get(post.postId)}
                      />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p>{labels.emptyOpenings}</p>
          )}
          <VisitedPageNavigation
            current={cursor}
            offered={ready.next}
            section={labels.openings}
            trail={trail}
            locale={locale}
            onSelect={(target, movement) => {
              if (!isCurrent()) return;
              move({ cursor: target, trail: advanceTrail(trail, cursor, target, movement) });
              heading.current?.focus();
            }}
          />
        </>
      )}
    </section>
  );
}
