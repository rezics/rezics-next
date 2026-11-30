import type { CompositionDocument, CompositionNode } from '@rezics/composition';

export const animeCandidateSubjectIds = {
  film: '0193c100-0001-7000-8000-000000000001',
  series: '0193c100-0001-7000-8000-000000000002',
  secondFilm: '0193c100-0001-7000-8000-000000000003',
  release: '0193c100-0001-7000-8000-000000000004',
} as const;

export const animeSeriesStatusLabels = {
  airing: 'Airing',
  upcoming: 'Upcoming',
  completed: 'Completed',
} as const;

export const animeCurrentQuarter = { id: 'fall-2026', label: 'Fall 2026' } as const;
const animeNextQuarter = { id: 'winter-2027', label: 'Winter 2027' } as const;
export const animeQuarters = [
  { id: 'summer-2026', label: 'Summer 2026' },
  animeCurrentQuarter,
  animeNextQuarter,
] as const;

type AnimeQuarter = (typeof animeQuarters)[number]['id'];
export type AnimeSeriesState = keyof typeof animeSeriesStatusLabels;
type SeriesRun =
  | { state: 'upcoming' }
  | { state: 'airing'; episodes: number; scheduledEpisodes?: number }
  | { state: 'completed'; episodes: number };

function film(id: string, title: string, minutes: number) {
  return { id, labels: { en: title }, type: 'schema:Movie' as const, minutes };
}

function series(id: string, title: string, quarter: AnimeQuarter, run: SeriesRun) {
  return { id, labels: { en: title }, type: 'schema:TVSeries' as const, quarter, ...run };
}

export const animeDiscoveryWorks = [
  film(animeCandidateSubjectIds.film, 'The Lantern on Sora Bay', 102),
  series(animeCandidateSubjectIds.series, 'Moss and Meteors', 'fall-2026', {
    state: 'airing',
    episodes: 8,
    scheduledEpisodes: 12,
  }),
  film(animeCandidateSubjectIds.secondFilm, 'A Map for Cloud Harbour', 84),
  series('0193c100-0001-7000-8000-000000000005', 'Night Shift at Zenith', 'fall-2026', {
    state: 'airing',
    episodes: 7,
  }),
  series('0193c100-0001-7000-8000-000000000006', 'Glass Sky Express', 'fall-2026', {
    state: 'airing',
    episodes: 9,
    scheduledEpisodes: 12,
  }),
  film('0193c100-0001-7000-8000-000000000007', 'After the Tide', 96),
  series('0193c100-0001-7000-8000-000000000008', 'Orchard of Echoes', 'fall-2026', {
    state: 'completed',
    episodes: 12,
  }),
  series('0193c100-0001-7000-8000-000000000009', 'Snowlight Patrol', 'winter-2027', { state: 'upcoming' }),
  series('0193c100-0001-7000-8000-000000000010', 'When the Cicadas Wait', 'summer-2026', {
    state: 'completed',
    episodes: 24,
  }),
];

export type AnimeDiscoveryWork = (typeof animeDiscoveryWorks)[number];

const seriesType = 'schema:TVSeries';
const filmType = 'schema:Movie';

function shelf(id: string, title: string, type: AnimeDiscoveryWork['type'], works: AnimeDiscoveryWork[]) {
  const block: CompositionNode = {
    type: 'TypeList',
    props: { id, title, types: [type], sort: 'name', limit: works.length },
  };
  return { block, works };
}

export function animeQuarterSeries(quarter: AnimeQuarter) {
  return animeDiscoveryWorks.filter((work) => work.type === seriesType).filter((work) => work.quarter === quarter);
}

export function animeQuarterRoute(quarter: AnimeQuarter, state?: AnimeSeriesState): string {
  return `seasons/${quarter}${state ? `/${state}` : ''}`;
}

export function animeQuarterLinks(zone: string, selected?: AnimeQuarter): CompositionNode {
  return {
    type: 'LinkGrid',
    props: {
      id: 'anime-quarters',
      links: animeQuarters
        .filter(({ id }) => id !== selected)
        .map(({ id, label }) => ({ label, href: `/zones/${encodeURIComponent(zone)}/${animeQuarterRoute(id)}` })),
    },
  };
}

// The season labels and episode counts describe the local preview's November 2026 snapshot.
const current = shelf(
  'current-season',
  `${animeCurrentQuarter.label} lineup`,
  seriesType,
  animeQuarterSeries(animeCurrentQuarter.id),
);
const upcoming = shelf(
  'upcoming',
  `Coming · ${animeNextQuarter.label}`,
  seriesType,
  animeQuarterSeries(animeNextQuarter.id).filter((work) => work.state === 'upcoming'),
);
const films = shelf(
  'films',
  'Films',
  filmType,
  animeDiscoveryWorks.filter((work) => work.type === filmType),
);
export function animeDiscoveryHome(zone: string): CompositionDocument {
  const seasonFilters: CompositionNode = {
    type: 'LinkGrid',
    props: {
      id: 'current-season-filters',
      links: [
        {
          label: 'Airing this season',
          href: `/zones/${encodeURIComponent(zone)}/${animeQuarterRoute(animeCurrentQuarter.id, 'airing')}`,
        },
        {
          label: 'Completed this season',
          href: `/zones/${encodeURIComponent(zone)}/${animeQuarterRoute(animeCurrentQuarter.id, 'completed')}`,
        },
      ],
    },
  };
  return {
    root: { props: { appearance: { cover: 'portrait' } } },
    content: [
      {
        type: 'Stack',
        props: {
          id: 'anime-discovery',
          gap: 'lg',
          children: [
            { type: 'Heading', props: { id: 'title', level: 1, text: 'Discover anime' } },
            animeQuarterLinks(zone),
            {
              type: 'Columns',
              props: {
                id: 'anime-seasons',
                split: 'start',
                start: [seasonFilters, current.block],
                end: [upcoming.block],
              },
            },
            films.block,
          ],
        },
      },
    ],
  };
}

export function animeDiscoveryCatalogue(title: string, types: AnimeDiscoveryWork['type'][]): CompositionDocument {
  return {
    root: { props: { appearance: { cover: 'portrait' } } },
    content: [
      { type: 'Heading', props: { id: 'title', level: 1, text: title } },
      { type: 'TypeList', props: { id: 'works', title: 'Works', types, sort: 'name', limit: 24 } },
    ],
  };
}

const discoveryRows = new Map([current, upcoming, films].map(({ block, works }) => [block.props.id, works]));

export function animeDiscoveryRows(node: string): AnimeDiscoveryWork[] {
  return discoveryRows.get(node) ?? [];
}
