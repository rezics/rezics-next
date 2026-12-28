import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { PROFILE_FORMAT } from '@rezics/composition';
import city from '../../../../packages/definitions/presentation/city/zone.json';
import venues from '../../../../packages/definitions/presentation/music/zone.json';
import type { HttpResponse } from '../../../../specs/semantic-driver.ts';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import { bootstrapProfile } from '../../src/presentation/profiles.ts';
import type { ReleasedDiscoveryRuntime } from '../search/support/released-discovery-runtime.ts';
import type { SemanticOutcomeDriver } from '../semantic/outcome-driver.ts';
import type { CreatedSubject } from '../support/released-discovery.ts';

const key = () => ({ 'idempotency-key': JSON.stringify(randomUUID()) });
const zonePath = (id: string) => `/v1/zones/${id}`;

function status(response: HttpResponse, expected: number) {
  expect(response.status, JSON.stringify(response.body)).toBe(expected);
  return response.body;
}

/** Native Access, Zone and Search share the fixture's selected spatial projection for pinned Tokyo-area places. */
export async function acceptGeoConfiguredZones(f: {
  driver: SemanticOutcomeDriver;
  native: ReleasedDiscoveryRuntime;
  select(ids: readonly string[], options?: { distinctDistances: boolean }): void;
  takePrefixPositions(): (string | null)[];
}) {
  const { fixtures } = f.driver;
  await bootstrapProfile(fixtures.pool, {
    format: PROFILE_FORMAT,
    generic: { views: { overview: { root: { props: {} }, content: [] } } },
    types: [],
    bases: [],
    routes: [],
  });
  const creator = await fixtures.person('geo-zone-creator', {
    scopes: ['zone:create', 'zone:publish', 'zone:read'],
  });
  const viewer = await fixtures.person('geo-zone-reader', { scopes: ['zone:read', 'geo:read', 'subject:read'] });
  await fixtures.grantAccount(creator, ['zone:create']);
  await fixtures.grantAccount(viewer, ['gate:zone_sources']);

  const create = async (starter: typeof city | typeof venues) => {
    const configuration = { ...starter, primaryLanguage: 'en' };
    const created = status(
      await fixtures.send(creator, 'POST', '/v1/zones', { configuration, mounts: [], visibility: 'private' }, key()),
      201,
    ).zone as { id: string; revision: string };
    status(
      await fixtures.send(
        creator,
        'POST',
        `${zonePath(created.id)}:publish`,
        { visibility: 'public' },
        {
          ...key(),
          'if-match': JSON.stringify(created.revision),
        },
      ),
      200,
    );
    return created.id;
  };
  const citiesId = await create(city);
  const venueConfiguration = structuredClone(venues);
  venueConfiguration.pages[0]!.document.content[0]!.props.limit = 1;
  const venuesId = await create(venueConfiguration);
  const read = (id: string, cursor?: string) =>
    fixtures.send(viewer, 'POST', `${zonePath(id)}:readPage${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, {
      target: { route: '' },
      languages: ['en'],
    });
  function closed(response: HttpResponse) {
    const body = status(response, 403);
    expect(body.code).toBe('platform_closed');
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(body).not.toHaveProperty('document');
    expect(body).not.toHaveProperty('next');
  }
  closed(await read(citiesId));
  closed(await read(venuesId));

  const geoGrant = ['gate:geo_read', 'geo:read'];
  await fixtures.grantAccount(viewer, geoGrant);
  const place = async (type: string, label: string) =>
    status(await f.driver.request('editor', 'POST', '/v1/subjects', { type, labels: { en: label } }, key()), 201)
      .subject as CreatedSubject;
  // Pinned Wikidata gazetteer subjects Q208863, Q1490, Q657896 and Q733748.
  const hachioji = await place('schema:City', 'Hachiōji-shi');
  const tokyo = await place('schema:AdministrativeArea', 'Tokyo');
  const theater = await place('schema:MusicVenue', 'Nippon Seinenkan');
  const stadium = await place('schema:MusicVenue', 'Tokyo Dome');
  const otherPlaces: CreatedSubject[] = [];
  for (let i = 1; i <= 18; i++) otherPlaces.push(await place('schema:Place', `Other Tokyo place ${i}`));
  await f.native.converge([hachioji, tokyo, theater, stadium, ...otherPlaces]);
  f.select([theater.id, hachioji.id, stadium.id, tokyo.id]);

  function page(response: HttpResponse, expected: readonly string[], distances?: readonly number[]) {
    const body = status(response, 200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(body.zone).not.toHaveProperty('scope');
    expect(body.zone).not.toHaveProperty('mounts');
    const slot = (
      body.reads as Record<
        string,
        {
          status: number;
          body: {
            subjects: { id: string; geo?: { versionId: string; distanceMeters?: number } }[];
            next: string | null;
          };
        }
      >
    ).r0!;
    expect(slot.status).toBe(200);
    expect(slot.body.subjects.map(({ id }) => id)).toEqual([...expected]);
    for (const { geo } of slot.body.subjects)
      expect(geo?.versionId).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    if (distances)
      expect(slot.body.subjects.map(({ geo }) => [geo?.versionId, geo?.distanceMeters])).toEqual(
        expected.map((id, index) => [id, distances[index]]),
      );
    return { document: body.document, next: slot.body.next };
  }
  expect(page(await read(citiesId), [hachioji.id])).toEqual({ document: city.pages[0]!.document, next: null });
  const first = page(await read(venuesId), [theater.id]);
  expect(first.document).toEqual(venueConfiguration.pages[0]!.document);
  expect(first.next).toBeString();
  const next = await read(venuesId, first.next!);
  expect(page(next, [stadium.id]).next).toBeNull();
  expect(page(await read(venuesId, first.next!), [stadium.id])).toEqual(page(next, [stadium.id]));
  const rebound = await read(citiesId, first.next!);
  expect([400, 409]).toContain(rebound.status);
  expect(rebound.body).not.toHaveProperty('reads');

  async function revokeGeoGrant() {
    await fixtures.renewCredential(fixtures.governor, 60_000);
    status(
      await fixtures.send(
        fixtures.governor,
        'POST',
        '/v1/grants:revoke',
        {
          resource: PLATFORM_RESOURCE,
          subject: { kind: 'account', id: viewer.accountId },
          actions: geoGrant,
          valid: '(,)',
        },
        key(),
      ),
      200,
    );
  }

  function checkpoint(response: HttpResponse) {
    const body = status(response, 202);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(Object.keys(body)).toEqual(['next']);
    expect(body.next).toBeString();
    expect(body.next).not.toBe('');
    return body.next as string;
  }

  // The complete venue page needs an authorized lookahead beyond two bounded turns of non-venue candidates.
  f.select([theater.id, ...otherPlaces.map(({ id }) => id), stadium.id], { distinctDistances: true });
  f.takePrefixPositions();
  const pending = checkpoint(await read(venuesId));
  expect(f.takePrefixPositions()).toEqual([null, '2', '5']);
  const advanced = checkpoint(await read(venuesId, pending));
  expect(advanced).not.toBe(pending);
  expect(f.takePrefixPositions()).toEqual(['8', '11', '14']);
  await revokeGeoGrant();
  closed(await read(venuesId, advanced));
  expect(f.takePrefixPositions()).toEqual([]);

  await fixtures.grantAccount(viewer, geoGrant);
  const settle = async (cursor?: string) => {
    let answer = await read(venuesId, cursor);
    const seen = new Set(cursor ? [cursor] : []);
    for (let turn = 0; answer.status === 202 && turn < 3; turn++) {
      const next = checkpoint(answer);
      expect(seen.has(next)).toBe(false);
      seen.add(next);
      answer = await read(venuesId, next);
    }
    return answer;
  };
  const reopened = page(await settle(), [theater.id], [1]);
  expect(reopened.document).toEqual(venueConfiguration.pages[0]!.document);
  expect(reopened.next).toBeString();
  const eofDistance = [otherPlaces.length + 2];
  expect(page(await settle(reopened.next!), [stadium.id], eofDistance).next).toBeNull();
  expect(page(await settle(reopened.next!), [stadium.id], eofDistance).next).toBeNull();

  await revokeGeoGrant();
  closed(await read(venuesId, reopened.next!));
}
