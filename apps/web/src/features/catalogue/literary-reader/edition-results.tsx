import { WORK_EDITION_FACTS } from '@rezics/filter';
import { useRouter } from '@tanstack/react-router';
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { isCatalogueHit } from '../../../search/discovery';
import { discoverySearchHref, type SearchLoaderDeps } from '../../../search/search-params';
import { SearchRecovery } from '../../../search/search-recovery-view';
import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { advanceTrail, startTrail } from '../../../search/visited-pages';
import { useSearchQuery } from '../../../search/use-search-query';
import { languageName } from '../../../subject/language';
import { pageText } from '../../pages/shared';
import { SubjectListSlot } from '../../pages/subject-list-heading';
import type { EditionSearch, useEditionFilterVisit } from './edition-filter-visit';
import type { LiteraryRow } from './model';

export type EditionListing = {
  row: Pick<LiteraryRow, 'key' | 'id' | 'type' | 'label' | 'cover' | 'description'> &
    Partial<Pick<LiteraryRow, 'statement'>>;
  byline: string[];
  publishers: string[];
  duplicate: boolean;
  ordinal?: number | undefined;
  nextKey: string | undefined;
  rowReturn: string;
  titleId: string;
};

/** A filtered page belongs to this exact native Work visit. The two streams have unrelated cursors. */
export function EditionResults({
  reader,
  revoke,
  visit,
  request,
  search,
  change,
  locale,
  returnTo,
  renderEdition,
}: {
  reader: string;
  revoke(): void;
  visit: ReturnType<typeof useEditionFilterVisit>;
  request: SearchLoaderDeps;
  search: EditionSearch;
  change(next: EditionSearch): void;
  locale: Locale;
  returnTo: string;
  renderEdition(item: EditionListing): ReactNode;
}) {
  const router = useRouter({ warn: false });
  const [address] = useState(() => router?.state.location);
  const owner = useMemo(
    () => ({
      pathname: address?.pathname ?? '',
      readLocation: (params: Record<string, unknown>) =>
        JSON.stringify(params) === JSON.stringify(address?.search) ? request : undefined,
    }),
    [address, request],
  );
  const { data, retry } = useSearchQuery(locale, request, reader, owner);
  const region = useRef<HTMLDivElement>(null);
  const instance = useId();
  const o = { locale };
  const { cursor, trail = startTrail(cursor), ...filters } = search;
  function turn(next: EditionSearch) {
    change(next);
    region.current?.focus({ preventScroll: true });
    region.current?.scrollIntoView({ block: 'start' });
  }
  const page = data.discovery?.status === 'ready' ? data.discovery.page : undefined;
  const hits = page?.hits.filter(isCatalogueHit) ?? [];
  const valid =
    !!page &&
    hits.length === page.hits.length &&
    hits.every(
      ({ key, summary }) =>
        summary.value.type === 'bf:Instance' &&
        key.kind === summary.value.type &&
        summary.value.id === key.id &&
        key.id !== request.facets['schema:exampleOfWork']?.[0],
    );
  const recovery = data.recovery?.status === 'ready' && !valid ? { status: 'unavailable' as const } : data.recovery;
  useLayoutEffect(() => {
    if (recovery?.status === 'session' || recovery?.status === 'closed' || recovery?.status === 'denied') revoke();
    else if (recovery && recovery.status !== 'loading') visit.restoreRow(region.current);
  }, [recovery, revoke, visit]);
  const labels = hits.map(({ summary: { value }, labels }) =>
    value.label ? { text: value.label.value, lang: value.label.language } : pageText(labels, locale),
  );
  const occurrences = new Map<string, number>();
  for (const { text } of labels) occurrences.set(text, (occurrences.get(text) ?? 0) + 1);
  return (
    <div ref={region} tabIndex={-1} className="min-w-0 scroll-mt-24 space-y-2">
      {valid && recovery?.status === 'ready' && (
        <SubjectListSlot at="count">{m.library_subject_page_rows({ count: hits.length }, o)}</SubjectListSlot>
      )}
      {recovery && recovery.status !== 'ready' ? (
        <SearchRecovery
          state={recovery}
          retryHref={discoverySearchHref(locale, request)}
          restartHref={discoverySearchHref(locale, { ...request, cursor: undefined })}
          onRetry={retry}
          onRestart={() => (cursor ? turn(filters) : retry())}
          locale={locale}
        />
      ) : !hits.length ? (
        <p role="status" className="text-sm">
          {m.search_no_results({}, o)}
        </p>
      ) : (
        <ul key={JSON.stringify(search)} className="min-w-0 divide-y divide-border">
          {hits.map(({ summary: { value: summary }, descriptions, facts }, index) => {
            const { id, type, cover } = summary;
            const label = labels[index]!;
            const text = pageText(descriptions, locale);
            const caption = summary.description ?? { value: text.text, language: text.lang ?? locale };
            const byline: string[] = [];
            const publishers: string[] = [];
            for (const property of WORK_EDITION_FACTS) {
              for (const fact of facts?.[property] ?? []) {
                const value =
                  fact.kind === 'code'
                    ? languageName(fact.value, locale)
                    : fact.kind === 'item'
                      ? pageText(fact.labels, locale).text
                      : fact.kind === 'time'
                        ? String(fact.year)
                        : undefined;
                if (value) {
                  if (property === 'schema:publisher') publishers.push(value);
                  else byline.push(value);
                }
              }
            }
            const duplicate = occurrences.get(label.text)! > 1;
            return (
              <li key={id} className="min-w-0 scroll-my-20">
                {renderEdition({
                  row: { key: id, id, type, label, description: caption, ...(cover && { cover }) },
                  titleId: instance + '-' + id,
                  rowReturn: returnTo,
                  duplicate,
                  ordinal: duplicate && !caption.value ? index + 1 : undefined,
                  nextKey: hits[index + 1]?.key.id,
                  byline,
                  publishers,
                })}
              </li>
            );
          })}
        </ul>
      )}
      {valid && recovery?.status === 'ready' && (
        <VisitedPageNavigation
          locale={locale}
          current={cursor}
          offered={page.next}
          trail={trail}
          section={m.subject_editions({}, o)}
          onSelect={(target, move) =>
            turn({ ...filters, ...(target && { cursor: target }), trail: advanceTrail(trail, cursor, target, move) })
          }
        />
      )}
    </div>
  );
}
