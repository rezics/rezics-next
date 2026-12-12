import { expect, test } from 'bun:test';
import { planReads, platformRegistry, validateZoneConfiguration } from '@rezics/composition';
import { platformIndexZoneConfiguration } from '../src/zones/examples/platform-index';
import { seriesSpecialZoneConfiguration } from '../src/zones/examples/series-special';
import {
  otherStore,
  platformSubjectId,
  platformZoneId,
  seriesBooks,
  seriesCharacters,
  seriesZoneId,
} from '../src/kernel/fixtures/zone-examples';

test('every game list intersects its type with the chosen platform, including both ranked views', () => {
  for (const platform of [platformSubjectId, otherStore]) {
    const config = platformIndexZoneConfiguration({ platformSubjectId: platform, zoneId: platformZoneId });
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
