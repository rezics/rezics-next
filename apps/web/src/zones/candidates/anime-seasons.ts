import type { CompositionDocument, CompositionNode } from '@rezics/composition';
import {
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

export const animeSeasonRoutes = [...views.keys()];

export function animeSeasonDocument(zone: string, route: string): CompositionDocument | undefined {
  const selected = views.get(route);
  if (!selected) return;
  const { season, view } = selected;
  const statusLinks: CompositionNode = {
    type: 'LinkGrid',
    props: {
      id: 'anime-quarter-status',
      links: [season.lineup, ...season.statuses]
        .filter((destination) => destination !== view)
        .map(({ route, label }) => ({ label, href: `/zones/${encodeURIComponent(zone)}/${route}` })),
    },
  };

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
          end: [statusLinks],
        },
      },
      {
        type: 'TypeList',
        props: { id: 'works', title: view.label, types: ['schema:TVSeries'], sort: 'name', limit: 24 },
      },
    ],
  };
}

export function animeSeasonRows(route: string) {
  return views.get(route)?.view.works;
}
