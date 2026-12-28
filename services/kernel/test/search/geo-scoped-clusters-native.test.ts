import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { PROFILE_FORMAT } from '@rezics/composition';
import type { BoundingBox, GeoCluster, GeoLocation, GeoWindow, Position } from '@rezics/geo-contract';
import musicZone from '../../../../packages/definitions/presentation/music/zone.json';
import type { HttpResponse } from '../../../../specs/semantic-driver.ts';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import { admitGeoRead, readCurrentGeoDisclosure } from '../../src/composition/geo.ts';
import type { GeoSpatialProjection, SelectedLocation } from '../../src/geo/reader.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { ProblemError } from '../../src/http/problem-error.ts';
import { bootstrapProfile } from '../../src/presentation/profiles.ts';
import { createSearchGeoSource, type SearchGeoDependencies } from '../../src/search/geo-source.ts';
import { createSemanticDriver } from '../semantic/outcome-driver.ts';
import type { CreatedSubject } from '../support/released-discovery.ts';
import { releasedDiscoveryRuntime } from './support/released-discovery-runtime.ts';

const key = () => ({ 'idempotency-key': JSON.stringify(randomUUID()) });
const searchPath = '/v1/subjects:search';
const radius = { kind: 'radius', center: [139.691667, 35.689444], radiusMeters: 12_000 } satisfies GeoWindow;
const wideViewport: BoundingBox = [139, 35.4, 140, 36];
const narrowViewport: BoundingBox = [139.7, 35.66, 139.735, 35.69];

type Row = {
  location: GeoLocation;
  coordinates: Position;
  distanceMeters: number;
  selected: boolean;
};

function status(response: HttpResponse, expected: number) {
  expect(response.status, JSON.stringify(response.body)).toBe(expected);
  return response.body;
}

function opaque(response: HttpResponse, expected: number, code: string) {
  const body = status(response, expected);
  expect(body.code).toBe(code);
  expect(response.headers.get('cache-control')).toContain('no-store');
  for (const key of ['items', 'subjects', 'reads', 'next']) expect(body).not.toHaveProperty(key);
}

function clustered(response: HttpResponse, items: GeoCluster[]) {
  const body = status(response, 200);
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(body).toEqual({ items, next: body.next });
  return body.next as string | null;
}

function pin({ location: { subjectId, versionId } }: Row): SelectedLocation {
  return { subjectId, versionId };
}

function comparePin(a: SelectedLocation, b: SelectedLocation) {
  return a.subjectId.localeCompare(b.subjectId);
}

function fixtureCluster({ coordinates: [lon, lat] }: Row, zoom: number): GeoCluster {
  const width = 360 / 2 ** zoom;
  const height = 180 / 2 ** zoom;
  const x = Math.floor((lon + 180) / width);
  const y = Math.floor((lat + 90) / height);
  return {
    kind: 'cluster',
    cellId: [zoom, x, y].join('/'),
    center: [(x + 0.5) * width - 180, (y + 0.5) * height - 90],
    count: 1,
  };
}

async function clusterFixture() {
  const native = releasedDiscoveryRuntime();
  let rows: Row[] = [];
  let generation = 1;
  let complete = true;
  let tailAtRecheck: { subjectId: string; reads: number; revoked: boolean } | undefined;
  const marker = () => ({ generation: String(generation), asOf: '2026-10-31T00:00:00.000Z', validityBoundary: null });
  const clusterReads: { viewport: BoundingBox; versions: SelectedLocation[] }[] = [];

  // The released fixture owns Auth, Search, Scope and Zone. Spatial rows supply deterministic cuts and cell pages.
  const projection: Omit<GeoSpatialProjection, 'evaluate'> = {
    async observe() {
      return marker();
    },
    async verify(observed) {
      if (observed.generation !== String(generation)) throw new ProblemError('stale_cursor');
    },
    async candidates({ window, limit = 50, cursor }, observed = marker()) {
      if (window.kind !== 'radius') throw new Error('Expected exact radius before clustering');
      const start = cursor === undefined ? 0 : Number(cursor);
      const matching = rows.filter(({ distanceMeters }) => distanceMeters <= window.radiusMeters);
      const segment = matching.slice(start, start + limit);
      if (!complete && !segment.length) throw new ProblemError('index_not_ready');
      const items = segment.map(({ location, distanceMeters }, index) => ({
        kind: 'feature' as const,
        location,
        distanceMeters,
        cursor: String(start + index + 1),
      }));
      return {
        items,
        next: complete && start + items.length >= matching.length ? null : items.at(-1)!.cursor,
        marker: observed,
      };
    },
    async query({ window }, subjectIds) {
      if (window.kind !== 'radius') throw new Error('Expected exact radius before clustering');
      return {
        items: rows
          .filter(
            ({ location, distanceMeters }) =>
              subjectIds.includes(location.subjectId) && distanceMeters <= window.radiusMeters,
          )
          .map(({ location, distanceMeters }) => ({ kind: 'feature', location, distanceMeters })),
        next: null,
      };
    },
    async readMany({ subjectIds }) {
      return {
        locations: rows
          .filter(({ location }) => subjectIds.includes(location.subjectId))
          .map(({ location }) => location),
      };
    },
    async clusters({ window, mode, zoom, limit = 50, cursor }, versions, observed) {
      await projection.verify(observed, 0);
      if (window.kind !== 'viewport' || mode !== 'clusters' || zoom === undefined)
        throw new Error('Expected cluster viewport');
      clusterReads.push({ viewport: window.bbox, versions: [...versions].sort(comparePin) });
      const [west, south, east, north] = window.bbox;
      const inView = rows.filter((row) => {
        const [lon, lat] = row.coordinates;
        return (
          versions.some(
            ({ subjectId, versionId }) => subjectId === row.location.subjectId && versionId === row.location.versionId,
          ) &&
          lon >= west &&
          lon <= east &&
          lat >= south &&
          lat <= north
        );
      });
      const cells = new Map<string, GeoCluster>();
      for (const row of inView) {
        const cell = fixtureCluster(row, zoom);
        const existing = cells.get(cell.cellId);
        if (existing) existing.count++;
        else cells.set(cell.cellId, cell);
      }
      if (cursor !== undefined || cells.size > limit) throw new Error('Expected complete bounded cell read');
      return { items: [...cells.values()], next: null };
    },
  };

  const driver = await createSemanticDriver(
    (config) => {
      const clock = config.clock ?? (() => new Date());
      const disclose: SearchGeoDependencies['disclose'] = (reader, versions) => {
        if (reader.actor?.kind !== 'account') throw new ProblemError('platform_closed');
        return readCurrentGeoDisclosure(
          {
            pool: config.pool,
            access: () => reader.access,
            clock,
            routeKey: reader.routeKey,
            async readSelection(_actor, locations) {
              const allowed = new Set<string>();
              for (const { subjectId, versionId } of locations) {
                if (tailAtRecheck?.subjectId === subjectId) {
                  // Admit the raw prefix and exact match, then lose this selection on the native recheck.
                  tailAtRecheck.reads++;
                  if (tailAtRecheck.reads > 2) {
                    tailAtRecheck.revoked = true;
                    continue;
                  }
                }
                if (
                  rows.some(
                    ({ selected, location }) =>
                      selected && location.subjectId === subjectId && location.versionId === versionId,
                  )
                )
                  allowed.add(subjectId);
              }
              return allowed;
            },
          },
          reader.actor,
          versions,
          reader.deadline,
        );
      };
      const source = createSearchGeoSource({
        pool: config.pool,
        projection,
        admit: (reader) => {
          if (reader.actor?.kind !== 'account') throw new ProblemError('platform_closed');
          return admitGeoRead({ pool: config.pool, access: () => reader.access, clock }, reader.actor, reader.deadline);
        },
        readerAuthority: async () => ({ basis: 'scoped-clusters-native-fixture' }),
        disclose,
        discloseAdministrative: disclose,
      });
      return createKernel({
        ...config,
        search: native.service(config, source),
        onAccessReady(access, viewerActions) {
          config.onAccessReady?.(access, viewerActions);
          native.onAccessReady(access);
        },
      });
    },
    { isolatedAuth: true, linkProjection: 'external', strictCleanup: true, beforeClose: () => native.close() },
  );
  try {
    const { fixtures } = driver;
    await fixtures.openFeatures(['search', 'search_advanced']);
    await native.start(fixtures.runtime, (path, body) =>
      fixtures.send(null, body === undefined ? 'GET' : 'POST', path, body),
    );
    return {
      driver,
      native: native.control,
      clusterReads,
      setSnapshot(next: Row[], exhausted: boolean) {
        rows = [...next].sort((a, b) => a.distanceMeters - b.distanceMeters || comparePin(pin(a), pin(b)));
        complete = exhausted;
        tailAtRecheck = undefined;
        generation++;
      },
      admitSelection(subjectId: string) {
        rows = rows.map((row) => (row.location.subjectId === subjectId ? { ...row, selected: true } : row));
      },
      revokeOnRecheck(subjectId: string) {
        const tail = { subjectId, reads: 0, revoked: false };
        tailAtRecheck = tail;
        return () => tail.revoked;
      },
    };
  } catch (error) {
    try {
      await driver.close();
    } catch (cleanup) {
      throw new AggregateError([error, cleanup], 'Native Geo cluster fixture startup and cleanup failed');
    }
    throw error;
  }
}

test('mounted Search and Geo Zone aggregate only the complete current native cohort', async () => {
  const f = await clusterFixture();
  const { driver, native } = f;
  const { fixtures } = driver;
  try {
    await bootstrapProfile(fixtures.pool, {
      format: PROFILE_FORMAT,
      generic: { views: { overview: { root: { props: {} }, content: [] } } },
      types: [],
      bases: [],
      routes: [],
    });
    const creator = await fixtures.person('cluster-zone-creator', {
      scopes: ['zone:create', 'zone:publish', 'zone:read'],
    });
    const scopes = ['zone:read', 'subject:read', 'geo:read'];
    const reader = await fixtures.person('cluster-reader', { scopes });
    const other = await fixtures.person('cluster-other', { scopes });
    const geoGrant = ['gate:geo_read', 'geo:read'];
    await fixtures.grantAccount(creator, ['zone:create']);
    await fixtures.grantAccount(reader, ['gate:zone_sources', ...geoGrant]);
    await fixtures.grantAccount(other, ['gate:zone_sources']);

    const configuration = { ...structuredClone(musicZone), primaryLanguage: 'en' };
    configuration.pages[0]!.document.content[0]!.props.limit = 1;
    const { id: zoneId, revision } = status(
      await fixtures.send(creator, 'POST', '/v1/zones', { configuration, mounts: [], visibility: 'private' }, key()),
      201,
    ).zone as { id: string; revision: string };
    const published = status(
      await fixtures.send(
        creator,
        'POST',
        `/v1/zones/${zoneId}:publish`,
        { visibility: 'public' },
        {
          ...key(),
          'if-match': JSON.stringify(revision),
        },
      ),
      200,
    ).zone as { revision: string };
    const ifMatch = JSON.stringify(published.revision);

    const witnesses: CreatedSubject[] = [];
    async function place(
      label: string,
      coordinates: Position,
      distanceMeters: number,
      type = 'schema:MusicVenue',
      selected = true,
    ): Promise<Row> {
      const subject = status(
        await driver.request(
          'editor',
          'POST',
          '/v1/subjects',
          {
            type,
            labels: { en: label },
          },
          key(),
        ),
        201,
      ).subject as CreatedSubject;
      witnesses.push(subject);
      return {
        location: {
          subjectId: subject.id,
          versionId: randomUUID(),
          space: 'earth',
          geometry: { type: 'Point', coordinates },
          accuracyMeters: null,
        },
        coordinates,
        distanceMeters,
        selected,
      };
    }
    const theater = await place('Nippon Seinenkan', [139.717, 35.676], 2_800);
    const dome = await place('Tokyo Dome', [139.752, 35.706], 5_800);
    const wrongType = await place('Tokyo site', [139.701, 35.688], 900, 'schema:Place');
    const withheld = await place('Withheld Tokyo venue', [139.703, 35.693], 1_100, 'schema:MusicVenue', false);
    const outside = await place('Outer Tokyo venue', [139.95, 35.69], 23_400);
    await native.converge(witnesses);
    const rows = [theater, dome, wrongType, withheld, outside];
    f.setSnapshot(rows, false);

    const criteria = { geo: { window: radius }, filter: { type: { in: ['schema:MusicVenue'] } }, sort: 'distance' };
    const wide = { viewport: wideViewport, zoom: 12, limit: 1 };
    const narrow = { ...wide, viewport: narrowViewport };
    const search = (body: object, account = reader) =>
      fixtures.send(account, 'POST', searchPath, { ...criteria, ...body });
    const zone = (body: object, account = reader, headers: Record<string, string> = { 'if-match': ifMatch }) =>
      fixtures.send(
        account,
        'POST',
        `/v1/zones/${zoneId}:readPage`,
        {
          target: { route: '' },
          languages: ['en'],
          ...body,
        },
        headers,
      );

    for (const send of [search, zone]) {
      opaque(await send({ geoClusters: wide }, other), 403, 'platform_closed');
      const pending = await send({ geoClusters: wide });
      opaque(pending, 503, 'index_not_ready');
      expect(pending.headers.get('retry-after')).toBeString();
    }
    expect(f.clusterReads).toEqual([]);

    f.setSnapshot(rows, true);
    status(await zone({ geoClusters: wide }, reader, {}), 400);
    status(await zone({ geoClusters: wide }, reader, { 'if-match': JSON.stringify(revision) }), 412);
    expect(f.clusterReads).toEqual([]);

    const first = fixtureCluster(theater, wide.zoom);
    const second = fixtureCluster(dome, wide.zoom);
    const exactScope = [pin(theater), pin(dome)].sort(comparePin);
    const cursors = [];
    for (const send of [search, zone]) {
      const cursor = clustered(await send({ geoClusters: wide }), [first]);
      expect(cursor).toBeString();
      expect(cursor).not.toBe(first.cellId);
      cursors.push(cursor!);
      expect(f.clusterReads.at(-1)).toEqual({ viewport: wideViewport, versions: exactScope });
      const continuation = { geoClusters: { ...wide, cursor } };
      expect(clustered(await send(continuation), [second])).toBeNull();
      expect(clustered(await send(continuation), [second])).toBeNull();
      expect(clustered(await send({ geoClusters: narrow }), [first])).toBeNull();
      expect(f.clusterReads.at(-1)).toEqual({ viewport: narrowViewport, versions: exactScope });
      const lowZoom = { ...wide, zoom: 8 };
      expect(
        clustered(await send({ geoClusters: lowZoom }), [{ ...fixtureCluster(theater, lowZoom.zoom), count: 2 }]),
      ).toBeNull();
    }
    expect(
      clustered(
        await search({
          filter: { type: { in: ['schema:AdministrativeArea'] } },
          geoClusters: wide,
        }),
        [],
      ),
    ).toBeNull();

    const ranked = status(await search({ limit: 1 }), 200);
    expect((ranked.subjects as { id: string }[]).map(({ id }) => id)).toEqual([theater.location.subjectId]);
    expect(ranked.next).toBeString();
    const [clusterCursor, zoneCursor] = cursors;
    opaque(await search({ cursor: clusterCursor, limit: 1 }), 400, 'invalid_request');
    opaque(await search({ geoClusters: { ...wide, cursor: ranked.next } }), 409, 'search_restart_required');
    opaque(await search({ geoClusters: { ...narrow, cursor: clusterCursor } }), 409, 'search_restart_required');
    opaque(await zone({ geoClusters: { ...wide, cursor: clusterCursor } }), 409, 'stale_cursor');

    const movedDome = { ...dome, location: { ...dome.location, versionId: randomUUID() } };
    f.setSnapshot([theater, movedDome, wrongType, withheld, outside], true);
    const moved = { geoClusters: { ...wide, cursor: clusterCursor } };
    opaque(await search(moved), 409, 'search_restart_required');
    opaque(await zone({ geoClusters: { ...wide, cursor: zoneCursor } }), 409, 'stale_cursor');

    // The native Search cohort must prove its 101st currently readable member before declaring the limit.
    const extraVenues: Row[] = [];
    for (let ordinal = 0; ordinal < 99; ordinal++) {
      extraVenues.push(
        await place(`Tokyo cohort venue ${ordinal + 1}`, [139.77 + ordinal / 100_000, 35.676], 8_000 + ordinal),
      );
    }
    const extraIds = extraVenues.map(({ location }) => location.subjectId).sort();
    const convergenceDeadline = performance.now() + 60_000;
    for (;;) {
      const result = await fixtures.send(null, 'POST', searchPath, {
        text: JSON.stringify('Tokyo cohort venue'),
        limit: 100,
      });
      if (result.status === 200) {
        const ids = (result.body.subjects as { id: string }[]).map(({ id }) => id).sort();
        if (ids.join(',') === extraIds.join(',')) break;
      } else if (
        result.status !== 503 ||
        !['index_not_ready', 'semantic_not_ready'].includes(String(result.body.code))
      ) {
        throw new Error(`Unexpected native cohort query: ${result.status} ${JSON.stringify(result.body)}`);
      }
      if (performance.now() >= convergenceDeadline) throw new Error('Geo venues did not converge as one Search cohort');
      await Bun.sleep(50);
    }
    await fixtures.renewCredential(reader, 60_000);

    const fullCohort = [theater, dome, ...extraVenues];
    const exactCohort = fullCohort.slice(0, 100);
    const lookahead = fullCohort[100]!;
    const clusterInput = { geoClusters: { ...wide, zoom: 8 } };
    const cell = { ...fixtureCluster(theater, clusterInput.geoClusters.zoom), count: exactCohort.length };
    for (const [send, restartCode] of [
      [search, 'search_restart_required'],
      [zone, 'stale_cursor'],
    ] as const) {
      f.setSnapshot([...exactCohort, { ...lookahead, selected: false }], true);
      expect(clustered(await send(clusterInput), [cell])).toBeNull();
      expect(f.clusterReads.at(-1)?.versions).toEqual(exactCohort.map(pin).sort(comparePin));

      const exactCursor = clustered(await send({ geoClusters: wide }), [first]);
      expect(exactCursor).toBeString();
      f.admitSelection(lookahead.location.subjectId);
      const beforeLimit = f.clusterReads.length;
      opaque(await send({ geoClusters: { ...wide, cursor: exactCursor } }), 409, restartCode);
      const limited = await send(clusterInput);
      opaque(limited, 422, 'geo_cohort_limit');
      expect(limited.body.retryable).toBe(false);
      expect(limited.headers.get('retry-after')).toBeNull();
      expect(f.clusterReads).toHaveLength(beforeLimit);

      const revoked = f.revokeOnRecheck(lookahead.location.subjectId);
      const changed = await send(clusterInput);
      expect(revoked()).toBe(true);
      opaque(changed, 503, 'index_not_ready');
      expect(changed.body.retryable).toBe(true);
      expect(changed.headers.get('retry-after')).toBeString();
      expect(f.clusterReads).toHaveLength(beforeLimit);
    }

    const beforeRevocation = f.clusterReads.length;
    const governor = fixtures.governor;
    await fixtures.renewCredential(governor, 60_000);
    status(
      await fixtures.send(
        governor,
        'POST',
        '/v1/grants:revoke',
        {
          resource: PLATFORM_RESOURCE,
          subject: { kind: 'account', id: reader.accountId },
          actions: geoGrant,
          valid: '(,)',
        },
        key(),
      ),
      200,
    );
    opaque(await search(moved), 403, 'platform_closed');
    opaque(await zone({ geoClusters: { ...wide, cursor: zoneCursor } }), 403, 'platform_closed');
    expect(f.clusterReads).toHaveLength(beforeRevocation);
  } finally {
    await driver.close();
  }
}, 300_000);
