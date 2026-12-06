import { afterAll, beforeAll, expect, test } from 'bun:test';
import { advanceCurrentResourceRoles } from '../../src/access/current-resource-roles-work.ts';
import { deriveAccess } from '../../src/access/derived-access.ts';
import type { AccountActor } from '../../src/request/access.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { testTokens } from '../support/test-kernel.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { observeNativeModerationScope } from '../../src/content/moderation-directory-source.ts';
import {
  createModerationDirectoryProjectionEffect,
  maintainModerationDirectoryPage,
  readModerationDirectoryReferences,
} from '../../src/content/moderation-directory-projection.ts';
import { readNativeModerationDirectory } from '../../src/content/moderation-directory.ts';
import type {
  ModerationDirectoryAuthority,
  ModerationDirectoryAuthorityReader,
  ModerationDirectoryCandidateReader,
} from '../../src/content/moderation-directory-authority.ts';

let w: Awaited<ReturnType<typeof realmBoardWorld>>;
let boardId: string;
let moderator: Awaited<ReturnType<typeof w.person>>;
let reader: Awaited<ReturnType<typeof w.person>>;
const deadline = () => Date.now() + 30_000;
const deps = () => ({ clock: () => new Date(), pool: w.db.pool, access: w.kernel.testAccess, tokens: testTokens() });
const actor = (person = moderator): Promise<AccountActor> =>
  w.kernel.testAccess.authenticate(person.bearer, {
    pool: w.db.pool,
    deadline: deadline(),
  });
const scope = () => ({ kind: 'board' as const, id: boardId });
const observe = async (person = moderator) =>
  observeNativeModerationScope(deps(), await actor(person), scope(), deadline());
async function grant(id: string, person = moderator, valid = '(,)') {
  return w.checked('POST', '/v1/grants', {
    resource: { route: routeOf(id), id },
    subject: { kind: 'account', id: person.accountId },
    actions: ['moderation:read_reports'],
    valid,
  });
}
async function finishInstallation() {
  for (let page = 0; page < 32; page++) {
    if ((await maintainModerationDirectoryPage(w.db.pool)).state === 'complete') return;
  }
  throw new Error('Fixture baseline exceeded its bounded page budget');
}

async function finishAccessInstallation() {
  // This fixture mounts HTTP without the owner worker. Run its upkeep before reading the directory.
  for (let page = 0; page < 256; page++) {
    await advanceCurrentResourceRoles(w.db.pool);
    const { rows } = await w.db.pool.query<{ complete: boolean }>(
      `SELECT direct.complete AND roles.complete AND subjects.complete AS complete
       FROM access.current_action_grant_install direct
       CROSS JOIN access.current_resource_role_install roles
       CROSS JOIN access.current_resource_role_subject_install subjects
       WHERE direct.singleton AND roles.singleton AND subjects.singleton`,
    );
    if (rows[0]?.complete) return;
    await w.db.pool.query('SELECT access.advance_current_action_grants()');
  }
  throw new Error('Access installation exceeded its bounded page budget');
}

beforeAll(async () => {
  w = await realmBoardWorld();
  moderator = await w.person();
  reader = await w.person();
  const created = await w.board();
  expect(created.response.status).toBe(201);
  boardId = created.value.board.id;
  await grant(boardId);
}, 120_000);
afterAll(async () => {
  await w?.close();
});

test('a direct Board moderator and a Realm reader have independent queue admission', async () => {
  expect(await observe()).toMatchObject({
    item: {
      scope: scope(),
      label: 'Native Concept board',
      parent: { id: w.realm.realmId },
      queues: ['reports', 'appeals', 'resolved'],
      viewer: { open: 'permitted' },
    },
  });
  expect(await observe(reader)).toBeNull();
  const queue = await w.call('GET', `/v1/audiences/${boardId}/reports`, undefined, { bearer: moderator.bearer });
  expect(queue.response.status).toBe(200);
  await finishInstallation();
  await finishAccessInstallation();
  const directory = await w.call('GET', '/v1/me/moderation-directory', undefined, { bearer: moderator.bearer });
  expect(directory.response.headers.get('cache-control')).toBe('private, no-store');
  expect(directory.value).toMatchObject({ state: 'ready', items: [{ scope: scope() }] });
  expect(
    (await w.call('GET', `/v1/realms/${w.realm.realmId}`, undefined, { bearer: reader.bearer })).response.status,
  ).toBe(200);
  const unassigned = await w.call('GET', '/v1/me/moderation-directory', undefined, { bearer: reader.bearer });
  expect(unassigned.value).toMatchObject({ state: 'ready', items: [] });
  expect(await observeNativeModerationScope(deps(), await actor(), { kind: 'catalogue' }, deadline())).toBeNull();
});

test('a composed frontier permits native scopes, binds private continuation and retains sparse pages', async () => {
  const catalogueModerator = await w.person();
  await grant(GLOBAL_CONTEXT, catalogueModerator);
  const person = await actor(catalogueModerator);
  expect(await observeNativeModerationScope(deps(), person, { kind: 'catalogue' }, deadline())).toMatchObject({
    item: {
      scope: { kind: 'catalogue' },
      parent: null,
      queues: ['reports', 'resolved'],
    },
  });
  await finishInstallation();
  // Keep the injected inventory cut stable for the exact cursor assertions below.
  const horizon = Date.now() + 60_000;
  const readModerationAuthority: ModerationDirectoryAuthorityReader = async () => ({
    epoch: 'fixture-cut',
    validUntil: horizon,
    source: 'inventory',
  });
  const native = { ...deps(), readModerationAuthority };
  const context = { deadline: deadline(), credential: catalogueModerator.bearer };
  const first = await readNativeModerationDirectory(person, { limit: 1 }, native, context);
  expect(first).toMatchObject({
    state: 'ready',
    items: [{ scope: { kind: 'catalogue' } }],
  });
  if (first.state !== 'ready' || !first.next) throw new Error('Expected a native continuation');
  const next = await readNativeModerationDirectory(person, { limit: 1, cursor: first.next }, native, context);
  expect(next).toMatchObject({ state: 'ready', items: [{ label: 'Global reviews' }] });
  if (next.state !== 'ready' || !next.next) throw new Error('Expected the continuation after Global reviews');
  const boardPage = await readNativeModerationDirectory(person, { limit: 1, cursor: next.next }, native, context);
  expect(boardPage).toMatchObject({ state: 'ready', items: [{ scope: scope() }] });
  expect(
    await readNativeModerationDirectory(person, { limit: 1, cursor: first.next }, native, {
      ...context,
      credential: 'another-session',
    }),
  ).toEqual({ state: 'stale', items: [], next: null });
  const sparse = await readNativeModerationDirectory(await actor(reader), { limit: 1 }, native, {
    deadline: deadline(),
  });
  expect(sparse).toMatchObject({ state: 'ready', items: [] });
});

test('grant keyset pages keep their raw position and exact Realm disclosure through an empty page', async () => {
  await finishInstallation();
  const deadlineAt = deadline();
  const references = [
    { route: 0, resourceId: GLOBAL_CONTEXT },
    { route: routeOf(boardId)!, resourceId: boardId },
  ];
  let authority: ModerationDirectoryAuthority = {
    epoch: 'privately-admitted-grants',
    source: 'grants',
    validUntil: deadlineAt,
  };
  const readModerationCandidates: ModerationDirectoryCandidateReader = async ({ after, limit }) => {
    const offset = after ? references.findIndex((item) => item.resourceId === after[1]) + 1 : 0;
    const items = references.slice(offset, offset + limit);
    const last = items.at(-1);
    return {
      ...authority,
      items,
      next: last && offset + limit < references.length ? [last.route, last.resourceId] : null,
    };
  };
  const native = { ...deps(), readModerationAuthority: async () => authority, readModerationCandidates };
  const person = await actor();
  const query = { limit: 1, realmId: w.realm.realmId };
  const context = { deadline: deadlineAt, credential: moderator.bearer };
  const first = await readNativeModerationDirectory(person, query, native, context);
  expect(first).toMatchObject({ state: 'ready', items: [] });
  if (first.state !== 'ready' || !first.next) throw new Error('Expected continuation after a non-Board source');
  expect(await readNativeModerationDirectory(person, { ...query, cursor: first.next }, native, context)).toMatchObject({
    state: 'ready',
    items: [{ scope: scope(), parent: { id: w.realm.realmId } }],
    next: null,
  });
  expect(
    await readNativeModerationDirectory(person, { ...query, realmId: newId(1), cursor: first.next }, native, context),
  ).toEqual({ state: 'stale', items: [], next: null });
  authority = { ...authority, epoch: 'replacement-access-source' };
  expect(await readNativeModerationDirectory(person, { ...query, cursor: first.next }, native, context)).toEqual({
    state: 'stale',
    items: [],
    next: null,
  });
});

test('native assembly remains unavailable without admitted authority currentness even after complete inventory', async () => {
  await finishInstallation();
  const result = await readNativeModerationDirectory(await actor(), { limit: 20 }, deps(), { deadline: deadline() });
  expect(result).toEqual({ state: 'unavailable', items: [], next: null });
});

test('mounted directory retires a Board cursor after Realm concealment or an exact grant revocation', async () => {
  await finishInstallation();
  await finishAccessInstallation();

  const reviewer = await w.person();
  await grant(boardId, reviewer);
  await grant(w.realm.realmId, reviewer);
  const base = `/v1/me/moderation-directory?realmId=${w.realm.realmId}`;
  const read = (suffix: string) => w.call('GET', base + suffix, undefined, { bearer: reviewer.bearer });
  const visible = await read('&limit=20');
  expect(visible.response.status).toBe(200);
  expect(visible.response.headers.get('cache-control')).toBe('private, no-store');
  expect(visible.value).toMatchObject({ state: 'ready', items: [{ scope: scope() }] });

  const first = await read('&limit=1');
  expect(first.value).toMatchObject({ state: 'ready', next: expect.any(String) });
  const continuation = `&limit=1&cursor=${encodeURIComponent(first.value.next)}`;
  const changeVisibility = async (visibility: 'public' | 'protected') => {
    const { realm } = await w.checked('PATCH', `/v1/realms/${w.realm.realmId}`, { visibility }, 200, {
      headers: { 'if-match': JSON.stringify(w.realm.headRevisionId) },
    });
    w.realm.headRevisionId = realm.headRevisionId;
  };
  await changeVisibility('protected');
  try {
    expect((await read(continuation)).value).toMatchObject({ state: 'stale', items: [], next: null });
    expect((await read('&limit=20')).value).toMatchObject({ state: 'ready', items: [], next: null });
  } finally {
    await changeVisibility('public');
  }
  const beforeRevoke = await read('&limit=1');
  expect(beforeRevoke.value).toMatchObject({ state: 'ready', next: expect.any(String) });
  await w.checked(
    'POST',
    '/v1/grants:revoke',
    {
      resource: { route: routeOf(boardId), id: boardId },
      subject: { kind: 'account', id: reviewer.accountId },
      actions: ['moderation:read_reports'],
      valid: '(,)',
    },
    200,
  );
  expect((await read(`&limit=1&cursor=${encodeURIComponent(beforeRevoke.value.next)}`)).value).toEqual({
    state: 'stale',
    items: [],
    next: null,
  });
  expect((await read('&limit=20')).value).toMatchObject({ state: 'ready', items: [], next: null });
});

test('bootstrap resumes a committed cursor, live registration supersedes baseline and duplicate delivery is safe', async () => {
  const original = (await w.db.admin.query('SELECT * FROM content.moderation_directory_install')).rows[0];
  await w.db.admin.query(
    `UPDATE content.moderation_directory_install SET complete=false,after_route=-1,
    after_id='00000000-0000-0000-0000-000000000000',cut_route=$1,cut_id=$2`,
    [routeOf(boardId), boardId],
  );
  expect(await readNativeModerationDirectory(await actor(), { limit: 1 }, deps())).toMatchObject({
    state: 'preparing',
  });
  await maintainModerationDirectoryPage(w.db.pool);
  await finishInstallation();
  const input = { limit: 20, deadline: deadline() };
  const before = await readModerationDirectoryReferences(w.db.pool, input);
  const event = (
    await w.db.admin.query(
      `SELECT id,'urn:rezics:log:'||partition_no||'.'||epoch AS source,type,subject,data,
    recorded_at::text AS time,lpad(position::text,19,'0') AS sequence,'1.0' AS specversion,
    'application/json' AS datacontenttype FROM core.outbox WHERE type='com.rezics.content.board.created.v1' AND subject=$1 LIMIT 1`,
      [boardId],
    )
  ).rows[0];
  // Delivery shape is reconstructed from the committed native outbox below.
  if (!event) throw new Error('Missing native Board registration');
  const effect = createModerationDirectoryProjectionEffect(w.db.pool);
  await effect.run(event);
  await effect.run(event);
  expect(await readModerationDirectoryReferences(w.db.pool, input)).toEqual(before);
  expect(before.references.some((row) => row.boardId === boardId)).toBe(true);
  expect(original).toBeDefined();
});

test('native final proof withholds a renamed source and a grant revoked between observations', async () => {
  let renamed = false;
  const base = w.kernel.testAccess;
  const changing = deriveAccess(base, {
    async prepare(person, action, resource, context) {
      if (!renamed && action === 'moderation:read_reports' && resource.id === boardId) {
        renamed = true;
        await w.db.admin.query(
          `UPDATE content.board SET title='Renamed native Board',security_revision=security_revision+1
          WHERE route=$1 AND board_id=$2`,
          [routeOf(boardId), boardId],
        );
      }
      return base.prepare?.(person, action, resource, context);
    },
  });
  expect(
    await observeNativeModerationScope({ ...deps(), access: changing }, await actor(), scope(), deadline()),
  ).toBeNull();
  const before = await observe();
  expect(before?.item.label).toBe('Renamed native Board');
  await w.checked(
    'POST',
    '/v1/grants:revoke',
    {
      resource: { route: routeOf(boardId), id: boardId },
      subject: { kind: 'account', id: moderator.accountId },
      actions: ['moderation:read_reports'],
      valid: '(,)',
    },
    200,
  );
  expect(await observe()).toBeNull();
});
