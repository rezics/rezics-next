import type { CompositionDocument, CompositionNode } from '@rezics/composition';
import { anime, animeSpecial, animeSubjectMap } from '../../kernel/fixtures/anime-showcase';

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
  | { state: 'upcoming'; premiere: string }
  | { state: 'airing'; episodes: number; scheduledEpisodes?: number; next: string }
  | { state: 'completed'; episodes: number };

function film(id: string, title: string, minutes: number, description: string) {
  return { id, labels: { en: title }, type: 'schema:Movie' as const, minutes, description };
}

function series(id: string, title: string, quarter: AnimeQuarter | null, run: SeriesRun, description: string) {
  return { id, labels: { en: title }, type: 'schema:TVSeries' as const, quarter, ...run, description };
}

// The archive pair belongs to the screen-work fixture, outside the three broadcast quarters.
function quantity(id: string, property: string) {
  const value = animeSubjectMap.get(id)!.statements[property]![0]!.value;
  if (value.type !== 'value') throw new Error('Missing Anime showcase quantity');
  return Number((value.content as { amount: string }).amount);
}

const observatory = series(
  anime.id,
  anime.label,
  null,
  { state: 'completed', episodes: quantity(anime.id, 'schema:numberOfEpisodes') },
  animeSubjectMap.get(anime.id)!.descriptions.en!,
);
const letter = film(
  animeSpecial.id,
  animeSpecial.label,
  quantity(animeSpecial.id, 'schema:duration') / 60,
  animeSubjectMap.get(animeSpecial.id)!.descriptions.en!,
);

// Broadcast snapshot on 29 November 2026. Dates follow the original broadcast in Japan.
export const animeDiscoveryWorks = [
  film(
    animeCandidateSubjectIds.film,
    'The Lantern on Sora Bay',
    102,
    'A lantern maker and a ferry pilot follow a string of lights to a village erased from the harbour charts.',
  ),
  series(
    animeCandidateSubjectIds.series,
    'Moss and Meteors',
    'fall-2026',
    { state: 'airing', episodes: 8, scheduledEpisodes: 12, next: '2026-12-02' },
    'A rooftop gardener finds a new constellation growing in the moss after every meteor shower.',
  ),
  film(
    animeCandidateSubjectIds.secondFilm,
    'A Map for Cloud Harbour',
    84,
    'Two sisters chart the moving streets of a floating port before their family shop drifts away.',
  ),
  series(
    '0193c100-0001-7000-8000-000000000005',
    'Night Shift at Zenith',
    'fall-2026',
    { state: 'airing', episodes: 7, next: '2026-12-05' },
    'The maintenance crew at an orbital hotel has six hours to fix each guest’s impossible request.',
  ),
  series(
    '0193c100-0001-7000-8000-000000000006',
    'Glass Sky Express',
    'fall-2026',
    { state: 'airing', episodes: 9, scheduledEpisodes: 12, next: '2026-11-30' },
    'On her first solo route, a conductor collects tickets from passengers who remember different versions of home.',
  ),
  film(
    '0193c100-0001-7000-8000-000000000007',
    'After the Tide',
    96,
    'A retired diver and a young sound recordist spend one last summer listening to a disappearing reef.',
  ),
  series(
    '0193c100-0001-7000-8000-000000000008',
    'Orchard of Echoes',
    'fall-2026',
    { state: 'completed', episodes: 12 },
    'A returning apprentice harvests memories from the fruit trees her grandmother left behind.',
  ),
  series(
    '0193c100-0001-7000-8000-000000000009',
    'Snowlight Patrol',
    'winter-2027',
    { state: 'upcoming', premiere: '2027-01-08' },
    'Two rookie mountain rescuers learn to read the northern lights from a retired sled dog.',
  ),
  series(
    '0193c100-0001-7000-8000-000000000010',
    'When the Cicadas Wait',
    'summer-2026',
    { state: 'completed', episodes: 24 },
    'A school radio club follows a summer of strange silences across the islands.',
  ),
  observatory,
  letter,
];

export type AnimeDiscoveryWork = (typeof animeDiscoveryWorks)[number];

export function animeQuarterSeries(quarter: AnimeQuarter) {
  return animeDiscoveryWorks
    .filter((work) => work.type === 'schema:TVSeries')
    .filter((work) => work.quarter === quarter);
}

export function animeQuarterRoute(quarter: AnimeQuarter, state?: AnimeSeriesState): string {
  return `seasons/${quarter}${state ? `/${state}` : ''}`;
}

export function animeLinks(zone: string, id: string, links: { route: string; label: string }[]): CompositionNode {
  return {
    type: 'LinkGrid',
    props: {
      id,
      links: links.map(({ route, label }) => ({ label, href: `/zones/${encodeURIComponent(zone)}/${route}` })),
    },
  };
}

export function animeQuarterLinks(zone: string, selected?: AnimeQuarter): CompositionNode {
  return animeLinks(
    zone,
    'anime-quarters',
    animeQuarters.filter(({ id }) => id !== selected).map(({ id, label }) => ({ label, route: animeQuarterRoute(id) })),
  );
}

export function animeNote(id: string, text: string): CompositionNode {
  return { type: 'Text', props: { id, text: { en: text } } };
}

const films = animeDiscoveryWorks.filter((work) => work.type === 'schema:Movie');
const shortMinutes = 90;
export const animeShortRoute = 'films/under-90-minutes';
export const animePairRoute = 'after-dark';
export const animeShortFilms = films.filter((work) => work.minutes < shortMinutes);
export const animePair = [observatory, letter];

const shelves = {
  'current-season': animeQuarterSeries(animeCurrentQuarter.id),
  upcoming: animeQuarterSeries(animeNextQuarter.id),
  films,
};

export function animeDiscoveryRows(node: string): AnimeDiscoveryWork[] {
  return Object.hasOwn(shelves, node) ? shelves[node as keyof typeof shelves] : [];
}

function shelf(id: keyof typeof shelves, title: string): CompositionNode {
  const works = shelves[id];
  return {
    type: 'TypeList',
    props: { id, title, types: [works[0]!.type], sort: 'name', limit: works.length },
  };
}

const calendar = { label: 'This week’s broadcasts', route: 'seasons' };
const short = { label: 'Films under 90 minutes', route: animeShortRoute };
const pair = { label: 'After dark · a series and its film', route: animePairRoute };
const allFilms = { label: 'All films', route: 'films' };
const allSeries = { label: 'All series', route: 'series' };

export function animeDiscoveryHome(zone: string): CompositionDocument {
  return {
    root: { props: { appearance: { cover: 'portrait' } } },
    content: [
      { type: 'Heading', props: { id: 'title', level: 1, text: 'Discover anime' } },
      animeQuarterLinks(zone),
      {
        type: 'Columns',
        props: {
          id: 'anime-seasons',
          split: 'start',
          start: [
            shelf('current-season', `${animeCurrentQuarter.label} lineup`),
            animeLinks(zone, 'current-season-filters', [
              calendar,
              { label: 'Airing this season', route: animeQuarterRoute(animeCurrentQuarter.id, 'airing') },
              { label: 'Completed this season', route: animeQuarterRoute(animeCurrentQuarter.id, 'completed') },
            ]),
          ],
          end: [
            shelf('upcoming', `Coming · ${animeNextQuarter.label}`),
            animeNote('winter-pick', shelves.upcoming[0]!.description),
          ],
        },
      },
      {
        type: 'Stack',
        props: {
          id: 'film-night',
          gap: 'md',
          children: [shelf('films', 'Films'), animeLinks(zone, 'film-routes', [short, pair, allFilms])],
        },
      },
    ],
  };
}

export function animeDiscoveryCatalogue(
  title: string,
  types: AnimeDiscoveryWork['type'][],
  options: { intro?: string; links?: CompositionNode; listTitle?: string; shortFilms?: boolean } = {},
): CompositionDocument {
  return {
    root: { props: { appearance: { cover: 'portrait' } } },
    content: [
      { type: 'Heading', props: { id: 'title', level: 1, text: title } },
      ...(options.intro ? [animeNote('intro', options.intro)] : []),
      ...(options.links ? [options.links] : []),
      {
        type: 'TypeList',
        props: {
          id: 'works',
          title: options.listTitle ?? 'Works',
          types,
          sort: 'name',
          limit: 24,
          ...(options.shortFilms
            ? {
                filter: {
                  statement: {
                    property: 'schema:duration',
                    range: {
                      lte: shortMinutes * 60 - 1,
                      unit: 'http://www.wikidata.org/entity/Q11574',
                    },
                  },
                },
              }
            : {}),
        },
      },
    ],
  };
}

export function animeBrowseDocument(zone: string, route: string) {
  const links = (...items: { route: string; label: string }[]) => animeLinks(zone, 'browse', items);
  switch (route) {
    case 'catalogue':
      return animeDiscoveryCatalogue('Anime catalogue', ['schema:Movie', 'schema:TVSeries'], {
        links: links(allFilms, allSeries, calendar),
      });
    case 'series':
      return animeDiscoveryCatalogue('Anime series', ['schema:TVSeries'], {
        links: animeQuarterLinks(zone),
        listTitle: 'Series by title',
      });
    case 'films':
      return animeDiscoveryCatalogue('Anime films', ['schema:Movie'], {
        links: links(short, pair),
        listTitle: 'Films by title',
      });
    case animeShortRoute:
      return animeDiscoveryCatalogue(short.label, ['schema:Movie'], {
        intro: 'Follow a night bus to the end of its route or get lost in a floating port with two sisters.',
        links: links(allFilms, pair),
        listTitle: 'One short evening',
        shortFilms: true,
      });
    case animePairRoute:
      return animeDiscoveryCatalogue('After dark', ['schema:Movie', 'schema:TVSeries'], {
        intro:
          'Start on the hill with The Last Observatory. During the summer closure, A Letter to the Morning Star follows the night bus down into the city. Look for the same lights from the driver’s seat.',
        links: links(allSeries, allFilms),
        listTitle: 'The observatory and the night bus',
      });
  }
}
