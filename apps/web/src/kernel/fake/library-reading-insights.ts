import { isReadingReportQuery } from '@rezics/operations/reading-report';
import { exampleBookPortraitReader } from '../../library/activity/statistics/reading-insights/book-story';
import { insightsSearch } from '../../library/activity/statistics/reading-insights/address';
import { readingInsightsExample } from '../../library/activity/statistics/reading-insights/story-values';
import type { FakeRoute } from '../fake-modules';

export const readingInsightsYear = 2026;
export const emptyReadingInsightsYear = 2025;

type Outcome = 'ready' | 'retry' | 'denied';
let active: { outcome: Outcome; reads: number[] } | undefined;

export function readingInsightsFixture(outcome: Outcome = 'ready') {
  const reads: number[] = [];
  return {
    reads,
    prepare() {
      reads.length = 0;
      const fixture = { outcome, reads };
      active = fixture;
      return () => {
        if (active === fixture) active = undefined;
      };
    },
  };
}

const headers = { 'cache-control': 'private, no-store' };
const populated = readingInsightsExample(readingInsightsYear);

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/libraryReadingReport',
    story: async ({ request }) => {
      if (!active) return;
      if (request.headers.get('authorization') !== 'Bearer recorded-story-token')
        return { status: 401, code: 'unauthorized', headers };
      if (active.outcome === 'denied') return { status: 403, code: 'forbidden', headers };
      const url = new URL(request.url);
      const query = { ...Object.fromEntries(url.searchParams), year: Number(url.searchParams.get('year')) };
      if (!isReadingReportQuery(query)) return { status: 400, code: 'invalid_request', headers };
      const result = await exampleBookPortraitReader(query, request.signal);
      return {
        status: 200,
        ...result,
        ...(query.year === emptyReadingInsightsYear && query.cohort === 'read'
          ? { rows: [], next: null, examined: 0 }
          : {}),
        headers,
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/libraryReadingInsights',
    story: ({ request }) => {
      const fixture = active;
      if (!fixture) return;
      if (request.headers.get('authorization') !== 'Bearer recorded-story-token')
        return { status: 401, code: 'unauthorized', headers };
      const { year } = insightsSearch({ year: new URL(request.url).searchParams.get('year') });
      if (typeof year !== 'number') return { status: 400, code: 'invalid_request', headers };
      fixture.reads.push(year);
      if (fixture.outcome === 'denied') return { status: 403, code: 'forbidden', headers };
      if (fixture.outcome === 'retry' && fixture.reads.length === 1)
        return { status: 503, code: 'dependency_unavailable', headers };

      const selected = readingInsightsExample(year, year === emptyReadingInsightsYear);
      // Completion year changes leave unscoped totals and current progress intact.
      return {
        status: 200,
        ...selected,
        panels: {
          ...populated.panels,
          reportedYear: selected.panels.reportedYear,
          profiles: selected.panels.profiles,
        },
        headers,
      };
    },
  },
];
