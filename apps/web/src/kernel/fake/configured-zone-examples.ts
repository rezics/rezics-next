import {
  BookSelectionError,
  parsePublicPageFilter,
  pickText,
  planReads,
  platformRegistry,
  selectBookPage,
  type ZoneConfiguration,
} from '@rezics/composition';
import type { ZonePageRequest, ZonePublic } from '../../zones/appearance';
import { lightNovelZoneConfiguration } from '../../zones/examples/light-novels';
import { catalogueIndexZoneConfiguration } from '../../zones/examples/catalogue-index';
import { seriesSpecialZoneConfiguration } from '../../zones/examples/series-special';
import { topicEncyclopediaConfiguration } from '../../zones/examples/topic-encyclopedia';
import { series } from '../../zones/examples/rainfall-station';
import type { DiscoveryPage } from '../../search/discovery';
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
import { exampleSubjectPage, exampleSubjectRead, matches, searchHit } from '../fixtures/zone-catalogue-read';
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
  [
    platformZoneId,
    {
      configuration: catalogueIndexZoneConfiguration({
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

export function readExample(id: string, input: ZonePageRequest) {
  const site = examples.get(id);
  if (!site) return { status: 404, code: 'not_found' };
  const { configuration } = site;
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
      id: '0193d000-0000-7000-8000-' + String(site.artwork).padStart(12, '0'),
      width: 960,
      height: 540,
      format: 'webp',
    },
  };
  const members = population(site);
  const { target } = input;
  if ('subject' in target) {
    // The saved scopes and mounts decide membership independently of the currently selected list.
    if ((!target.view || target.view === 'overview') && members.some(({ id }) => id === target.subject))
      return { status: 200, zone, ...exampleSubjectPage(target.subject, locale) };
    return { status: 404, code: 'not_found' };
  }
  const page = configuration.pages.find(({ route }) => route === target.route);
  if (!page) return { status: 404, code: 'not_found' };
  let document;
  try {
    document = selectBookPage(page.document, input.selection);
  } catch (error) {
    if (error instanceof BookSelectionError) return { status: 400, code: 'invalid_request' };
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
    if (read.kind !== 'search') continue;
    const { filter, limit, sort } = read.body;
    const subjects = members
      .filter((entry) => matches(entry, filter))
      .sort((a, b) => {
        if (sort === 'collections') return (b.collections ?? 0) - (a.collections ?? 0);
        return pickText(a.labels, locale).text.localeCompare(pickText(b.labels, locale).text, locale);
      })
      .slice(0, limit)
      .map((entry) => searchHit(entry, locale));
    reads[key] = { status: 200, body: { subjects, next: null } };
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
    document,
    reads,
    ...(classifications ? { classifications } : {}),
  };
}

// The two links on the Platform page submit a single public facet. Keep every other Search request independent.
export function platformDiscovery(input: unknown): DiscoveryPage | undefined {
  if (
    !isRecord(input) ||
    input.representation !== 'discovery-v1' ||
    input.text ||
    input.cursor ||
    input.scope ||
    input.geo ||
    input.sort ||
    (isRecord(input.kindPage) && (input.kindPage.cursor || input.kindPage.metadataOnly)) ||
    !isRecord(input.filter) ||
    !Array.isArray(input.filter.and) ||
    input.filter.and.length !== 1
  )
    return;
  const [leaf] = input.filter.and;
  if (!isRecord(leaf) || !isRecord(leaf.statement)) return;
  const term = leaf.statement;
  const property = term.property;
  if (
    (property !== 'rezics:distributedOn' && property !== 'rezics:clientOf') ||
    !Array.isArray(term.in) ||
    term.in.length !== 1 ||
    Object.keys(term).length !== 2
  )
    return;
  const [id] = term.in;
  if (!stores.some((store) => store.id === id)) return;
  const locale = languageList(input.languages)[0] ?? 'en';
  const selected = catalogue.filter((entry) => matches(entry, { statement: { property, in: [id] } }));
  if (typeof input.limit === 'number' && selected.length > input.limit) return;
  const types: Record<string, { labels: Record<string, string> }> = release.release.types;
  return {
    hits: selected.map((entry) => ({
      key: { owner: 'semantic', kind: entry.type, route: Number.parseInt(entry.id.slice(24, 28), 16), id: entry.id },
      matchEvidence: { state: 'unavailable' },
      summary: { kind: 'subject', value: searchHit(entry, locale).summary },
      labels: entry.labels,
      descriptions: entry.descriptions,
    })),
    kinds: {
      values: [...new Set(selected.map((entry) => entry.type))].map((id) => ({
        id,
        labels: types[id]!.labels,
        icon: 'catalogue',
      })),
      next: null,
    },
    applicability: { type: 'all', statement: 'all' },
    next: null,
    as_of: '2026-12-01T00:00:00.000Z',
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: async ({ request }) => {
      const results = platformDiscovery(await request.json());
      if (results) return { status: 200, ...results };
    },
  },
  ...Array.from(examples.keys(), (id): FakeRoute => ({
    method: 'POST',
    path: '/v1/zones/' + id + ':readPage',
    story: async ({ request }) => readExample(id, (await request.json()) as ZonePageRequest),
  })),
  {
    method: 'POST',
    path: '/v1/pages:read',
    story: async ({ request }) => {
      const { target, languages } = (await request.json()) as ZonePageRequest;
      if (!target || !('subject' in target) || (target.view && target.view !== 'overview')) return;
      const page = exampleSubjectPage(target.subject, languages?.[0] ?? 'en');
      if (!page) return;
      if (page.template.key === 'rezics:Platform') {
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
