import type { CompositionDocument, ZoneConfiguration } from '@rezics/composition';
import animeStarter from '../../../../../packages/definitions/presentation/anime/zone.json';
import type { ZonePageResponse } from '../appearance';
import {
  animeCandidateSubjectIds,
  animeDiscoveryCatalogue,
  animeDiscoveryHome,
  animeDiscoveryRows,
  animeDiscoveryWorks,
  type AnimeDiscoveryWork,
} from './anime-discovery';
import { animeSeasonDocument, animeSeasonRows } from './anime-seasons';

export { animeCandidateSubjectIds } from './anime-discovery';

/** Decision summary: keep Anime a synthetic, gated development preview until an official instance is adopted. */
export const animeCandidateIds = {
  admittedPreview: '0193c000-0001-7000-8000-000000000000',
  platformClosed: '0193c000-0001-7000-8000-000000000001',
  semanticUnavailable: '0193c000-0001-7000-8000-000000000002',
  private: '0193c000-0001-7000-8000-000000000003',
  readyEmpty: '0193c000-0001-7000-8000-000000000004',
  sparse: '0193c000-0001-7000-8000-000000000005',
  missing: '0193c000-0001-7000-8000-000000000006',
} as const;

const labels = {
  en: 'Anime',
  'zh-Hant': '動畫',
  'zh-Hans': '动画',
  ja: 'アニメ',
  ko: '애니메이션',
  de: 'Anime',
  fr: 'Anime',
  es: 'Anime',
};

const navigation = [
  { route: '' },
  { route: 'catalogue' },
  { route: 'films' },
  { route: 'series' },
  { route: 'releases' },
];
const previewCopy =
  'Anime candidate — gated development preview; these fictional rows are admitted only for this Storybook fixture while source opening is deferred. No official Anime site or live public release catalogue is adopted.';

const release = {
  id: animeCandidateSubjectIds.release,
  type: 'rezics:AnimeRelease',
  labels: { en: 'The Lantern on Sora Bay — home-video release' },
} as const;

export type AnimeCandidateSubject = AnimeDiscoveryWork | typeof release;

function slots() {
  return ['hero', 'entity', 'aside', 'footer'].map((name) => ({
    type: 'Slot',
    props: { id: name, name, children: [] },
  }));
}

const homeDocument: CompositionDocument = {
  root: { props: {} },
  content: [
    {
      type: 'Stack',
      props: {
        id: 'page',
        gap: 'md',
        children: [
          { type: 'Heading', props: { id: 'title', text: 'Anime', level: 2 } },
          {
            type: 'Text',
            props: {
              id: 'intro',
              text: 'A starting page for anime films and television series. Seasons and episodes are parts of those works.',
            },
          },
          { type: 'Text', props: { id: 'preview', text: previewCopy } },
          {
            type: 'TypeList',
            props: {
              id: 'works',
              title: {
                en: 'All anime',
                'zh-Hant': '全部動畫',
                'zh-Hans': '所有动画',
                ja: 'すべてのアニメ',
                ko: '모든 애니메이션',
                de: 'Alle Anime',
                fr: 'Tous les anime',
                es: 'Todos los anime',
              },
              types: ['schema:Movie', 'schema:TVSeries'],
              sort: 'name',
              limit: 24,
            },
          },
          ...slots(),
        ],
      },
    },
  ],
};

const releasesDocument: CompositionDocument = {
  root: { props: {} },
  content: [
    {
      type: 'Stack',
      props: {
        id: 'page',
        gap: 'md',
        children: [
          {
            type: 'Heading',
            props: { id: 'title', text: 'Anime releases', level: 2 },
          },
          {
            type: 'Text',
            props: {
              id: 'intro',
              text: 'Independently identified anime publications and distributed versions. Tracking stays on the anime work.',
            },
          },
          { type: 'Text', props: { id: 'preview', text: previewCopy } },
          {
            type: 'TypeList',
            props: {
              id: 'releases',
              title: {
                en: 'Anime releases',
                de: 'Anime-Veröffentlichungen',
                es: 'Ediciones de anime',
                fr: 'Éditions d’anime',
                ja: 'アニメ刊行版',
                ko: '애니메이션 발행판',
                'zh-Hans': '动画发行版',
                'zh-Hant': '動畫發行版',
              },
              types: ['rezics:AnimeRelease'],
              sort: 'name',
              limit: 24,
            },
          },
          ...slots(),
        ],
      },
    },
  ],
};

const documents = new Map<string, CompositionDocument>([
  ['', homeDocument],
  ['catalogue', animeDiscoveryCatalogue('Anime catalogue', ['schema:Movie', 'schema:TVSeries'])],
  ['films', animeDiscoveryCatalogue('Anime films', ['schema:Movie'])],
  ['releases', releasesDocument],
  ['series', animeDiscoveryCatalogue('Anime series', ['schema:TVSeries'])],
]);

const starter = animeStarter as unknown as ZoneConfiguration;
const mediaGuides = new Map(
  starter.pages
    .filter(({ route }) => route === 'films' || route === 'series')
    .map(({ route, document }) => [route, document]),
);

function routeDocument(id: string, route: string): CompositionDocument | undefined {
  if (id === animeCandidateIds.admittedPreview) {
    if (route === '') return animeDiscoveryHome(id);
    const season = animeSeasonDocument(id, route);
    if (season) return season;
  }
  if (id === animeCandidateIds.platformClosed || id === animeCandidateIds.semanticUnavailable) {
    const guide = mediaGuides.get(route);
    if (guide) return guide;
  }
  return documents.get(route);
}

export const animeCandidateZone = (id: string): ZonePageResponse['zone'] => ({
  id,
  revision: '1',
  labels,
  primaryLanguage: 'en',
  visibility: 'unlisted',
  appearance: {},
  navigation,
});

export function animeCandidatePage(
  id: string,
  route: string,
  profile: string,
  reads: Record<string, unknown>,
): ZonePageResponse | undefined {
  const document = routeDocument(id, route);
  if (!document) return;
  return {
    profile,
    template: { scope: 'route', key: route },
    document,
    reads,
    zone: animeCandidateZone(id),
  };
}

export function animeCandidateRows(zoneId: string, route: string, node?: string): AnimeCandidateSubject[] {
  if (route === 'releases') return [release];
  if (zoneId === animeCandidateIds.readyEmpty) return [];
  if (zoneId === animeCandidateIds.admittedPreview) {
    if (route === '' && node !== undefined) return animeDiscoveryRows(node);
    const seasonal = animeSeasonRows(route);
    if (seasonal) return seasonal;
  }

  const works = zoneId === animeCandidateIds.sparse ? animeDiscoveryWorks.slice(0, 2) : animeDiscoveryWorks;
  if (route === 'films') return works.filter((work) => work.type === 'schema:Movie');
  if (route === 'series') return works.filter((work) => work.type === 'schema:TVSeries');
  return works;
}

export function animeCandidateSubject(id: string): AnimeCandidateSubject | undefined {
  return [release, ...animeDiscoveryWorks].find((subject) => subject.id === id);
}
