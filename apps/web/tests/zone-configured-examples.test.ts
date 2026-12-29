import { expect, test } from 'bun:test';
import { planReads, platformRegistry, validateDocumentFilters, validateZoneConfiguration } from '@rezics/composition';
import { bundledRelease } from '@rezics/definitions/bundled';
import { assetZoneId } from '../src/kernel/fixtures/asset-examples';
import { assetSubject } from '../src/kernel/fixtures/asset-detail';
import { nativeTypeListPage } from '../src/features/pages/type-list-page-admission';
import { examples, platformDiscovery, readExample } from '../src/kernel/fake/configured-zone-examples';
import {
  courierId,
  dreamLine,
  encyclopediaZoneId,
  fieldGuide,
  ghostId,
  novelZoneId,
  pilot,
  schemeId,
  summer,
  tidepoolClient,
} from '../src/kernel/fixtures/zone-catalogue';
import { exampleSubjectPage } from '../src/kernel/fixtures/zone-catalogue-read';
import { receiveZonePage } from '../src/zones/receive';
import { zoneLists } from '../src/zones/feed-lists';
import { zoneListSelection } from '../src/feeds/topic-selection';
import type { ZonePageRequest } from '../src/zones/appearance';
import { catalogueIndexZoneConfiguration } from '../src/kernel/fixtures/configured-zones/catalogue-index';
import { seriesSpecialZoneConfiguration } from '../src/kernel/fixtures/configured-zones/series-special';
import {
  dualStoreGame,
  otherStore,
  otherStoreGame,
  seriesComic,
  platformSubjectId,
  platformZoneId,
  seriesBooks,
  seriesCharacters,
  seriesZoneId,
} from '../src/kernel/fixtures/zone-examples';

test('every game list intersects its type with the chosen platform, including both ranked views', () => {
  for (const platform of [platformSubjectId, otherStore]) {
    const config = catalogueIndexZoneConfiguration({
      primaryLanguage: 'en',
      source: { type: 'schema:VideoGame', scope: 'game/all', property: 'rezics:distributedOn', subjectId: platform },
      labels: { en: 'A game shop' },
      zoneId: platformZoneId,
      sinceYear: 2025,
    });
    expect(validateZoneConfiguration(platformRegistry, config, { filters: new Set(['game/all']) })).toEqual([]);
    expect(config.scope).toEqual(['game/all']);
    for (const { route, document } of config.pages) {
      const { reads } = planReads(platformRegistry, document, { subject: null });
      const filters = [
        { type: { in: ['schema:VideoGame'] } },
        { statement: { property: 'rezics:distributedOn', in: [platform] } },
        ...(route.startsWith('recent')
          ? [{ statement: { property: 'schema:datePublished', range: { gte: 2025 } } }]
          : []),
      ];
      expect(Object.values(reads)).toEqual([
        {
          kind: 'search',
          body: {
            filter: { and: filters },
            sort: route.endsWith('popular') ? 'collections' : 'name',
            limit: route ? 12 : 6,
          },
        },
      ]);
    }
  }
});

test('the series can be saved before and after binding its public links, without a broad books scope', () => {
  for (const config of [
    seriesSpecialZoneConfiguration(),
    seriesSpecialZoneConfiguration({
      zoneId: seriesZoneId,
      latestVolumeSubjectId: seriesBooks[2]!.id,
      characterSubjectIds: seriesCharacters.map(({ id }) => id),
    }),
  ]) {
    expect(validateZoneConfiguration(platformRegistry, config, { filters: new Set() })).toEqual([]);
    expect(config.scope).toEqual([]);
    const queries = Object.fromEntries(
      config.pages.map(({ route, document }) => {
        const { reads } = planReads(platformRegistry, document, { subject: null });
        return [route, Object.values(reads)];
      }),
    );
    expect(queries.sample).toEqual(queries['']);
    expect(queries.volumes).toEqual([
      { kind: 'search', body: { filter: { type: { in: ['schema:Book'] } }, sort: 'name', limit: 12 } },
    ]);
    expect(queries.manga).toEqual([
      { kind: 'search', body: { filter: { type: { in: ['schema:ComicSeries'] } }, sort: 'name', limit: 6 } },
    ]);
  }
});

test('configured sites reference released scopes and admit every list, including inactive tabs', () => {
  const filters = new Set(Object.keys(bundledRelease.filters!));
  for (const { configuration } of examples.values()) {
    expect(validateZoneConfiguration(platformRegistry, configuration, { filters })).toEqual([]);
    for (const { document } of configuration.pages)
      expect(validateDocumentFilters(platformRegistry, document, bundledRelease)).toEqual([]);
  }
});

function rows(zone: string, route = '', selection?: ZonePageRequest['selection']) {
  const response = readExample(zone, { target: { route }, ...(selection ? { selection } : {}) });
  const page = receiveZonePage(response)!;
  return Object.values(page.reads).flatMap(({ body }) =>
    (body as { subjects: { id: string }[] }).subjects.map((entry) => entry.id),
  );
}

test('the configured catalogue returns the exact selected export and keeps version scope in Subject navigation', () => {
  const asset = {
    node: 'assets',
    category: 'props',
    channel: assetSubject(411),
    formats: ['GLB'],
    licenses: ['CC BY 4.0'],
  };
  const page = receiveZonePage(readExample(assetZoneId, { target: { route: '' }, selection: { asset } }))!;
  const plan = planReads(platformRegistry, page.document, { subject: null });
  const key = plan.nodes.assets!;
  const result = nativeTypeListPage(plan.reads[key], page.reads[key]!.body, page.document.content[0]!.props)!;
  expect(result.assetFacets?.total).toBe(1);
  expect(result.subjects).toMatchObject([
    {
      id: assetSubject(1),
      asset: {
        version: { id: assetSubject(101) },
        file: { id: assetSubject(601) },
        format: 'GLB',
        compatibleWith: { id: asset.channel },
        authors: [{ id: assetSubject(401) }],
      },
    },
  ]);
  const subject = result.subjects[0]!.asset!.version!.id;
  expect(receiveZonePage(readExample(assetZoneId, { target: { subject } }))?.subject).toBe(subject);
  expect(rows(assetZoneId, '', { asset: { ...asset, formats: ['FBX'] } })).toEqual([]);
  expect(rows(assetZoneId, '', { asset: { ...asset, formats: ['FBX'], channel: assetSubject(416) } })).toEqual([
    assetSubject(1),
  ]);
});

test('a saved Game feed reopens only its selected native list while a character switch keeps sibling lists', () => {
  const route = 'titles';
  const selection = { tabs: { order: 'popular' } };
  const ranked = receiveZonePage(readExample(platformZoneId, { target: { route }, selection }))!;
  const sources = zoneLists(ranked);
  expect([...sources.keys()]).toEqual(['popular']);
  const saved = sources.get('popular')!.zone;
  expect(saved).toEqual({ id: platformZoneId, route, group: 'order', node: 'popular' });
  const titles = rows(saved.id, saved.route, zoneListSelection(saved));
  expect(titles[0]).toBe(dualStoreGame.id);
  expect(titles).not.toContain(otherStoreGame.id);
  expect(ranked.classifications).toBeUndefined();
  const characters = rows(encyclopediaZoneId, '', { tabs: { roles: 'guides' } });
  expect(characters).toEqual(expect.arrayContaining([seriesCharacters[1]!.id, courierId, dreamLine.id]));
  expect(characters).not.toContain(pilot.id);
  expect(characters).not.toContain(seriesCharacters[0]!.id);
});

function novelWindows(selection: NonNullable<ZonePageRequest['selection']>) {
  const windows: string[][] = [];
  let cursor = '';
  do {
    const result = readExample(
      novelZoneId,
      { target: { route: '' }, selection },
      new Request('https://example.org/?cursor=' + cursor),
    );
    const page = receiveZonePage(result)!;
    const { subjects, next } = Object.values(page.reads)[0]!.body as {
      subjects: { id: string }[];
      next: string | null;
    };
    windows.push(subjects.map(({ id }) => id));
    cursor = next ?? '';
  } while (cursor && windows.length <= 3);
  expect(cursor).toBe('');
  return windows;
}

test('two separate lengths reach a later match without admitting the gap, a missing count or another literary form', () => {
  expect(novelWindows({ tabs: { shelves: 'all' }, characterBands: { all: ['500k-1m', '100k-200k'] } })).toEqual([
    [seriesBooks[1]!.id, seriesBooks[2]!.id],
    [dreamLine.id],
  ]);
});

test('book form, release windows and refinements remain independent of shop, volume membership and title words', () => {
  const all = novelWindows({ tabs: { shelves: 'all' } }).flat();
  expect(all.sort()).toEqual([...seriesBooks.map(({ id }) => id), dreamLine.id, summer.id].sort());
  expect(all).not.toContain(fieldGuide.id);
  expect(rows(novelZoneId).sort()).toEqual([dreamLine.id, seriesBooks[2]!.id, summer.id].sort());
  expect(rows(novelZoneId, '', { tabs: { shelves: 'popular' } })[0]).toBe(dreamLine.id);
  expect(
    rows(novelZoneId, '', {
      filters: [{ property: 'schema:keywords', node: 'latest', scheme: schemeId, concept: courierId }],
    }),
  ).toEqual([seriesBooks[2]!.id]);
  expect(readExample(novelZoneId, { target: { route: '' }, selection: { tabs: { shelves: 'missing' } } }).status).toBe(
    400,
  );
  const launch = receiveZonePage(readExample(seriesZoneId, { target: { route: 'sample' } }))!;
  expect(Object.values(launch.reads)[0]?.body).toMatchObject({
    entries: [{ workId: seriesBooks[2]!.id, summary: { id: seriesBooks[2]!.id } }],
  });
  expect(rows(seriesZoneId, 'volumes').sort()).toEqual(seriesBooks.map(({ id }) => id).sort());
  expect(rows(seriesZoneId, 'manga')).toEqual([seriesComic.id]);
  expect(readExample(seriesZoneId, { target: { subject: dreamLine.id } }).status).toBe(404);
});

test('the encyclopedia spans games, manga, books and characters without cloning the linked Subjects', () => {
  expect(rows(encyclopediaZoneId, 'characters').sort()).toEqual(
    [...seriesCharacters.map(({ id }) => id), pilot.id].sort(),
  );
  expect(rows(encyclopediaZoneId, 'glossary')).toEqual(expect.arrayContaining([courierId, ghostId]));
  const works = rows(encyclopediaZoneId, 'works');
  expect(works).toEqual(expect.arrayContaining([dualStoreGame.id, seriesComic.id, dreamLine.id, seriesBooks[2]!.id]));
  expect(works).not.toContain(summer.id);
  expect(rows(platformZoneId)).not.toContain(otherStoreGame.id);
  expect(rows(platformZoneId).filter((id) => id === dualStoreGame.id)).toHaveLength(1);
  const subject = seriesBooks[2]!.id;
  for (const zone of [encyclopediaZoneId, novelZoneId, seriesZoneId]) {
    const page = receiveZonePage(readExample(zone, { target: { subject }, languages: ['ja'] }))!;
    expect(page.subject).toBe(subject);
    expect(page.reads).toEqual(exampleSubjectPage(subject, 'ja')!.reads);
  }
  expect(readExample(novelZoneId, { target: { subject: pilot.id } }).status).toBe(404);
});

test('a publisher can use the same catalogue and route readers into several series Zones', () => {
  const publisher = '0193cb00-0003-7000-8000-000000000120';
  const otherSeries = '0193cb00-0000-7000-8000-000000000110';
  const config = catalogueIndexZoneConfiguration({
    primaryLanguage: 'en',
    source: { scope: 'book/editions', type: 'bf:Instance', property: 'schema:publisher', subjectId: publisher },
    labels: { en: 'Paper Boat Press' },
    sinceYear: 2025,
    zoneId: '0193cb00-0000-7000-8000-000000000111',
    features: [
      { label: { en: 'Rainfall Station' }, zoneId: seriesZoneId },
      { label: { en: 'Dream Line' }, zoneId: otherSeries },
    ],
  });
  expect(validateZoneConfiguration(platformRegistry, config, { filters: new Set(['book/editions']) })).toEqual([]);
  for (const { document } of config.pages) {
    expect(validateDocumentFilters(platformRegistry, document, bundledRelease)).toEqual([]);
    const [read] = Object.values(planReads(platformRegistry, document, { subject: null }).reads);
    expect(read).toMatchObject({
      kind: 'search',
      body: {
        filter: {
          and: expect.arrayContaining([
            { type: { in: ['bf:Instance'] } },
            { statement: { property: 'schema:publisher', in: [publisher] } },
          ]),
        },
      },
    });
  }
  expect(config.pages[0]!.document.content.at(-1)?.props.links).toMatchObject([
    { href: '/zones/' + seriesZoneId },
    { href: '/zones/' + otherSeries },
  ]);
});

test('a software store omits year conditions when the type has no released date facet', () => {
  const config = catalogueIndexZoneConfiguration({
    primaryLanguage: 'en',
    source: {
      scope: 'catalogue/software',
      type: 'schema:SoftwareApplication',
      property: 'rezics:distributedOn',
      subjectId: platformSubjectId,
    },
    labels: { en: 'Sample software' },
  });
  expect(config.pages.map(({ route }) => route)).toEqual(['', 'titles', 'popular']);
  expect(validateZoneConfiguration(platformRegistry, config, { filters: new Set(['catalogue/software']) })).toEqual([]);
  for (const { document } of config.pages)
    expect(validateDocumentFilters(platformRegistry, document, bundledRelease)).toEqual([]);
});

test('the platform page searches the same listings as the store and keeps its client separate', () => {
  const query = (property: string, id = platformSubjectId) => ({
    representation: 'discovery-v1',
    languages: ['ja'],
    limit: 10,
    filter: { and: [{ statement: { property, in: [id] } }] },
  });
  const listings = query('rezics:distributedOn');
  const ids = platformDiscovery(listings)?.hits.map(({ key }) => key.id);
  expect(ids).toHaveLength(6);
  expect(ids).toContain(dualStoreGame.id);
  expect(ids).not.toContain(otherStoreGame.id);
  expect(ids).not.toContain(tidepoolClient.id);
  const clients = platformDiscovery(query('rezics:clientOf'))?.hits;
  expect(clients?.map(({ key }) => key.id)).toEqual([tidepoolClient.id]);
  expect(clients?.[0]?.summary).toMatchObject({
    kind: 'subject',
    value: { label: { value: tidepoolClient.labels.ja } },
  });
  expect(platformDiscovery(query('rezics:distributedOn', pilot.id))).toBeUndefined();
  expect(platformDiscovery({ ...listings, text: 'unrelated' })).toBeUndefined();
  expect(
    platformDiscovery({ ...listings, filter: { and: [...listings.filter.and, { type: { in: ['schema:Book'] } }] } }),
  ).toBeUndefined();
});
