import { afterAll, beforeAll, expect, test } from 'bun:test';
import pg from 'pg';
import { compileCatalogue } from '@rezics/definitions/compile';
import { fixture, libraryLabels } from '../../../../packages/definitions/test/support/library-profiles.ts';
import { createCopyCommands } from '../../src/library/copies.ts';
import rawFacts from '../../src/library/collection-source-native-facts.sql';
import { readOwnerFactVersion } from '../../src/library/owner-fact-version.ts';
import { authenticateAccount } from '../support/admitted-access.ts';
import { deadlineFor } from '../../src/request/deadline.ts';
import { routeOf } from '../../src/route/route.ts';
import { createProfileEntryFixture, entryKey, type NativeProfileFixture } from './support/profile-entry-fixture.ts';

const scopes = [
  'subject:read',
  'copy:create',
  'copy:update',
  'copy:delete',
  'copy:read',
  'copy:list',
  'account:delete',
];
const now = Date.now();
let f: NativeProfileFixture;
let reader: pg.Pool;
let originalDigest: string;
let owner: Awaited<ReturnType<NativeProfileFixture['identity']>>;
let commands: ReturnType<typeof createCopyCommands>;
const clock = () => new Date(now);

beforeAll(async () => {
  f = await createProfileEntryFixture({ clock });
  owner = await f.identity(scopes, 4095);
  commands = createCopyCommands({ pool: f.pool, access: f.access, tokens: f.tokens, clock });
  reader = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    options: '-c default_transaction_read_only=on',
  });
  const profile = {
    id: 'fixture.copy-retention-native',
    copies: { kinds: [{ id: 'installation', statuses: [{ id: 'licensed' }] }] },
  };
  const input = fixture(profile);
  const schema = JSON.parse(input.schemas['fixture.yaml']!);
  schema.classes.Record = { class_uri: 'ex:Record', annotations: { library: profile } };
  input.schemas['fixture.yaml'] = JSON.stringify(schema);
  for (const [key, text] of Object.entries(input.presentation)) {
    const labels = JSON.parse(text);
    labels.types['ex:Record'] = 'record';
    labels.libraryProfiles[profile.id] = libraryLabels(
      profile,
      key.split('/')[1] as Parameters<typeof libraryLabels>[1],
    );
    input.presentation[key] = JSON.stringify(labels);
  }
  originalDigest = await f.publish(await compileCatalogue(input));
  await f.activate(originalDigest);
  const rollback = await made();
  const beforeRollback = await f.inspect(owner.actor.accountId);
  await f.pool.query(`CREATE FUNCTION library.reject_copy_retention_fixture() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'fixture copy retention rollback'; END $$;
    CREATE TRIGGER reject_copy_retention_fixture BEFORE UPDATE ON library.copy FOR EACH ROW
    WHEN (NEW.copy_id='${rollback.value.id}'::uuid) EXECUTE FUNCTION library.reject_copy_retention_fixture()`);
  try {
    await expect(clear(rollback)).rejects.toThrow('fixture copy retention rollback');
    expect(await f.inspect(owner.actor.accountId)).toEqual(beforeRollback);
  } finally {
    await f.pool.query(
      'DROP TRIGGER reject_copy_retention_fixture ON library.copy; DROP FUNCTION library.reject_copy_retention_fixture()',
    );
  }
}, 120_000);
afterAll(async () => {
  await reader?.end();
  await f?.close();
});

async function made(person = owner, vertical: 'game' | 'record' = 'game') {
  person.actor = await authenticateAccount(f.access, { pool: f.pool, deadline: deadlineFor(30_000) }, person.actor);
  const subjectId = await f.createSubject(vertical);
  return commands.createCopy(
    person.actor,
    {
      subjectId,
      kind: 'installation',
      status: 'licensed',
      note: 'private original',
      source: 'original shop',
      purchase: 'other',
      acquiredOn: '2020-02-29',
      location: 'original shelf',
    },
    entryKey(),
  );
}
async function row(id: string) {
  return (
    await reader.query('SELECT to_jsonb(c) AS value FROM library.copy c WHERE route=$1 AND copy_id=$2', [
      routeOf(id),
      id,
    ])
  ).rows[0]?.value;
}
async function head() {
  return (
    await reader.query('SELECT generation::text FROM library.fact_source_head WHERE route=$1 AND account_id=$2', [
      routeOf(owner.actor.accountId),
      owner.actor.accountId,
    ])
  ).rows[0]?.generation;
}
async function clear(copy: Awaited<ReturnType<typeof made>>, key = entryKey()) {
  owner.actor = await authenticateAccount(f.access, { pool: f.pool, deadline: deadlineFor(30_000) }, owner.actor);
  const deleted = await commands.deleteCopy(owner.actor, copy.value.id, copy.value.revision, key);
  return { deleted, body: { deletionId: deleted.transactionId, revision: copy.value.revision + 1 }, key };
}
async function restore(id: string, body: { deletionId: string; revision: number }, key = entryKey()) {
  owner.actor = await authenticateAccount(f.access, { pool: f.pool, deadline: deadlineFor(30_000) }, owner.actor);
  return commands.restoreCopy(owner.actor, id, body, key);
}

test('Undo keeps the retained original subject when its current identity redirects', async () => {
  const subjects = [await f.createSubject('game'), await f.createSubject('game')].sort();
  const terminal = subjects[0]!;
  const original = subjects[1]!;
  const copy = await commands.createCopy(
    owner.actor,
    { subjectId: original, kind: 'installation', status: 'licensed' },
    entryKey(),
  );
  const deletion = await clear(copy);
  const merged = await f.send('steward', 'POST', '/v1/subjects:merge', { subjects: [original, terminal] });
  expect(merged.status).toBe(200);

  await expect(restore(copy.value.id, deletion.body)).rejects.toMatchObject({ name: 'LibraryNotFoundError' });
  expect(await row(copy.value.id)).toMatchObject({
    subject_id: original,
    deletion_id: deletion.body.deletionId,
    revision: deletion.body.revision,
  });
});

test('native exact copies retain original pins/times, suppress live facts, and replay only under current authorization', async () => {
  const copy = await made();
  const sibling = await commands.createCopy(
    owner.actor,
    { subjectId: copy.value.subjectId, kind: 'installation', status: 'licensed' },
    entryKey(),
  );
  const before = await row(copy.value.id),
    liveSibling = await row(sibling.value.id),
    generation = BigInt(await head());
  const d1 = await clear(copy);
  expect(BigInt(await head())).toBe(generation + 1n);
  expect(await row(copy.value.id)).toMatchObject({
    subject_id: before.subject_id,
    library_profile_pin: before.library_profile_pin,
    purchase: 'other',
    revision: before.revision + 1,
    deletion_id: d1.body.deletionId,
    note: before.note,
  });
  expect(await row(sibling.value.id)).toEqual(liveSibling);
  const liveFacts = await rawFacts.run(reader, {
    route: routeOf(owner.actor.accountId)!,
    account_id: owner.actor.accountId,
    after_subject: null,
    after_fact: null,
    limit: 100,
    driver: 'copy',
  });
  expect(liveFacts.some((fact) => fact.factId === copy.value.id)).toBe(false);
  expect(liveFacts.some((fact) => fact.factId === sibling.value.id)).toBe(true);
  expect(await readOwnerFactVersion(reader, owner.actor.accountId)).toBe(generation + 1n);
  await expect(commands.readCopy(owner.actor, copy.value.id)).rejects.toMatchObject({ name: 'LibraryNotFoundError' });
  expect(
    (await commands.listCopies(owner.actor, { subjectId: copy.value.subjectId })).copies.map((copy) => copy.id),
  ).toEqual([sibling.value.id]);
  expect((await f.send(owner.bearer, 'GET', `/v1/copies/${copy.value.id}`)).status).toBe(404);
  const path = `/v1/copies/${copy.value.id}:restore`;
  const other = await f.identity(scopes);
  const unscoped = await f.identity(['subject:read']);
  for (const [bearer, status] of [
    [other.bearer, 404],
    [unscoped.bearer, 403],
    ['', 401],
  ] as const) {
    const response = await f.send(bearer, 'POST', path, d1.body);
    expect(response.status).toBe(status);
    expect(await response.text()).not.toContain('private original');
  }
  for (const body of [{ ...d1.body, note: 'smuggle' }, { revision: d1.body.revision }, { ...d1.body, revision: '2' }])
    expect((await f.send(owner.bearer, 'POST', path, body)).status).toBe(422);
  await expect(restore(copy.value.id, { ...d1.body, deletionId: entryKey() })).rejects.toMatchObject({
    code: 'copy_restore_stale',
  });
  // The active profile retires the accepted kind; clear and Undo still use the immutable original pin.
  await f.activate(f.replacementDigest);
  const undoKey = entryKey();
  const undo = await restore(copy.value.id, d1.body, undoKey);
  expect(undo.value).toMatchObject({
    ...copy.value,
    revision: d1.body.revision + 1,
    transactionId: undo.transactionId,
  });
  expect(await row(copy.value.id)).toMatchObject({
    library_profile_pin: before.library_profile_pin,
    purchase: 'other',
    created_at: before.created_at,
    updated_at: before.updated_at,
    deletion_id: null,
  });
  await expect(restore(copy.value.id, d1.body)).rejects.toMatchObject({ code: 'copy_restore_occupied' });
  const d3 = await clear(undo);
  const hidden = await f.send('steward', 'POST', `/v1/subjects/${copy.value.subjectId}:hide`, {
    reason: 'retention source controls',
  });
  expect(hidden.status).toBe(200);
  const snapshot = await f.inspect(owner.actor.accountId);
  await expect(restore(copy.value.id, d3.body)).rejects.toMatchObject({ name: 'LibraryNotFoundError' });
  expect(await commands.deleteCopy(owner.actor, copy.value.id, copy.value.revision, d1.key)).toEqual({
    ...d1.deleted,
    replayed: true,
  });
  expect(await restore(copy.value.id, d1.body, undoKey)).toEqual({ ...undo, replayed: true });
  expect(await f.inspect(owner.actor.accountId)).toEqual(snapshot);
  // Old bearers and retained native Actors lose replay authority on real revocation/suspension.
  const revoked = await f.identity(scopes),
    suspended = await f.identity(scopes);
  await f.activate(originalDigest);
  for (const person of [revoked, suspended]) {
    const item = await made(person);
    const key = entryKey();
    await commands.deleteCopy(person.actor, item.value.id, item.value.revision, key);
    if (person === revoked) await f.revokeIdentity(person.actor.accountId);
    else await f.suspend(person.actor.accountId);
    await expect(commands.deleteCopy(person.actor, item.value.id, item.value.revision, key)).rejects.toBeInstanceOf(
      Error,
    );
    expect(
      (await f.send(person.bearer, 'DELETE', `/v1/copies/${item.value.id}?revision=1`, undefined, key)).status,
    ).toBe(401);
  }
  const absent = await made(owner, 'record');
  await f.activate(f.replacementDigest); // Record now has no Library profile at all.
  const absentDelete = await clear(absent);
  expect((await restore(absent.value.id, absentDelete.body)).value.id).toBe(absent.value.id);
  expect((await f.send(owner.bearer, 'DELETE', `/v1/copies/${absent.value.id}`)).status).toBe(409);
  await f.activate(originalDigest);
  const rollback = await made();
  const beforeRollback = await f.inspect(owner.actor.accountId);
  await f.pool.query(`CREATE FUNCTION library.reject_copy_retention_fixture() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'fixture copy retention rollback'; END $$;
    CREATE TRIGGER reject_copy_retention_fixture BEFORE UPDATE ON library.copy FOR EACH ROW
    WHEN (NEW.copy_id='${rollback.value.id}'::uuid) EXECUTE FUNCTION library.reject_copy_retention_fixture()`);
  try {
    await expect(clear(rollback)).rejects.toThrow('fixture copy retention rollback');
    expect(await f.inspect(owner.actor.accountId)).toEqual(beforeRollback);
  } finally {
    await f.pool.query(
      'DROP TRIGGER reject_copy_retention_fixture ON library.copy; DROP FUNCTION library.reject_copy_retention_fixture()',
    );
  }
}, 120_000);
