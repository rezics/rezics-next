import { SQL } from 'bun';
import { expect, mock, test } from 'bun:test';
import { randomUUID } from 'node:crypto';

import {
  createGeoHttpHandler,
  createHttpGeoPort,
  createPostgresGeoPort,
  GeoInputError,
  GeoProjectionChangedError,
  GeoQueryUnavailableError,
  initializeGeoDatabase,
  type GeoLocation,
  type GeoPort,
  type GeoQuery,
  type GeoSelection,
} from '../src/index';

const token = 'private-rpc-test';
const origin = 'http://127.0.0.1';
const root = '/internal/geo/v1/';
const viewport = { window: { kind: 'viewport', bbox: [139, 35, 140, 36] } } satisfies GeoQuery;
const page = { items: [], next: null };
const marker = { generation: '0', asOf: '2026-12-02T00:00:00Z' };
const observation = { ...marker, validityBoundary: '2026-12-01T23:00:00.123456Z' };
const databaseUrl = process.env.GEO_TEST_DATABASE_URL;

function point(): GeoLocation {
  return {
    subjectId: randomUUID(),
    versionId: randomUUID(),
    space: 'earth',
    geometry: { type: 'Point', coordinates: [139.7, 35.7] },
    accuracyMeters: 10,
  };
}

function selection(location: GeoLocation): GeoSelection {
  return {
    ...location,
    source: { provider: 'geo-http-test', recordId: location.subjectId, revision: 'upstream-v1' },
    observedAt: '2020-01-01T00:00:00Z',
    revision: '1',
  };
}

const stub: GeoPort = {
  query: async () => page,
  candidates: async () => ({ ...page, marker }),
  evaluate: async () => ({ matches: false }),
  observeProjection: async () => observation,
  verifyProjection: async () => {},
  changes: async () => page,
  readMany: async () => ({ locations: [] }),
  select: async () => ({ status: 'applied' }),
  invalidate: async () => ({ status: 'applied' }),
};

test('authenticates requests and forwards the version-bound query scope over loopback', async () => {
  const location = point();
  const scope = {
    subjectIds: [location.subjectId],
    versions: [{ subjectId: location.subjectId, versionId: location.versionId }],
  };
  const query = mock<GeoPort['query']>(async () => page);
  const evaluate = mock<GeoPort['evaluate']>(async () => ({ matches: false }));
  const handler = createGeoHttpHandler({ port: { ...stub, query, evaluate }, token });
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: handler });
  try {
    const denied = await fetch(new URL(root + 'query', server.url), {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer wrong-token' },
      body: JSON.stringify({ input: viewport, scope }),
    });
    expect(denied.status).toBe(401);
    expect(denied.headers.get('cache-control')).toBe('no-store');
    expect(await denied.json()).toEqual({ error: 'unauthorized' });
    expect(query).not.toHaveBeenCalled();

    const client = createHttpGeoPort({ baseUrl: server.url, token });
    expect(await client.query(viewport, scope)).toEqual(page);
    expect(await client.observeProjection()).toEqual(observation);
    expect(await client.candidates(viewport, marker)).toEqual({ ...page, marker });
    expect(query).toHaveBeenCalledWith(viewport, scope);
    const evaluation = { window: viewport.window, location: { geometry: location.geometry } };
    expect(await client.evaluate(evaluation)).toEqual({ matches: false });
    expect(evaluate).toHaveBeenCalledWith(evaluation);
  } finally {
    await server.stop(true);
  }
});

test('preserves domain error classes and conceals failure details on the wire', async () => {
  const handler = createGeoHttpHandler({
    token,
    port: {
      ...stub,
      select: async () => {
        throw new GeoInputError('internal input detail');
      },
      verifyProjection: async () => {
        throw new GeoProjectionChangedError('internal marker detail');
      },
      query: async (_input, scope) => {
        if (scope.subjectIds.length > 0) throw new GeoQueryUnavailableError('internal budget detail');
        throw new Error('internal database detail');
      },
    },
  });
  const client = createHttpGeoPort({ baseUrl: origin, token, fetch: handler });
  const badInput = client.select(selection(point()));
  await expect(badInput).rejects.toBeInstanceOf(GeoInputError);
  await expect(badInput).rejects.toThrow('Invalid Geo input');
  await expect(client.verifyProjection(marker)).rejects.toBeInstanceOf(GeoProjectionChangedError);
  await expect(client.query(viewport, { subjectIds: [] })).rejects.toThrow('Geo service request failed');
  await expect(client.query(viewport, { subjectIds: [randomUUID()] })).rejects.toBeInstanceOf(GeoQueryUnavailableError);
  const response = await handler(
    new Request(origin + root + 'verifyProjection', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ input: marker }),
    }),
  );
  expect(response.status).toBe(409);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toEqual({ error: 'projection_changed' });
});

test('rejects a response received after the request deadline', async () => {
  const client = createHttpGeoPort({
    baseUrl: origin,
    token,
    timeoutMs: 30,
    fetch: async (request) => {
      await new Promise<void>((resolve) => request.signal.addEventListener('abort', () => resolve(), { once: true }));
      return Response.json(page);
    },
  });

  await expect(client.query(viewport, { subjectIds: [] })).rejects.toThrow('Geo service request failed');
});

test('cancels a stalled response body at the request deadline', async () => {
  const cancel = mock(() => {});
  const client = createHttpGeoPort({
    baseUrl: origin,
    token,
    timeoutMs: 30,
    fetch: () => new Response(new ReadableStream({ cancel })),
  });

  await expect(client.query(viewport, { subjectIds: [] })).rejects.toThrow('Geo service request failed');
  expect(cancel).toHaveBeenCalledTimes(1);
});

test.skipIf(!databaseUrl)('writes, reads and invalidates PostGIS geometry through the private transport', async () => {
  const db = new SQL({ url: databaseUrl!, max: 2 });
  try {
    await initializeGeoDatabase(db);
    const port = createPostgresGeoPort(db);
    const fetch = createGeoHttpHandler({ port, token });
    const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch });
    try {
      const client = createHttpGeoPort({ baseUrl: server.url, token });
      const location = point();
      const scope = { subjectIds: [location.subjectId] };
      expect(await client.select(selection(location))).toEqual({ status: 'applied' });
      expect(await client.readMany(scope)).toEqual({ locations: [location] });
      expect(await client.query(viewport, scope)).toEqual({ items: [{ kind: 'feature', location }], next: null });
      expect(await client.evaluate({ window: viewport.window, location: { geometry: location.geometry } })).toEqual({
        matches: true,
      });
      expect(await client.invalidate({ subjectId: location.subjectId, revision: '2' })).toEqual({ status: 'applied' });
      expect(await client.readMany(scope)).toEqual({ locations: [] });
    } finally {
      await server.stop(true);
    }
  } finally {
    await db.close();
  }
});
