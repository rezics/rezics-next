import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { SearchProgress } from '../../search/search-window/progress';
import { rememberCursor, seenCursor, type CursorHistory } from '../../search/visited-pages';
import { matchingDrafts } from './finder';
import { readDraftWindow } from './inventory';
import type { OwnDraftIndex, OwnDraftLocale, OwnDraftPageData, OwnDraftReader } from './model';

type Position = {
  cursor: string | null;
  checked: number;
  history?: CursorHistory | undefined;
  state: 'next' | 'preparing' | 'done' | 'failed' | 'retrying';
};

/** Each new term owns its checks. Retain labels only when a page actually matches. */
export function FindLaterDrafts({
  locale,
  reader,
  query,
  start,
  checked,
  viewer,
  prior,
  current,
  onFound,
  onWithdraw,
}: {
  locale: OwnDraftLocale;
  reader: OwnDraftReader;
  query: string;
  start: string | null;
  checked: number;
  viewer: OwnDraftPageData['viewer'];
  prior: readonly (string | null | undefined)[];
  current: () => boolean;
  onFound: (cursor: string | null, page: OwnDraftPageData, index: OwnDraftIndex) => void;
  onWithdraw: (reason: 'denied' | 'concealed' | 'stale') => void;
}) {
  const [position, setPosition] = useState<Position>({ cursor: start, checked, state: 'next' });
  const active = useRef<AbortController | null>(null);
  const stop = () => {
    active.current?.abort();
    active.current = null;
  };
  useLayoutEffect(() => stop, []);
  const read = () => {
    if (!current() || active.current) return;
    const { cursor, history } = position;
    if (cursor !== null && (seenCursor(history, cursor) || prior.includes(cursor))) {
      onWithdraw('stale');
      return;
    }
    const request = new AbortController();
    active.current = request;
    if (position.state === 'failed') setPosition({ ...position, state: 'retrying' });
    const live = () => active.current === request && !request.signal.aborted && current();
    void readDraftWindow({
      reader,
      ...viewer,
      cursor,
      signal: request.signal,
      current: live,
      limit: 1,
    })
      .then(({ result }) => {
        if (!live()) return;
        if (typeof result === 'string') {
          if (result === 'unavailable') setPosition({ ...position, state: 'failed' });
          else onWithdraw(result);
          return;
        }
        const { page, index } = result;
        if (matchingDrafts(index.rows, query, locale).length) {
          onFound(cursor, page, index);
          return;
        }
        if (page.state === 'preparing') {
          setPosition({ ...position, state: 'preparing' });
          return;
        }
        setPosition({
          state: page.next === null ? 'done' : 'next',
          cursor: page.next,
          checked: position.checked + index.rows.length,
          history: cursor === null ? history : rememberCursor(history, cursor),
        });
      })
      .catch(() => {
        if (live()) setPosition({ ...position, state: 'failed' });
      })
      .finally(() => {
        if (active.current === request) active.current = null;
      });
  };
  return (
    <div className="flex flex-wrap items-center gap-2 border-y border-border py-4 text-sm text-muted-foreground">
      <p role="status">{m.rwdraftfind_no_match({ total: position.checked }, { locale })}</p>
      {position.state === 'failed' || position.state === 'retrying' ? (
        <>
          <span role="status">
            {(position.state === 'failed' ? m.rwdraftfind_failed : m.rwdraftfind_scope)({}, { locale })}
          </span>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            aria-disabled={position.state === 'retrying'}
            onClick={read}
          >
            {m.own_drafts_retry({}, { locale })}
          </Button>
        </>
      ) : position.state !== 'done' ? (
        <SearchProgress
          locale={locale}
          receipt={position}
          limit={3}
          delay={(checks) => (position.state === 'preparing' ? 2000 * 3 ** checks : checks ? 100 : 350)}
          read={read}
          onStop={stop}
          canRead={current}
          progress={<span role="status">{m.rwdraftfind_scope({}, { locale })}</span>}
        />
      ) : null}
    </div>
  );
}
