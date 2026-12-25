import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { readBookRealmHomePlacements } from '../../community/book-realm-placement-actions';
import type { BookRealmHomeRead } from '../../community/book-realm-placement-read';
import { m } from '../../paraglide/messages.js';

export type BookRealmHomeTransport = (work: string, signal: AbortSignal) => Promise<BookRealmHomeRead>;
const nativeRead: BookRealmHomeTransport = (work, signal) => readBookRealmHomePlacements({ data: { work }, signal });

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
  const owner = useMemo(() => ({}), [work, reader, credential, revision, read]);
  const live = useRef(owner);
  live.current = owner;
  const active = useRef<{ owner: object; controller: AbortController } | null>(null);
  const [snapshot, setSnapshot] = useState<{ owner: object; result: 'reading' | BookRealmHomeRead } | null>(null);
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

  const refresh = async () => {
    if (locked || active.current?.owner === owner) return;
    active.current?.controller.abort();
    const controller = new AbortController();
    const request = { owner, controller };
    active.current = request;
    setSnapshot({ owner, result: 'reading' });
    try {
      const answer = await read(work, controller.signal);
      if (controller.signal.aborted || active.current !== request || live.current !== owner) return;
      setSnapshot({
        owner,
        result: answer.kind === 'read' && answer.reader !== reader ? { kind: 'denied' } : answer,
      });
    } catch {
      if (!controller.signal.aborted && active.current === request && live.current === owner)
        setSnapshot({ owner, result: { kind: 'unavailable' } });
    } finally {
      if (active.current === request) active.current = null;
    }
  };
  const value = result && result !== 'reading' && result.kind === 'read' ? result.value : null;
  const unavailable = result && result !== 'reading' && (result.kind !== 'read' || value?.state === 'preparing');

  return (
    <section aria-labelledby={titleId} className="min-w-0 space-y-2 border-t border-border pt-3">
      <h3 id={titleId} className="sr-only">
        {m.realm_publication_same_home_heading()}
      </h3>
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
      {result === 'reading' && <p role="status">{m.realm_publication_reading()}</p>}
      {unavailable && <p role="status">{m.realm_publication_same_home_unavailable()}</p>}
      {value?.state === 'ready' &&
        (value.items.length === 0 ? (
          <p role="status">{m.realm_publication_same_home_empty()}</p>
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
                  {title?.trim() || (
                    <bdi dir="ltr">
                      {shortenIdentifier(
                        realmId,
                        value.items.map((item) => item.realmId),
                      )}
                    </bdi>
                  )}
                </Button>
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}
