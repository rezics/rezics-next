import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { HttpResponse } from '../../../../specs/semantic-driver.ts';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import { createKernel } from '../../src/http/kernel.ts';
import type { SearchGeoSource } from '../../src/search/geo-contract.ts';
import { acceptGeoSavedQuery } from '../library/geo-saved-query-acceptance.ts';
import { createSemanticDriver } from '../semantic/outcome-driver.ts';
import { acceptGeoConfiguredZones } from '../zones/geo-configured-acceptance.ts';
import { releasedDiscoveryRuntime } from './support/released-discovery-runtime.ts';

const searchPath = '/v1/subjects:search';
const key = () => ({ 'idempotency-key': JSON.stringify(randomUUID()) });
const geo = {
  window: { kind: 'radius', center: [-0.101, 51.514], radiusMeters: 2_000 },
};
type Account = { accountId: string; bearer: string };

function expectStatus(response: HttpResponse, status: number) {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
}

async function nativeFixture() {
  const native = releasedDiscoveryRuntime();
  // Real Auth, Search and Semantic own this fixture. An explicit Geo snapshot provides deterministic
  // ordering and generation movement; the spatial service separately qualifies geometry and its cost.
  let geoRows: readonly string[] = [];
  let distinctDistances = false;
  let generation = 1;
  let observations = 0;
  const prefixPositions: (string | null)[] = [];
  const source: SearchGeoSource = {
    async observe({ window }) {
      const ids = geoRows;
      const orderedDistances = distinctDistances;
      const observed = generation;
      observations++;
      return {
        basis: String(observed),
        async prefix(after, limit) {
          prefixPositions.push(after);
          const start = after === null ? 0 : Number(after) + 1;
          const candidates = ids.slice(start, start + limit).map((subjectId, index) => ({
            subjectId,
            after: String(start + index),
          }));
          return { candidates, exhausted: start + candidates.length >= ids.length };
        },
        async match(input) {
          return new Map(
            input
              .map((id) => ({ id, index: ids.indexOf(id) }))
              .filter(({ index }) => index >= 0)
              .map(({ id, index }) => {
                const distanceMeters = orderedDistances ? index + 1 : index < 2 ? 4 : 8;
                return [id, { versionId: id, ...(window.kind === 'radius' ? { distanceMeters } : {}) }] as const;
              }),
          );
        },
        async current() {
          return observed === generation;
        },
      };
    },
  };
  const driver = await createSemanticDriver(
    (config) =>
      createKernel({
        ...config,
        search: native.service(config, source),
        onAccessReady(access, viewerActions) {
          config.onAccessReady?.(access, viewerActions);
          native.onAccessReady(access);
        },
      }),
    {
      isolatedAuth: true,
      linkProjection: 'external',
      strictCleanup: true,
      beforeClose: () => native.close(),
    },
  );
  try {
    const { fixtures } = driver;
    await fixtures.openFeatures(['search', 'search_advanced']);
    await native.start(fixtures.runtime, (path, body) =>
      fixtures.send(null, body === undefined ? 'GET' : 'POST', path, body),
    );
    return {
      driver,
      fixtures,
      native: native.control,
      post: (account: Account | null, path: string, body: unknown) => fixtures.send(account, 'POST', path, body, key()),
      observations: () => observations,
      select(ids: readonly string[], options?: { distinctDistances: boolean }) {
        geoRows = [...ids];
        distinctDistances = options?.distinctDistances ?? false;
        generation++;
      },
      takePrefixPositions: () => prefixPositions.splice(0),
    };
  } catch (error) {
    try {
      await driver.close();
    } catch (cleanup) {
      throw new AggregateError([error, cleanup], 'Native Geo Search fixture startup and cleanup failed');
    }
    throw error;
  }
}

function resultIds(response: HttpResponse): string[] {
  expectStatus(response, 200);
  expect(response.body).not.toHaveProperty('total');
  expect(response.body).not.toHaveProperty('count');
  return (response.body.subjects as { id: string }[]).map(({ id }) => id);
}

async function populated(read: () => Promise<HttpResponse>, expected: readonly string[]) {
  const deadline = performance.now() + 30_000;
  let last: HttpResponse;
  do {
    last = await read();
    if (last.status === 200 && resultIds(last).join(',') === expected.join(',')) return;
    if (
      last.status !== 200 &&
      !(last.status === 503 && ['index_not_ready', 'semantic_not_ready'].includes(String(last.body.code)))
    )
      throw new Error(`Unexpected native Search convergence reply: ${last.status} ${JSON.stringify(last.body)}`);
    await Bun.sleep(100);
  } while (performance.now() < deadline);
  throw new Error(`Native Search did not publish the expected order: ${last.status} ${JSON.stringify(last.body)}`);
}

test('mounted Geo Subject Search keeps native rank and disclosure and rechecks the exact account grant', async () => {
  const f = await nativeFixture();
  try {
    const reader = await f.fixtures.person('geo-reader', { scopes: ['subject:read', 'geo:read'] });
    const other = await f.fixtures.person('geo-other', { scopes: ['subject:read', 'geo:read'] });
    const grant = {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: reader.accountId },
      actions: ['gate:geo_read', 'geo:read'],
      valid: '(,)',
    };
    const distance = { geo, sort: 'distance', limit: 1 };
    const search = (account: Account | null, body: unknown = distance) => f.post(account, searchPath, body);
    async function denied(account: Account | null, body?: unknown) {
      const observations = f.observations();
      const response = await search(account, body);
      expectStatus(response, 403);
      expect(response.body.code).toBe('platform_closed');
      expect(response.headers.get('cache-control')).toContain('no-store');
      expect(response.body).not.toHaveProperty('subjects');
      expect(response.body).not.toHaveProperty('hits');
      expect(response.body).not.toHaveProperty('next');
      expect(f.observations()).toBe(observations);
    }

    await denied(null);
    await denied(reader);
    await f.fixtures.grantAccount(other, ['gate:any', 'geo:read']);
    await f.fixtures.grantAccount(reader, grant.actions);
    const missingScope = await f.fixtures.scopeVariant(reader, ['subject:read']);
    await denied(other);
    await denied(missingScope);
    const mixed = await f.post(reader, searchPath, { representation: 'discovery-v1', geo, sort: 'distance' });
    expectStatus(mixed, 422);
    expect(mixed.body.code).toBe('unsupported_query');
    expect(mixed.body).not.toHaveProperty('hits');

    const marker = `geosearch${randomUUID().replaceAll('-', '').replace(/[0-9]/g, 'x')}`;
    async function place(name: string) {
      const created = await f.driver.request(
        'editor',
        'POST',
        '/v1/subjects',
        {
          type: 'schema:Place',
          labels: { en: `${marker} ${name}` },
        },
        key(),
      );
      expectStatus(created, 201);
      return (created.body.subject as { id: string }).id;
    }
    const alpha = await place('Alpha');
    const beta = await place('Beta');
    const gamma = await place('Gamma');
    const zeta = await place('Zeta');
    const name = { text: marker, sort: 'name', limit: 10 };
    await populated(() => search(reader, name), [alpha, beta, gamma, zeta]);
    await populated(() => search(reader), []);
    const empty = await search(reader);
    expect(empty.body.next).toBeNull();
    expect(empty.headers.get('cache-control')).toContain('no-store');
    const geoOrder = [beta, zeta].sort().concat(alpha);
    f.select(geoOrder);

    // The Search order is authoritative when selected, irrespective of the spatial prefix order.
    expect(resultIds(await search(reader, { ...name, geo }))).toEqual([alpha, beta, zeta]);
    const first = await search(reader, { ...distance, text: marker });
    expect(resultIds(first)).toEqual(geoOrder.slice(0, 1));
    expect(first.headers.get('cache-control')).toContain('no-store');
    expect(first.body.next).toBeString();
    const continuation = { ...distance, text: marker, cursor: first.body.next };
    const second = await search(reader, continuation);
    expect(resultIds(second)).toEqual(geoOrder.slice(1, 2));
    expect(resultIds(await search(reader, continuation))).toEqual(geoOrder.slice(1, 2));
    const third = await search(reader, { ...continuation, cursor: second.body.next });
    expect(resultIds(third)).toEqual(geoOrder.slice(2));
    expect(third.body.next).toBeNull();

    const governor = f.fixtures.governor;
    await f.fixtures.renewCredential(governor, 60_000);
    await f.fixtures.grantAccount(other, ['gate:geo_read']);
    const foreign = await search(other, continuation);
    expectStatus(foreign, 400);
    expect(foreign.body.code).toBe('invalid_request');
    expect(foreign.body).not.toHaveProperty('subjects');
    expect(foreign.body).not.toHaveProperty('next');

    const resized = await search(reader, { ...continuation, geo: { window: { ...geo.window, radiusMeters: 3_000 } } });
    expectStatus(resized, 400);
    expect(resized.body.code).toBe('invalid_request');
    const invalidRadius = await search(reader, {
      ...distance,
      geo: { window: { ...geo.window, radiusMeters: 100_001 } },
    });
    expectStatus(invalidRadius, 400);
    expect(invalidRadius.body.code).toBe('invalid_request');

    await f.driver.grant('editor', ['moderation:hide'], PLATFORM_RESOURCE.id);
    await f.native.indexing('paused');
    try {
      const hidden = await f.driver.request(
        'editor',
        'POST',
        `/v1/subjects/${geoOrder[0]}:hide`,
        {
          reason: 'Withdraw a previously indexed Geo Search candidate',
        },
        key(),
      );
      expectStatus(hidden, 200);
      const withdrawn = await search(reader, { ...distance, text: marker, limit: 10 });
      if (withdrawn.status === 200) {
        expect(resultIds(withdrawn)).toEqual(geoOrder.slice(1));
      } else {
        expectStatus(withdrawn, 503);
        expect(withdrawn.body.code).toBe('index_not_ready');
        expect(withdrawn.body).not.toHaveProperty('subjects');
      }
    } finally {
      await f.native.indexing('running');
    }
    await populated(() => search(reader, { ...distance, text: marker, limit: 10 }), geoOrder.slice(1));
    const beforeMove = await search(reader, { ...distance, text: marker });
    expect(resultIds(beforeMove)).toEqual(geoOrder.slice(1, 2));
    expect(beforeMove.body.next).toBeString();
    const movedContinuation = { ...continuation, cursor: beforeMove.body.next };
    f.select(geoOrder.slice(2));
    const moved = await search(reader, movedContinuation);
    expectStatus(moved, 409);
    expect(moved.body.code).toBe('search_restart_required');
    expect(moved.body).not.toHaveProperty('subjects');
    expect(moved.body).not.toHaveProperty('next');

    await f.fixtures.renewCredential(governor, 60_000);
    expectStatus(await f.post(governor, '/v1/grants:revoke', grant), 200);
    await denied(reader, movedContinuation);
    await acceptGeoConfiguredZones(f);
    await acceptGeoSavedQuery(f);
  } finally {
    await f.driver.close();
  }
}, 300_000);
