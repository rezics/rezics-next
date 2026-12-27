import { useContext, useId, useRef, type ComponentProps, type ReactNode } from 'react';
import { creditQualifierLabels } from '../../subject/qualified-relations';
import { m } from '../../paraglide/messages.js';
import { OverviewContext } from '../pages/overview-context';
import { CandidateValue } from '../pages/scalar-value';
import { pageText, spoilerLevel, type Stmt } from '../pages/shared';
import { SubjectListPreview } from '../pages/subject-list-preview';
import { SpoilerBlur } from '../pages/values';
import type { PartStream } from './work-parts';

/** Preview one already loaded window. Only its owner can request a different page. */
export function MusicList<T>({
  rows,
  label,
  locale,
  limit = 5,
  stream,
  selected,
  children,
}: {
  rows: readonly T[];
  label: string;
  locale: string;
  limit?: number;
  stream?: PartStream;
  selected?: T | undefined;
  children: (row: T, index: number) => ReactNode;
}) {
  const listId = useId();
  const list = useRef<HTMLUListElement>(null);
  if (!rows.length) return null;
  const o = { locale: locale as never };
  const disclosure =
    stream?.direction === 'forward' && stream.property === 'schema:track' && rows.length > limit
      ? {
          controls: listId,
          moreLabel: m.music_listing_expand({ count: rows.length }, o),
          lessLabel: m.music_listing_collapse({ count: limit }, o),
          onKeyboardExpand() {
            const first = list.current?.children.item(limit);
            if (!(first instanceof HTMLElement)) return;
            const target = first.querySelector<HTMLElement>('a[href], button:enabled') ?? first;
            target.focus({ preventScroll: true });
            target.scrollIntoView?.({ block: 'center' });
          },
        }
      : undefined;
  return (
    <SubjectListPreview
      locale={locale}
      label={label}
      count={rows.length}
      disclosure={disclosure}
      limit={limit}
      initiallyExpanded={selected !== undefined && rows.indexOf(selected) >= limit}
      fullHref={undefined}
    >
      {(visible) => (
        <ul ref={list} id={disclosure?.controls} aria-label={label} className="min-w-0 divide-y divide-border/70">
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

/** Track position identifies an occurrence. Credit order only ranks contributors. */
export function MusicQualifierLabel({
  property,
  locale,
  credit = false,
  fallback,
}: {
  property: string;
  locale: string;
  credit?: boolean;
  fallback: { text: string; lang?: string | null | undefined };
}) {
  if (!credit && property === 'schema:position') return m.music_reader_position({}, { locale: locale as never });
  const labels = creditQualifierLabels(locale);
  return Object.hasOwn(labels, property) ? (
    labels[property]
  ) : (
    <span lang={fallback.lang ?? undefined}>{fallback.text}</span>
  );
}

/** A role can be named only by the related subjects disclosed for this occurrence. */
export function MusicEvidenceValue(props: ComponentProps<typeof CandidateValue>) {
  const { snak, related, locale } = props;
  if (snak.property.data_type === 'wikibase-item' && snak.value.type === 'value') {
    const id = snak.value.content;
    const target = typeof id === 'string' && Object.hasOwn(related, id) ? related[id] : undefined;
    if (!pageText(target?.labels, locale).text.trim()) {
      return (
        <span className="text-muted-foreground">{m.subject_value_unlabelled({}, { locale: locale as never })}</span>
      );
    }
  }
  return <CandidateValue {...props} />;
}
