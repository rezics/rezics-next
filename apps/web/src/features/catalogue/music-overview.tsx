import { useContext, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { OverviewContext } from '../pages/overview-context';
import { spoilerLevel, type Stmt } from '../pages/shared';
import { SubjectListPreview } from '../pages/subject-list-preview';
import { SpoilerBlur } from '../pages/values';

/** Preview one already loaded window. Only its owner can request a different page. */
export function MusicList<T>({
  rows,
  label,
  locale,
  limit = 5,
  selected,
  children,
}: {
  rows: readonly T[];
  label: string;
  locale: string;
  limit?: number;
  selected?: T | undefined;
  children: (row: T, index: number) => ReactNode;
}) {
  if (!rows.length) return null;
  return (
    <SubjectListPreview
      locale={locale}
      label={label}
      count={rows.length}
      limit={limit}
      initiallyExpanded={selected !== undefined && rows.indexOf(selected) >= limit}
      fullHref={undefined}
    >
      {(visible) => (
        <ul aria-label={label} className="min-w-0 divide-y divide-border/70">
          {rows.slice(0, visible).map(children)}
        </ul>
      )}
    </SubjectListPreview>
  );
}

export function MusicFact({
  statement,
  locale,
  children,
}: {
  statement: Stmt | undefined;
  locale: string;
  children: ReactNode;
}) {
  const page = useContext(OverviewContext);
  const threshold = page?.reader?.spoilerLevel ?? 0;
  if (!statement || spoilerLevel(statement) <= threshold) return children;
  return (
    <SpoilerBlur
      key={JSON.stringify([page?.subject, page?.cacheReader, threshold, statement])}
      label={m.subject_spoiler_show({}, { locale: locale as never })}
      defer
    >
      {children}
    </SpoilerBlur>
  );
}
