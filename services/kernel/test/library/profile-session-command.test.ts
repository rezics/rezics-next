import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import pg from 'pg';
import { compileCatalogue } from '@rezics/definitions/compile';
import {
  fixture,
  libraryLabels,
  libraryProfile,
  unitData,
} from '../../../../packages/definitions/test/support/library-profiles.ts';
import { GrantDeniedError } from '../../src/access/contract/errors.ts';
import { LibraryNotFoundError } from '../../src/library/command-support.ts';
import changePage from '../../src/library/progress-store-change-page.sql';
import unitPage from '../../src/library/progress-store-unit-page.sql';
import { routeOf } from '../../src/route/route.ts';
import { accountToken } from '../support/admitted-access.ts';
import {
  createProfileEntryFixture,
  entryKey,
  entryTypes,
  type NativeProfileFixture,
} from './support/profile-entry-fixture.ts';

const scopes = [
  'account:read',
  'account:update',
  'subject:read',
  'progress_session:create',
  'progress_session:read',
  'progress_session:list',
  'progress_session:update',
];
const title =
  'native sessions admit declared mode unit data with exact bounds pin immutable creation meaning and preserve sparse identities';
let native: NativeProfileFixture;
let commands: ReturnType<typeof import('../../src/library/sessions.ts').createSessionCommands>;
let owner: Awaited<ReturnType<NativeProfileFixture['identity']>>;
let other: typeof owner;
let reader: pg.Pool;
let digest: string;
let replacement: string;
let removed: string;
const path = (id: string) => `/v1/progressSessions/${id}`;
const create = (subjectId: string, mode = 'scalar_amount', unit = 'page', extra = {}) => ({
  subjectId,
  mode,
  unit,
  ...extra,
});

// Extend source data here; no release, policy, subject or current-type surrogate.
async function compileSessions(changed: boolean, absent = false) {
  const profile = libraryProfile(changed ? 'fixture.sessions.next' : 'fixture.sessions');
  const scalar = [
    {
      ...unitData('seed-tray.v2'),
      minimum: '0.100001',
      maximum: '999999999999.999998',
      precision: 6,
      totalPolicy: 'required',
    },
    { ...unitData('minute'), minimum: '1.25', maximum: '9.75', precision: 2 },
    { ...unitData('no-total'), totalPolicy: 'forbidden' },
    unitData('percent'),
    unitData('metre'),
    unitData('gram'),
    unitData('point'),
    { id: 'page', identity: { kind: 'none' }, structure: { kind: 'none' } },
  ];
  profile.progress.allowed = [
    { mode: 'scalar_amount', units: changed ? scalar.filter((u) => u.id !== 'seed-tray.v2') : scalar },
    {
      mode: 'cursor_position',
      units: [
        { ...unitData('percent', 'cursor_position'), maximum: '500', precision: 3 },
        { ...unitData('marker.v2', 'cursor_position'), maximum: '900' },
        { id: 'chapter', identity: { kind: 'none' }, structure: { kind: 'none' } },
      ],
    },
    {
      mode: 'completed_units',
      units: [unitData('plot-key.v2', 'completed_units'), unitData('episode', 'completed_units')],
    },
  ];
  const recipe = libraryProfile('fixture.scalar-only', 'percent');
  recipe.progress.allowed[0].units[0].maximum = '200';
  const record = libraryProfile('fixture.no-progress');
  delete record.progress;
  const input = fixture(profile);
  const schema = JSON.parse(input.schemas['fixture.yaml']!);
  schema.version = absent ? 'sessions-removed' : changed ? 'sessions-next' : 'sessions';
  if (absent) {
    delete schema.classes.Parent.annotations;
    delete schema.classes.Root.annotations;
  }
  schema.classes.Recipe = { class_uri: entryTypes.recipe, annotations: { library: recipe } };
  schema.classes.Record = { class_uri: entryTypes.record, ...(changed ? {} : { annotations: { library: record } }) };
  input.schemas['fixture.yaml'] = JSON.stringify(schema);
  for (const [key, text] of Object.entries(input.presentation)) {
    const labels = JSON.parse(text);
    if (absent) {
      delete labels.libraryProfiles[profile.id];
      delete labels.libraryProfiles['fixture.root'];
    }
    const locale = key.split('/')[1] as Parameters<typeof libraryLabels>[1];
    Object.assign(labels.types, { [entryTypes.recipe]: 'recipe', [entryTypes.record]: 'record' });
    for (const p of [recipe, ...(changed ? [] : [record])]) labels.libraryProfiles[p.id] = libraryLabels(p, locale);
    input.presentation[key] = JSON.stringify(labels);
  }
  return compileCatalogue(input);
}

beforeAll(async () => {
  native = await createProfileEntryFixture();
  reader = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    options: '-c default_transaction_read_only=on',
  });
  const { createSessionCommands } = await import('../../src/library/sessions.ts');
  commands = createSessionCommands(native);
  owner = await native.identity(scopes);
  other = await native.identity(scopes);
  await json(await native.send('steward', 'POST', '/v1/platform/exposure/reading_progress:open'), 200);
  digest = await native.publish(await compileSessions(false));
  replacement = await native.publish(await compileSessions(true));
  removed = await native.publish(await compileSessions(true, true));
}, 120_000);
beforeEach(async () => {
  await native.activate(digest);
});
afterAll(async () => {
  await Promise.all([native?.close(), reader?.end()]);
});

async function json(response: Response, status: number) {
  const body = await response.json();
  expect({ status: response.status, body }).toEqual({ status, body: expect.any(Object) });
  privateFree(body);
  return body;
}
function privateFree(value: unknown) {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    const fields =
      'pin library_profile_pin libraryProfilePin provenance releaseDigest acceptingType profileId typeId typeSourceId';
    expect([...fields.split(' '), 'sourcePartition', 'sourceEpoch', 'sourcePosition']).not.toContain(key);
    privateFree(child);
  }
}
async function problem(response: Response, status: number, code: string, effect = 'not_applied') {
  const body = await json(response, status);
  expect(body.code).toBe(code);
  expect(body.effect_status).toBe(effect);
  expect(JSON.stringify(body)).not.toContain('ex:');
  expect(JSON.stringify(body)).not.toContain('fixture.sessions');
  expect(body).not.toHaveProperty('progressSession');
}
const send = (method: string, url: string, body?: unknown, key = entryKey(), bearer = owner.bearer) =>
  native.send(bearer, method, url, body, key);
async function start(subjectId: string, mode = 'scalar_amount', unit = 'page', extra = {}, key = entryKey()) {
  const response = await send('POST', '/v1/progressSessions', create(subjectId, mode, unit, extra), key);
  return (await json(response, 201)).progressSession;
}
async function fact(id: string) {
  const rows = (await native.inspect(owner.actor.accountId)).sessions.filter(({ row }) => row.session_id === id);
  expect(rows).toHaveLength(1);
  return rows[0]!.row;
}
const pin = () => ({
  provenance: 'profile',
  releaseDigest: digest,
  acceptingType: entryTypes.game,
  profileId: 'fixture.sessions',
});
async function contents(id: string) {
  const client = await reader.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const args = { route: routeOf(id)!, session_id: id, limit: 20_001 };
    const units = await unitPage.run(client, { ...args, has_cursor: false, after_unit_id: '' });
    const changes = await changePage.run(client, { ...args, after_change_no: 0 });
    await client.query('COMMIT');
    return { units, changes };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
async function noEffects(body: () => Promise<unknown>, accountId = owner.actor.accountId, id?: string) {
  const before = await native.inspect(accountId);
  const history = id ? await contents(id) : null;
  const own = accountId === owner.actor.accountId ? null : await native.inspect(owner.actor.accountId);
  await body();
  expect(await native.inspect(accountId)).toEqual(before);
  if (id && history) expect(await contents(id)).toEqual(history);
  if (own) expect(await native.inspect(owner.actor.accountId)).toEqual(own);
}
function noSessionEffects(id: string, accountId = owner.actor.accountId) {
  return (body: () => Promise<unknown>) => noEffects(body, accountId, id);
}
async function rejectCreate(input: unknown, status = 400, code = 'invalid_request') {
  await noEffects(async () => {
    await problem(await send('POST', '/v1/progressSessions', input), status, code);
  });
}
async function rejectRecord(id: string, revision: number, value: object) {
  await noSessionEffects(id)(async () => {
    await problem(await send('POST', `${path(id)}:record`, { revision, ...value }), 400, 'invalid_request');
  });
}
async function record(id: string, revision: number, value: object, key = entryKey()) {
  return (await json(await send('POST', `${path(id)}:record`, { revision, ...value }, key), 200)).progressSession;
}
function independentFacts(before: Awaited<ReturnType<NativeProfileFixture['inspect']>>, after: typeof before) {
  for (const key of ['entries', 'copies', 'entitlements', 'follows'] as const) expect(after[key]).toEqual(before[key]);
}

test('native session writes resolve the accepted release after current profile replacement and preserve the session algorithm', async () => {
  const subject = await native.createSubject('game');
  expect((await native.send(owner.bearer, 'GET', `/v1/subjects/${subject}`)).status).toBe(200);
  const s = await start(subject);
  expect(s).toMatchObject({ mode: 'scalar_amount', unit: 'page', state: 'active', revision: 1 });
  expect((await fact(s.id)).library_profile_pin).toEqual(pin());
  await native.activate(replacement);
  const r = await commands.recordProgress(owner.actor, s.id, { revision: 1, amount: '12.000001' }, entryKey());
  expect(r.value.amount).toBe('12.000001');
  expect(r.value.total).toBeNull();
  expect((await fact(s.id)).library_profile_pin).toEqual(pin());
  expect((await contents(s.id)).changes.map((c) => c.intent)).toEqual([{ amount: '12.000001' }]);
  await expect(commands.readSession(other.actor, s.id)).rejects.toBeInstanceOf(LibraryNotFoundError);
  await rejectRecord(s.id, 2, { amount: '01' });
});

test(title, async () => {
  const subject = await native.createSubject('game');
  const before = await native.inspect(owner.actor.accountId);
  const input = create(subject, 'scalar_amount', 'seed-tray.v2', { total: '999999999999.999998' });
  const first = await commands.startSession(owner.actor, input, entryKey());
  expect(first.replayed).toBe(false);
  expect(String(first.value.unit)).toBe('seed-tray.v2');
  expect((await fact(first.value.id)).library_profile_pin).toEqual(pin());
  const reread = await start(subject, 'scalar_amount', 'seed-tray.v2', { total: '999999999999.999998' });
  expect(reread.id).not.toBe(first.value.id);
  expect(reread).toMatchObject({
    subjectId: subject,
    mode: 'scalar_amount',
    unit: 'seed-tray.v2',
    amount: null,
    state: 'active',
  });
  expect((await fact(reread.id)).library_profile_pin).toEqual(pin());
  expect((await commands.listSessions(owner.actor, subject)).sessions.map((s) => s.id).sort()).toEqual(
    [first.value.id, reread.id].sort(),
  );
  const amount = '999999999999.999997';
  const updated = await commands.recordProgress(owner.actor, first.value.id, { revision: 1, amount }, entryKey());
  expect(updated.value.amount).toBe(amount);
  expect((await contents(first.value.id)).changes.map((c) => c.intent)).toEqual([{ amount }]);
  expect((await commands.readSession(owner.actor, reread.id)).amount).toBeNull();
  independentFacts(before, await native.inspect(owner.actor.accountId));
});

test('restoring a retired completion recovers its original completion and accepted progress', async () => {
  const subject = await native.createSubject('game');
  const occurrence = await start(subject, 'scalar_amount', 'seed-tray.v2');
  await commands.recordProgress(owner.actor, occurrence.id, { revision: 1, amount: '7' }, entryKey());
  const completed = await commands.completeSession(owner.actor, occurrence.id, { revision: 2 }, entryKey());
  const stamp = (await fact(occurrence.id)).completion_seq;
  expect(stamp).toBeGreaterThan(0);
  await commands.retireSession(owner.actor, occurrence.id, { revision: 3 }, entryKey());
  expect((await fact(occurrence.id)).completion_seq).toBeNull();
  expect((await send('GET', path(occurrence.id))).status).toBe(404);
  const base = '/v1/accounts/' + owner.actor.accountId + '/trash';
  const page = await json(await send('GET', base), 200);
  const ticket = page.items.find((row: { kind: string }) => row.kind === 'library_session').ticket;
  await json(await send('POST', base + '/' + ticket + '/restore'), 200);
  expect(await commands.readSession(owner.actor, occurrence.id)).toMatchObject({
    id: occurrence.id,
    state: 'completed',
    revision: 5,
    completedAt: completed.value.completedAt,
    amount: '7',
  });
  expect((await fact(occurrence.id)).library_profile_pin).toEqual(pin());
  const restored = (await fact(occurrence.id)).completion_seq;
  expect(restored).toBeGreaterThan(stamp);
  expect((await send('GET', base + '/' + ticket)).status).toBe(404);

  // An imported reading has earlier dates but enters the owner's live completion order now.
  const startedAt = '2001-01-01T00:00:00Z';
  const completedAt = '2001-01-02T00:00:00Z';
  const imported = await commands.startSession(
    owner.actor,
    create(subject),
    entryKey(),
    undefined,
    { sourceTimes: { startedAt, lastChangedAt: startedAt }, version: null },
  );
  const key = entryKey();
  const finish = () =>
    commands.completeSession(owner.actor, imported.value.id, { revision: 1 }, key, undefined, {
      completedAt,
      lastChangedAt: completedAt,
    });
  const applied = await finish();
  expect(Date.parse(applied.value.completedAt!)).toBe(Date.parse(completedAt));
  const importedStamp = (await fact(imported.value.id)).completion_seq;
  expect(importedStamp).toBeGreaterThan(restored);
  expect((await finish()).replayed).toBe(true);
  expect((await fact(imported.value.id)).completion_seq).toBe(importedStamp);
});

test('guarded session starts serialize the first occurrence and replay only with current history access', async () => {
  const subject = await native.createSubject('game');
  const endpoint = '/v1/progressSessions';
  const guarded = { ...create(subject), onlyIfNoHistory: true };
  const withoutList = await accountToken({
    ...owner.actor,
    scopes: scopes.filter((scope) => scope !== 'progress_session:list'),
  });
  await problem(await send('POST', endpoint, guarded, entryKey(), withoutList), 403, 'forbidden');
  const attempts = await Promise.all(
    [entryKey(), entryKey()].map(async (key) => ({ key, response: await send('POST', endpoint, guarded, key) })),
  );
  attempts.sort((a, b) => a.response.status - b.response.status);
  const accepted = attempts[0]!;
  const receipt = await json(accepted.response, 201);
  await problem(attempts[1]!.response, 409, 'conflict');
  const { id, revision } = receipt.progressSession;
  expect((await fact(id)).library_profile_pin).toEqual(pin());
  const completion = { revision, onlyIfNoOtherHistory: true };
  const journal = { revision: 0, finishDate: { year: 2024, month: 6, day: 15 }, onlyIfNoOtherHistory: true };
  const finishKey = entryKey();
  const journalKey = entryKey();
  const finish = (bearer = owner.bearer) => send('POST', `${path(id)}:complete`, completion, finishKey, bearer);
  const save = (bearer = owner.bearer) => send('PATCH', `${path(id)}/journal`, journal, journalKey, bearer);
  const finished = await json(await finish(), 200);
  const saved = await json(await save(), 200);
  expect(saved.journal).toEqual({ sessionId: id, revision: 1, changed: true });
  await rejectCreate(guarded, 409, 'conflict');
  expect((await commands.listSessions(owner.actor, subject)).sessions).toMatchObject([{ id, state: 'completed' }]);
  const reread = await start(subject);
  expect(reread.id).not.toBe(id);
  await noEffects(async () => {
    await problem(await send('POST', endpoint, guarded, accepted.key, withoutList), 403, 'forbidden');
    await problem(await finish(withoutList), 403, 'forbidden');
    await problem(await save(withoutList), 403, 'forbidden');
    await problem(await send('POST', endpoint, create(subject), accepted.key), 422, 'idempotency_conflict');
    await problem(await send('POST', `${path(id)}:complete`, { revision }, finishKey), 422, 'idempotency_conflict');
    const unguarded = { revision: journal.revision, finishDate: journal.finishDate };
    await problem(await send('PATCH', `${path(id)}/journal`, unguarded, journalKey), 422, 'idempotency_conflict');
    expect(await json(await send('POST', endpoint, guarded, accepted.key), 201)).toEqual(receipt);
    expect(await json(await finish(), 200)).toEqual(finished);
    expect(await json(await save(), 200)).toEqual(saved);
  });

  const second = await json(await send('POST', endpoint, guarded, entryKey(), other.bearer), 201);
  const abandoned = await commands.abandonSession(other.actor, second.progressSession.id, { revision: 1 }, entryKey());
  await problem(await send('POST', endpoint, guarded, entryKey(), other.bearer), 409, 'conflict');
  await commands.retireSession(other.actor, abandoned.value.id, { revision: abandoned.value.revision }, entryKey());
  const retry = await json(await send('POST', endpoint, guarded, entryKey(), other.bearer), 201);
  expect(retry.progressSession.id).not.toBe(abandoned.value.id);
});

test('guarded starts on different progress heads serialize on their shared edition', async () => {
  const work = await native.createSubject('game');
  const edition = await native.createSubject('game');
  const direct = { ...create(edition), onlyIfNoHistory: true };
  const linked = { ...create(work), versionSubjectId: edition, onlyIfNoHistory: true };
  const responses = await Promise.all([direct, linked].map((body) => send('POST', '/v1/progressSessions', body)));
  expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
  await problem(
    responses.find(({ status }) => status === 409)!,
    409,
    'conflict',
  );
});

test('edition and linked version history block each other, including after an interrupted import', async () => {
  const work = await native.createSubject('game');
  const edition = await native.createSubject('game');
  const endpoint = '/v1/progressSessions';
  const linked = { ...create(work), versionSubjectId: edition };
  const guarded = { ...create(edition), onlyIfNoHistory: true };
  const page = `${endpoint}?subjectId=${edition}`;
  const checked = `${page}&checkHistory=VERSION`;
  await json(await send('POST', endpoint, linked, entryKey(), other.bearer), 201);
  const empty = { progressSessions: [], next: null };
  expect(await json(await native.send(other.bearer, 'GET', page), 200)).toEqual(empty);
  const linkedHistory = await json(await native.send(other.bearer, 'GET', checked), 200);
  expect(linkedHistory).toEqual({ ...empty, hasVersionHistory: true });
  await problem(await send('POST', endpoint, guarded, entryKey(), other.bearer), 409, 'conflict');

  expect(await json(await send('GET', checked), 200)).toEqual({ ...empty, hasVersionHistory: false });
  const { id, revision } = (await json(await send('POST', endpoint, guarded), 201)).progressSession;
  await rejectCreate({ ...linked, onlyIfNoHistory: true }, 409, 'conflict');
  const exactPage = await json(await send('GET', page), 200);
  expect(exactPage.progressSessions).toMatchObject([{ id }]);
  await json(await send('POST', endpoint, linked), 201);
  expect(await json(await send('GET', checked), 200)).toEqual({ ...exactPage, hasVersionHistory: true });
  const complete = `${path(id)}:complete`;
  await problem(await send('POST', complete, { revision, onlyIfNoOtherHistory: true }), 409, 'conflict');
  await json(await send('POST', complete, { revision }), 200);
  const patch = { revision: 0, finishDate: { year: 2024, month: 6, day: 15 }, onlyIfNoOtherHistory: true };
  await problem(await send('PATCH', `${path(id)}/journal`, patch), 409, 'conflict');
  expect(await commands.readSessionJournal(owner.actor, id)).toMatchObject({ revision: 0, finishDate: null });
});

test('a redirected subject needs a new canonical choice for a guarded start', async () => {
  const targets = [
    await native.createHomeSubject('game', native.owner),
    await native.createHomeSubject('game', native.owner),
  ].sort();
  const canonical = targets[0]!;
  const selected = targets[1]!;
  await native.admitSubjectMerge(canonical, selected);
  await rejectCreate({ ...create(selected), onlyIfNoHistory: true }, 409, 'conflict');
  const session = await start(canonical, 'scalar_amount', 'page', { onlyIfNoHistory: true });
  expect(session.subjectId).toBe(canonical);
}, 120_000);

test('fresh active profile admission rejects missing capabilities and pairs without legacy fallback', async () => {
  const game = await native.createSubject('game');
  const recipe = await native.createSubject('recipe');
  const recordSubject = await native.createSubject('record');
  const unprofiled = await native.createSubject('unprofiled');
  expect((await native.send(owner.bearer, 'GET', `/v1/subjects/${unprofiled}`)).status).toBe(200);
  for (const input of [
    create(unprofiled),
    create(recordSubject),
    create(recipe, 'cursor_position', 'percent'),
    create(game, 'scalar_amount', 'unknown-unit'),
    create(game, 'cursor_position', 'minute'),
  ])
    await rejectCreate(input, 422, 'unsupported_library_profile');
  await native.activate(replacement);
  await rejectCreate(create(game, 'scalar_amount', 'seed-tray.v2', { total: '9' }), 422, 'unsupported_library_profile');
});

test('malformed shapes caller pins and totals on other modes are invalid requests without effects', async () => {
  const subject = await native.createSubject('game');
  for (const input of [
    null,
    [],
    { ...create(subject), unit: 7 },
    { ...create(subject), onlyIfNoHistory: false },
    { ...create(subject), pin: pin() },
    { ...create(subject), library_profile_pin: pin() },
    { ...create(subject), libraryProfilePin: pin() },
    { ...create(subject), provenance: 'profile' },
    { ...create(subject), profileId: 'fixture.sessions' },
    { ...create(subject), releaseDigest: digest },
    { ...create(subject), acceptingType: entryTypes.game },
    create(subject, 'cursor_position', 'percent', { total: '1' }),
    create(subject, 'completed_units', 'episode', { total: '1' }),
  ])
    await rejectCreate(input);
});

test('scalar metadata checks total separately from amount using exact decimal bounds and precision', async () => {
  const subject = await native.createSubject('game');
  // Adjacent values here collapse if compared through Number.
  for (const total of ['0.100000', '999999999999.999999', '1000000000000', '1.0000001'])
    await rejectCreate(create(subject, 'scalar_amount', 'seed-tray.v2', { total }));
  for (const unit of ['seed-tray.v2', 'no-total']) {
    const extra = unit === 'no-total' ? { total: '1' } : {};
    await rejectCreate(create(subject, 'scalar_amount', unit, extra));
  }
  await rejectCreate(create(subject, 'scalar_amount', 'seed-tray.v2', { total: null }));
  const bounded = await start(subject, 'scalar_amount', 'minute', { total: '9.75' });
  for (const amount of ['1.24', '9.76', '1.251', '0', '-1', '1e1', '01.25'])
    await rejectRecord(bounded.id, 1, { amount });
  for (const total of ['1.24', '9.76', '1.251'])
    await rejectCreate(create(subject, 'scalar_amount', 'minute', { total }));
  expect((await record(bounded.id, 1, { amount: '1.25' })).amount).toBe('1.25');
  expect((await record(bounded.id, 2, { amount: '9.75' })).amount).toBe('9.75');
  const optional = await start(subject, 'scalar_amount', 'minute');
  expect(optional.total).toBeNull();
  expect((await start(subject, 'scalar_amount', 'no-total')).total).toBeNull();
  const exact = await start(subject, 'scalar_amount', 'seed-tray.v2', { total: '999999999999.999998' });
  expect((await record(exact.id, 1, { amount: '0.100001' })).amount).toBe('0.100001');
  expect((await record(exact.id, 2, { amount: '999999999999.999998' })).amount).toBe('999999999999.999998');
});

test('absent precision and total policy keep parser bounds while percent bounds belong to pair metadata', async () => {
  const subject = await native.createSubject('game');
  const defaults = await start(subject, 'scalar_amount', 'page', { total: '999999999999.999999' });
  expect((await record(defaults.id, 1, { amount: '999999999999.999999' })).amount).toBe('999999999999.999999');
  expect((await start(subject)).total).toBeNull();
  for (const amount of ['1000000000000', '0.0000001']) await rejectRecord(defaults.id, 2, { amount });
  const percent = await start(subject, 'scalar_amount', 'percent', { total: '100' });
  expect((await record(percent.id, 1, { amount: '100' })).amount).toBe('100');
  await rejectRecord(percent.id, 2, { amount: '100.000001' });
  await rejectCreate(create(subject, 'scalar_amount', 'percent', { total: '100.000001' }));
  const recipe = await native.createSubject('recipe');
  const extended = await start(recipe, 'scalar_amount', 'percent', { total: '200' });
  expect((await record(extended.id, 1, { amount: '101' })).amount).toBe('101');
  const cursor = await start(subject, 'cursor_position', 'percent');
  expect((await record(cursor.id, 1, { locator: 'opaque:bookmark', position: '101.001' })).position).toBe('101.001');
  for (const value of [
    { locator: 'x', position: '500.001' },
    { locator: 'x', position: '101.0001' },
    { locator: 'x'.repeat(257), position: '1' },
  ])
    await rejectRecord(cursor.id, 2, { ...value });
  const marker = await start(subject, 'cursor_position', 'marker.v2');
  const direct = await commands.recordProgress(
    owner.actor,
    marker.id,
    { revision: 1, locator: 'opaque', position: '899.000001' },
    entryKey(),
  );
  expect(direct.value.position).toBe('899.000001');
  expect((await contents(marker.id)).changes.map((c) => c.intent)).toEqual([
    { locator: 'opaque', position: '899.000001' },
  ]);
  await rejectCreate(create(subject, 'cursor_position', 'chapter', { total: '1' }));
});

test('same profile sparse records retain exact opaque identities duplicate noops removals and truthful history', async () => {
  const subject = await native.createSubject('game');
  const before = await native.inspect(owner.actor.accountId);
  const s = await start(subject, 'completed_units', 'plot-key.v2');
  const opaque = 'A_opaque:~plot.v2-0007';
  const first = await commands.recordProgress(
    owner.actor,
    s.id,
    { revision: 1, add: ['7', '1', '3', opaque] },
    entryKey(),
  );
  expect(first.value.completedUnitCount).toBe(4);
  const initial = await contents(s.id);
  expect(initial.units.map((u) => u.unitId)).toEqual(['1', '3', '7', opaque]);
  expect(initial.changes.map((c) => c.intent)).toEqual([{ add: ['1', '3', '7', opaque] }]);
  expect((await record(s.id, 2, { add: ['3', opaque] })).completedUnitCount).toBe(4);
  expect((await record(s.id, 3, { remove: ['2', opaque] })).completedUnitCount).toBe(3);
  expect((await record(s.id, 4, { remove: ['2'] })).completedUnitCount).toBe(3);
  const stored = await contents(s.id);
  expect(stored.units.map((u) => u.unitId)).toEqual(['1', '3', '7']);
  expect(stored.units).toEqual(initial.units.filter((u) => u.unitId !== opaque));
  expect(stored.changes.map((c) => c.intent)).toEqual([
    { add: ['1', '3', '7', opaque] },
    { add: ['3', opaque] },
    { remove: ['2', opaque] },
    { remove: ['2'] },
  ]);
  expect((await commands.listUnits(owner.actor, s.id)).units.map((u) => u.unitId)).toEqual(['1', '3', '7']);
  expect((await commands.listChanges(owner.actor, s.id)).changes.map((c) => c.intent)).toEqual(
    stored.changes.map((c) => c.intent),
  );
  expect((await json(await send('GET', `${path(s.id)}/completedUnits`), 200)).completedUnits).toEqual(['1', '3', '7']);
  privateFree(await json(await send('GET', `${path(s.id)}/changes`), 200));
  for (const value of [
    { add: ['x', 'x'] },
    { add: ['x'], remove: ['x'] },
    { add: ['bad/key'] },
    { add: ['x'.repeat(129)] },
    { add: Array.from({ length: 101 }, (_, i) => `key${i}`) },
    { add: ['x'], structureRevision: 'invented' },
  ])
    await rejectRecord(s.id, 5, { ...value });
  const maxKey = 'x'.repeat(128);
  expect((await record(s.id, 5, { add: [maxKey] })).completedUnitCount).toBe(4);
  const historical = await contents(s.id);
  const creation = await fact(s.id);
  for (const head of [replacement, digest]) {
    await native.activate(head);
    expect(await contents(s.id)).toEqual(historical);
    expect(await fact(s.id)).toEqual(creation);
  }
  const reread = await start(subject, 'completed_units', 'plot-key.v2');
  expect(reread.id).not.toBe(s.id);
  expect((await contents(reread.id)).units).toEqual([]);
  independentFacts(before, await native.inspect(owner.actor.accountId));
});

test('native sparse cardinality stays capped at twenty thousand across bounded records', async () => {
  const subject = await native.createSubject('game');
  const s = await start(subject, 'completed_units', 'episode');
  for (let batch = 0; batch < 200; batch++) {
    const add = Array.from({ length: 100 }, (_, i) => `key-${batch * 100 + i}`);
    const result = await commands.recordProgress(owner.actor, s.id, { revision: batch + 1, add }, entryKey());
    expect(result.value.completedUnitCount).toBe((batch + 1) * 100);
  }
  expect((await contents(s.id)).units).toHaveLength(20_000);
  await rejectRecord(s.id, 201, { add: ['overflow'] });
  expect((await record(s.id, 201, { add: ['key-0'] })).completedUnitCount).toBe(20000);
}, 120_000);

test('authorized receipts survive profile replacement removal hide and rollback without changing creation meaning', async () => {
  const subject = await native.createSubject('game');
  const startKey = entryKey();
  const input = create(subject, 'scalar_amount', 'page', { total: '9' });
  const original = await json(await send('POST', '/v1/progressSessions', input, startKey), 201);
  const s = original.progressSession;
  const recordKey = entryKey();
  const intent = { revision: 1, amount: '1.123456' };
  const recorded = await json(await send('POST', `${path(s.id)}:record`, intent, recordKey), 200);
  const stored = await fact(s.id);
  const history = await contents(s.id);
  for (const head of [replacement, removed, digest, replacement]) {
    await native.activate(head);
    await noSessionEffects(s.id)(async () => {
      expect(await json(await send('POST', '/v1/progressSessions', input, startKey), 201)).toEqual(original);
      expect(await json(await send('POST', `${path(s.id)}:record`, intent, recordKey), 200)).toEqual(recorded);
      await problem(
        await send('POST', '/v1/progressSessions', { ...input, total: '8' }, startKey),
        422,
        'idempotency_conflict',
      );
      await problem(
        await send('POST', `${path(s.id)}:record`, { ...intent, amount: '1.123457' }, recordKey),
        422,
        'idempotency_conflict',
      );
    });
    expect(await fact(s.id)).toEqual(stored);
    expect(await contents(s.id)).toEqual(history);
    expect((await json(await send('GET', path(s.id)), 200)).progressSession).toEqual(recorded.progressSession);
  }
  await json(
    await native.send('steward', 'POST', `/v1/subjects/${subject}:hide`, { reason: 'Native receipt concealment' }),
    200,
  );
  await noSessionEffects(s.id)(async () => {
    expect(await json(await send('POST', '/v1/progressSessions', input, startKey), 201)).toEqual(original);
    expect(await json(await send('POST', `${path(s.id)}:record`, intent, recordKey), 200)).toEqual(recorded);
    await problem(await send('POST', '/v1/progressSessions', input), 404, 'not_found');
    expect((await commands.readSession(owner.actor, s.id)).amount).toBe('1.123456');
  });
});

test('native guards conceal sessions and source failures and fence old receipts before replay', async () => {
  const subject = await native.createSubject('game');
  const hidden = await native.createSubject('game');
  await json(
    await native.send('steward', 'POST', `/v1/subjects/${hidden}:hide`, { reason: 'Native source concealment' }),
    200,
  );
  const s = await start(subject);
  for (const source of [hidden, native.unknownSubject()])
    await noEffects(async () => {
      await problem(await send('POST', '/v1/progressSessions', create(source)), 404, 'not_found');
    });
  for (const suffix of ['', '/completedUnits', '/changes']) {
    await noSessionEffects(
      s.id,
      other.actor.accountId,
    )(async () => {
      const read = await send('GET', path(s.id) + suffix, undefined, entryKey(), other.bearer);
      await problem(read, 404, 'not_found', 'not_applicable');
    });
    const anonymous = await native.send('anonymous', 'GET', path(s.id) + suffix);
    expect([401, 404]).toContain(anonymous.status);
    privateFree(await anonymous.json());
  }
  await noSessionEffects(
    s.id,
    other.actor.accountId,
  )(async () => {
    await problem(
      await send('POST', `${path(s.id)}:record`, { revision: 1, amount: '1' }, entryKey(), other.bearer),
      404,
      'not_found',
    );
  });
  await expect(commands.listUnits(other.actor, s.id)).rejects.toBeInstanceOf(LibraryNotFoundError);
  for (const fence of ['scope', 'suspension', 'authn'] as const) {
    const actor = await native.identity(scopes);
    const key = entryKey();
    const input = create(subject);
    const response = await json(await send('POST', '/v1/progressSessions', input, key, actor.bearer), 201);
    const id = response.progressSession.id;
    const recordKey = entryKey();
    const value = { revision: 1, amount: '1' };
    await json(await send('POST', `${path(id)}:record`, value, recordKey, actor.bearer), 200);
    let bearer = actor.bearer;
    if (fence === 'scope')
      bearer = await accountToken({
        accountId: actor.actor.accountId,
        clientId: actor.actor.clientId,
        scopes: ['subject:read', 'progress_session:read'],
      });
    if (fence === 'suspension') await native.suspend(actor.actor.accountId);
    if (fence === 'authn') await native.revokeIdentity(actor.actor.accountId);
    await noSessionEffects(
      id,
      actor.actor.accountId,
    )(async () => {
      for (const [url, body, receipt] of [
        ['/v1/progressSessions', input, key],
        [`${path(id)}:record`, value, recordKey],
      ] as const) {
        const denied = await send('POST', url, body, receipt, bearer);
        expect([401, 403, 404]).toContain(denied.status);
        const bodyDenied = await denied.json();
        privateFree(bodyDenied);
        expect(bodyDenied).not.toHaveProperty('progressSession');
      }
    });
    if (fence === 'suspension')
      await expect(commands.readSession(actor.actor, id)).rejects.toBeInstanceOf(GrantDeniedError);
  }
  const limited = await native.identity(['subject:read']);
  await noEffects(async () => {
    const denied = await send('POST', '/v1/progressSessions', create(subject), entryKey(), limited.bearer);
    expect([403, 404]).toContain(denied.status);
    privateFree(await denied.json());
    await expect(commands.startSession(limited.actor, create(subject), entryKey())).rejects.toBeDefined();
  }, limited.actor.accountId);
});

// Additional opt-in owner-detail cases; the existing BASIC/privacy oracles above remain unchanged.
async function presentationHead(dimension?: string) {
  const profile = libraryProfile('fixture.presentation');
  profile.progress.allowed = [
    {
      mode: 'scalar_amount',
      units: [
        {
          ...unitData('page'),
          maximum: '10',
          precision: 0,
          ...(dimension === undefined ? {} : { dimension }),
        },
      ],
    },
  ];
  const input = fixture(profile);
  const schema = JSON.parse(input.schemas['fixture.yaml']!);
  schema.version = dimension ?? 'presentation-rename';
  input.schemas['fixture.yaml'] = JSON.stringify(schema);
  for (const [key, text] of Object.entries(input.presentation)) {
    const labels = JSON.parse(text);
    labels.libraryProfiles[profile.id].units.scalar_amount.page = 'new sheet';
    input.presentation[key] = JSON.stringify(labels);
  }
  return native.publish(await compileCatalogue(input));
}

test('Owner session detail exposes exact resolved historic display and advisory current recording rules without private pins current-label fallback or progress conversion', async () => {
  const subject = await native.createSubject('game');
  const s = await start(subject, 'scalar_amount', 'page', { total: '999' });
  await record(s.id, 1, { amount: '950' });
  const original = await fact(s.id);
  const history = await contents(s.id);
  await native.activate(await presentationHead());
  await noSessionEffects(s.id)(async () => {
    const basic = (await json(await send('GET', path(s.id)), 200)).progressSession;
    expect(basic).not.toHaveProperty('presentation');
    const full = (await json(await send('GET', `${path(s.id)}?view=FULL`), 200)).progressSession;
    expect(full).not.toHaveProperty('presentation');
    const response = await send('GET', `${path(s.id)}?presentation=FULL`);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const detail = (await json(response, 200)).progressSession;
    const { presentation, ...raw } = detail;
    expect(raw).toEqual(basic);
    expect(presentation).toMatchObject({
      meaning: 'known',
      unitLabel: 'page',
      unitLabelLanguage: 'en',
      structure: 'unverified',
      recording: { state: 'supported', inputRules: { min: '0', max: '10', step: '1', total: 'optional' } },
    });
    expect(presentation.unitLabel).not.toBe('new sheet');
    expect(presentation.unitCountForms).toHaveProperty('other');
  });
  await problem(
    await send('POST', `${path(s.id)}:record`, { revision: 2, amount: '11' }),
    422,
    'unsupported_library_profile',
  );
  expect(await fact(s.id)).toEqual(original);
  expect(await contents(s.id)).toEqual(history);
  await native.activate(await presentationHead('duration'));
  await noSessionEffects(s.id)(async () => {
    const p = (await json(await send('GET', `${path(s.id)}?presentation=FULL`), 200)).progressSession.presentation;
    expect(p).toMatchObject({ meaning: 'known', unitLabel: 'page', recording: { state: 'unsupported' } });
    await problem(
      await send('POST', `${path(s.id)}:record`, { revision: 2, amount: '1' }),
      422,
      'unsupported_library_profile',
    );
  });
  await native.activate(removed);
  await noSessionEffects(s.id)(async () => {
    const p = (await json(await send('GET', `${path(s.id)}?presentation=FULL`), 200)).progressSession.presentation;
    expect(p).toMatchObject({ meaning: 'known', unitLabel: 'page', recording: { state: 'unsupported' } });
  });
  await json(
    await native.send('steward', 'POST', `/v1/subjects/${subject}:hide`, { reason: 'Presentation source concealment' }),
    200,
  );
  await noSessionEffects(s.id)(async () => {
    const detail = (await json(await send('GET', `${path(s.id)}?presentation=FULL&view=FULL`), 200)).progressSession;
    expect(detail.subject).toBeNull();
    expect(detail.presentation).toMatchObject({
      meaning: 'known',
      unitLabel: 'page',
      recording: { state: 'unavailable' },
    });
    expect(detail.amount).toBe('950');
    expect(detail.total).toBe('999');
  });
  await json(await send('POST', `${path(s.id)}:complete`, { revision: 2 }), 200);
});

test('opt-in owner presentation conceals private reads while preserving scope and revoked-reader denials', async () => {
  const subject = await native.createSubject('game');
  const s = await start(subject);
  const url = `${path(s.id)}?presentation=FULL&view=FULL`;
  await noSessionEffects(
    s.id,
    other.actor.accountId,
  )(async () => {
    await problem(await send('GET', url, undefined, entryKey(), other.bearer), 404, 'not_found', 'not_applicable');
    const anonymous = await native.send('anonymous', 'GET', url);
    expect([401, 404]).toContain(anonymous.status);
    privateFree(await anonymous.json());
  });
  const limited = await accountToken({
    accountId: owner.actor.accountId,
    clientId: owner.actor.clientId,
    scopes: ['subject:read'],
  });
  await noSessionEffects(s.id)(async () => {
    const response = await send('GET', url, undefined, entryKey(), limited);
    await problem(response, 403, 'forbidden', 'not_applicable');
    expect(response.headers.get('www-authenticate')).toContain('insufficient_scope');
  });
  for (const fence of ['suspension', 'authn'] as const) {
    const identity = await native.identity(scopes);
    const own = (
      await json(await send('POST', '/v1/progressSessions', create(subject), entryKey(), identity.bearer), 201)
    ).progressSession;
    if (fence === 'suspension') await native.suspend(identity.actor.accountId);
    else await native.revokeIdentity(identity.actor.accountId);
    await noEffects(async () => {
      const response = await send('GET', `${path(own.id)}?presentation=FULL`, undefined, entryKey(), identity.bearer);
      expect([401, 404]).toContain(response.status);
      const body = await response.json();
      privateFree(body);
      expect(body).not.toHaveProperty('progressSession');
    }, identity.actor.accountId);
  }
});

test('native opt-in missing immutable release and transient current source remain distinct and sparse keys stay exact', async () => {
  const subject = await native.createSubject('game');
  const s = await start(subject, 'completed_units', 'episode');
  await record(s.id, 1, { add: ['1', '3', '7'] });
  const query = native.pool.query;
  // Read-only persistence fault at the native exact-release lookup, including its cache-existence probe.
  native.pool.query = function (...args: unknown[]) {
    const text = typeof args[0] === 'string' ? args[0] : ((args[0] as { text?: string })?.text ?? '');
    if (/definitions-(?:read|exists)\.sql/.test(text)) return Promise.resolve({ rows: [], rowCount: 0 });
    return Reflect.apply(query, native.pool, args);
  } as typeof query;
  try {
    await noSessionEffects(s.id)(async () => {
      const detail = (await json(await send('GET', `${path(s.id)}?presentation=FULL`), 200)).progressSession;
      expect(detail.presentation).toEqual({
        meaning: 'unavailable',
        structure: 'unverified',
        recording: { state: 'unavailable' },
      });
      expect(detail.completedUnitCount).toBe(3);
    });
  } finally {
    native.pool.query = query;
  }
  const { deriveAccess } = await import('../../src/access/derived-access.ts');
  const { AccessUnavailableError } = await import('../../src/access/unavailable.ts');
  const { createSessionCommands } = await import('../../src/library/sessions.ts');
  const access = deriveAccess(native.access, {
    async prepare(actor, action, resource, context) {
      if (action === 'subject:read') throw new AccessUnavailableError('overloaded');
      return native.access.prepare?.(actor, action, resource, context);
    },
  });
  const unavailable = createSessionCommands({ ...native, access });
  await noSessionEffects(s.id)(async () => {
    const p = await unavailable.readPresentedSession(owner.actor, s.id, async (_, presentation) => presentation);
    expect(p).toMatchObject({ meaning: 'known', unitLabel: 'episode', recording: { state: 'unavailable' } });
    expect((await contents(s.id)).units.map((row) => row.unitId)).toEqual(['1', '3', '7']);
  });
});

test('native current pair removal and hidden version summary preserve the original session meaning independently', async () => {
  const subject = await native.createSubject('game');
  const version = await native.createSubject('game');
  const s = await start(subject, 'scalar_amount', 'seed-tray.v2', { total: '5', versionSubjectId: version });
  await native.activate(replacement);
  await json(
    await native.send('steward', 'POST', `/v1/subjects/${version}:hide`, {
      reason: 'Independent version disclosure',
    }),
    200,
  );
  await noSessionEffects(s.id)(async () => {
    const detail = (await json(await send('GET', `${path(s.id)}?presentation=FULL&view=FULL`), 200)).progressSession;
    expect(detail.subject).not.toBeNull();
    expect(detail.versionSubject).toBeNull();
    expect(detail.versionSubjectId).toBe(version);
    expect(detail.total).toBe('5');
    expect(detail.amount).toBeNull();
    expect(detail.presentation).toMatchObject({
      meaning: 'known',
      unitLabel: 'seed-tray.v2',
      structure: 'unverified',
      recording: { state: 'unsupported' },
    });
  });
});

test('native maximum measures repeat corrections and clear while an acknowledged receipt survives presentation failure', async () => {
  const subjectId = await native.createSubject('game');
  const units = ['page', 'seed-tray.v2', 'minute', 'no-total', 'percent', 'metre', 'gram', 'point'];
  const input = {
    subjectId,
    mode: 'scalar_amount',
    unit: units[0]!,
    additionalMeasures: units.slice(1).map((unit) => ({
      unit,
      ...(unit === 'seed-tray.v2' ? { total: '9' } : {}),
    })),
  };
  const started = await commands.startSession(owner.actor, input, entryKey());
  let current = started.value;
  for (const amount of ['2', '3']) {
    for (const measureId of units) {
      current = (
        await commands.recordProgress(
          owner.actor,
          current.id,
          { revision: current.revision, measureId, amount },
          entryKey(),
        )
      ).value;
    }
  }
  expect(current.measures).toHaveLength(8);
  expect(current.measures!.map((measure) => measure.amount)).toEqual(Array(8).fill('3'));
  const key = entryKey();
  const intent = { revision: current.revision, measureId: 'point', amount: '3' };
  const acknowledged = await commands.recordProgress(owner.actor, current.id, intent, key);
  await expect(
    commands.readPresentedSession(owner.actor, current.id, async () => {
      throw new Error('current presentation failed');
    }),
  ).rejects.toThrow('current presentation failed');
  await expect(
    commands.readPresentedSession(owner.actor, current.id, async () => {
      await native.activate(replacement);
      return 'rendered against the previous current profile';
    }),
  ).rejects.toMatchObject({ code: 'semantic_not_ready' });
  await native.activate(digest);
  const cleared = await commands.recordProgress(
    owner.actor,
    current.id,
    { revision: acknowledged.value.revision, clear: true },
    entryKey(),
  );
  expect(cleared.value.measures!.every((measure) => measure.amount === null)).toBe(true);
  expect(await commands.recordProgress(owner.actor, current.id, intent, key)).toEqual({
    ...acknowledged,
    replayed: true,
  });
  expect((await commands.readSession(owner.actor, current.id)).revision).toBe(cleared.value.revision);
});

test('native source replacement during preparation cannot admit the original meaning', async () => {
  const { ProgressConflictError } = await import('../../src/library/sessions.ts');
  const subjectId = await native.createSubject('game');
  const query = native.pool.query;
  let replaced = false;
  native.pool.query = function (...args: unknown[]) {
    const sql = typeof args[0] === 'string' ? args[0] : ((args[0] as { text?: string })?.text ?? '');
    const result = Reflect.apply(query, native.pool, args);
    if (!replaced && /definitions-active\.sql/.test(sql)) {
      replaced = true;
      return Promise.resolve(result).then(async (rows) => {
        // The released first observation keeps its original head; the second sees the replacement.
        await native.activate(replacement);
        return rows;
      });
    }
    return result;
  } as typeof query;
  try {
    await noEffects(async () => {
      await expect(
        commands.startSession(
          owner.actor,
          create(subjectId, 'scalar_amount', 'seed-tray.v2', { total: '5' }),
          entryKey(),
        ),
      ).rejects.toBeInstanceOf(ProgressConflictError);
    });
    expect(replaced).toBe(true);
  } finally {
    native.pool.query = query;
  }
});
