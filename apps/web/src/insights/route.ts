import { notFound } from '@tanstack/react-router';
import * as v from 'valibot';
import { preparePrivatePage } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { requireSignedIn } from '../session/guard';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { hostedId } from '../studio/hosted-contract';
import type { Days } from './activity';

export function periodSearch(search: Record<string, unknown>): { days?: Days } {
  if (search.days === undefined) return {};
  if (search.days !== '7' && search.days !== '28') throw notFound();
  return { days: search.days };
}

export function studioSearch(search: Record<string, unknown>): {
  days?: Days;
  catalogueId?: string;
  revisionId?: string;
} {
  const { catalogueId, revisionId } = search;
  if (catalogueId !== undefined && !v.is(hostedId, catalogueId)) throw notFound();
  if (revisionId !== undefined && (!catalogueId || !v.is(hostedId, revisionId))) throw notFound();
  return { ...periodSearch(search), ...(catalogueId ? { catalogueId } : {}), ...(revisionId ? { revisionId } : {}) };
}

export const privateRoute = {
  staticData: { publicCache: false },
  beforeLoad: async (context: Parameters<typeof requireSignedIn>[0]) => {
    preparePrivatePage();
    await requireSignedIn(context);
  },
  staleTime: 0,
  gcTime: 0,
  head: ({ match }: { match: { pathname: string } }) => {
    const context = pageHeadContext(match.pathname);
    return pageHead(
      { title: m.rw_insights_title({}, { locale: context.locale }), robots: 'noindex, nofollow' },
      context,
    );
  },
};

/** The shell can retain the same reader's observation only when the duration changes. */
export const activityRoute = {
  ...privateRoute,
  staticData: { ...privateRoute.staticData, readingWindowSearch: /^days$/ },
};
