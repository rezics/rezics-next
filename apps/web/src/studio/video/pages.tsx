import { useRef, useState, type ReactNode } from 'react';
import { readSparseWindows } from '../../search/read-sparse-windows';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { advanceTrail, seenCursor, startTrail, type PageTrail } from '../../search/visited-pages';
import { Reading, useRead, useStudio } from './session';

export type Position = { cursor: string | undefined; trail: PageTrail };
export const first = (): Position => ({ cursor: undefined, trail: startTrail(undefined) });

export function Pages<T extends { items: readonly unknown[]; nextCursor: string | null }>({
  id,
  label,
  read,
  children,
  position,
  move,
}: {
  id: string;
  label: string;
  read: (cursor: string | undefined, signal: AbortSignal) => Promise<T>;
  children: (page: T) => ReactNode;
  position?: Position;
  move?: (step: Position) => void;
}) {
  const { locale, current } = useStudio();
  const [local, setLocal] = useState(first);
  const { cursor, trail } = position ?? local;
  const key = JSON.stringify([id, cursor]);
  const failed = useRef<{ key: string; cursor: string | null }>(undefined);
  const request = useRead(key, async (signal) => {
    const retry = failed.current?.key === key ? failed.current.cursor : (cursor ?? null);
    failed.current = undefined;
    return readSparseWindows({
      signal,
      cursor: retry,
      current,
      prior: trail.prior,
      read: async (at, signal) => {
        try {
          return await read(at ?? undefined, signal);
        } catch (error) {
          if (!signal.aborted && current()) failed.current = { key, cursor: at };
          throw error;
        }
      },
      next: (page) => (page.items.length ? null : page.nextCursor),
    });
  });
  const result = request.value;
  const shown = result?.cursor ?? cursor;
  const offered = result?.value.nextCursor;
  function pager(footer = false) {
    return (
      <VisitedPageNavigation
        current={shown}
        offered={offered && seenCursor(result?.history, offered) ? null : offered}
        trail={trail}
        section={label}
        busy={request.loading}
        locale={locale}
        footer={footer}
        onSelect={(target, action, trigger) => {
          const section = trigger.closest('section');
          (move ?? setLocal)({ cursor: target, trail: advanceTrail(trail, shown, target, action) });
          section?.focus();
        }}
      />
    );
  }
  return (
    <section className="video-pages" tabIndex={-1} aria-label={label} aria-busy={request.loading}>
      {pager()}
      <Reading read={request} />
      {result && children(result.value)}
      {result && pager(true)}
    </section>
  );
}
