import { expect, test } from 'bun:test';
import type { PlaceVersion } from '../../src/geo/gazetteer/contract.ts';
import {
  reversePlaces,
  searchPlaces,
  type PlaceLookupPorts,
  type TextPlaceMatch,
} from '../../src/geo/gazetteer/lookup.ts';

const arena = '0190a000-0000-7000-8000-000000000001';
const station = '0190a000-0000-7000-8000-000000000002';
const district = '0190a000-0000-7000-8000-000000000003';
const hiddenParent = '0190a000-0000-7000-8000-000000000004';
const hiddenPlace = '0190a000-0000-7000-8000-000000000005';
const arenaVersion = '0190a000-0000-7000-8000-000000000011';
const stationVersion = '0190a000-0000-7000-8000-000000000012';
const retiredVersion = '0190a000-0000-7000-8000-000000000013';
const arenaGeometry = '0190a000-0000-7000-8000-000000000021';
const stationGeometry = '0190a000-0000-7000-8000-000000000022';
const retiredGeometry = '0190a000-0000-7000-8000-000000000023';
const arenaAddress = {
  postalCode: '105037',
  lines: [{ language: 'zh-TW', value: '105037 臺北市松山區南京東路4段2號' }],
};
const directory = new Map<string, PlaceVersion>([
  [
    arena,
    {
      subjectId: arena,
      versionId: arenaVersion,
      kind: 'venue',
      names: [
        { kind: 'primary', language: 'en', value: 'Taipei Arena' },
        { kind: 'primary', language: 'zh-TW', value: '臺北小巨蛋' },
        { kind: 'alias', language: 'zh-TW', value: '台北小巨蛋' },
      ],
      parents: [district, hiddenParent],
      address: arenaAddress,
      geometryVersionId: arenaGeometry,
    },
  ],
  [
    station,
    {
      subjectId: station,
      versionId: stationVersion,
      kind: 'place',
      names: [{ kind: 'primary', language: 'en', value: 'Taipei Arena Station' }],
      parents: [district],
      geometryVersionId: stationGeometry,
    },
  ],
]);

function ports(overrides: Partial<PlaceLookupPorts> = {}): PlaceLookupPorts {
  return {
    findText: async () => ({ items: [], partial: false }),
    findNearby: async () => ({ items: [], partial: false }),
    readCurrent: async (id) => directory.get(id) ?? null,
    canReadSubject: async (id) => id === district,
    ...overrides,
  };
}

const arenaName: TextPlaceMatch = { subjectId: arena, versionId: arenaVersion, match: 'name', exact: true };

test('looks up an exact normalized address and uses the requested primary name and visible parent', async () => {
  const result = await searchPlaces(
    ports({
      findText: async (input) => {
        expect(input).toEqual({
          key: '105037 臺北市松山區南京東路4段2號',
          postalCode: '105037',
          parentSubjectId: district,
          limit: 8,
        });
        return { items: [{ ...arenaName, match: 'address' }], partial: false };
      },
    }),
    {
      query: '　１０５０３７  臺北市松山區南京東路４段２號 ',
      postalCode: '１０５０３７',
      parentSubjectId: district,
      language: 'zh-tw',
      limit: 2,
    },
  );

  expect(result).toEqual({
    status: 'matches',
    items: [
      {
        subjectId: arena,
        versionId: arenaVersion,
        kind: 'venue',
        name: '臺北小巨蛋',
        address: arenaAddress,
        parents: [district],
      },
    ],
    partial: false,
  });

  await searchPlaces(
    ports({
      findText: async (input) => {
        expect(input.key).toBe('');
        expect(input.postalCode).toBe('105037');
        return { items: [], partial: false };
      },
    }),
    { query: '', postalCode: '105037' },
  );
});

test('keeps distinct matches in deterministic order and collapses another hit for the same Subject', async () => {
  const result = await searchPlaces(
    ports({
      findText: async () => ({
        items: [
          { subjectId: station, versionId: stationVersion, match: 'name', exact: false },
          { subjectId: hiddenPlace, versionId: arenaVersion, match: 'address', exact: true },
          { ...arenaName, match: 'alias' },
          arenaName,
        ],
        partial: false,
      }),
    }),
    { query: 'Taipei Arena' },
  );

  expect(result.status).toBe('ambiguous');
  expect(result.items.map((item) => item.subjectId)).toEqual([arena, station]);
  expect(result.partial).toBe(false);

  const one = await searchPlaces(
    ports({
      findText: async () => ({ items: [{ ...arenaName, exact: false }], partial: false }),
    }),
    { query: 'Taipei Are' },
  );
  expect(one.status).toBe('ambiguous');
  expect(one.items).toHaveLength(1);
});

test('does not disclose a concealed parent or report an incomplete window as absent', async () => {
  const denied = await searchPlaces(
    ports({
      findText: async () => {
        throw new Error('Concealed parent must short-circuit before discovery');
      },
    }),
    { query: 'Taipei Arena', parentSubjectId: hiddenParent },
  );

  expect(denied).toEqual({ status: 'none', items: [], partial: false });

  let parentReads = 0;
  const revoked = await searchPlaces(
    ports({
      findText: async () => ({ items: [arenaName], partial: true }),
      canReadSubject: async (id) => id === district && ++parentReads < 3,
    }),
    { query: 'Taipei Arena', parentSubjectId: district },
  );
  expect(revoked).toEqual(denied);

  const partial = await searchPlaces(
    ports({
      findText: async () => ({
        items: [{ ...arenaName, subjectId: hiddenPlace }],
        partial: true,
      }),
    }),
    { query: 'Arena', limit: 1 },
  );
  expect(partial).toEqual({ status: 'ambiguous', items: [], partial: true });

  const replaced = await searchPlaces(
    ports({
      findText: async () => ({ items: [{ ...arenaName, versionId: retiredVersion }], partial: false }),
    }),
    { query: 'Old address' },
  );
  expect(replaced).toEqual(partial);
});

test('reverse lookup only returns current adopted pins, in distance and Subject order', async () => {
  const result = await reversePlaces(
    ports({
      findNearby: async (input) => {
        expect(input).toEqual({ coordinate: [121.5501221, 25.0506985], radiusMeters: 120, limit: 12 });
        return {
          items: [
            { subjectId: station, geometryVersionId: stationGeometry, distanceMeters: 50 },
            { subjectId: station, geometryVersionId: retiredGeometry, distanceMeters: 0 },
            { subjectId: arena, geometryVersionId: arenaGeometry, distanceMeters: 50 },
            { subjectId: hiddenPlace, geometryVersionId: arenaGeometry, distanceMeters: 0 },
          ],
          partial: false,
        };
      },
    }),
    { coordinate: [121.5501221, 25.0506985], radiusMeters: 120, limit: 3 },
  );

  expect(result.status).toBe('ambiguous');
  expect(
    result.items.map(({ subjectId, versionId, distanceMeters }) => ({ subjectId, versionId, distanceMeters })),
  ).toEqual([
    { subjectId: arena, versionId: arenaVersion, distanceMeters: 50 },
    { subjectId: station, versionId: stationVersion, distanceMeters: 50 },
  ]);
});

test('rejects malformed input before it reaches a storage or geometry query', async () => {
  const unavailable = ports({
    findText: async () => {
      throw new Error('Unexpected search');
    },
    findNearby: async () => {
      throw new Error('Unexpected reverse lookup');
    },
  });
  await expect(searchPlaces(unavailable, { query: ' ', limit: 100 })).rejects.toMatchObject({
    code: 'invalid_request',
  });
  await expect(searchPlaces(unavailable, { query: '站'.repeat(172) })).rejects.toMatchObject({
    code: 'invalid_request',
  });
  await expect(searchPlaces(unavailable, { query: 'Arena', limit: 101 })).rejects.toMatchObject({
    code: 'invalid_request',
  });
  await expect(reversePlaces(unavailable, { coordinate: [121, Number.NaN], radiusMeters: 10 })).rejects.toMatchObject({
    code: 'invalid_request',
  });
  await expect(reversePlaces(unavailable, { coordinate: [121, 25], radiusMeters: 100_001 })).rejects.toMatchObject({
    code: 'invalid_request',
  });
});
