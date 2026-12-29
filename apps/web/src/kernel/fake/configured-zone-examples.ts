import {
  ListSelectionError,
  isAssetList,
  walkStructuralContent,
  parsePublicPageFilter,
  pickText,
  planReads,
  platformRegistry,
  selectListPage,
  zonePageIndex,
  type ZoneConfiguration,
} from '@rezics/composition';
import { copyStarter } from '../../features/zones/manage/starters';
import { hasPublicationRange } from '../../search/release-search-date';
import { assetShelfTypes } from '@rezics/client/distribution';
import { assetZoneId, exampleAssets } from '../fixtures/asset-examples';
import type { ZonePageRequest, ZonePublic } from '../../zones/appearance';
import { lightNovelZoneConfiguration } from '../fixtures/configured-zones/light-novels';
import { catalogueIndexZoneConfiguration } from '../fixtures/configured-zones/catalogue-index';
import { seriesSpecialZoneConfiguration } from '../fixtures/configured-zones/series-special';
import { topicEncyclopediaConfiguration } from '../fixtures/configured-zones/topic-encyclopedia';
import { series } from '../fixtures/configured-zones/rainfall-station';
import { exampleAssetDiscovery } from './example-asset-discovery';
import { examplePersonalAssets } from './example-personal-assets';
import { catalogueResults, platformSearch } from './platform-search';
import { isRecord, languageList } from './languages';
import type { FakeRoute } from '../fake-modules';
import {
  catalogue,
  courierId,
  crossingId,
  encyclopediaZoneId,
  entryById,
  formSubjectId,
  ghostId,
  novelZoneId,
  schemeId,
  specialMembers,
  stores,
  type CatalogueEntry,
} from '../fixtures/zone-catalogue';
import {
  exampleVersionLinks,
  exampleSubjectPage,
  exampleSubjectRead,
  matches,
  searchHit,
} from '../fixtures/zone-catalogue-read';
import {
  platformSubjectId,
  platformZoneId,
  seriesBooks,
  seriesCharacters,
  seriesZoneId,
} from '../fixtures/zone-examples';
import release from '../recorded/definitions-release.json';

type Site = {
  configuration: ZoneConfiguration;
  artwork: number;
  mounted?: CatalogueEntry[];
};

export const examples = new Map<string, Site>([
  [assetZoneId, { configuration: { ...copyStarter('asset')!, primaryLanguage: 'en' }, artwork: 2004 }],
  [
    platformZoneId,
    {
      configuration: catalogueIndexZoneConfiguration({
        primaryLanguage: 'en',
        source: {
          type: 'schema:VideoGame',
          scope: 'game/all',
          property: 'rezics:distributedOn',
          subjectId: platformSubjectId,
        },
        zoneId: platformZoneId,
        sinceYear: 2025,
        labels: stores.find(({ id }) => id === platformSubjectId)!.labels,
      }),
      artwork: 2000,
    },
  ],
  [
    seriesZoneId,
    {
      configuration: seriesSpecialZoneConfiguration({
        zoneId: seriesZoneId,
        latestVolumeSubjectId: seriesBooks[2]!.id,
        characterSubjectIds: seriesCharacters.map(({ id }) => id),
      }),
      mounted: specialMembers,
      artwork: 2003,
    },
  ],
  [
    novelZoneId,
    {
      configuration: lightNovelZoneConfiguration({
        formSubjectId,
        topicSubjectId: crossingId,
        special: { zoneId: seriesZoneId, title: series.labels },
        encyclopediaZoneId,
      }),
      artwork: 2001,
    },
  ],
  [
    encyclopediaZoneId,
    {
      configuration: topicEncyclopediaConfiguration({
        zoneId: encyclopediaZoneId,
        courierId,
        crossingId,
        ghostId,
        schemeId,
        novelZoneId,
        storeZoneId: platformZoneId,
      }),
      artwork: 2002,
    },
  ],
]);

const saved: Record<string, { filter: unknown }> = release.release.filters;

function population({ configuration, mounted }: Site) {
  const filters = configuration.scope.map((id) => parsePublicPageFilter(saved[id]!.filter));
  return catalogue.filter((entry) => mounted?.includes(entry) || filters.some((filter) => matches(entry, filter)));
}

function exampleZone(id: string, site: Site): ZonePublic {
  const { configuration } = site;
  return {
    id,
    labels: configuration.labels,
    primaryLanguage: configuration.primaryLanguage,
    navigation: configuration.pages.map(({ route }) => ({ route })),
    visibility: 'public',
    revision: '1',
    appearance: configuration.pages[0]!.document.root.props.appearance as ZonePublic['appearance'],
    ...(configuration.headerMode ? { headerMode: configuration.headerMode } : {}),
    ...(configuration.sidebar ? { sidebar: true } : {}),
    headerArtwork: {
      id: '0193d000-0000-7000-8000-' + String(site.artwork).padStart(12, '0'),
      width: 960,
      height: 540,
      format: 'webp',
    },
  };
}

export function readExample(id: string, input: ZonePageRequest, request?: Request) {
  const cursor = request ? new URL(request.url).searchParams.get('cursor') : null;
  const site = examples.get(id);
  if (!site) return { status: 404, code: 'not_found' };
  const { configuration } = site;
  const locale = input.languages?.[0] ?? 'en';
  const zone = exampleZone(id, site);
  const members = population(site);
  const { target } = input;
  if ('subject' in target) {
    // The saved scopes and mounts decide membership independently of the currently selected list.
    if ((!target.view || target.view === 'overview') && members.some(({ id }) => id === target.subject))
      return { status: 200, zone, ...exampleSubjectPage(target.subject, locale) };
    return { status: 404, code: 'not_found' };
  }
  const page = configuration.pages[zonePageIndex(configuration.pages, target.route)];
  if (!page) return { status: 404, code: 'not_found' };
  let document;
  try {
    document = selectListPage(page.document, input.selection);
  } catch (error) {
    if (error instanceof ListSelectionError) return { status: 400, code: 'invalid_request' };
    throw error;
  }
  const plan = planReads(platformRegistry, document, { subject: null });
  const reads: Record<string, unknown> = {};
  for (const [key, read] of Object.entries(plan.reads)) {
    if (read.kind === 'bookEditorial' && read.section === 'featured') {
      const entries = read.entries.flatMap((row) => {
        const work = members.find((item) => item.id === row.workId && item.type === 'schema:Book');
        if (!work) return [];
        return [{ ...row, summary: searchHit(work, locale).summary }];
      });
      reads[key] = { status: 200, body: { entries } };
      continue;
    }
    if (read.kind === 'members' && id === assetZoneId) {
      reads[key] = examplePersonalAssets(request, locale, cursor);
      continue;
    }
    if (read.kind !== 'search') continue;
    const { filter, limit, sort } = read.body;
    const entries = members
      .filter((entry) => matches(entry, filter))
      .sort((a, b) => {
        if (sort === 'collections') return (b.collections ?? 0) - (a.collections ?? 0);
        return pickText(a.labels, locale).text.localeCompare(pickText(b.labels, locale).text, locale);
      });
    const source = [...walkStructuralContent(platformRegistry, document.content)].find(
      (node) => plan.nodes[node.props.id] === key && isAssetList(node),
    );
    if (source && isAssetList(source)) {
      reads[key] = {
        status: 200,
        body: exampleAssetDiscovery(
          entries,
          members,
          source.props.discovery,
          input.selection?.asset,
          locale,
          limit,
          cursor,
        ),
      };
      continue;
    }
    if (id === novelZoneId) {
      // Each fixture window is bound to the ordered result and predicate that produced it.
      const binding = JSON.stringify([locale, filter, sort, limit]);
      let digest = 0;
      for (const character of binding) digest = (Math.imul(digest, 31) + character.charCodeAt(0)) >>> 0;
      const position = (start: number) => 'novel-' + digest + '-' + start;
      const start = cursor
        ? entries.findIndex((_, index) => index > 0 && index % limit === 0 && position(index) === cursor)
        : 0;
      if (start === -1) return { status: 400, code: 'invalid_cursor' };
      const showYear = hasPublicationRange(filter);
      const subjects = entries.slice(start, start + limit).map((entry) => searchHit(entry, locale, showYear));
      const next = entries.length > start + limit ? position(start + limit) : null;
      reads[key] = { status: 200, body: { subjects, next } };
      continue;
    }
    // The sample has one continued window. Filtering starts a fresh, independently ordered list.
    const continued = id === assetZoneId && cursor === 'assets-page-two';
    const offset = continued ? limit : 0;
    const subjects = entries.slice(offset, offset + limit).map((entry) => searchHit(entry, locale));
    const next = id === assetZoneId && entries.length > offset + limit ? 'assets-page-two' : null;
    reads[key] = { status: 200, body: { subjects, next } };
  }
  const classifications =
    id === novelZoneId
      ? Object.keys(plan.nodes).flatMap((node) =>
          [courierId, ghostId, crossingId].map((concept) => ({
            node,
            property: 'schema:keywords',
            scheme: schemeId,
            concept,
            label: pickText(entryById.get(concept)!.labels, locale).text,
          })),
        )
      : undefined;
  return {
    status: 200,
    zone,
    profile: 'configured-zone-examples',
    template: { scope: 'route', key: page.route },
    ...(page.route === target.route ? {} : { alias: target.route }),
    document,
    reads,
    ...(classifications ? { classifications } : {}),
  };
}

const searches = platformSearch(stores, (property, id, locale) =>
  catalogue
    .filter((entry) => matches(entry, { statement: { property, in: [id] } }))
    .map((entry) => ({
      labels: entry.labels,
      descriptions: entry.descriptions,
      summary: searchHit(entry, locale).summary,
    })),
);
export const platformDiscovery = searches.discover;

export const routes: FakeRoute[] = [
  ...searches.routes,
  {
    method: 'GET',
    path: /^\/v1\/subjects\/(0193cb00-0003-7000-8000-\d{12})\/links$/,
    story: ({ match, request }) => exampleVersionLinks(match?.[1] ?? '', request),
  },
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: async ({ request }) => {
      const input = await request.json();
      if (
        !isRecord(input) ||
        input.representation !== 'discovery-v1' ||
        input.text ||
        input.scope ||
        input.cursor ||
        input.geo ||
        input.sort ||
        typeof input.limit !== 'number' ||
        input.limit < assetShelfTypes.length ||
        JSON.stringify(input.filter) !== JSON.stringify({ and: [{ type: { in: assetShelfTypes } }] })
      )
        return;
      // A small public index contains one example of each type. Other searches keep their own fixtures.
      const locale = languageList(input.languages)[0] ?? 'en';
      const results = assetShelfTypes.map((type) => {
        const entry = exampleAssets.find((asset) => asset.type === type)!;
        return { labels: entry.labels, descriptions: entry.descriptions, summary: searchHit(entry, locale).summary };
      });
      return { status: 200, ...catalogueResults(results) };
    },
  },
  {
    method: 'GET',
    path: '/v1/zones/' + assetZoneId,
    story: () => ({ status: 200, zone: exampleZone(assetZoneId, examples.get(assetZoneId)!) }),
  },
  ...Array.from(examples.keys(), (id): FakeRoute => ({
    method: 'POST',
    path: '/v1/zones/' + id + ':readPage',
    story: async ({ request }) => readExample(id, (await request.json()) as ZonePageRequest, request),
  })),
  {
    method: 'POST',
    path: '/v1/pages:read',
    story: async ({ request }) => {
      const { target, languages } = (await request.json()) as ZonePageRequest;
      if (!target || !('subject' in target) || (target.view && target.view !== 'overview')) return;
      const page = exampleSubjectPage(target.subject, languages?.[0] ?? 'en');
      if (!page) return;
      if (page.template.key === 'rezics:Platform' || entryById.get(target.subject)?.values) {
        return {
          status: 200,
          ...page,
          catalogue: {
            state: 'released',
            type: page.template.key,
            digest: release.digest,
            definitions: release.release,
          },
        };
      }
      return { status: 200, ...page };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/(0193cb00-000[123]-7000-8000-\d{12})\/offers$/,
    story: ({ match }) => {
      if (entryById.has(match?.[1] ?? '')) return { status: 200, offers: [], next: null, projectionState: 'ready' };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/(0193cb00-000[123]-7000-8000-\d{12})$/,
    story: ({ request, match }) => {
      const entry = entryById.get(match?.[1] ?? '');
      if (!entry) return;
      const locale = request.headers.get('accept-language')?.split(',')[0] ?? 'en';
      return { status: 200, ...exampleSubjectRead(entry, locale) };
    },
  },
];
