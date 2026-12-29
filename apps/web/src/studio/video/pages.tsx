import { useState, type ReactNode } from 'react';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageTrail } from '../../search/visited-pages';
import { Reading, useRead, useStudio } from './session';

export type Position = { cursor: string | undefined; trail: PageTrail };
export const first = (): Position => ({ cursor: undefined, trail: startTrail(undefined) });

export function Pages<T extends { nextCursor: string | null }>({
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
  const { locale } = useStudio();
  const [local, setLocal] = useState(first);
  const { cursor, trail } = position ?? local;
  const request = useRead(JSON.stringify([id, cursor]), (signal) => read(cursor, signal));
  function pager(footer = false) {
    return (
      <VisitedPageNavigation
        current={cursor}
        offered={request.value?.nextCursor}
        trail={trail}
        section={label}
        busy={request.loading}
        locale={locale}
        footer={footer}
        onSelect={(target, action, trigger) => {
          const section = trigger.closest('section');
          (move ?? setLocal)({ cursor: target, trail: advanceTrail(trail, cursor, target, action) });
          section?.focus();
        }}
      />
    );
  }
  return (
    <section className="video-pages" tabIndex={-1} aria-label={label} aria-busy={request.loading}>
      {pager()}
      <Reading read={request} />
      {request.value && children(request.value)}
      {request.value && pager(true)}
    </section>
  );
}
