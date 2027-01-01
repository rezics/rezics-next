import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { readBookRealmHomePlacements } from '../../community/book-realm-placement-actions';
import { readSparseWindows } from '../../search/read-sparse-windows';
import { SearchProgress, preparationDelay } from '../../search/search-window/progress';
import { seenCursor, type CursorHistory } from '../../search/visited-pages';
import { m } from '../../paraglide/messages.js';

type BookRealmHomeRead = Awaited<ReturnType<typeof readBookRealmHomePlacements>>;
export type BookRealmHomeTransport = (work: string, signal: AbortSignal, cursor?: string) => Promise<BookRealmHomeRead>;
const nativeRead: BookRealmHomeTransport = (work, signal, cursor) =>
  readBookRealmHomePlacements({ data: { work, ...(cursor && { cursor }) }, signal });

export function BookRealmSameHome({
  work,
  reader,
  credential,
  revision,
  locked,
  open,
  read = nativeRead,
}: {
  work: string;
  reader: string;
  credential: string;
  revision: number;
  locked: boolean;
  open: (realmId: string) => void;
  read?: BookRealmHomeTransport | undefined;
}) {
  const titleId = useId();
  const region = useRef<HTMLElement>(null);
  const advancing = useRef<HTMLButtonElement | null>(null);
  const checking = useRef<HTMLButtonElement | null>(null);
  const origin = (button: HTMLButtonElement | null) => {
    advancing.current = button?.ownerDocument.activeElement === button ? button : null;
  };
  const owner = useMemo(() => ({}), [work, reader, credential, revision, read]);
  const live = useRef(owner);
  live.current = owner;
  const active = useRef<{ owner: object; controller: AbortController } | null>(null);
  const [snapshot, setSnapshot] = useState<{
    owner: object;
    cursor: string | undefined;
    result?: BookRealmHomeRead;
    skipped: number;
    history: CursorHistory | undefined;
  } | null>(null);
  const [pending, setPending] = useState<object>();
  const busy = pending === owner;
  const page = snapshot?.owner === owner ? snapshot : undefined;
  const cursor = page?.cursor;
  const result = page?.result;
  const value = result?.kind === 'read' ? result.value : undefined;
  // allRealms describes a coverage boundary. Only the same-home state can admit another check.
  const preparing = result?.kind === 'read' && result.value.state === 'preparing' ? result : undefined;
  const offered = value?.state === 'ready' ? value.next : null;
  const cycle = !!offered && seenCursor(page?.history, offered);
  const next = cycle ? null : offered;
  const stop = () => {
    if (active.current?.owner !== owner) return;
    active.current.controller.abort();
    active.current = null;
    setPending(undefined);
  };
  useLayoutEffect(
    () => () => {
      if (active.current?.owner === owner) {
        active.current.controller.abort();
        active.current = null;
      }
    },
    [owner],
  );
  useLayoutEffect(() => {
    if (!locked || active.current?.owner !== owner) return;
    stop();
    // A suspended preparation can resume from this same receipt after the command settles.
    setSnapshot((previous) => previous && { ...previous });
  }, [locked, owner]);

  const refresh = async (target?: string) => {
    if (locked || active.current?.owner === owner) return;
    const controller = new AbortController();
    const request = { owner, controller };
    const current = () => !controller.signal.aborted && active.current === request && live.current === owner;
    active.current = request;
    setPending(owner);
    const skipped = preparing ? (page?.skipped ?? 0) : 0;
    const history = target ? page?.history : undefined;
    if (!preparing) setSnapshot({ owner, cursor: target, skipped, history });
    let attempted = target;
    try {
      const answer = await readSparseWindows<BookRealmHomeRead>({
        cursor: target ?? null,
        limit: 4 - skipped,
        history,
        current,
        signal: controller.signal,
        read: async (position, signal) => {
          attempted = position ?? undefined;
          const response = await read(work, signal, attempted);
          return response.kind === 'read' && response.reader !== reader ? { kind: 'denied' } : response;
        },
        next: (response) =>
          response.kind === 'read' && response.value.state === 'ready' && !response.value.items.length
            ? response.value.next
            : null,
      });
      if (!current()) return;
      setSnapshot({
        owner,
        cursor: answer.cursor ?? undefined,
        result: answer.value,
        skipped: skipped + answer.reads - 1,
        history: answer.history,
      });
    } catch {
      if (current()) setSnapshot({ owner, cursor: attempted, skipped, history, result: { kind: 'unavailable' } });
    } finally {
      if (active.current === request) {
        active.current = null;
        setPending(undefined);
      }
    }
  };
  useVisibleRead(owner, !result && !busy && !locked ? 0 : null, () => void refresh(cursor));
  const peers = identityPeers(
    value?.state === 'ready' ? value.items : [],
    (item) => item.realmId,
    (item) => [item.title],
  );
  useLayoutEffect(() => {
    const source = advancing.current;
    if (!source || !result || preparing) return;
    advancing.current = null;
    if (source.isConnected || source.ownerDocument.activeElement !== source.ownerDocument.body) return;
    const section = region.current;
    (
      section?.querySelector<HTMLButtonElement>('li button') ??
      section?.querySelector<HTMLButtonElement>('button') ??
      section?.querySelector<HTMLElement>('h3')
    )?.focus();
  }, [result, preparing]);

  return (
    <section ref={region} aria-labelledby={titleId} className="min-w-0 space-y-2 border-t border-border pt-3">
      <h3 id={titleId} tabIndex={-1} className="text-sm font-medium">
        {m.realm_publication_same_home_heading()}
      </h3>
      {!result && !locked && <p role="status">{m.realm_publication_reading()}</p>}
      {preparing && (
        <SearchProgress
          key={revision}
          receipt={page}
          limit={8}
          delay={preparationDelay}
          retryAt={preparing.retryAt}
          suspended={locked || busy}
          buttonRef={checking}
          read={() => {
            if (checking.current?.ownerDocument.activeElement === checking.current) origin(checking.current);
            void refresh(cursor);
          }}
          onStop={stop}
          progress={<p role="status">{m.realm_publication_reading()}</p>}
        />
      )}
      {(result?.kind === 'stale' || cycle) && <p role="status">{m.realm_shelf_stale()}</p>}
      {result?.kind === 'denied' && <p role="status">{m.realm_shelf_denied()}</p>}
      {result?.kind === 'unavailable' && <p role="status">{m.realm_publication_same_home_unavailable()}</p>}
      {value?.state === 'ready' &&
        (value.items.length === 0 ? (
          <p role="status">
            {cursor || next
              ? m.realm_shelf_sparse({ shelf: m.realm_publication_same_home_heading() })
              : m.realm_publication_same_home_empty()}
          </p>
        ) : (
          <ul className="flex min-w-0 flex-wrap gap-2">
            {value.items.map(({ realmId, title }) => (
              <li key={realmId} className="min-w-0 max-w-full">
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  disabled={locked}
                  title={realmId}
                  onClick={() => open(realmId)}
                >
                  {title?.trim()}
                  {(!title?.trim() || peers.has(realmId)) && (
                    <bdi dir="ltr">{shortenIdentifier(realmId, peers.get(realmId))}</bdi>
                  )}
                </Button>
              </li>
            ))}
          </ul>
        ))}
      {!!result && !preparing && result.kind !== 'denied' && (
        <div className="flex flex-wrap gap-2 empty:hidden">
          {(result.kind === 'unavailable' || next) && (
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              disabled={locked || busy}
              onClick={(event) => {
                origin(event.currentTarget);
                void refresh(next ?? cursor);
              }}
            >
              {next ? m.realm_publication_same_home_next() : m.realm_shelf_retry()}
            </Button>
          )}
          {(cycle || result.kind === 'stale' || (cursor && !page?.skipped)) && (
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              disabled={locked || busy}
              onClick={(event) => {
                origin(event.currentTarget);
                void refresh();
              }}
            >
              {m.realm_shelf_restart()}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
