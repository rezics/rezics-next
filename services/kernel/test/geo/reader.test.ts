import { expect, test } from 'bun:test';
import type { GeoFeature, GeoQuery } from '@rezics/geo-contract';
import { createGeoReader, type GeoReaderDependencies } from '../../src/geo/reader.ts';
import { ProblemError } from '../../src/http/problem-error.ts';
import type { AccountActor } from '../../src/request/access.ts';

const actor: AccountActor = {
  kind: 'account',
  accountId: '00000000-0000-8000-8000-000000000010',
  clientId: 'web',
  scopes: ['geo:read', 'subject:read'],
  requestedBy: null,
  authnEpoch: 1,
};

const marker = { generation: '10', asOf: '2026-02-17T06:00:00.000Z' };
const tokyo = feature('00000000-0000-8000-8000-000000000001', 139.6917, 35.6895);
const hidden = feature('00000000-0000-8000-8000-000000000002', 139.8, 35.7);
const venue = feature('00000000-0000-8000-8000-000000000003', 139.7497, 35.6933);
const displays = new Map([
  [tokyo.location.subjectId, { label: 'Tokyo', type: 'schema:AdministrativeArea' }],
  [venue.location.subjectId, { label: 'Nippon Budokan', type: 'schema:MusicVenue' }],
]);
const visible = (row: GeoFeature) => ({
  ...row,
  location: { ...row.location, subject: displays.get(row.location.subjectId)! },
});
const viewport: GeoQuery = { window: { kind: 'viewport', bbox: [139, 35, 140, 36] }, limit: 1 };

function feature(subjectId: string, longitude: number, latitude: number): GeoFeature {
  return {
    kind: 'feature',
    location: {
      subjectId,
      versionId: subjectId,
      space: 'earth',
      geometry: { type: 'Point', coordinates: [longitude, latitude] },
      accuracyMeters: null,
    },
  };
}

function fixture(options: { items?: GeoFeature[]; allowed?: typeof displays } = {}) {
  let grant = true;
  let verifyDisclosure = async () => {};
  const items = options.items ?? [tokyo, hidden, venue];
  const deps: GeoReaderDependencies = {
    cursorKeys: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(1)]]) },
    clock: () => new Date(marker.asOf),
    admit: async () => {
      if (!grant) throw new ProblemError('platform_closed');
    },
    disclose: async (_actor, locations) => ({
      admitted: new Map(
        locations.flatMap(({ subjectId }) => {
          const subject = (options.allowed ?? displays).get(subjectId);
          return subject ? [[subjectId, subject] as const] : [];
        }),
      ),
      verify: () => verifyDisclosure(),
    }),
    projection: {
      readMany: async ({ subjectIds }) => ({
        locations: items.map(({ location }) => location).filter(({ subjectId }) => subjectIds.includes(subjectId)),
      }),
      candidates: async ({ cursor, limit = 100 }) => {
        const start = cursor ? items.findIndex(({ location }) => location.subjectId === cursor) + 1 : 0;
        const page = items.slice(start, start + limit).map((row) => ({ ...row, cursor: row.location.subjectId }));
        return { items: page, next: start + limit < items.length ? page.at(-1)!.cursor : null, marker };
      },
      clusters: async (_input, subjectIds) => ({
        items: [{ kind: 'cluster', cellId: '6/60/25', center: [139, 35], count: subjectIds.length }],
        next: null,
      }),
      verify: async () => {},
    },
  };
  return {
    reader: createGeoReader(deps),
    revokeDuringVerification() {
      verifyDisclosure = async () => {
        grant = false;
      };
    },
  };
}

test('private candidates do not create results or a continuation', async () => {
  const { reader } = fixture({ items: [tokyo, hidden] });
  expect(await reader.query(actor, viewport, Infinity)).toEqual({ items: [visible(tokyo)], next: null });
});

test('a continuation starts at the next visible Subject and binds the client', async () => {
  const { reader } = fixture();
  const first = await reader.query(actor, viewport, Infinity);
  expect(first.items).toEqual([visible(tokyo)]);
  expect(first.next).toBeString();
  const resume = { ...viewport, cursor: first.next! };
  expect(await reader.query(actor, resume, Infinity)).toEqual({ items: [visible(venue)], next: null });
  await expect(reader.query({ ...actor, clientId: 'other' }, resume, Infinity)).rejects.toMatchObject({
    code: 'invalid_cursor',
  });
});

test('radius results resume beyond the eighth sparse window, including an empty window', async () => {
  const items = Array.from({ length: 1601 }, (_, i) =>
    feature('00000000-0000-8000-8000-' + String(i).padStart(12, '0'), 139, 35),
  );
  const allowed = new Map<string, { label: string; type: string }>();
  for (const item of [...items.slice(0, 30), items[800]!, items[1600]!])
    allowed.set(item.location.subjectId, { label: 'Gallery', type: 'schema:Place' });
  const { reader } = fixture({ items, allowed });
  const query: GeoQuery = { window: { kind: 'radius', center: [139, 35], radiusMeters: 5000 }, limit: 30 };
  const first = await reader.query(actor, query, Infinity);
  expect(first.items).toHaveLength(30);
  expect(first.next).toBeString();
  const second = await reader.query(actor, { ...query, cursor: first.next! }, Infinity);
  expect(second.items).toMatchObject([{ location: { subjectId: items[800]!.location.subjectId } }]);
  allowed.delete(items[800]!.location.subjectId);
  const empty = await reader.query(actor, { ...query, cursor: first.next! }, Infinity);
  expect(empty.items).toEqual([]);
  expect(empty.next).toBeString();
  const final = await reader.query(actor, { ...query, cursor: empty.next! }, Infinity);
  expect(final.items).toMatchObject([{ location: { subjectId: items[1600]!.location.subjectId } }]);
  expect(final.next).toBeNull();
});

test('clusters and batches disclose only the currently allowed version', async () => {
  const { reader } = fixture();
  const result = await reader.query(actor, { ...viewport, mode: 'clusters', zoom: 6 }, Infinity);
  expect(result.items).toEqual([{ kind: 'cluster', cellId: '6/60/25', center: [139, 35], count: 2 }]);
  const subjectIds = [
    venue.location.subjectId,
    hidden.location.subjectId,
    tokyo.location.subjectId,
    venue.location.subjectId,
  ];
  expect(await reader.batchGet(actor, { subjectIds }, Infinity)).toEqual({
    locations: [visible(venue).location, visible(tokyo).location],
  });
});

test('the final gate suppresses geometry when a grant is revoked during disclosure', async () => {
  const { reader, revokeDuringVerification } = fixture();
  revokeDuringVerification();
  await expect(reader.query(actor, viewport, Infinity)).rejects.toMatchObject({ code: 'platform_closed' });
});
