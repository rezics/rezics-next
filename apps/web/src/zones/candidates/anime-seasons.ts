import type { CompositionDocument, CompositionNode } from '@rezics/composition';
import {
  animeCurrentQuarter,
  animeLinks,
  animeNote,
  animeQuarterLinks,
  animeQuarterRoute,
  animeQuarterSeries,
  animeQuarters,
  animeSeriesStatusLabels,
  type AnimeSeriesState,
} from './anime-discovery';

const seasons = animeQuarters.map((quarter) => {
  const works = animeQuarterSeries(quarter.id);
  const lineup = { route: animeQuarterRoute(quarter.id), label: 'Full lineup', works };
  const statuses = (Object.keys(animeSeriesStatusLabels) as AnimeSeriesState[])
    .map((state) => ({
      route: animeQuarterRoute(quarter.id, state),
      label: animeSeriesStatusLabels[state],
      works: works.filter((work) => work.state === state),
    }))
    .filter((view) => view.works.length > 0);
  return { quarter, lineup, statuses };
});

const views = new Map(
  seasons.flatMap((season) =>
    [season.lineup, ...season.statuses].map((view) => [view.route, { season, view }] as const),
  ),
);

export const animeSeasonRoutes = ['seasons', ...views.keys()];

function weeklySchedule(zone: string): CompositionDocument {
  const date = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const broadcasts = animeQuarterSeries(animeCurrentQuarter.id)
    .filter((work) => work.state === 'airing')
    .sort((left, right) => left.next.localeCompare(right.next));

  return {
    root: { props: {} },
    content: [
      { type: 'Heading', props: { id: 'title', level: 1, text: 'This week’s broadcasts' } },
      animeNote('week', '30 November – 6 December 2026 · Original broadcast dates in Japan'),
      ...broadcasts.map((work): CompositionNode => ({
        type: 'Section',
        props: {
          id: `broadcast-${work.id}`,
          title: date.format(new Date(work.next)),
          children: [
            animeNote(`episode-${work.id}`, `${work.labels.en} · Episode ${work.episodes + 1}\n${work.description}`),
          ],
        },
      })),
      animeLinks(zone, 'schedule-links', [
        { route: animeQuarterRoute(animeCurrentQuarter.id, 'airing'), label: 'Browse airing series' },
        { route: animeQuarterRoute(animeCurrentQuarter.id), label: animeCurrentQuarter.label },
      ]),
    ],
  };
}

export function animeSeasonDocument(zone: string, route: string): CompositionDocument | undefined {
  if (route === 'seasons') return weeklySchedule(zone);
  const selected = views.get(route);
  if (!selected) return;
  const { season, view } = selected;
  const destinations = [season.lineup, ...season.statuses].filter((destination) => destination !== view);
  return {
    root: { props: { appearance: { cover: 'portrait' } } },
    content: [
      { type: 'Heading', props: { id: 'title', level: 1, text: season.quarter.label } },
      {
        type: 'Columns',
        props: {
          id: 'anime-season-navigation',
          split: 'even',
          start: [animeQuarterLinks(zone, season.quarter.id)],
          end: [animeLinks(zone, 'anime-quarter-status', destinations)],
        },
      },
      {
        type: 'TypeList',
        props: { id: 'works', title: view.label, types: ['schema:TVSeries'], sort: 'name', limit: 24 },
      },
      ...(season.quarter.id === animeCurrentQuarter.id && view.works.some((work) => work.state === 'airing')
        ? [animeLinks(zone, 'broadcasts', [{ label: 'This week’s broadcasts', route: 'seasons' }])]
        : [animeNote('season-pick', view.works[0]!.description)]),
    ],
  };
}

export function animeSeasonRows(route: string) {
  return views.get(route)?.view.works;
}
