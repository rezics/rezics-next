import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { readBookRealmHomePlacements } from '../../community/book-realm-placement-actions';
import type { BookRealmHomeRead } from '../../community/book-realm-placement-read';
import { m } from '../../paraglide/messages.js';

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
  const owner = useMemo(() => ({}), [work, reader, credential, revision, read]);
  const live = useRef(owner);
  live.current = owner;
  const active = useRef<{ owner: object; controller: AbortController } | null>(null);
  const [snapshot, setSnapshot] = useState<{
    owner: object;
    cursor: string | undefined;
    result: 'reading' | BookRealmHomeRead;
  } | null>(null);
  const cursor = snapshot?.owner === owner ? snapshot.cursor : undefined;
  const result = snapshot?.owner === owner ? snapshot.result : null;
  useEffect(
    () => () => {
      if (active.current?.owner === owner) {
        active.current.controller.abort();
        active.current = null;
      }
    },
    [owner],
  );

  const refresh = async (cursor?: string) => {
    if (locked || active.current?.owner === owner) return;
    active.current?.controller.abort();
    const controller = new AbortController();
    const request = { owner, controller };
    active.current = request;
    setSnapshot({ owner, cursor, result: 'reading' });
    try {
      const answer = await read(work, controller.signal, cursor);
      if (controller.signal.aborted || active.current !== request || live.current !== owner) return;
      setSnapshot({
        owner,
        cursor,
        result: answer.kind === 'read' && answer.reader !== reader ? { kind: 'denied' } : answer,
      });
    } catch {
      if (!controller.signal.aborted && active.current === request && live.current === owner)
        setSnapshot({ owner, cursor, result: { kind: 'unavailable' } });
    } finally {
      if (active.current === request) active.current = null;
    }
  };
  const value = result && result !== 'reading' && result.kind === 'read' ? result.value : null;
  const unavailable = result && result !== 'reading' && (result.kind === 'unavailable' || value?.state === 'preparing');
  const next = value?.state === 'ready' ? value.next : (unavailable || result === 'reading') && cursor;
  const peers = identityPeers(
    value?.state === 'ready' ? value.items : [],
    (item) => item.realmId,
    (item) => [item.title],
  );
  useLayoutEffect(() => {
    const source = advancing.current;
    if (!source || result === 'reading') return;
    advancing.current = null;
    if (!result || source.isConnected || source.ownerDocument.activeElement !== source.ownerDocument.body) return;
    const page = region.current;
    (page?.querySelector<HTMLButtonElement>('li button') ?? page?.querySelector<HTMLButtonElement>('button'))?.focus();
  }, [result]);

  return (
    <section ref={region} aria-labelledby={titleId} className="min-w-0 space-y-2 border-t border-border pt-3">
      <h3 id={titleId} className="sr-only">
        {m.realm_publication_same_home_heading()}
      </h3>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={locked || result === 'reading'}
          focusableWhenDisabled={!locked}
          onClick={() => void refresh()}
        >
          {m.realm_publication_same_home_read()}
        </Button>
        {next && (
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            disabled={locked || result === 'reading'}
            focusableWhenDisabled={!locked}
            onClick={(event) => {
              const target = event.currentTarget;
              advancing.current = target.ownerDocument.activeElement === target ? target : null;
              void refresh(next);
            }}
          >
            {unavailable ? m.realm_shelf_retry() : m.realm_publication_same_home_next()}
          </Button>
        )}
      </div>
      {result === 'reading' && <p role="status">{m.realm_publication_reading()}</p>}
      {result && result !== 'reading' && result.kind === 'stale' && <p role="status">{m.realm_shelf_stale()}</p>}
      {result && result !== 'reading' && result.kind === 'denied' && <p role="status">{m.realm_shelf_denied()}</p>}
      {unavailable && <p role="status">{m.realm_publication_same_home_unavailable()}</p>}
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
    </section>
  );
}
