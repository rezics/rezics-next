import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import {
  createKernelClient,
  geoBatchGet,
  geoPlaceAdopt,
  geoPlaceGet,
  geoPlacePropose,
  geoPlaceReverse,
  geoPlaceRetire,
  geoPlaceSearch,
  geoSearchClusters,
  geoZoneClusters,
} from '@rezics/client';
import {
  GeoQueryUnavailableError,
  createGeoHttpHandler,
  createPostgresGeoPort,
  initializeGeoDatabase,
} from '@rezics/geo';
import { PROFILE_FORMAT } from '@rezics/composition';
import type {
  GeoBatchPage,
  GeoClusterPage,
  GeoPlaceAdoption,
  GeoPlaceSnapshot,
  GeoQuery,
  GeoQueryPage,
  GeoScopedClusterRequest,
} from '@rezics/geo-contract';
import cityZone from '../../../../packages/definitions/presentation/city/zone.json';
import venueZone from '../../../../packages/definitions/presentation/music/zone.json';
import { readWikidataPlace } from '../../../importer/src/on-demand/wikidata-place.ts';
import type { HttpResponse } from '../../../../specs/semantic-driver.ts';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import { composeGeoSearch } from '../../src/composition/geo-search.ts';
import { createGeoProjection } from '../../src/composition/geo-transport.ts';
import { systemClock } from '../../src/clock.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { bootstrapProfile } from '../../src/presentation/profiles.ts';
import { releasedDiscoveryRuntime } from '../search/support/released-discovery-runtime.ts';
import { createSemanticDriver, type SemanticOutcomeDriver } from '../semantic/outcome-driver.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import type { CreatedSubject } from '../support/released-discovery.ts';

const command = () => ({ headers: { 'idempotency-key': JSON.stringify(randomUUID()) } });
const viewport = { window: { kind: 'viewport', bbox: [139, 35.4, 140, 36] } } satisfies GeoQuery;
const cells = { viewport: viewport.window.bbox, zoom: 6 } satisfies GeoScopedClusterRequest;
const snapshotFile = new URL('../../../importer/tests/fixtures/wikidata-gazetteer.jsonl', import.meta.url);
type Account = { accountId: string; bearer: string };

function status<T = HttpResponse['body']>(response: HttpResponse, expected: number): T {
  expect(response.status, JSON.stringify(response.body)).toBe(expected);
  return response.body as T;
}

function privateStatus<T = HttpResponse['body']>(response: HttpResponse, expected: number): T {
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  return status<T>(response, expected);
}

function success<T>(response: { status: number; data: T | null; error?: unknown }, expected: number): T {
  expect(response.status, JSON.stringify(response.error)).toBe(expected);
  if (response.data === null) throw new Error('Expected an SDK response body');
  return response.data;
}

function fixtureSnapshot(lines: readonly string[], externalId: string): GeoPlaceSnapshot {
  const raw = lines.find((line) => JSON.parse(line).id === externalId);
  if (!raw) throw new Error(`Missing pinned Wikidata entity ${externalId}`);
  return structuredClone(readWikidataPlace({ externalId, text: raw, languages: ['en', 'ja'] })) as GeoPlaceSnapshot;
}

async function ready<T>(read: () => Promise<T>, complete: (value: T) => boolean): Promise<T> {
  const deadline = performance.now() + 30_000;
  do {
    const result = await read();
    if (complete(result)) return result;
    await Bun.sleep(100);
  } while (performance.now() < deadline);
  throw new Error('The native Geo projection or Zone did not become ready');
}

type ZoneVisit = {
  reads: Record<
    string,
    { status: number; body: { subjects: { id: string; geo?: { versionId: string } }[]; next: string | null } }
  >;
};

// This native journey needs the migrated Kernel and Search hosts plus a separate PostGIS fixture template.
test.skipIf(!process.env.GEO_TEST_DATABASE_URL)(
  'one accepted city and venue agree across native Geo HTTP, SDK, Zones and revocation',
  async () => {
    const database = await openIsolatedDatabase('GEO_TEST_DATABASE_URL');
    const db = new SQL({ adapter: 'postgres', url: database.url, max: 4 });
    let transport: ReturnType<typeof Bun.serve> | undefined;
    let driver: SemanticOutcomeDriver | undefined;
    let heldInvalidation: { subjectId: string; attempts: number } | undefined;
    try {
      await initializeGeoDatabase(db);
      const core = createPostgresGeoPort(db);
      const token = randomUUID();
      transport = Bun.serve({
        hostname: '127.0.0.1',
        port: 0,
        fetch: createGeoHttpHandler({
          token,
          port: {
            ...core,
            async invalidate(input) {
              const held = heldInvalidation;
              if (held && input.subjectId === held.subjectId) {
                held.attempts++;
                throw new GeoQueryUnavailableError('The fixture is holding this City invalidation.');
              }
              return core.invalidate(input);
            },
          },
        }),
      });
      const geo = { baseUrl: transport.url.origin, token };
      const projection = createGeoProjection(geo);
      const native = releasedDiscoveryRuntime();
      driver = await createSemanticDriver(
        (config) =>
          createKernel({
            ...config,
            geoSpatial: projection,
            search: native.service(
              config,
              composeGeoSearch({
                pool: config.pool,
                projection,
                clock: config.clock ?? systemClock,
              }),
            ),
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
      const { fixtures } = driver;
      await fixtures.openFeatures(['search', 'search_advanced']);
      await native.start(
        fixtures.runtime,
        (path, body) => fixtures.send(null, body === undefined ? 'GET' : 'POST', path, body),
        geo,
      );

      await bootstrapProfile(fixtures.pool, {
        format: PROFILE_FORMAT,
        generic: { views: { overview: { root: { props: {} }, content: [] } } },
        types: [],
        bases: [],
        routes: [],
      });
      const author = await fixtures.person('geo-witness-zone-author', {
        scopes: ['zone:create', 'zone:publish', 'zone:read'],
      });
      const reader = await fixtures.person('geo-witness-reader', { scopes: ['geo:read', 'subject:read', 'zone:read'] });
      const intake = await fixtures.person('geo-witness-importer', {
        scopes: ['geo:import', 'geo:manage', 'subject:read'],
      });
      const manager = await fixtures.person('geo-witness-manager', {
        scopes: ['geo:manage', 'geo:import', 'subject:read'],
      });
      await fixtures.grantAccount(author, ['zone:create']);
      await fixtures.grantAccount(reader, ['gate:zone_sources']);
      await fixtures.grantAccount(intake, ['gate:geo_import', 'geo:import']);
      await fixtures.grantAccount(manager, ['gate:geo_manage', 'geo:manage']);

      const post = (account: Account, path: string, body: unknown) =>
        fixtures.send(account, 'POST', path, body, command().headers);
      function sdk(account: Account) {
        return createKernelClient('http://kernel.test', {
          headers: { authorization: `Bearer ${account.bearer}` },
          fetch: ((input, init) => fixtures.handle(new Request(input, init))) as typeof fetch,
        });
      }
      const geography = sdk(reader);
      const importer = sdk(intake);
      const operator = sdk(manager);
      const places = async (type: string, label: string) => {
        const reply = await driver!.request(
          'editor',
          'POST',
          '/v1/subjects',
          { type, labels: { en: label } },
          command().headers,
        );
        return status<{ subject: CreatedSubject }>(reply, 201).subject;
      };
      const tokyo = await places('schema:AdministrativeArea', 'Tokyo');
      const hachioji = await places('schema:City', 'Hachiōji-shi');
      const dome = await places('schema:MusicVenue', 'Tokyo Dome');
      const lines = (await Bun.file(snapshotFile).text()).trimEnd().split('\n');
      const tokyoSnapshot = fixtureSnapshot(lines, 'Q1490');
      const city = fixtureSnapshot(lines, 'Q208863');
      const venue = fixtureSnapshot(lines, 'Q733748');
      const proposal = { subjectId: tokyo.id, snapshot: tokyoSnapshot };

      const denied = (response: HttpResponse) => {
        const body = privateStatus(response, 403);
        expect(body.code).toBe('platform_closed');
        for (const field of ['items', 'locations', 'next', 'reads']) expect(body).not.toHaveProperty(field);
      };
      denied(await post(reader, '/v1/geo/query', viewport));
      denied(await post(manager, '/v1/geo/places:propose', proposal));
      const tokyoCandidate = success(await geoPlacePropose(importer, proposal, command()), 201);
      const adoption: GeoPlaceAdoption = { ...tokyoCandidate, expectedVersionId: null, parents: [], geometry: null };
      denied(await post(intake, '/v1/geo/places:adopt', adoption));
      success(await geoPlaceAdopt(operator, adoption, command()), 200);

      async function adopt(subject: CreatedSubject, snapshot: GeoPlaceSnapshot, parents: typeof adoption.parents) {
        const point = snapshot.points[0];
        if (!point || snapshot.points.length !== 1) throw new Error('The pinned fixture needs one exact source point');
        const candidate = success(await geoPlacePropose(importer, { subjectId: subject.id, snapshot }, command()), 201);
        return success(
          await geoPlaceAdopt(
            operator,
            {
              ...candidate,
              expectedVersionId: null,
              parents,
              geometry: { claimId: point.claimId },
            },
            command(),
          ),
          200,
        );
      }
      const cityParent = city.parents.find(({ externalId }) => externalId === 'Q1490');
      if (!cityParent) throw new Error('The pinned city requires its current Tokyo parent claim');
      const cityVersion = await adopt(hachioji, city, [{ subjectId: tokyo.id, claimId: cityParent.claimId }]);
      const venueVersion = await adopt(dome, venue, []);
      const ids = [hachioji.id, dome.id];
      await ready(
        () => core.readMany({ subjectIds: ids }),
        ({ locations }) => locations.length === ids.length,
      );
      await fixtures.grantAccount(reader, ['gate:geo_read']);

      const batch = success(await geoBatchGet(geography, { subjectIds: ids }), 200);
      const [cityLocation, venueLocation] = batch.locations;
      expect(batch.locations.map(({ subjectId }) => subjectId)).toEqual(ids);
      const details = success(
        await geoPlaceGet(geography, { subjectId: hachioji.id, versionId: cityVersion.versionId }),
        200,
      );
      expect(details).toMatchObject({
        citation: city.citation,
        parents: [tokyo.id],
        geometryVersionId: cityLocation!.versionId,
      });
      expect(success(await geoPlaceSearch(geography, { query: 'Tokyo Dome' }), 200).items[0]?.subjectId).toBe(dome.id);
      expect(
        success(await geoPlaceReverse(geography, { coordinate: venue.points[0]!.coordinates, radiusMeters: 100 }), 200)
          .items[0]?.subjectId,
      ).toBe(dome.id);
      expect(
        success(await geoPlaceGet(geography, { subjectId: dome.id, versionId: venueVersion.versionId }), 200),
      ).toMatchObject({
        citation: venue.citation,
        geometryVersionId: venueLocation!.versionId,
      });

      const query = (input: GeoQuery) => post(reader, '/v1/geo/query', input);
      const features = privateStatus<GeoQueryPage>(await query(viewport), 200);
      expect(features.items.map((item) => (item.kind === 'feature' ? item.location.subjectId : '')).sort()).toEqual(
        ids.toSorted(),
      );
      const clustered = privateStatus<GeoQueryPage>(await query({ ...viewport, mode: 'clusters', zoom: 6 }), 200);
      expect(clustered.items.map((item) => (item.kind === 'cluster' ? item.count : 0)).reduce((a, b) => a + b, 0)).toBe(
        2,
      );
      expect(clustered.next).toBeNull();

      // The direct Geo checks use the selected PostGIS locations. The following
      // searches and Zone pages also need the first physical Search publication.
      await native.control.converge([tokyo, hachioji, dome], Date.now() + 240_000);

      async function createZone(starter: typeof cityZone | typeof venueZone) {
        const configuration = { ...starter, primaryLanguage: 'en' };
        const created = status<{ zone: { id: string; revision: string } }>(
          await post(author, '/v1/zones', { configuration, mounts: [], visibility: 'private' }),
          201,
        ).zone;
        const published = status<{ zone: { id: string; revision: string } }>(
          await fixtures.send(
            author,
            'POST',
            `/v1/zones/${created.id}:publish`,
            { visibility: 'public' },
            {
              ...command().headers,
              'if-match': JSON.stringify(created.revision),
            },
          ),
          200,
        ).zone;
        return { ...published, unpublishedRevision: created.revision };
      }
      const cities = await createZone(cityZone);
      const venues = await createZone(venueZone);
      const zoneTarget = { target: { route: '' }, languages: ['en'] };
      const zone = (id: string) => post(reader, `/v1/zones/${id}:readPage`, zoneTarget);
      const citySearch = { geo: { window: viewport.window }, filter: { type: { in: ['schema:City'] } } };
      const searchCells = () =>
        geoSearchClusters(geography, {
          geo: { window: viewport.window },
          filter: { type: { in: ['schema:MusicVenue'] } },
          geoClusters: cells,
        });
      const zoneCells = (id: string, revision: string) =>
        geoZoneClusters(
          geography,
          id,
          { ...zoneTarget, geoClusters: cells },
          {
            headers: { 'if-match': JSON.stringify(revision) },
          },
        );
      const mayRetryClusters = (reply: Awaited<ReturnType<typeof searchCells>>) => reply.status !== 503;
      const expectCellCount = async (read: typeof searchCells, expected: number) => {
        const reply = await ready(read, mayRetryClusters);
        expect(reply.headers?.get('cache-control')).toBe('private, no-store');
        const page = success(reply, 200);
        expect(page.items.reduce((total, cell) => total + cell.count, 0)).toBe(expected);
        expect(page.next).toBeNull();
      };
      expect((await zoneCells(venues.id, venues.unpublishedRevision)).status).toBe(412);
      await expectCellCount(searchCells, 1);
      await expectCellCount(() => geoSearchClusters(geography, { ...citySearch, geoClusters: cells }), 1);
      await expectCellCount(() => zoneCells(cities.id, cities.revision), 1);
      await expectCellCount(() => zoneCells(venues.id, venues.revision), 1);
      const readyZone = (id: string) =>
        ready(
          () => zone(id),
          (reply) =>
            reply.status !== 202 &&
            !(
              reply.status === 503 &&
              ['index_not_ready', 'semantic_not_ready', 'dependency_unavailable'].includes(String(reply.body.code))
            ),
        );
      for (const [zoneId, location] of [
        [cities.id, cityLocation!],
        [venues.id, venueLocation!],
      ] as const) {
        const page = privateStatus<ZoneVisit>(await readyZone(zoneId), 200);
        expect(page.reads.r0?.status).toBe(200);
        expect(page.reads.r0?.body.subjects.map(({ id, geo }) => ({ id, versionId: geo?.versionId }))).toEqual([
          { id: location.subjectId, versionId: location.versionId },
        ]);
        status(await fixtures.send(reader, 'GET', `/v1/subjects/${location.subjectId}`), 200);
      }

      const contract = await fixtures.send(reader, 'GET', '/v1/openapi.json');
      expect(status<{ paths: Record<string, unknown> }>(contract, 200).paths).toHaveProperty('/v1/geo/query');
      const cursor = privateStatus<GeoQueryPage>(await query({ ...viewport, limit: 1 }), 200).next;
      expect(cursor).toBeString();

      await driver.grant('editor', ['moderation:hide'], PLATFORM_RESOURCE.id);
      status(
        await driver.request(
          'editor',
          'POST',
          `/v1/subjects/${dome.id}:hide`,
          {
            reason: 'Revoke current catalogue disclosure while retaining the spatial projection',
          },
          command().headers,
        ),
        200,
      );
      expect((await core.readMany({ subjectIds: [dome.id] })).locations[0]?.versionId).toBe(venueLocation!.versionId);
      const protectedBatch = privateStatus<GeoBatchPage>(
        await post(reader, '/v1/geo/locations:batchGet', { subjectIds: ids }),
        200,
      );
      expect(protectedBatch.locations.map(({ subjectId }) => subjectId)).toEqual([hachioji.id]);
      const protectedClusters = privateStatus<GeoQueryPage>(
        await query({ ...viewport, mode: 'clusters', zoom: 6 }),
        200,
      );
      expect(protectedClusters.items.map((item) => (item.kind === 'cluster' ? item.count : 0))).toEqual([1]);
      const protectedZone = privateStatus<ZoneVisit>(await readyZone(venues.id), 200);
      expect(protectedZone.reads.r0?.body.subjects).toEqual([]);
      await expectCellCount(() => zoneCells(venues.id, venues.revision), 0);

      const held = { subjectId: hachioji.id, attempts: 0 };
      heldInvalidation = held;
      try {
        expect(
          success(
            await geoPlaceRetire(
              operator,
              {
                subjectId: hachioji.id,
                expectedVersionId: cityVersion.versionId,
                transition: { kind: 'withdrawal' },
              },
              command(),
            ),
            200,
          ),
        ).toEqual({ subjectId: hachioji.id, retiredVersionId: cityVersion.versionId });
        await ready(
          async () => held.attempts,
          (attempts) => attempts > 0,
        );

        // The City remains readable after its selected Gazetteer geometry has been retired.
        status(await fixtures.send(manager, 'GET', `/v1/subjects/${hachioji.id}`), 200);
        const retiredBatch = await geoBatchGet(geography, { subjectIds: [hachioji.id] });
        expect(retiredBatch.headers?.get('cache-control')).toBe('private, no-store');
        expect(success(retiredBatch, 200)).toEqual({ locations: [] });

        function retirementPending(response: HttpResponse) {
          if (response.status !== 503) return false;
          const body = privateStatus(response, 503);
          expect(['index_not_ready', 'semantic_not_ready', 'dependency_unavailable']).toContain(String(body.code));
          for (const field of ['items', 'subjects', 'hits', 'reads', 'locations', 'next', 'count', 'total'])
            expect(body).not.toHaveProperty(field);
          return true;
        }
        const searchClusters = () => post(reader, '/v1/subjects:search', { ...citySearch, geoClusters: cells });
        const zoneClusters = () =>
          fixtures.send(
            reader,
            'POST',
            `/v1/zones/${cities.id}:readPage`,
            { ...zoneTarget, geoClusters: cells },
            { 'if-match': JSON.stringify(cities.revision) },
          );
        for (const read of [searchClusters, zoneClusters]) {
          const response = await ready(read, (reply) => !retirementPending(reply));
          expect(privateStatus<GeoClusterPage>(response, 200)).toEqual({ items: [], next: null });
        }

        const searchList = await post(reader, '/v1/subjects:search', citySearch);
        if (!retirementPending(searchList))
          expect(privateStatus(searchList, 200)).toMatchObject({ subjects: [], next: null });
        const zoneList = await zone(cities.id);
        if (!retirementPending(zoneList)) {
          const slot = privateStatus<ZoneVisit>(zoneList, 200).reads.r0;
          expect(slot?.status).toBe(200);
          expect(slot?.body).toMatchObject({ subjects: [], next: null });
        }

        expect((await core.readMany({ subjectIds: [hachioji.id] })).locations[0]?.versionId).toBe(
          cityLocation!.versionId,
        );
      } finally {
        heldInvalidation = undefined;
      }
      await ready(
        () => core.readMany({ subjectIds: [hachioji.id] }),
        ({ locations }) => locations.length === 0,
      );

      status(
        await post(fixtures.governor, '/v1/grants:revoke', {
          resource: PLATFORM_RESOURCE,
          subject: { kind: 'account', id: reader.accountId },
          actions: ['gate:geo_read'],
          valid: '(,)',
        }),
        200,
      );
      denied(await query({ ...viewport, limit: 1, cursor: cursor! }));
      denied(await query({ ...viewport, mode: 'clusters', zoom: 6 }));
      denied(await post(reader, '/v1/geo/locations:batchGet', { subjectIds: ids }));
      denied(await zone(venues.id));
      expect((await searchCells()).status).toBe(403);
      expect((await zoneCells(venues.id, venues.revision)).status).toBe(403);
      const after = status<{ paths: Record<string, unknown> }>(
        await fixtures.send(reader, 'GET', '/v1/openapi.json'),
        200,
      );
      expect(after.paths).not.toHaveProperty('/v1/geo/query');
    } finally {
      try {
        await driver?.close();
      } finally {
        try {
          await transport?.stop(true);
        } finally {
          try {
            await db.close({ timeout: 2 });
          } finally {
            await database.close();
          }
        }
      }
    }
  },
  330_000,
);
