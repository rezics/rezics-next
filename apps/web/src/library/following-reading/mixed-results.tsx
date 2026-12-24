import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import type { SyntheticEvent } from 'react';
import { PageSort, compareDates } from '../../features/feed/page-sort';
import { realmDiscussionsHref } from '../../community/realm-community/discussion-address';
import { realmHomePath } from '../../community/realm-destination';
import { m } from '../../paraglide/messages.js';
import { threadLocation } from '../../threads/thread-href';
import { mixedFilter, MixedFilterPanel, type MixedFilters } from './mixed-filters';
import type { MixedSource } from './mixed-reader';

type ResultsProps = {
  sources: { page: MixedSource; number: number }[];
  locale: string;
  current: () => boolean;
  filters: MixedFilters;
  order: 'new' | 'oldest';
  changeOrder: (next: 'new' | 'oldest') => void;
  changeFilters: (value: MixedFilters) => void;
  busy: boolean;
  retry: (id: string) => void;
};

const external = { target: '_blank', rel: 'noopener noreferrer' } as const;
const link = 'ui-control inline-flex min-w-0 items-center py-1 hover:text-foreground';

function compareIds(a: string, b: string) {
  return a === b ? 0 : a < b ? -1 : 1;
}

export function MixedResults({
  sources,
  locale,
  current,
  busy,
  retry,
  order,
  changeOrder,
  filters,
  changeFilters,
}: ResultsProps) {
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const filtering = !!filters.include || filters.rules.size > 0;
  const accept = mixedFilter(filters, locale);
  const allRows = sources
    .flatMap(({ page }) => (page.state === 'ready' ? page.discussions.map((row) => ({ row, page })) : []))
    .sort(
      (a, b) =>
        compareDates(a.row.createdAt, b.row.createdAt, order) ||
        compareIds(a.row.id, b.row.id) ||
        compareIds(a.page.id, b.page.id),
    );
  const rows = filtering ? allRows.filter(({ row, page }) => accept(page.id, row)) : allRows;
  function guard(event: SyntheticEvent) {
    if (!current()) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
  const hint = <span className="sr-only"> {m.catalogue_context_new_tab()}</span>;
  const showSourceStatus =
    !rows.length || sources.some(({ page }) => page.state === 'expired' || page.state === 'unavailable');
  const sourcesPanel = (
    <div className="space-y-2">
      <p className="max-w-prose text-muted-foreground">{m.gapmixpages_order()}</p>
      <ul className="divide-y rounded-md border px-3">
        {sources.map(({ page, number }) => {
          const source = m.gapmix_source({ number: String(number) });
          if (page.state === 'expired' || page.state === 'unavailable')
            return (
              <li key={page.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1">
                <span className="font-medium">{source}</span>
                <span role="status">
                  {page.state === 'expired' ? m.gapmixpages_expired() : m.gapmixpages_unavailable()}
                </span>
                {page.state === 'unavailable' && (
                  <Button
                    size="sm"
                    type="button"
                    variant="outline"
                    disabled={busy}
                    className="ui-control-sm"
                    onClick={() => retry(page.id)}
                  >
                    {m.status_retry()}
                    <span className="sr-only"> {source}</span>
                  </Button>
                )}
              </li>
            );
          return (
            <li key={page.id} className="py-1">
              <div className="flex min-w-0 flex-wrap items-center gap-x-4">
                <a
                  {...external}
                  href={`/${locale}${realmHomePath(page.id, page.address)}`}
                  className="ui-control-sm inline-flex min-w-0 items-center py-1 font-semibold hover:underline"
                >
                  <bdi>{page.title}</bdi>
                  {hint}
                </a>
                <a {...external} href={realmDiscussionsHref(locale, page.id)} className={link}>
                  {m.rw_discover_all()}
                  <span className="sr-only"> {page.title}</span>
                  {hint}
                </a>
                {page.state === 'ready' && page.next && (
                  <a {...external} href={realmDiscussionsHref(locale, page.id, 'new', page.next)} className={link}>
                    {m.threads_next_page()}
                    <span className="sr-only"> {page.title}</span>
                    {hint}
                  </a>
                )}
              </div>
              {page.state === 'end' ? (
                <p className="pb-2 text-muted-foreground">{m.gapmixpages_end()}</p>
              ) : !page.discussions.length ? (
                <p role="status" className="pb-2 text-muted-foreground">
                  {page.next ? m.board_threads_page_empty() : m.gapmix_empty()}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
  return (
    <div
      className="min-w-0 space-y-3 wrap-anywhere"
      onClickCapture={guard}
      onAuxClickCapture={guard}
      onContextMenuCapture={guard}
      onDragStartCapture={guard}
    >
      {showSourceStatus && sourcesPanel}
      {!busy && allRows.length > 0 && (
        <MixedFilterPanel
          value={filters}
          sources={sources.flatMap(({ page }) => (page.state === 'ready' || page.state === 'end' ? [page] : []))}
          change={changeFilters}
          orderControl={
            allRows.length > 1 && <PageSort orders={['new', 'oldest'] as const} order={order} onChange={changeOrder} />
          }
        />
      )}
      <p role="status" aria-atomic="true" className="text-sm text-muted-foreground empty:m-0">
        {filtering && !busy && allRows.length > 0
          ? rows.length
            ? m.following_mix_count({ shown: String(rows.length), total: String(allRows.length) })
            : m.following_mix_no_match()
          : null}
      </p>
      {rows.length > 0 && (
        <ol className="divide-y" aria-label={m.gapmix_title()}>
          {rows.map(({ row, page }) => {
            const source = realmDiscussionsHref(locale, page.id);
            return (
              <li key={page.id + '/' + row.id}>
                <ContentItemFrame className="min-w-0 space-y-1 py-2">
                  <div className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                    <a {...external} href={source} className={link}>
                      <bdi>{page.title}</bdi>
                      {hint}
                    </a>
                    <time dateTime={row.createdAt}>{dates.format(Date.parse(row.createdAt))}</time>
                    {row.pinned && <Badge variant="secondary">{m.board_pin_badge()}</Badge>}
                  </div>
                  <ContentItemHeading level={3} className="text-base font-semibold">
                    <a
                      {...external}
                      href={threadLocation(locale, { id: row.id }, undefined, undefined, undefined, source)}
                      className="block py-1 hover:underline"
                    >
                      <bdi>{row.title?.trim() || m.threads_untitled()}</bdi>
                      {hint}
                    </a>
                  </ContentItemHeading>
                  {row.excerpt && (
                    <p dir="auto" className="line-clamp-2 text-muted-foreground">
                      {row.excerpt}
                    </p>
                  )}
                </ContentItemFrame>
              </li>
            );
          })}
        </ol>
      )}
      {!showSourceStatus && sourcesPanel}
    </div>
  );
}
