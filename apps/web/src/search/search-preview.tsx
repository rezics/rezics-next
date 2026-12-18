import { useLayoutEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { m } from '../paraglide/messages.js';
import { SearchRecovery } from './search-recovery-view';
import { ResultEmptyState } from './result-empty-state';
import { DiscoveryResults } from './discovery-results';
import { ResultList } from './results';
import { searchRequiresCurrentReader } from './scoped-search-lifetime';
import { searchApplication, searchQueryOptions } from './search-query-options';
import { discoverySearchHref, type SearchLoaderDeps } from './search-params';

/** Mount only for an explicit, valid draft. A new draft unmounts the observer and cancels the read. */
export function SearchPreview({
  request,
  locale,
  session,
}: {
  request: SearchLoaderDeps;
  locale: string;
  session: string | null;
}) {
  const scoped = searchRequiresCurrentReader(request);
  const reader = scoped ? (session ?? undefined) : undefined;
  const preview = useQuery({
    ...searchQueryOptions(
      locale,
      request,
      reader,
      [...searchApplication.queryKey(locale, request, reader), 'preview'],
      { panel: 'preview' },
    ),
    enabled: !scoped || session !== null,
    gcTime: 0,
  });
  const page = preview.data;
  const href = discoverySearchHref(locale, request);
  const recovery =
    scoped && !session
      ? { status: 'session' as const }
      : preview.isFetching
        ? { status: 'loading' as const }
        : (page?.recovery ?? { status: 'unavailable' as const });
  const root = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    root.current?.scrollIntoView?.({ block: 'nearest' });
  }, [recovery.status]);
  return (
    <section ref={root} data-search-preview-results aria-live="polite" className="space-y-2 scroll-mb-24">
      <h3 className="font-medium">{m.search_preview_results({}, { locale: locale as never })}</h3>
      {recovery.status !== 'ready' ? (
        <SearchRecovery
          state={recovery}
          locale={locale}
          retryHref={href}
          restartHref={href}
          onRetry={() => void preview.refetch()}
        />
      ) : page?.discovery ? (
        <DiscoveryResults state={page.discovery} locale={locale} yearProperties={page.yearProperties} />
      ) : page?.result?.subjects.length ? (
        <ResultList
          hits={page.result.subjects}
          locale={locale}
          hitTypes={page.hitTypes}
          yearProperties={page.yearProperties}
        />
      ) : (
        <ResultEmptyState locale={locale} />
      )}
    </section>
  );
}
