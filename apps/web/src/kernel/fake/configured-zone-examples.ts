import type { SubjectRead } from '@rezics/client';
import {
  PAGE_GLOBAL_CONTEXT,
  pickText,
  planReads,
  platformRegistry,
  type CompositionDocument,
  type PageFilter,
  type ZoneConfiguration,
} from '@rezics/composition';
import type { ZonePageRequest, ZonePublic } from '../../zones/appearance';
import { platformIndexZoneConfiguration } from '../../zones/examples/platform-index';
import { seriesSpecialZoneConfiguration } from '../../zones/examples/series-special';
import { copy } from '../../zones/examples/rainfall-station';
import type { FakeRoute } from '../fake-modules';
import { discoveryArtwork } from '../fixtures/manga-anime-discovery-artwork';
import {
  games,
  otherStore,
  platformSubjectId,
  platformZoneId,
  seriesBooks,
  seriesCharacters,
  seriesComic,
  seriesZoneId,
} from '../fixtures/zone-examples';
import release from '../recorded/definitions-release.json';

const store = copy('Tidepool Games', 'タイドプールゲームズ', '潮汐遊戲館');
const bookshop = '0193cb00-0002-7000-8000-000000000008';
const platform = platformIndexZoneConfiguration({
  platformSubjectId,
  zoneId: platformZoneId,
  labels: store,
});
const special = seriesSpecialZoneConfiguration({
  zoneId: seriesZoneId,
  latestVolumeSubjectId: seriesBooks[2]!.id,
  characterSubjectIds: seriesCharacters.map(({ id }) => id),
});

const mounted = [...seriesBooks, seriesComic];
const catalogue = [...games, ...mounted];
type Work = (typeof catalogue)[number];

// Local generated illustrations already served by Storybook's media transport.
const artwork = new Map([
  [seriesBooks[0]!.id, '0193c100-0001-7000-8000-000000000005'],
  [seriesBooks[1]!.id, '0193c100-0001-7000-8000-000000000007'],
  [seriesBooks[2]!.id, '0193c100-0001-7000-8000-000000000006'],
  [seriesComic.id, '0193c100-0005-7000-8000-000000000004'],
]);

function summary(work: Work, locale: string): NonNullable<SubjectRead['summary']> {
  const label = pickText(work.labels, locale);
  return {
    id: work.id,
    type: work.type,
    types: [work.type, 'schema:CreativeWork'],
    label: { language: label.lang ?? 'en', value: label.text },
    creativeWork: true,
    cover: discoveryArtwork('artwork' in work ? work.artwork : artwork.get(work.id)!, '#1b3a59'),
  };
}

type Statement = SubjectRead['subject']['statements'][string][number];
type Snak = Statement['qualifiers'][number];

function property(id: string, data_type: Snak['property']['data_type'], content: unknown): Snak {
  return { property: { id, data_type }, value: { type: 'value', content } };
}

function subjectRead(work: Work, locale: string): SubjectRead {
  const shops = 'platforms' in work ? work.platforms : [bookshop];
  const related: SubjectRead['related'] = {};
  const statementId = (i: number) =>
    '0193cb00-0004-7000-8000-' + String(catalogue.indexOf(work) * 10 + i + 1).padStart(12, '0');
  const rezics = { release: release.digest, revision: 1 };
  const listings = shops.map((id, i): Statement => {
    const [labels, host]: [typeof store, string] =
      id === platformSubjectId
        ? [store, 'tidepool.example']
        : id === otherStore
          ? [copy('Keel Arcade', 'キールアーケード', '龍骨遊戲廳'), 'keel.example']
          : [copy('Rainbell Books', '雨鈴文庫', '雨鈴文庫'), 'rainbell.example'];
    related[id] = { type: 'rezics:Platform', labels };
    const item = work.type === 'schema:Book' ? 'rainfall-' + (seriesBooks.indexOf(work) + 1) : work.id;
    return {
      id: statementId(i),
      rank: 'normal',
      rezics,
      ...property('rezics:distributedOn', 'wikibase-item', id),
      qualifiers: [
        property('rezics:purchaseUrl', 'url', 'https://' + host + '/' + encodeURIComponent(locale) + '/' + item),
        property('rezics:platformItemId', 'string', item),
      ],
      references: [],
    };
  });
  const statements: SubjectRead['subject']['statements'] = { 'rezics:distributedOn': listings };
  if ('year' in work) {
    statements['schema:datePublished'] = [
      {
        id: statementId(shops.length),
        rank: 'normal',
        rezics,
        ...property('schema:datePublished', 'time', {
          time: '+' + work.year + '-00-00T00:00:00Z',
          precision: 9,
          calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
        }),
        qualifiers: [],
        references: [],
      },
    ];
  }
  return {
    subject: {
      id: work.id,
      type: work.type,
      labels: work.labels,
      descriptions: work.descriptions,
      revision: 1,
      context: PAGE_GLOBAL_CONTEXT,
      release: release.digest,
      aliases: {},
      statements,
      sourceRecords: [],
      resolution: {},
      relationCounts: {},
    },
    related,
    summary: summary(work, locale),
    account: null,
  };
}

export function exampleSubjectPage(subjectId: string, locale: string) {
  const work = catalogue.find(({ id }) => id === subjectId);
  if (!work) return;
  return subjectPage(work, locale);
}

function subjectPage(work: Work, locale: string) {
  const context = { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' } } as const;
  const document: CompositionDocument = {
    root: { props: {} },
    content: [
      {
        type: 'Slot',
        props: {
          id: 'header',
          name: 'header',
          children: [
            { type: 'SubjectHeader', props: { id: 'work' } },
            { type: 'Slot', props: { id: 'actions', name: 'actions', children: [] } },
          ],
        },
      },
      { type: 'Summary', props: { id: 'summary' } },
    ],
  };
  const key = planReads(platformRegistry, document, { subject: work.id, context }).nodes.work!;
  return {
    subject: work.id,
    context,
    profile: 'configured-zone-examples',
    template: { scope: 'type', key: work.type },
    document,
    views: ['overview'],
    reads: { [key]: { status: 200, body: subjectRead(work, locale) } },
  };
}

// Only the conjunctions authored in these two examples. Unknown fixture conditions fail closed.
function matches(work: Work, filter: PageFilter): boolean {
  if ('and' in filter) return filter.and.every((child) => matches(work, child));
  if ('type' in filter) return filter.type.in.includes(work.type);
  if (!('statement' in filter)) return false;
  const term = filter.statement;
  if (term.property === 'rezics:distributedOn' && 'in' in term && 'platforms' in work)
    return work.platforms.some((id) => term.in.includes(id));
  if (term.property !== 'schema:datePublished' || !('range' in term) || term.range.type || !('year' in work))
    return false;
  return work.year >= (term.range.gte ?? -Infinity) && work.year <= (term.range.lte ?? Infinity);
}

function searchHit(work: Work, locale: string) {
  const hit = { id: work.id, type: work.type, labels: work.labels, summary: summary(work, locale) };
  if (work.type !== 'schema:VideoGame') return hit;
  const observation = '2026-12-01T00:00:00.000Z';
  return {
    ...hit,
    catalogueContext: {
      version: 1,
      subject: work.id,
      target: { id: work.id },
      state: 'ready',
      observation,
      medium: { en: String(work.year) },
      creators: [],
      facts: [],
      statistic: {
        measure: copy('Collections', 'コレクション', '收藏數'),
        value: work.collections,
        scale: null,
        count: null,
        source: { label: copy('Public', '公開', '公開'), observation },
      },
      more: false,
    },
  };
}

function readExample(id: string, configuration: ZoneConfiguration, input: ZonePageRequest) {
  const locale = input.languages?.[0] ?? 'en';
  const zone: ZonePublic = {
    id,
    labels: configuration.labels,
    primaryLanguage: configuration.primaryLanguage ?? null,
    navigation: configuration.pages.map(({ route }) => ({ route })),
    visibility: 'public',
    revision: '1',
    appearance: configuration.pages[0]!.document.root.props.appearance as ZonePublic['appearance'],
    ...(configuration.headerMode ? { headerMode: configuration.headerMode } : {}),
    headerArtwork: {
      id: id === seriesZoneId ? '0193d000-0000-7000-8000-000000002003' : '0193d000-0000-7000-8000-000000002000',
      width: 960,
      height: 540,
      format: 'webp',
    },
  };
  const members: Work[] = id === seriesZoneId ? mounted : configuration.scope.includes('game/all') ? games : [];
  const { target } = input;
  if ('subject' in target) {
    // A list refinement never changes membership in the underlying saved scope.
    const subject = members.find(({ id }) => id === target.subject);
    if (subject && (!target.view || target.view === 'overview'))
      return { status: 200, zone, ...subjectPage(subject, locale) };
    return { status: 404, code: 'not_found' };
  }
  const page = configuration.pages.find(({ route }) => route === target.route);
  if (!page) return { status: 404, code: 'not_found' };
  const plan = planReads(platformRegistry, page.document, { subject: null });
  const reads: Record<string, unknown> = {};
  for (const [key, read] of Object.entries(plan.reads)) {
    if (read.kind !== 'search') continue;
    const { filter, limit, sort } = read.body;
    const subjects = members
      .filter((work) => matches(work, filter))
      .sort((a, b) => {
        if (sort === 'collections' && 'collections' in a && 'collections' in b) return b.collections - a.collections;
        return pickText(a.labels, locale).text.localeCompare(pickText(b.labels, locale).text, locale);
      })
      .slice(0, limit)
      .map((work) => searchHit(work, locale));
    reads[key] = { status: 200, body: { subjects, next: null } };
  }
  return {
    status: 200,
    zone,
    profile: 'configured-zone-examples',
    template: { scope: 'route', key: page.route },
    document: page.document,
    reads,
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/zones/' + platformZoneId + ':readPage',
    story: async ({ request }) => readExample(platformZoneId, platform, (await request.json()) as ZonePageRequest),
  },
  {
    method: 'POST',
    path: '/v1/zones/' + seriesZoneId + ':readPage',
    story: async ({ request }) => readExample(seriesZoneId, special, (await request.json()) as ZonePageRequest),
  },
  {
    method: 'POST',
    path: '/v1/pages:read',
    story: async ({ request }) => {
      const { target, languages } = (await request.json()) as ZonePageRequest;
      if (!target || !('subject' in target) || (target.view && target.view !== 'overview')) return;
      const page = exampleSubjectPage(target.subject, languages?.[0] ?? 'en');
      if (page) return { status: 200, ...page };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/(0193cb00-000[12]-7000-8000-\d{12})\/offers$/,
    story: ({ match }) => {
      if (catalogue.some(({ id }) => id === match?.[1]))
        return { status: 200, offers: [], next: null, projectionState: 'ready' };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/(0193cb00-000[12]-7000-8000-\d{12})$/,
    story: ({ request, match }) => {
      const work = catalogue.find(({ id }) => id === match?.[1]);
      if (!work) return;
      const locale = request.headers.get('accept-language')?.split(',')[0] ?? 'en';
      return { status: 200, ...subjectRead(work, locale) };
    },
  },
];
