import { expect, test } from 'bun:test';
import { planReads, platformRegistry, validateZoneStarter } from '@rezics/composition';
import city from '../presentation/city/zone.json';
import venues from '../presentation/music/zone.json';
import { bundledRelease } from '../src/bundled.ts';

test('Tokyo-area Zone configurations use released city and music venue scopes and native Geo criteria', () => {
  const filters = new Set(Object.keys(bundledRelease.filters ?? {}));
  for (const { starter, id, subjectType, sort, window } of [
    {
      starter: city,
      id: 'geo/cities',
      subjectType: 'schema:City',
      sort: 'name' as const,
      window: { kind: 'viewport' as const, bbox: [139.2, 35.5, 139.9, 35.85] as [number, number, number, number] },
    },
    {
      starter: venues,
      id: 'geo/music-venues',
      subjectType: 'schema:MusicVenue',
      sort: 'distance' as const,
      window: { kind: 'radius' as const, center: [139.691667, 35.689444] as [number, number], radiusMeters: 12000 },
    },
  ]) {
    expect(validateZoneStarter(platformRegistry, starter, { filters })).toEqual([]);
    expect(starter.scope).toEqual([id]);
    expect(bundledRelease.filters?.[id]?.filter).toEqual({ type: { in: [subjectType] } });
    expect(bundledRelease.types[subjectType]).toBeDefined();
    const plan = planReads(platformRegistry, starter.pages[0]!.document, { subject: null });
    expect(Object.values(plan.reads)).toEqual([
      { kind: 'search', body: { filter: { type: { in: [subjectType] } }, geo: { window }, sort, limit: 12 } },
    ]);
  }
});
