import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { HttpResponse } from '../../../../specs/semantic-driver.ts';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import type { ReleasedDiscoveryRuntime } from '../search/support/released-discovery-runtime.ts';
import type { SemanticOutcomeDriver } from '../semantic/outcome-driver.ts';
import type { CreatedSubject } from '../support/released-discovery.ts';

const key = () => ({ 'idempotency-key': JSON.stringify(randomUUID()) });

function status(response: HttpResponse, expected: number) {
  expect(response.status, JSON.stringify(response.body)).toBe(expected);
  return response.body;
}

/** Exercise mounted Library, Search and Access with the fixture's deterministic spatial selection. */
export async function acceptGeoSavedQuery(f: {
  driver: SemanticOutcomeDriver;
  native: ReleasedDiscoveryRuntime;
  select(ids: readonly string[], options?: { distinctDistances: boolean }): void;
}) {
  const { fixtures } = f.driver;
  const owner = await fixtures.person('geo-collection-owner', {
    scopes: ['collection:create', 'collection:read', 'collection:update', 'geo:read', 'subject:read'],
  });
  const actions = ['gate:geo_read', 'geo:read'];
  const rule = {
    geo: { window: { kind: 'radius', center: [139.76, 35.68], radiusMeters: 1_500 } },
    sort: 'distance',
    source: { kind: 'catalogue' },
  };
  const create = () =>
    fixtures.send(
      owner,
      'POST',
      '/v1/collections',
      { title: 'Nearby venues', membershipKind: 'dynamic', visibility: 'private', rule },
      key(),
    );
  const deniedCreate = status(await create(), 403);
  expect(deniedCreate.code).toBe('forbidden');
  expect(deniedCreate).not.toHaveProperty('collection');
  await fixtures.grantAccount(owner, actions);
  const created = status(await create(), 201).collection as { id: string; revision: number };
  const path = `/v1/collections/${created.id}`;
  const readRule = () => fixtures.send(owner, 'GET', `${path}/rule`);
  const stored = await readRule();
  expect(status(stored, 200).rule).toMatchObject({ ...rule, collectionRevision: created.revision });
  expect(stored.headers.get('cache-control')).toBe('private, no-store');

  const place = async (type: string, label: string) =>
    status(await f.driver.request('editor', 'POST', '/v1/subjects', { type, labels: { en: label } }, key()), 201)
      .subject as CreatedSubject;
  const firstVenue = await place('schema:MusicVenue', 'Saved Geo Hall');
  const secondVenue = await place('schema:MusicVenue', 'Saved Geo Theatre');
  const outside = await place('schema:MusicVenue', 'Saved Geo Outlying Venue');
  const otherPlace = await place('schema:Place', 'Saved Geo Park');
  await f.native.converge([firstVenue, secondVenue, outside, otherPlace]);
  const [farther, nearer] = [firstVenue.id, secondVenue.id].sort();
  f.select([nearer!, otherPlace.id, farther!], { distinctDistances: true });

  const filter = { type: { in: ['schema:MusicVenue'] } };
  function readMembers(options: { limit: number; cursor?: string; filtered?: boolean }) {
    const query = new URLSearchParams({ limit: String(options.limit) });
    if (options.cursor !== undefined) query.set('cursor', options.cursor);
    if (options.filtered) query.set('filter', JSON.stringify(filter));
    return fixtures.send(owner, 'GET', `${path}/members?${query}`);
  }
  function page(response: HttpResponse, expected: readonly string[]) {
    const body = status(response, 200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(body.members).toEqual(expected.map((subjectId) => ({ kind: 'dynamic', subjectId })));
    return body.next as string | null;
  }
  expect(page(await readMembers({ limit: 10 }), [nearer!, otherPlace.id, farther!])).toBeNull();
  const next = page(await readMembers({ limit: 1, filtered: true }), [nearer!]);
  expect(next).toBeString();
  const continuation = { limit: 1, filtered: true, cursor: next! };
  expect(page(await readMembers(continuation), [farther!])).toBeNull();
  expect(page(await readMembers(continuation), [farther!])).toBeNull();

  await fixtures.renewCredential(fixtures.governor, 60_000);
  status(
    await fixtures.send(
      fixtures.governor,
      'POST',
      '/v1/grants:revoke',
      { resource: PLATFORM_RESOURCE, subject: { kind: 'account', id: owner.accountId }, actions, valid: '(,)' },
      key(),
    ),
    200,
  );
  for (const response of [await readRule(), await readMembers({ limit: 10 }), await readMembers(continuation)]) {
    const body = status(response, 404);
    expect(body.code).toBe('not_found');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(body).not.toHaveProperty('rule');
    expect(body).not.toHaveProperty('members');
    expect(body).not.toHaveProperty('next');
  }
}
