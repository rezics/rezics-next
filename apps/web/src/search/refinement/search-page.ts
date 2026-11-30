import { useEffect, useState } from 'react';
import { sessionCsrfToken } from '../../session/query';
import { withoutResourceLanguageSelection } from '../language-refinement';
import { searchRequiresCurrentReader } from '../scoped-search-lifetime';
import { withSearchFacetPage } from '../search-application';
import type { SearchLoaderDeps } from '../search-params';
import type { SearchPageData } from '../search-query-contract';
import type { RequestedFacet } from './request';
import { readRefinement } from './server';

/** Both the initial option window and later property reads use the committed predicate. */
export function readSearchFacetOptions(
  state: SearchLoaderDeps,
  locale: string,
  reader: string | null,
  facets: RequestedFacet[],
  signal: AbortSignal,
) {
  const scoped = searchRequiresCurrentReader(state);
  return readRefinement({
    data: {
      query: state.query,
      ...(state.syntax ? { syntax: state.syntax } : {}),
      locale,
      ...(scoped && reader ? { reader } : {}),
      conditions: {
        facetValues: withoutResourceLanguageSelection(state).facets,
        ...(state.type ? { type: state.type } : {}),
        ...(state.kinds ? { kinds: state.kinds } : {}),
        ...(state.languages ? { languages: state.languages } : {}),
        ...(state.filter ? { filter: state.filter } : {}),
        ...(state.resourceScope ? { resourceScope: state.resourceScope } : {}),
        ...(state.ratingPopulation ? { ratingPopulation: state.ratingPopulation } : {}),
        ...(state.ranges ? { ranges: state.ranges } : {}),
        ...(state.condition ? { condition: state.condition } : {}),
      },
      facets,
    },
    signal,
    ...(scoped ? { headers: { 'X-CSRF-Token': sessionCsrfToken() ?? '' } } : {}),
  }).catch((error: unknown) => {
    if (signal.aborted) throw error;
    return { status: 'unavailable' as const, code: error instanceof Error ? error.name : 'transport_error' };
  });
}

export function useSearchFacetPage(
  page: SearchPageData | undefined,
  locale: string,
  reader: string | null,
  readerOwner: string | undefined,
  needed: boolean,
) {
  const [settled, setSettled] = useState<{
    source: SearchPageData;
    reader: string | null;
    readerOwner: string | undefined;
    locale: string;
    result: SearchPageData;
  }>();
  const current =
    settled?.source === page &&
    settled?.reader === reader &&
    settled?.readerOwner === readerOwner &&
    settled?.locale === locale
      ? settled
      : undefined;
  useEffect(() => {
    if (!current) setSettled(undefined);
    const request = page?.refinement?.initialRequest;
    if (!needed || current || !request || !page?.queryState || page.refinement?.initial) return;
    const controller = new AbortController();
    void readSearchFacetOptions(page.queryState, locale, reader, request, controller.signal).then(
      (state) => {
        if (!controller.signal.aborted)
          setSettled({ source: page, reader, readerOwner, locale, result: withSearchFacetPage(page, state, locale) });
      },
      () => {
        /* The retired read was aborted. */
      },
    );
    return () => controller.abort();
  }, [page, locale, reader, readerOwner, needed, current]);
  return current?.result ?? page;
}
