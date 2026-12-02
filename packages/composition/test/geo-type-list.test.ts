import { expect, test } from 'bun:test';
import { planReads, platformRegistry, typeListGeoMatch, validateComposition } from '../src/index.ts';

function document(sort: string, geo?: unknown) {
  return {
    root: { props: {} },
    content: [
      {
        type: 'TypeList',
        props: {
          id: 'venues',
          title: 'Music venues',
          types: ['schema:MusicVenue'],
          limit: 12,
          sort,
          ...(geo === undefined ? {} : { geo }),
        },
      },
    ],
  };
}

test('TypeList plans the shared geographic operand separately from the catalogue filter', () => {
  const subjectId = 'AAAAAAAA-1111-8111-A111-111111111111';
  const configured = document('name', { window: { kind: 'administrativeArea', subjectId } });
  expect(validateComposition(platformRegistry, configured)).toEqual([]);
  expect(Object.values(planReads(platformRegistry, configured, { subject: null }).reads)).toEqual([
    {
      kind: 'search',
      body: {
        filter: { type: { in: ['schema:MusicVenue'] } },
        geo: { window: { kind: 'administrativeArea', subjectId: subjectId.toLowerCase() } },
        sort: 'name',
        limit: 12,
      },
    },
  ]);
});

test('TypeList refuses an invalid Geo window and distance without a radius', () => {
  for (const configured of [
    document('distance'),
    document('distance', { window: { kind: 'viewport', bbox: [139.2, 35.5, 139.9, 35.85] } }),
    document('name', { window: { kind: 'radius', center: [139.7, 35.7], radiusMeters: 100_001 } }),
    document('name', {
      window: {
        kind: 'intersects',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [139, 35],
              [140, 35],
              [140, 36],
              [139, 36],
            ],
          ],
        },
      },
    }),
  ]) {
    expect(validateComposition(platformRegistry, configured)).toEqual([
      { pointer: '/content/0/props/geo', code: 'invalid' },
    ]);
  }
});

test('Geo TypeList match carries only the admitted version and distance', () => {
  const versionId = '3fb24c44-d4db-4fc1-9c2d-46b147f073ae';
  expect(typeListGeoMatch({ versionId, distanceMeters: 231.5 })).toEqual({ versionId, distanceMeters: 231.5 });
  expect(typeListGeoMatch({ versionId })).toEqual({ versionId });
  expect(typeListGeoMatch({ versionId, distanceMeters: -1 })).toBeUndefined();
  expect(typeListGeoMatch({ versionId, source: 'private' })).toBeUndefined();
});
