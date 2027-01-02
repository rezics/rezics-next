import { SQL } from 'bun';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import {
  createPostgresGeoPort,
  GeoInputError,
  GeoProjectionChangedError,
  initializeGeoDatabase,
  type GeoArea,
  type GeoFeature,
  type GeoGeometry,
  type GeoPolygon,
  type GeoPort,
  type GeoPosition,
  type GeoQuery,
  type GeoQueryResult,
  type GeoSelection,
} from '../src/index';

const databaseUrl = process.env.GEO_TEST_DATABASE_URL;

function point(longitude: number, latitude: number): GeoGeometry {
  return { type: 'Point', coordinates: [longitude, latitude] };
}

function rectangle(west: number, south: number, east: number, north: number): GeoPolygon {
  return {
    type: 'Polygon',
    coordinates: [
      [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south],
      ],
    ],
  };
}

function selection(geometry: GeoGeometry, overrides: Partial<GeoSelection> = {}): GeoSelection {
  const subjectId = overrides.subjectId ?? randomUUID();
  return {
    subjectId,
    versionId: randomUUID(),
    space: 'earth',
    geometry,
    accuracyMeters: 12,
    source: { provider: 'geo-test', recordId: subjectId, revision: 'source-v1' },
    observedAt: '2020-01-01T00:00:00Z',
    revision: '1',
    ...overrides,
  };
}

function features(result: GeoQueryResult): GeoFeature[] {
  return result.items.map((item) => {
    if (item.kind !== 'feature') throw new Error('Expected a Geo feature.');
    return item;
  });
}

function subjectIds(result: GeoQueryResult): string[] {
  return features(result).map((item) => item.location.subjectId);
}

describe.skipIf(!databaseUrl)('Geo PostGIS integration (GEO_TEST_DATABASE_URL)', () => {
  let db: SQL;
  let geo: GeoPort;

  beforeAll(async () => {
    db = new SQL({ url: databaseUrl!, max: 4 });
    await initializeGeoDatabase(db);
    geo = createPostgresGeoPort(db);
  });

  afterAll(async () => {
    await db?.close();
  });

  async function adopt(...rows: readonly GeoSelection[]) {
    const writes = await Promise.all(rows.map((row) => geo.select(row)));
    expect(writes).toEqual(rows.map(() => ({ status: 'applied' })));
    return { subjectIds: rows.map((row) => row.subjectId) };
  }

  test('queries inclusive viewport edges and both spellings of the antimeridian', async () => {
    const east = selection(point(179, -18));
    const west = selection(point(-179, -18));
    const eastSeam = selection(point(180, -18));
    const westSeam = selection(point(-180, -18));
    const southwest = selection(point(177, -20));
    const northeast = selection(point(-178, -16));
    const greenwich = selection(point(0, -18));
    const northOfViewport = selection(point(179, -15.99));
    const scope = await adopt(east, west, eastSeam, westSeam, southwest, northeast, greenwich, northOfViewport);

    const viewport = await geo.query({ window: { kind: 'viewport', bbox: [177, -20, -178, -16] } }, scope);
    expect(subjectIds(viewport).sort()).toEqual(scope.subjectIds.slice(0, 6).sort());
    const complement = await geo.query({ window: { kind: 'viewport', bbox: [-178, -20, 177, -16] } }, scope);
    expect(subjectIds(complement).sort()).toEqual([greenwich, southwest, northeast].map((row) => row.subjectId).sort());
    const touchesEastSeam = await geo.query({ window: { kind: 'viewport', bbox: [179, -20, 180, -16] } }, scope);
    expect(subjectIds(touchesEastSeam).sort()).toEqual([east, eastSeam, westSeam].map((row) => row.subjectId).sort());
    const touchesWestSeam = await geo.query({ window: { kind: 'viewport', bbox: [-180, -20, -179, -16] } }, scope);
    expect(subjectIds(touchesWestSeam).sort()).toEqual([west, eastSeam, westSeam].map((row) => row.subjectId).sort());
  });

  test('ranks by spheroidal distance and measures through the seam and poles', async () => {
    const east = selection(point(0.0997, 0));
    const north = selection(point(0, 0.1));
    const acrossSeam = selection(point(-179.9, 0));
    const pole = selection(point(123, 90));
    const northCap = selection(point(-179, 89));
    const belowNorthCap = selection(point(179, 84.99));
    const southPole = selection(point(-109, -90));
    const scope = await adopt(east, north, acrossSeam, pole, northCap, belowNorthCap, southPole);

    const radiusWindow = { kind: 'radius', center: [0, 0], radiusMeters: 20_000 } satisfies GeoQuery['window'];
    const nearest = await geo.query({ window: radiusWindow, limit: 1 }, scope);
    expect(subjectIds(nearest)).toEqual([north.subjectId]);
    expect(nearest.next).not.toBeNull();
    const next = await geo.query({ window: radiusWindow, limit: 1, cursor: nearest.next! }, scope);
    expect(subjectIds(next)).toEqual([east.subjectId]);
    const smallerRadius = await geo.query({ window: { ...radiusWindow, radiusMeters: 11_075 } }, scope);
    expect(subjectIds(smallerRadius)).toEqual([north.subjectId]);

    const seam = await geo.query({ window: { kind: 'radius', center: [179.9, 0], radiusMeters: 23_000 } }, scope);
    expect(subjectIds(seam)).toEqual([acrossSeam.subjectId]);
    expect(features(seam)[0]!.distanceMeters).toBeCloseTo(22_263.9, 0);
    const polarDistance = await geo.query({ window: { kind: 'radius', center: [0, 90], radiusMeters: 1 } }, scope);
    expect(subjectIds(polarDistance)).toEqual([pole.subjectId]);
    expect(features(polarDistance)[0]!.distanceMeters).toBeCloseTo(0, 6);

    const northViewport = await geo.query({ window: { kind: 'viewport', bbox: [-180, 85, 180, 90] } }, scope);
    expect(subjectIds(northViewport).sort()).toEqual([pole.subjectId, northCap.subjectId].sort());
    const southViewport = await geo.query({ window: { kind: 'viewport', bbox: [-180, -90, 180, -85] } }, scope);
    expect(subjectIds(southViewport)).toEqual([southPole.subjectId]);
  });

  test('uses the same exact shape radius for stored and immutable source geometry', async () => {
    const area = selection(rectangle(10, 10, 14, 14));
    const { subjectIds: scope } = await adopt(area);
    const window = { kind: 'radius', center: [10.1, 10.1], radiusMeters: 1 } satisfies GeoQuery['window'];
    const page = await geo.query({ window }, { subjectIds: scope });
    expect(subjectIds(page)).toEqual(scope);
    expect(features(page)[0]!.distanceMeters).toBe(0);
    expect(await geo.evaluate({ window, location: area })).toEqual({ matches: true });
    expect(await geo.evaluate({ window: { ...window, center: [9, 9] }, location: area })).toEqual({ matches: false });
    const versions = [{ subjectId: area.subjectId, versionId: randomUUID() }];
    expect(subjectIds(await geo.query({ window }, { subjectIds: scope, versions }))).toEqual([]);
  });

  test('covers polygon and hole boundaries and intersects RFC-cut areas at the seam', async () => {
    const hole: GeoPosition[] = [
      [3, 3],
      [3, 7],
      [7, 7],
      [7, 3],
      [3, 3],
    ];
    const area = selection({ type: 'Polygon', coordinates: [...rectangle(0, 0, 10, 10).coordinates, hole] });
    const east = selection(rectangle(175, -12, 180, -5));
    const cut = selection({
      type: 'MultiPolygon',
      coordinates: [rectangle(175, -12, 180, -5).coordinates, rectangle(-180, -12, -175, -5).coordinates],
    });
    const scope = await adopt(area, east, cut);

    async function covers(position: GeoPosition) {
      return subjectIds(await geo.query({ window: { kind: 'contains', point: position } }, scope)).sort();
    }

    async function intersects(geometry: GeoArea) {
      return subjectIds(await geo.query({ window: { kind: 'intersects', geometry } }, scope)).sort();
    }

    expect(await covers([0, 5])).toEqual([area.subjectId]);
    expect(await covers([3, 5])).toEqual([area.subjectId]);
    expect(await covers([5, 5])).toEqual([]);
    expect(await intersects(rectangle(10, 2, 11, 6))).toEqual([area.subjectId]);
    expect(await intersects(rectangle(4, 4, 6, 6))).toEqual([]);
    expect(await covers([-180, -8])).toEqual([east.subjectId, cut.subjectId].sort());
    expect(await intersects(rectangle(-180, -9, -179, -7))).toEqual([east.subjectId, cut.subjectId].sort());
    expect(await intersects(rectangle(-178, -9, -177, -7))).toEqual([cut.subjectId]);
  });

  test('reads selected line geometry and intersects its cut parts across the antimeridian', async () => {
    const line = selection({
      type: 'MultiLineString',
      coordinates: [
        [
          [178, -8],
          [180, -8],
        ],
        [
          [-180, -8],
          [-178, -8],
        ],
      ],
    });
    const scope = await adopt(line);
    expect((await geo.readMany(scope)).locations).toMatchObject([{ geometry: line.geometry }]);
    const intersects = await geo.query(
      { window: { kind: 'intersects', geometry: rectangle(-180, -9, -179, -7) } },
      scope,
    );
    expect(subjectIds(intersects)).toEqual([line.subjectId]);
    const gap = await geo.query({ window: { kind: 'intersects', geometry: rectangle(-1, -9, 1, -7) } }, scope);
    expect(subjectIds(gap)).toEqual([]);
  });

  test('rejects malformed and topologically invalid geometry without fencing a corrected retry', async () => {
    const bowTie: GeoPolygon = {
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [4, 4],
          [0, 4],
          [4, 0],
          [0, 0],
        ],
      ],
    };
    const unclosed: GeoPolygon = {
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4],
        ],
      ],
    };
    const uncut = rectangle(179, 0, -179, 4);
    const ring = Array.from({ length: 4_096 }, (_, step): GeoPosition => {
      const angle = (step * 2 * Math.PI) / 4_096;
      return [Math.cos(angle), Math.sin(angle)];
    });
    const tooManyPositions: GeoPolygon = { type: 'Polygon', coordinates: [[...ring, ring[0]!]] };
    const candidate = selection(bowTie);
    await expect(geo.select(candidate)).rejects.toThrow(GeoInputError);
    for (const geometry of [unclosed, uncut, tooManyPositions, point(Number.NaN, 0), point(0, 91)]) {
      await expect(geo.select({ ...candidate, geometry })).rejects.toThrow(GeoInputError);
    }
    await expect(
      geo.query({ window: { kind: 'intersects', geometry: bowTie } }, { subjectIds: [candidate.subjectId] }),
    ).rejects.toThrow(GeoInputError);
    await expect(
      geo.query({ window: { kind: 'viewport', bbox: [1, 1, 1, 2] } }, { subjectIds: [candidate.subjectId] }),
    ).rejects.toThrow(GeoInputError);
    expect(await geo.readMany({ subjectIds: [candidate.subjectId] })).toEqual({ locations: [] });
    await adopt({ ...candidate, geometry: rectangle(0, 0, 4, 4) });
  });

  test('fences concurrent, duplicate, stale, conflicting and out-of-order projection writes', async () => {
    const prior = selection(point(63, 63), { revision: '9223372036854775805' });
    const latest = { ...prior, versionId: randomUUID(), geometry: point(64, 63), revision: '9223372036854775806' };
    const outcomes = await Promise.all([geo.select(latest), geo.select(latest)]);
    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual(['applied', 'unchanged']);
    expect(await geo.select(prior)).toEqual({ status: 'stale' });
    expect(await geo.select({ ...latest, versionId: randomUUID() })).toEqual({ status: 'conflict' });
    expect(await geo.select({ ...latest, geometry: point(65, 63), revision: '9223372036854775807' })).toEqual({
      status: 'conflict',
    });
    expect(await geo.readMany({ subjectIds: [latest.subjectId] })).toMatchObject({
      locations: [{ subjectId: latest.subjectId, versionId: latest.versionId, geometry: latest.geometry }],
    });

    const max = { subjectId: latest.subjectId, revision: '9223372036854775807' };
    expect(await geo.invalidate(max)).toEqual({ status: 'applied' });
    expect(await geo.invalidate(max)).toEqual({ status: 'unchanged' });
    expect(await geo.select(latest)).toEqual({ status: 'stale' });
    expect(await geo.readMany({ subjectIds: [latest.subjectId] })).toEqual({ locations: [] });
    await expect(geo.invalidate({ ...max, revision: '9223372036854775808' })).rejects.toThrow(GeoInputError);

    const unseen = selection(point(12, 34), { revision: '9007199254740993' });
    expect(await geo.invalidate({ subjectId: unseen.subjectId, revision: '9007199254740994' })).toEqual({
      status: 'applied',
    });
    expect(await geo.select(unseen)).toEqual({ status: 'stale' });
    expect(await geo.readMany({ subjectIds: [unseen.subjectId] })).toEqual({ locations: [] });
    const readopted = { ...unseen, revision: '9007199254740995' };
    await adopt(readopted);
    expect(await geo.readMany({ subjectIds: [unseen.subjectId] })).toMatchObject({
      locations: [{ versionId: readopted.versionId }],
    });
  });

  test('keeps batch reads ordered and scoped to currently effective selections', async () => {
    const first = selection(point(-92, -40));
    const second = selection(point(-91, -40), {
      validFrom: '2020-01-01T00:00:00Z',
      validUntil: '2099-01-01T00:00:00Z',
    });
    const future = selection(point(-90, -40), { validFrom: '2099-01-01T00:00:00Z' });
    const expired = selection(point(-89, -40), { validUntil: '2020-01-01T00:00:00Z' });
    await adopt(first, second, future, expired);
    const request = {
      subjectIds: [
        second.subjectId,
        future.subjectId,
        randomUUID(),
        expired.subjectId,
        first.subjectId,
        second.subjectId,
      ],
    };
    const batch = await geo.readMany(request);
    expect(batch.locations.map((location) => location.subjectId)).toEqual([second.subjectId, first.subjectId]);
    expect(batch.locations[0]).toEqual({
      subjectId: second.subjectId,
      versionId: second.versionId,
      space: 'earth',
      geometry: second.geometry,
      accuracyMeters: 12,
    });
    const query: GeoQuery = { window: { kind: 'viewport', bbox: [-93, -42, -88, -38] } };
    expect(
      subjectIds(await geo.query(query, { subjectIds: [second.subjectId, future.subjectId, expired.subjectId] })),
    ).toEqual([second.subjectId]);
    expect(await geo.invalidate({ subjectId: second.subjectId, revision: '2' })).toEqual({ status: 'applied' });
    expect((await geo.readMany(request)).locations.map((location) => location.subjectId)).toEqual([first.subjectId]);
  });

  test('change pages keep numeric order past a decimal boundary beyond safe JS integers', async () => {
    const subject = randomUUID();
    await db`
      INSERT INTO geo.projection_change (generation, subject_id, kind)
      SELECT n, ${subject}::uuid, 'invalidated'
      FROM generate_series(9999999999999999::bigint, 10000000000000001::bigint) n
    `;
    try {
      const first = await geo.changes({ after: '9999999999999998', limit: 1 });
      expect(first.items.map((item) => item.generation)).toEqual(['9999999999999999']);
      expect(first.next).toBe('9999999999999999');
      const last = await geo.changes({ after: first.next!, limit: 2 });
      expect(last.items.map((item) => item.generation)).toEqual(['10000000000000000', '10000000000000001']);
      expect(last.next).toBeNull();
    } finally {
      await db`DELETE FROM geo.projection_change
        WHERE generation BETWEEN 9999999999999999 AND 10000000000000001 AND subject_id = ${subject}::uuid`;
    }
  });

  test('fences candidate continuations and publishes only applied projection changes', async () => {
    const query: GeoQuery = { window: { kind: 'viewport', bbox: [99.999, -49.999, 100.001, -49.997] }, limit: 1 };
    await adopt(selection(point(100.0001, -49.998)));
    const before = await geo.candidates(query);
    const row = selection(point(100, -49.998));
    await adopt(row);
    const initial = await geo.candidates(query);
    expect(initial.next).not.toBeNull();
    const continued = { ...query, cursor: initial.next! };
    expect((await geo.candidates(continued, initial.marker)).marker).toEqual(initial.marker);
    expect(await geo.select(row)).toEqual({ status: 'unchanged' });
    expect((await geo.candidates(continued, initial.marker)).marker).toEqual(initial.marker);
    await geo.verifyProjection(initial.marker);

    const updated = { ...row, versionId: randomUUID(), revision: '2' };
    await adopt(updated);
    const afterReplacement = await geo.candidates(query);
    expect(await geo.select({ ...row, geometry: point(100.0002, -49.998), revision: '3' })).toEqual({
      status: 'conflict',
    });
    await geo.verifyProjection(afterReplacement.marker);
    expect(await geo.invalidate({ subjectId: row.subjectId, revision: '3' })).toEqual({ status: 'applied' });
    await expect(geo.candidates(continued, initial.marker)).rejects.toThrow(GeoProjectionChangedError);
    await expect(geo.verifyProjection(initial.marker)).rejects.toThrow(GeoProjectionChangedError);
    const latest = await geo.candidates(query);
    expect(latest.marker.generation).not.toBe(initial.marker.generation);
    const changes = await geo.changes({ after: before.marker.generation });
    expect(changes.items.filter((change) => change.subjectId === row.subjectId)).toEqual([
      {
        generation: initial.marker.generation,
        kind: 'selected',
        subjectId: row.subjectId,
        previousVersionId: null,
        versionId: row.versionId,
      },
      {
        generation: afterReplacement.marker.generation,
        kind: 'selected',
        subjectId: row.subjectId,
        previousVersionId: row.versionId,
        versionId: updated.versionId,
      },
      {
        generation: latest.marker.generation,
        kind: 'invalidated',
        subjectId: row.subjectId,
        previousVersionId: updated.versionId,
        versionId: null,
      },
    ]);
  });

  test('resumes old observations until a selected validity boundary passes', async () => {
    const query = { window: { kind: 'viewport', bbox: [40, -44, 41, -43] } } satisfies GeoQuery;
    const observed = await geo.observeProjection();
    const now = Date.parse(observed.asOf);
    const previous = { generation: observed.generation, asOf: new Date(now - 5 * 60_000).toISOString() };
    await geo.verifyProjection(previous);
    expect((await geo.candidates(query, previous)).marker).toEqual(previous);
    const expired = { ...previous, asOf: new Date(now - 16 * 60_000).toISOString() };
    await expect(geo.verifyProjection(expired)).rejects.toThrow(GeoProjectionChangedError);

    const validFrom = new Date(now - 4 * 60_000).toISOString();
    const validUntil = new Date(now - 3 * 60_000).toISOString();
    const starts = selection(point(40.25, -43.5), { validFrom });
    const ends = selection(point(40.75, -43.5), { validUntil });
    try {
      await adopt(starts);
      const afterStart = await geo.observeProjection();
      expect(afterStart.validityBoundary).toBe((Date.parse(validFrom) / 1000).toFixed(6));
      const beforeStart = { generation: afterStart.generation, asOf: previous.asOf };
      const atStart = { ...beforeStart, asOf: validFrom };
      await expect(geo.candidates(query, beforeStart)).rejects.toThrow(GeoProjectionChangedError);
      await geo.verifyProjection(atStart);

      await adopt(ends);
      const afterEnd = await geo.observeProjection();
      expect(afterEnd.validityBoundary).toBe((Date.parse(validUntil) / 1000).toFixed(6));
      expect((await geo.observeProjection()).validityBoundary).toBe(afterEnd.validityBoundary);
      const beforeEnd = { generation: afterEnd.generation, asOf: validFrom };
      const atEnd = { ...beforeEnd, asOf: validUntil };
      await expect(geo.verifyProjection(beforeEnd)).rejects.toThrow(GeoProjectionChangedError);
      const resumed = await geo.candidates(query, atEnd);
      expect(subjectIds(resumed)).toEqual([starts.subjectId]);
      expect(resumed.marker).toEqual(atEnd);
    } finally {
      await geo.invalidate({ subjectId: starts.subjectId, revision: '2' });
      await geo.invalidate({ subjectId: ends.subjectId, revision: '2' });
    }
  });

  test('retains exact authorised cell counts and stable cursors as point density grows', async () => {
    const west = selection(point(-12, -6));
    const east = selection(point(12, 6));
    const boundary = selection(point(0, 0));
    const query: GeoQuery = { window: { kind: 'viewport', bbox: [-20, -12, 20, 12] }, mode: 'clusters', zoom: 4 };
    await adopt(west, east, boundary);
    const base = await geo.query(query, { subjectIds: [west.subjectId, east.subjectId] });
    expect(base.items).toMatchObject([
      { kind: 'cluster', cellId: '4/7/7', count: 1 },
      { kind: 'cluster', cellId: '4/8/8', count: 1 },
    ]);
    expect((await geo.query(query, { subjectIds: [boundary.subjectId] })).items).toMatchObject([
      { kind: 'cluster', cellId: '4/8/8', count: 1 },
    ]);

    const westGrowth = Array.from({ length: 36 }, () => selection(point(-12, -6)));
    const eastGrowth = Array.from({ length: 12 }, () => selection(point(12, 6)));
    const unscopedGrowth = Array.from({ length: 24 }, () => selection(point(-12, -6)));
    const elsewhere = selection(point(90, 60));
    const scope = await adopt(...westGrowth, ...eastGrowth, elsewhere);
    await adopt(...unscopedGrowth);
    scope.subjectIds.push(west.subjectId, east.subjectId);
    const full = await geo.query(query, scope);
    expect(full.items).toMatchObject([
      { kind: 'cluster', cellId: '4/7/7', count: 37 },
      { kind: 'cluster', cellId: '4/8/8', count: 13 },
    ]);

    const page = await geo.query({ ...query, limit: 1 }, scope);
    expect(page.next).not.toBeNull();
    const rest = await geo.query({ ...query, limit: 2, cursor: page.next! }, scope);
    expect([...page.items, ...rest.items]).toEqual(full.items);
    expect(rest.next).toBeNull();
    await expect(geo.query({ ...query, zoom: 5, cursor: page.next! }, scope)).rejects.toThrow(GeoInputError);
    expect(await geo.invalidate({ subjectId: west.subjectId, revision: '2' })).toEqual({ status: 'applied' });
    expect((await geo.query(query, scope)).items).toMatchObject([
      { kind: 'cluster', cellId: '4/7/7', count: 36 },
      { kind: 'cluster', cellId: '4/8/8', count: 13 },
    ]);
  }, 15_000);

  test('assigns polar antimeridian points to one canonical cell', async () => {
    const scope = await adopt(selection(point(180, 90)), selection(point(-180, 90)));
    const result = await geo.query(
      {
        window: { kind: 'viewport', bbox: [179, 89, -179, 90] },
        mode: 'clusters',
        zoom: 4,
      },
      scope,
    );
    expect(result.items).toMatchObject([{ kind: 'cluster', cellId: '4/0/15', count: 2 }]);
  });
});
