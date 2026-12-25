import { expect, test } from 'bun:test';
import { discoveryKey } from '../support/released-discovery.ts';
import { createOwnerFilterFixture, ownerRecord, ownerStatus } from './support/owner-filter-fixture.ts';

test('common members execute all five owner leaves and refuse catalogue composition without query acknowledgement', async () => {
  const f = await createOwnerFilterFixture();
  try {
    await f.native.prepareOwnerIndex('alice');
    const { subjects: s, leaves: q } = f;
    const sorted = (...ids: string[]) => ids.sort();
    expect(await f.members(q.presence)).toEqual(sorted(s.entry.id, s.labelOnly.id, s.sessionOnly.id, s.copyOnly.id));
    expect(await f.members(q.state)).toEqual([s.entry.id]);
    expect(await f.members(q.label)).toEqual([s.labelOnly.id]);
    expect(await f.members(q.session)).toEqual([s.sessionOnly.id]);
    expect(await f.members(q.holding)).toEqual([s.copyOnly.id]);
    expect(await f.members(q.qualifiedHolding)).toEqual([s.copyOnly.id]);
    expect(await f.members({ not: q.state })).toEqual(
      sorted(s.labelOnly.id, s.sessionOnly.id, s.copyOnly.id, s.noEntry.id),
    );
    ownerStatus(
      await f.native.request(
        'alice',
        'GET',
        f.path({
          and: [{ type: { in: [f.type] } }, { or: [q.state, q.label, q.session, q.holding] }, { not: q.session }],
        }),
      ),
      503,
    );
    // Bob's completion must not exclude Alice's complete no-entry control.
    expect(await f.members({ not: q.session })).toContain(s.noEntry.id);
    await f.native.prepareOwnerIndex('bob');
    expect(await f.members(q.label, 'bob')).toEqual([]);
    expect(await f.members(q.presence, 'bob')).toEqual([s.noEntry.id]);
  } finally {
    await f.close();
  }
}, 180_000);

test('NOT completed-session is current-owner history and stays distinct from entry state after clear', async () => {
  const f = await createOwnerFilterFixture();
  try {
    const { sessionOnly } = f.subjects;
    const created = await f.native.request(
      'alice',
      'PUT',
      `/v1/libraryEntries/${sessionOnly.id}`,
      { state: f.state.id },
      discoveryKey(),
    );
    ownerStatus(created, 201);
    const entry = created.body.libraryEntry;
    ownerRecord(entry);
    const removed = await f.native.request(
      'alice',
      'DELETE',
      `/v1/libraryEntries/${sessionOnly.id}?revision=${String(entry.revision)}&incarnationId=${String(entry.incarnationId)}`,
      undefined,
      discoveryKey(),
    );
    ownerStatus(removed, 204);
    await f.native.prepareOwnerIndex('alice');

    expect(await f.members(f.leaves.session)).toContain(sessionOnly.id);
    expect(await f.members({ not: f.leaves.session })).not.toContain(sessionOnly.id);
    expect(await f.members(f.leaves.state)).not.toContain(sessionOnly.id);
    expect(await f.members({ not: f.leaves.state })).toContain(sessionOnly.id);
  } finally {
    await f.close();
  }
}, 180_000);

test('owner-filter HTTP denies anonymous and reduced scopes in every Boolean branch and rejects unsupported operators', async () => {
  const f = await createOwnerFilterFixture();
  try {
    const query = { or: [{ type: { in: [f.type] } }, f.leaves.session] };
    ownerStatus(await f.native.request('anonymous', 'GET', f.path(query)), 401);
    const reduced = await f.native.scoped('alice', ['collection:read', 'subject:read', 'library_entry:list']);
    const response = await reduced.request('GET', f.path(query));
    ownerStatus(response, 403);
    expect(response.headers.get('www-authenticate')).toContain('insufficient_scope');
    for (const filter of [
      { owner: { presence: false } },
      { owner: { accountId: f.native.personas.bob.accountId, presence: true } },
      { owner: { unsupported: true } },
    ]) {
      const invalid = await f.native.request(
        'alice',
        'GET',
        `/v1/collections/${f.collectionId}/members?${new URLSearchParams({
          filter: JSON.stringify(filter),
          sort: 'id',
        })}`,
      );
      expect([400, 422]).toContain(invalid.status);
    }
    const suspended = await f.native.request('suspended', 'GET', f.path(f.leaves.presence));
    ownerStatus(suspended, 401);
    expect(suspended.body.code).toBe('invalid_credentials');
    expect(suspended.headers.get('www-authenticate')).toBe('Bearer error="invalid_token"');
  } finally {
    await f.close();
  }
}, 180_000);

test('copy-only albums and software share a platform while inventory and holding predicates stay viewer-specific', async () => {
  const f = await createOwnerFilterFixture();
  try {
    const { native } = f;
    const juniper = await native.createSubject('rezics:Platform', 'Juniper Arcade');
    const lantern = await native.createSubject('rezics:Platform', 'Lantern Quay');
    const album = await native.createSubject('schema:MusicAlbum', 'Hills at Midnight');
    const software = await native.createSubject('schema:SoftwareApplication', 'Cloud Sketch');
    const profileId = native.release.definition.types['schema:SoftwareApplication']!.library!.profileId;
    expect(native.release.definition.types['schema:MusicAlbum']!.library!.profileId).toBe(profileId);
    for (const subject of [album, software]) {
      ownerStatus(
        await native.request(
          'alice',
          'POST',
          `/v1/collections/${f.collectionId}/members`,
          { target: { family: 'subject', id: subject.id } },
          discoveryKey(),
        ),
        201,
      );
    }
    async function hold(
      viewer: 'alice' | 'bob',
      subjectId: string,
      platformId: string,
      kind: 'physical' | 'digital',
      externalItemId: string,
      status = 'owned',
    ) {
      const input = { subjectId, platformId, kind, status, externalItemId, platformAccount: viewer + ' private shelf' };
      const result = await native.request(viewer, 'POST', '/v1/copies', input, discoveryKey());
      ownerStatus(result, 201);
      const copy = result.body.copy;
      ownerRecord(copy);
      expect(copy).toMatchObject(input);
      return copy;
    }
    const record = await hold('alice', album.id, juniper.id, 'physical', 'J-23');
    const app = await hold('alice', software.id, juniper.id, 'digital', 'J-45');
    await hold('alice', software.id, juniper.id, 'physical', 'J-46', 'disposed');
    const otherPlatform = await hold('alice', album.id, lantern.id, 'digital', 'L-30');
    const otherAccount = await hold('bob', album.id, juniper.id, 'digital', 'J-60');

    async function inventory(viewer: 'alice' | 'bob', platformId: string) {
      const query = new URLSearchParams({ platformId, status: 'owned', view: 'FULL', limit: '24' });
      const response = await native.request(viewer, 'GET', `/v1/copies?${query}`);
      ownerStatus(response, 200);
      expect(response.headers.get('cache-control')).toContain('private');
      expect(response.headers.get('cache-control')).toContain('no-store');
      expect(response.body.next).toBeNull();
      expect(JSON.stringify(response.body)).not.toContain(
        viewer === 'alice' ? 'bob private shelf' : 'alice private shelf',
      );
      const copies = response.body.copies;
      if (!Array.isArray(copies)) throw new Error('Expected native copies');
      return copies;
    }
    const own = await inventory('alice', juniper.id);
    expect(own).toHaveLength(2);
    expect(own).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ...record, platformLabel: expect.stringContaining('Juniper Arcade') }),
        expect.objectContaining({
          ...app,
          subject: expect.objectContaining({ id: software.id, type: 'schema:SoftwareApplication' }),
        }),
      ]),
    );
    expect(await inventory('alice', lantern.id)).toMatchObject([otherPlatform]);
    expect(await inventory('bob', juniper.id)).toMatchObject([otherAccount]);
    expect(await inventory('bob', lantern.id)).toEqual([]);

    await native.prepareCollectionSource('alice', f.collectionId);
    await native.prepareOwnerIndex('alice');
    await native.prepareOwnerIndex('bob');
    const holding = (platformId: string, kind: string) => ({
      owner: { holding: { profileId, platformId, kind, status: 'owned' } },
    });
    // Each predicate must be true of one copy, even when this viewer has several copies of the title.
    expect(await f.members(holding(juniper.id, 'digital'))).toEqual([software.id]);
    expect(await f.members(holding(juniper.id, 'physical'))).toEqual([album.id]);
    expect(await f.members(holding(lantern.id, 'digital'))).toEqual([album.id]);
    expect(await f.members(holding(juniper.id, 'digital'), 'bob')).toEqual([album.id]);
  } finally {
    await f.close();
  }
}, 180_000);
