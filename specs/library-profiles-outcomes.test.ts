import { afterEach, beforeEach, expect, setDefaultTimeout, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import type {
  LibraryProfilePersona,
  LibraryProfilesDriver,
  LibraryProfilesFixture,
  ProfileEntryGuard,
  ProfileReleaseScenario,
} from './library-profiles-driver.ts';

setDefaultTimeout(240_000);

let driver: LibraryProfilesDriver;
let fixture: LibraryProfilesFixture;

beforeEach(async () => {
  const location = process.env.LIBRARY_PROFILES_DRIVER;
  if (!location) throw new Error('Library profile outcome driver is required');
  if (!isAbsolute(location) && !location.startsWith('file:'))
    throw new Error('LIBRARY_PROFILES_DRIVER must be absolute or a file URL');
  const url = isAbsolute(location) ? pathToFileURL(location) : new URL(location);
  if (url.protocol !== 'file:') throw new Error('LIBRARY_PROFILES_DRIVER must use a file URL');
  const binding = await import(url.href);
  if (typeof binding.createLibraryProfilesDriver !== 'function')
    throw new Error('Expected createLibraryProfilesDriver factory');
  driver = await binding.createLibraryProfilesDriver();
  fixture = await driver.fixture();
});

afterEach(async () => {
  const current = driver;
  driver = undefined!;
  fixture = undefined!;
  await current?.close();
});

const idempotencyKey = () => `"${randomUUID()}"`;
const body = (response: Response) => response.json() as Promise<Record<string, any>>;

function api(
  persona: LibraryProfilePersona,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  requestBody?: unknown,
  key?: string,
) {
  return driver.request(fixture, persona, method, path, requestBody, key ? { 'Idempotency-Key': key } : undefined);
}

async function requireRelease(scenario: ProfileReleaseScenario) {
  const result = await driver.compile(scenario);
  if (!result.valid) throw new Error(`Expected ${scenario} fixture to compile: ${JSON.stringify(result.errors)}`);
  expect(result.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
  return result;
}

async function publish(scenario: ProfileReleaseScenario) {
  const compiled = await requireRelease(scenario);
  const response = await api(
    'steward',
    'POST',
    '/v1/definitions/releases',
    { release: compiled.release },
    idempotencyKey(),
  );
  expect([200, 201]).toContain(response.status);
  expect(await body(response)).toEqual({ digest: compiled.digest });
  const reread = await api('anonymous', 'GET', `/v1/definitions/releases/${compiled.digest}`);
  expect(reread.status).toBe(200);
  expect(await body(reread)).toMatchObject({ digest: compiled.digest, release: compiled.release });
  return compiled;
}

async function active() {
  const response = await api('anonymous', 'GET', '/v1/definitions/active');
  expect(response.status).toBe(200);
  return (await body(response)) as { digest: string; head: number };
}

async function activate(digest: string, expectedHead?: number) {
  const before = await active();
  const response = await api(
    'steward',
    'POST',
    `/v1/definitions/releases/${digest}:activate`,
    { expected_head: expectedHead ?? before.head },
    idempotencyKey(),
  );
  expect(response.status).toBe(200);
  return body(response);
}

async function setupProfiles(scenario: ProfileReleaseScenario = 'profile-v1') {
  const compiled = await publish(scenario);
  await activate(compiled.digest);
  return compiled;
}

async function entry(subjectId: string, state: string, key = idempotencyKey(), current?: ProfileEntryGuard) {
  return api(
    'owner',
    'PUT',
    `/v1/libraryEntries/${subjectId}`,
    {
      state,
      ...(current === undefined ? {} : { revision: current.revision }),
      ...(current?.incarnationId == null ? {} : { incarnationId: current.incarnationId }),
    },
    key,
  );
}

async function entryGuard(subjectId: string): Promise<ProfileEntryGuard> {
  const response = await api('owner', 'GET', `/v1/libraryEntries/${subjectId}`);
  expect(response.status).toBe(200);
  return (await body(response)).libraryEntry;
}

function entryDeletePath(subjectId: string, current: ProfileEntryGuard) {
  const query = new URLSearchParams({ revision: String(current.revision) });
  if (current.incarnationId != null) query.set('incarnationId', current.incarnationId);
  return `/v1/libraryEntries/${subjectId}?${query}`;
}

async function session(input: Record<string, unknown>, key = idempotencyKey()) {
  return api('owner', 'POST', '/v1/progressSessions', input, key);
}

async function expectProblem(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(await body(response)).toMatchObject({ status, code, effect_status: 'not_applied' });
}

async function expectNoProfileMetadata(response: Response) {
  const text = JSON.stringify(await response.clone().json());
  for (const key of ['pin', 'profilePin', 'profileId', 'releaseDigest', 'acceptingType']) {
    expect(text).not.toContain(key);
  }
}

test('replaying an accepted entry preserves its original release pin', async () => {
  const first = await setupProfiles();
  const subjectId = await driver.provisionSubject(fixture, 'game');
  const key = idempotencyKey();
  const original = await entry(subjectId, 'planned', key);
  expect(original.status).toBe(201);
  const originalBody = await body(original);
  const second = await publish('profile-v2-changed-ids');
  await activate(second.digest);
  const replay = await entry(subjectId, 'planned', key);
  expect(replay.status).toBe(original.status);
  expect(await body(replay)).toEqual(originalBody);
  const afterReplay = await driver.inspect(fixture);
  expect(afterReplay.entries.find((row) => row.subjectId === subjectId)?.pin).toEqual({
    provenance: 'profile',
    releaseDigest: first.digest,
    acceptingType: expect.any(String),
    profileId: expect.any(String),
  });
  expect(afterReplay.receipts.find((receipt) => receipt.requestKey === key)?.digest).toEqual(expect.any(String));
});

test('definition publication is immutable and profile activation or rollback never changes fact pins', async () => {
  const first = await setupProfiles();
  const subjectId = await driver.provisionSubject(fixture, 'game');
  expect((await entry(subjectId, 'planned')).status).toBe(201);
  const before = await driver.inspect(fixture);
  const originalPin = before.entries.find((row) => row.subjectId === subjectId)?.pin;
  const oldHead = await active();
  await requireRelease('profile-v3-removed-ids');
  expect(await active()).toEqual(oldHead);

  const second = await publish('profile-v2-changed-ids');
  expect(await active()).toEqual(oldHead);
  await activate(second.digest, oldHead.head);
  expect((await active()).digest).toBe(second.digest);
  const afterChange = await driver.inspect(fixture);
  expect(afterChange.entries.find((row) => row.subjectId === subjectId)?.pin).toEqual(originalPin);

  await activate(first.digest, (await active()).head);
  expect((await active()).digest).toBe(first.digest);
  const afterRollback = await driver.inspect(fixture);
  expect(afterRollback.entries.find((row) => row.subjectId === subjectId)?.pin).toEqual(originalPin);

  const stale = await api(
    'steward',
    'POST',
    `/v1/definitions/releases/${second.digest}:activate`,
    { expected_head: oldHead.head },
    idempotencyKey(),
  );
  await expectProblem(stale, 409, 'stale_editorial_head');
});

test('game recipe and record profiles are data-only and bundled book and anime profiles stay valid', async () => {
  await setupProfiles('profile-fixture-verticals');
  for (const vertical of ['game', 'recipe', 'record', 'book', 'anime'] as const) {
    const subjectId = await driver.provisionSubject(fixture, vertical);
    const response = await entry(subjectId, 'planned');
    expect(response.status).toBe(201);
  }
  const rows = (await driver.inspect(fixture)).entries;
  expect(rows).toHaveLength(5);
  expect(new Set(rows.map((row) => row.pin?.profileId)).size).toBe(5);
  expect(rows.every((row) => row.pin?.provenance === 'profile')).toBe(true);
});

test('nearest complete inherited profile wins while incompatible repeated profile IDs fail compilation', async () => {
  const nearest = await driver.compile('profile-inheritance-nearest');
  expect(nearest.valid).toBe(true);
  if (nearest.valid) {
    const published = await api(
      'steward',
      'POST',
      '/v1/definitions/releases',
      { release: nearest.release },
      idempotencyKey(),
    );
    expect([200, 201]).toContain(published.status);
    const before = await active();
    await activate(nearest.digest, before.head);
    const subjectId = await driver.provisionSubject(fixture, 'inheritance-child');
    const acceptingType = await driver.readAcceptingType(fixture, subjectId);
    const compiledTypes = nearest.release.types as Record<string, { library?: { profileId: string } }>;
    const expectedProfileId = compiledTypes[acceptingType]?.library?.profileId;
    expect(expectedProfileId).toBeDefined();
    expect((await entry(subjectId, 'planned')).status).toBe(201);
    const row = (await driver.inspect(fixture)).entries.find((item) => item.subjectId === subjectId);
    expect(row?.pin).toMatchObject({ acceptingType, profileId: expectedProfileId, releaseDigest: nearest.digest });
  }

  const conflict = await driver.compile('profile-inheritance-conflict');
  expect(conflict.valid).toBe(false);
  if (!conflict.valid) expect(conflict.errors.length).toBeGreaterThan(0);
});

test('profile absence does not grant People or Concepts new profiled state values', async () => {
  await setupProfiles('profile-absent');
  for (const vertical of ['people', 'concept'] as const) {
    const subjectId = await driver.provisionSubject(fixture, vertical);
    const before = await driver.inspect(fixture);
    await expectProblem(await entry(subjectId, 'planned'), 422, 'unsupported_library_profile');
    const after = await driver.inspect(fixture);
    expect(after.entries).toEqual(before.entries);
    expect(after.receipts).toEqual(before.receipts);
  }
});

test('changed and removed IDs remain readable from their stored release and fail for fresh writes', async () => {
  const first = await setupProfiles();
  const changedIdSubject = await driver.provisionSubject(fixture, 'game');
  const removedIdSubject = await driver.provisionSubject(fixture, 'game');
  expect((await entry(changedIdSubject, 'in_progress')).status).toBe(201);
  expect((await entry(removedIdSubject, 'planned')).status).toBe(201);
  const firstEntries = (await driver.inspect(fixture)).entries;
  const changedIdPin = firstEntries.find((row) => row.subjectId === changedIdSubject)?.pin;
  const removedIdPin = firstEntries.find((row) => row.subjectId === removedIdSubject)?.pin;
  expect(changedIdPin?.releaseDigest).toBe(first.digest);
  expect(removedIdPin?.releaseDigest).toBe(first.digest);

  const changed = await publish('profile-v2-changed-ids');
  await activate(changed.digest);
  const changedRead = await api('owner', 'GET', `/v1/libraryEntries/${changedIdSubject}`);
  expect(changedRead.status).toBe(200);
  expect(await body(changedRead)).toMatchObject({ libraryEntry: { state: 'in_progress' } });
  expect((await driver.inspect(fixture)).entries.find((row) => row.subjectId === changedIdSubject)?.pin).toEqual(
    changedIdPin,
  );
  await expectProblem(await entry(changedIdSubject, 'in_progress'), 422, 'unsupported_library_profile');
  const newIdSubject = await driver.provisionSubject(fixture, 'game');
  expect((await entry(newIdSubject, 'reading')).status).toBe(201);
  expect(
    (await driver.inspect(fixture)).entries.find((row) => row.subjectId === newIdSubject)?.pin?.releaseDigest,
  ).toBe(changed.digest);

  const removed = await publish('profile-v3-removed-ids');
  await activate(removed.digest);
  const removedRead = await api('owner', 'GET', `/v1/libraryEntries/${removedIdSubject}`);
  expect(removedRead.status).toBe(200);
  expect(await body(removedRead)).toMatchObject({ libraryEntry: { state: 'planned' } });
  expect((await driver.inspect(fixture)).entries.find((row) => row.subjectId === removedIdSubject)?.pin).toEqual(
    removedIdPin,
  );
  await expectProblem(await entry(removedIdSubject, 'planned'), 422, 'unsupported_library_profile');
});

test('callers cannot supply an accepting profile as new fact metadata', async () => {
  await setupProfiles('profile-absent');
  const subjectId = await driver.provisionSubject(fixture, 'people');
  const before = await driver.inspect(fixture);
  const response = await api(
    'owner',
    'PUT',
    `/v1/libraryEntries/${subjectId}`,
    {
      state: 'planned',
      profilePin: {
        provenance: 'profile',
        releaseDigest: 'sha256:' + '0'.repeat(64),
        acceptingType: 'schema:Book',
        profileId: 'book.reading',
      },
    },
    idempotencyKey(),
  );
  await expectProblem(response, 400, 'invalid_request');
  expect((await driver.inspect(fixture)).entries).toEqual(before.entries);
});

test('fresh copy creation requires a declared kind', async () => {
  await setupProfiles('profile-fixture-verticals');
  const subjectId = await driver.provisionSubject(fixture, 'record');
  const before = await driver.inspect(fixture);
  const response = await api('owner', 'POST', '/v1/copies', { subjectId, status: 'owned' }, idempotencyKey());
  await expectProblem(response, 400, 'invalid_request');
  expect((await driver.inspect(fixture)).copies).toEqual(before.copies);
});

test('fresh state unit kind and status IDs are checked as profile data', async () => {
  await setupProfiles();
  const subjectId = await driver.provisionSubject(fixture, 'game');
  const before = await driver.inspect(fixture);
  await expectProblem(await entry(subjectId, 'not_declared_state'), 422, 'unsupported_library_profile');
  await expectProblem(
    await session({ subjectId, mode: 'scalar_amount', unit: 'not_declared_unit' }),
    422,
    'unsupported_library_profile',
  );
  await expectProblem(
    await api(
      'owner',
      'POST',
      '/v1/copies',
      {
        subjectId,
        kind: 'not_declared_kind',
        status: 'owned',
      },
      idempotencyKey(),
    ),
    422,
    'unsupported_library_profile',
  );
  await expectProblem(
    await api(
      'owner',
      'POST',
      '/v1/copies',
      {
        subjectId,
        kind: 'physical',
        status: 'not_declared_status',
      },
      idempotencyKey(),
    ),
    422,
    'unsupported_library_profile',
  );
  const after = await driver.inspect(fixture);
  expect(after.entries).toEqual(before.entries);
  expect(after.sessions).toEqual(before.sessions);
  expect(after.copies).toEqual(before.copies);
  expect(after.receipts).toEqual(before.receipts);
});

test('owner other anonymous and suspended personas use real authorization for private library facts', async () => {
  await setupProfiles();
  const subjectId = await driver.provisionSubject(fixture, 'game');
  expect((await entry(subjectId, 'planned')).status).toBe(201);
  const own = await api('owner', 'GET', `/v1/libraryEntries/${subjectId}`);
  expect(own.status).toBe(200);
  for (const persona of ['other', 'anonymous', 'suspended'] as const) {
    const denied = await api(persona, 'GET', `/v1/libraryEntries/${subjectId}`);
    expect([401, 403, 404]).toContain(denied.status);
    expect(JSON.stringify(await body(denied))).not.toContain('planned');
  }
});

test('authorized exact receipts replay before current subject membership validation and changed bodies conflict', async () => {
  await setupProfiles();
  const subjectId = await driver.provisionSubject(fixture, 'game');
  const key = idempotencyKey();
  const original = await entry(subjectId, 'planned', key);
  expect(original.status).toBe(201);
  const originalBody = await body(original);
  await driver.revokeSubjectRead(fixture, subjectId);

  const replay = await entry(subjectId, 'planned', key);
  expect(replay.status).toBe(original.status);
  expect(await body(replay)).toEqual(originalBody);
  await expectProblem(await entry(subjectId, 'completed', key), 422, 'idempotency_conflict');
});

test('release change preserves an authorized exact replay but current authorization revocation denies it', async () => {
  const first = await setupProfiles();
  const subjectId = await driver.provisionSubject(fixture, 'game');
  const key = idempotencyKey();
  const original = await entry(subjectId, 'planned', key);
  const originalBody = await body(original);
  const second = await publish('profile-v2-changed-ids');
  await activate(second.digest);
  const replay = await entry(subjectId, 'planned', key);
  expect(replay.status).toBe(original.status);
  expect(await body(replay)).toEqual(originalBody);
  expect((await driver.inspect(fixture)).entries.find((row) => row.subjectId === subjectId)?.pin?.releaseDigest).toBe(
    first.digest,
  );

  await driver.revoke(fixture, 'owner', 'library_entry:update', subjectId);
  const denied = await entry(subjectId, 'planned', key);
  expect([401, 403, 404]).toContain(denied.status);
  expect(JSON.stringify(await body(denied))).not.toContain(originalBody.libraryEntry?.state ?? 'planned');
});

test('numeric profile bounds compare decimal strings exactly and scalar percent alone caps at one hundred', async () => {
  await setupProfiles('profile-numeric-boundaries');
  const subjectId = await driver.provisionSubject(fixture, 'game');
  const scalar = await session({ subjectId, mode: 'scalar_amount', unit: 'percent', total: '100' });
  expect(scalar.status).toBe(201);
  const scalarId = (await body(scalar)).progressSession.id as string;
  expect(
    (await api('owner', 'POST', `/v1/progressSessions/${scalarId}:record`, { amount: '100' }, idempotencyKey())).status,
  ).toBe(200);

  const cursor = await session({ subjectId, mode: 'cursor_position', unit: 'percent' });
  expect(cursor.status).toBe(201);
  const cursorId = (await body(cursor)).progressSession.id as string;
  expect(
    (
      await api(
        'owner',
        'POST',
        `/v1/progressSessions/${cursorId}:record`,
        {
          locator: 'opaque:chapter-1',
          position: '1000.000001',
        },
        idempotencyKey(),
      )
    ).status,
  ).toBe(200);
  await expectProblem(
    await api('owner', 'POST', `/v1/progressSessions/${scalarId}:record`, { amount: '100.000001' }, idempotencyKey()),
    400,
    'invalid_request',
  );

  const bounded = await session({ subjectId, mode: 'scalar_amount', unit: 'page' });
  expect(bounded.status).toBe(201);
  const boundedId = (await body(bounded)).progressSession.id as string;
  expect(
    (
      await api(
        'owner',
        'POST',
        `/v1/progressSessions/${boundedId}:record`,
        {
          amount: '999999999999.999999',
        },
        idempotencyKey(),
      )
    ).status,
  ).toBe(200);
  await expectProblem(
    await api(
      'owner',
      'POST',
      `/v1/progressSessions/${boundedId}:record`,
      { amount: '1000000000000' },
      idempotencyKey(),
    ),
    400,
    'invalid_request',
  );
});

test('sparse completed-unit identity preserves exact opaque keys and never fills ordinal ranges', async () => {
  await setupProfiles('profile-fixture-verticals');
  const subjectId = await driver.provisionSubject(fixture, 'record');
  const created = await session({ subjectId, mode: 'completed_units', unit: 'track' });
  expect(created.status).toBe(201);
  const sessionId = (await body(created)).progressSession.id as string;
  const changed = await api(
    'owner',
    'POST',
    `/v1/progressSessions/${sessionId}:record`,
    { add: ['1', '3', '7'] },
    idempotencyKey(),
  );
  expect(changed.status).toBe(200);
  const units = await api('owner', 'GET', `/v1/progressSessions/${sessionId}/completedUnits?limit=100`);
  expect(units.status).toBe(200);
  expect(await body(units)).toMatchObject({ completedUnits: ['1', '3', '7'] });
  const inspect = await driver.inspect(fixture);
  expect(inspect.completedUnits.filter((row) => row.sessionId === sessionId).map((row) => row.unitId)).toEqual([
    '1',
    '3',
    '7',
  ]);
});

test('two holdings of one book edition keep independent copy IDs and update history', async () => {
  await setupProfiles('profile-fixture-verticals');
  const subjectId = await driver.provisionSubject(fixture, 'book-edition');
  const first = await api(
    'owner',
    'POST',
    '/v1/copies',
    { subjectId, kind: 'physical', status: 'owned' },
    idempotencyKey(),
  );
  const second = await api(
    'owner',
    'POST',
    '/v1/copies',
    { subjectId, kind: 'physical', status: 'owned' },
    idempotencyKey(),
  );
  expect(first.status).toBe(201);
  expect(second.status).toBe(201);
  const firstBody = await body(first);
  const secondBody = await body(second);
  expect(firstBody.copy.id).not.toBe(secondBody.copy.id);
  const copies = (await driver.inspect(fixture)).copies.filter((row) => row.subjectId === subjectId);
  expect(copies.map((row) => row.id).sort()).toEqual([firstBody.copy.id, secondBody.copy.id].sort());
  expect(copies.every((row) => row.pin?.provenance === 'profile')).toBe(true);
});

test('exclusive state does not create or couple independent labels sessions holdings or ratings', async () => {
  await setupProfiles('profile-fixture-verticals');
  const subjectId = await driver.provisionSubject(fixture, 'recipe');
  expect((await entry(subjectId, 'planned')).status).toBe(201);
  const label = await driver.addLabel(fixture, subjectId, 'vegetarian');
  expect([200, 201]).toContain(label.status);
  const rating = await driver.rateSubject(fixture, subjectId, 4);
  expect([200, 201]).toContain(rating.status);
  const sessionResponse = await session({ subjectId, mode: 'scalar_amount', unit: 'minute' });
  expect(sessionResponse.status).toBe(201);
  const copyResponse = await api(
    'owner',
    'POST',
    '/v1/copies',
    {
      subjectId,
      kind: 'physical',
      status: 'owned',
    },
    idempotencyKey(),
  );
  expect(copyResponse.status).toBe(201);
  const before = await driver.inspect(fixture);
  const row = before.entries.find((item) => item.subjectId === subjectId);
  expect(row?.state).toBe('planned');
  expect(before.independentLabels.length).toBe(1);
  expect(before.ratings.length).toBe(1);
  expect(before.sessions.filter((item) => item.subjectId === subjectId)).toHaveLength(1);
  expect(before.copies.filter((item) => item.subjectId === subjectId)).toHaveLength(1);

  const current = await entryGuard(subjectId);
  expect(row?.revision).toBe(current.revision);
  expect((await entry(subjectId, 'completed', idempotencyKey(), current)).status).toBe(200);
  const after = await driver.inspect(fixture);
  expect(after.independentLabels).toEqual(before.independentLabels);
  expect(after.ratings).toEqual(before.ratings);
  expect(after.sessions).toEqual(before.sessions);
  expect(after.copies).toEqual(before.copies);
});

test('import source declarations remain inert and create no provider adapter or import run', async () => {
  const compiled = await setupProfiles('profile-import-declaration-only');
  const before = await driver.inspect(fixture);
  expect(before.importRuns).toEqual([]);
  expect((await active()).digest).toBe(compiled.digest);
  expect((await driver.inspect(fixture)).importRuns).toEqual([]);
});

test('historic reads use their pinned release after head change and rollback', async () => {
  const first = await setupProfiles();
  const subjectId = await driver.provisionSubject(fixture, 'game');
  expect((await entry(subjectId, 'planned')).status).toBe(201);
  const original = await api('owner', 'GET', `/v1/libraryEntries/${subjectId}`);
  const originalBody = await body(original);
  const second = await publish('profile-v2-changed-ids');
  await activate(second.digest);
  const changedHeadRead = await api('owner', 'GET', `/v1/libraryEntries/${subjectId}`);
  expect(await body(changedHeadRead)).toEqual(originalBody);
  await activate(first.digest);
  const rolledBackRead = await api('owner', 'GET', `/v1/libraryEntries/${subjectId}`);
  expect(await body(rolledBackRead)).toEqual(originalBody);
  expect((await driver.inspect(fixture)).entries.find((row) => row.subjectId === subjectId)?.pin?.releaseDigest).toBe(
    first.digest,
  );
});

test('profile pins and hidden accepting types are absent from fact responses public collections and published logs', async () => {
  const first = await setupProfiles();
  const subjectId = await driver.provisionSubject(fixture, 'game');
  const entryResponse = await entry(subjectId, 'planned');
  expect(entryResponse.status).toBe(201);
  await expectNoProfileMetadata(entryResponse);
  const createdSession = await session({ subjectId, mode: 'scalar_amount', unit: 'minute', total: '123.5' });
  expect(createdSession.status).toBe(201);
  await expectNoProfileMetadata(createdSession);
  const sessionId = (await body(createdSession)).progressSession.id as string;
  const recordResponse = await api(
    'owner',
    'POST',
    `/v1/progressSessions/${sessionId}:record`,
    { amount: '42.25' },
    idempotencyKey(),
  );
  await expectNoProfileMetadata(recordResponse);
  const copy = await api(
    'owner',
    'POST',
    '/v1/copies',
    {
      subjectId,
      kind: 'physical',
      status: 'owned',
      note: 'private note',
    },
    idempotencyKey(),
  );
  expect(copy.status).toBe(201);
  await expectNoProfileMetadata(copy);
  const copyId = (await body(copy)).copy.id as string;
  await expectNoProfileMetadata(await api('owner', 'GET', `/v1/libraryEntries/${subjectId}`));
  await expectNoProfileMetadata(await api('owner', 'GET', `/v1/progressSessions/${sessionId}`));
  await expectNoProfileMetadata(await api('owner', 'GET', `/v1/copies/${copyId}`));
  const log = await api('owner', 'POST', '/v1/publishedLogs', { sessionId }, idempotencyKey());
  const logId = (await body(log)).publishedLog.id as string;
  const publicLog = await api('anonymous', 'GET', `/v1/publishedLogs/${logId}`);
  expect(publicLog.status).toBe(200);
  const publicLogText = JSON.stringify(await body(publicLog));
  expect(publicLogText).not.toContain('42.25');
  expect(publicLogText).not.toContain('123.5');
  for (const key of ['pin', 'profilePin', 'profileId', 'releaseDigest', 'acceptingType']) {
    expect(publicLogText).not.toContain(key);
  }

  const collection = await api(
    'owner',
    'POST',
    '/v1/collections',
    {
      title: 'Public subjects',
      visibility: 'public',
    },
    idempotencyKey(),
  );
  expect(collection.status).toBe(201);
  const collectionId = (await body(collection)).collection.id as string;
  expect(
    (
      await api(
        'owner',
        'POST',
        `/v1/collections/${collectionId}/members`,
        { target: { family: 'subject', id: subjectId } },
        idempotencyKey(),
      )
    ).status,
  ).toBe(201);
  const members = await api('anonymous', 'GET', `/v1/collections/${collectionId}/members?limit=20`);
  expect(members.status).toBe(200);
  const publicMembers = JSON.stringify(await body(members));
  expect(publicMembers).toContain(subjectId);
  expect(publicMembers).not.toContain('planned');
  expect(publicMembers).not.toContain('private note');
  for (const key of ['pin', 'profilePin', 'profileId', 'releaseDigest', 'acceptingType']) {
    expect(publicMembers).not.toContain(key);
  }

  for (const [path, privateValue] of [
    [`/v1/libraryEntries/${subjectId}`, 'planned'],
    [`/v1/progressSessions/${sessionId}`, '42.25'],
    [`/v1/copies/${copyId}`, 'private note'],
  ] as const) {
    const denied = await api('other', 'GET', path);
    expect([401, 403, 404]).toContain(denied.status);
    const deniedText = JSON.stringify(await body(denied));
    expect(deniedText).not.toContain(privateValue);
    for (const key of ['pin', 'profilePin', 'profileId', 'releaseDigest', 'acceptingType']) {
      expect(deniedText).not.toContain(key);
    }
  }
  const inspected = await driver.inspect(fixture);
  for (const event of inspected.events) {
    const eventText = JSON.stringify(event);
    for (const key of ['pin', 'profilePin', 'profileId', 'releaseDigest', 'acceptingType']) {
      expect(eventText).not.toContain(key);
    }
  }
  for (const receipt of inspected.receipts) {
    const receiptText = JSON.stringify(receipt.response);
    for (const key of ['pin', 'profilePin', 'profileId', 'releaseDigest', 'acceptingType']) {
      expect(receiptText).not.toContain(key);
    }
  }
  expect((await driver.inspect(fixture)).entries.find((row) => row.subjectId === subjectId)?.pin?.releaseDigest).toBe(
    first.digest,
  );
});

test('profile writes perform one bounded lookup across three unrelated fact scales', async () => {
  await setupProfiles();
  const subjectId = await driver.provisionSubject(fixture, 'game');
  const measurements: {
    statements: number;
    rowsRead: number;
    rowsWritten: number;
    bytesRead: number;
    bytesWritten: number;
  }[] = [];
  for (const count of [64, 512, 4096]) {
    await driver.ensureUnrelatedFacts(fixture, count);
    const measured = await driver.measure(() => entry(subjectId, 'planned'));
    expect([200, 201]).toContain(measured.value.status);
    measurements.push(measured.sql);
  }
  expect(measurements[1]!.statements).toBe(measurements[0]!.statements);
  expect(measurements[2]!.statements).toBe(measurements[0]!.statements);
  expect(measurements[1]!.rowsRead).toBe(measurements[0]!.rowsRead);
  expect(measurements[2]!.rowsRead).toBe(measurements[0]!.rowsRead);
  expect(measurements[1]!.rowsWritten).toBe(measurements[0]!.rowsWritten);
  expect(measurements[2]!.rowsWritten).toBe(measurements[0]!.rowsWritten);
  expect(measurements[1]!.bytesRead).toBe(measurements[0]!.bytesRead);
  expect(measurements[2]!.bytesRead).toBe(measurements[0]!.bytesRead);
  expect(measurements[1]!.bytesWritten).toBe(measurements[0]!.bytesWritten);
  expect(measurements[2]!.bytesWritten).toBe(measurements[0]!.bytesWritten);
});

test('ten and one hundred profile manifests stay inside canonical release caps without owner catalogue copies', async () => {
  for (const [scenario, expected] of [
    ['profile-manifests-10', 10],
    ['profile-manifests-100', 100],
  ] as const) {
    const compiled = await requireRelease(scenario);
    const activeBefore = await active();
    const published = await api(
      'steward',
      'POST',
      '/v1/definitions/releases',
      { release: compiled.release },
      idempotencyKey(),
    );
    expect([200, 201]).toContain(published.status);
    const stats = await driver.inspectRelease(fixture, compiled.digest);
    expect(stats.canonicalBytes).toBeLessThanOrEqual(4 * 1024 * 1024);
    expect(stats.typeCount).toBeLessThanOrEqual(1_024);
    expect(stats.propertyCount).toBeLessThanOrEqual(4_096);
    expect(stats.profileRegistryBytes).toBeGreaterThan(0);
    expect(await active()).toEqual(activeBefore);
    expect(stats.typeCount).toBeGreaterThanOrEqual(expected * 3);
    expect(stats.propertyCount).toBeGreaterThanOrEqual(expected * 12);

    await activate(compiled.digest, activeBefore.head);
    expect((await active()).digest).toBe(compiled.digest);

    const subjectId = await driver.provisionSubject(fixture, 'game');
    const measured = await driver.measure(() => entry(subjectId, 'planned'));
    expect([200, 201]).toContain(measured.value.status);
    expect(measured.sql.rowsWritten).toBeLessThanOrEqual(8);
  }
  expect((await driver.inspect(fixture)).entries.every((row) => row.pin?.provenance === 'profile')).toBe(true);
});

test('unprofiled readable subjects accept labels without default state but reject new state progress and holding', async () => {
  await setupProfiles('profile-absent');
  const subjectId = await driver.provisionSubject(fixture, 'people');
  expect((await driver.addLabel(fixture, subjectId, 'unprofiled-label')).status).toBe(200);
  const before = await driver.inspect(fixture);
  expect(before.independentLabels.length).toBeGreaterThan(0);
  await expectProblem(await entry(subjectId, 'planned'), 422, 'unsupported_library_profile');
  await expectProblem(
    await session({ subjectId, mode: 'scalar_amount', unit: 'page' }),
    422,
    'unsupported_library_profile',
  );
  await expectProblem(
    await api('owner', 'POST', '/v1/copies', { subjectId, kind: 'physical', status: 'owned' }, idempotencyKey()),
    422,
    'unsupported_library_profile',
  );
  const after = await driver.inspect(fixture);
  for (const field of ['entries', 'sessions', 'copies', 'receipts', 'events', 'independentLabels'] as const)
    expect(after[field]).toEqual(before[field]);
});

test('removed profile values remain pinned and readable and their owner can clear them without reacceptance', async () => {
  await setupProfiles();
  const subjectId = await driver.provisionSubject(fixture, 'game');
  expect((await entry(subjectId, 'planned')).status).toBe(201);
  const before = (await driver.inspect(fixture)).entries.find((row) => row.subjectId === subjectId)!;
  const captured = await entryGuard(subjectId);
  expect(captured.revision).toBe(before.revision);
  await setupProfiles('profile-v3-removed-ids');
  expect((await api('owner', 'GET', `/v1/libraryEntries/${subjectId}`)).status).toBe(200);
  expect((await driver.inspect(fixture)).entries.find((row) => row.subjectId === subjectId)).toEqual(before);
  await expectProblem(await entry(subjectId, 'planned'), 422, 'unsupported_library_profile');
  const removed = await api('owner', 'DELETE', entryDeletePath(subjectId, captured), undefined, idempotencyKey());
  expect(removed.status).toBe(204);
  expect(await removed.text()).toBe('');
  expect((await api('owner', 'GET', `/v1/libraryEntries/${subjectId}`)).status).toBe(404);
});

test('removing a profile preserves historic state progress and holding pins while permitting own clear and delete', async () => {
  await setupProfiles('profile-fixture-verticals');
  const subjectId = await driver.provisionSubject(fixture, 'recipe');
  expect((await entry(subjectId, 'planned')).status).toBe(201);
  const progress = await session({ subjectId, mode: 'scalar_amount', unit: 'minute' });
  expect(progress.status).toBe(201);
  const progressId = (await body(progress)).progressSession.id as string;
  const holding = await api(
    'owner',
    'POST',
    '/v1/copies',
    { subjectId, kind: 'physical', status: 'owned' },
    idempotencyKey(),
  );
  expect(holding.status).toBe(201);
  const copyId = (await body(holding)).copy.id as string;
  const before = await driver.inspect(fixture);
  const state = before.entries.find((row) => row.subjectId === subjectId)!;
  const captured = await entryGuard(subjectId);
  expect(captured.revision).toBe(state.revision);
  await setupProfiles('profile-absent');
  const absent = await driver.inspect(fixture);
  for (const field of ['entries', 'sessions', 'copies'] as const) expect(absent[field]).toEqual(before[field]);
  for (const path of [`/v1/libraryEntries/${subjectId}`, `/v1/progressSessions/${progressId}`, `/v1/copies/${copyId}`])
    expect((await api('owner', 'GET', path)).status).toBe(200);
  await expectProblem(
    await entry(subjectId, 'planned', idempotencyKey(), captured),
    422,
    'unsupported_library_profile',
  );
  await expectProblem(
    await session({ subjectId, mode: 'scalar_amount', unit: 'minute' }),
    422,
    'unsupported_library_profile',
  );
  await expectProblem(
    await api('owner', 'POST', '/v1/copies', { subjectId, kind: 'physical', status: 'owned' }, idempotencyKey()),
    422,
    'unsupported_library_profile',
  );
  const rejected = await driver.inspect(fixture);
  for (const field of ['entries', 'sessions', 'copies', 'receipts', 'events'] as const)
    expect(rejected[field]).toEqual(absent[field]);
  expect((await api('other', 'DELETE', `/v1/copies/${copyId}`, undefined, idempotencyKey())).status).toBe(404);
  expect(await driver.inspect(fixture)).toEqual(rejected);
  const removed = await api('owner', 'DELETE', entryDeletePath(subjectId, captured), undefined, idempotencyKey());
  expect(removed.status).toBe(204);
  expect(await removed.text()).toBe('');
  expect((await api('owner', 'DELETE', `/v1/copies/${copyId}`, undefined, idempotencyKey())).status).toBe(204);
  expect((await api('owner', 'GET', `/v1/libraryEntries/${subjectId}`)).status).toBe(404);
  expect((await api('owner', 'GET', `/v1/copies/${copyId}`)).status).toBe(404);
  expect((await driver.inspect(fixture)).sessions).toEqual(before.sessions);
});
