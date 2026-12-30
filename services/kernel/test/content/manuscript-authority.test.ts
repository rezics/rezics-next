import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { GrantDeniedError } from '../../src/access/contract/index.ts';
import { resourceRoleCatalogue } from '../../src/access/resource-roles.ts';
import { noEffect, principalCommandIdentity, runCommand } from '../../src/command/command.ts';
import {
  manuscriptAuthorization,
  prepareManuscriptOwner,
  prepareManuscriptPublic,
} from '../../src/content/manuscript-authority.ts';
import { ContentNotFoundError, snapshot } from '../../src/content/reads.ts';
import { accessCheck, type AccountActor, type Actor } from '../../src/request/access.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { createNativeContentSystemWithOrdinaryScopes, type NativeContentSystem } from './support/native-system.ts';

setDefaultTimeout(180_000);
const scopes = ['manuscript:create', 'manuscript:read', 'manuscript:revise', 'manuscript:delete'];
const input = { title: 'Private opening', body: fromPlainText('Opening text'), licence: 'MIT', subjectIds: [] };
let system: NativeContentSystem;
beforeAll(async () => {
  if (!process.env.DATABASE_URL) throw new Error('The migrated test database is required');
  system = await createNativeContentSystemWithOrdinaryScopes({ databaseUrl: process.env.DATABASE_URL }, scopes);
});
afterAll(() => system?.close());

const dependencies = () => ({
  access: system.access,
  pool: system.database.pool,
  clock: () => new Date(),
  routeKey: system.routeKey,
});
const deadline = () => Date.now() + 10_000;

function request(bearer: string, path: string, body?: unknown, key = crypto.randomUUID(), head?: string) {
  return system.kernel.handle(
    new Request('https://content.test/v1/manuscripts' + path, {
      method: body === undefined ? 'GET' : head ? 'PUT' : 'POST',
      headers: {
        authorization: 'Bearer ' + bearer,
        ...(body === undefined ? {} : { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(key) }),
        ...(head ? { 'if-match': JSON.stringify(head) } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}

async function book(bearer: string, key = crypto.randomUUID()) {
  const response = await request(bearer, '', input, key);
  const text = await response.text();
  expect(response.status, text).toBe(201);
  return JSON.parse(text) as { catalogueId: string; revisionId: string };
}

async function viewerActions(bearer: string, catalogueId: string) {
  const response = await system.kernel.handle(
    new Request('https://content.test/v1/viewerActions', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + bearer, 'content-type': 'application/json' },
      body: JSON.stringify({ resources: [{ type: 'content.manuscript', id: catalogueId }] }),
    }),
  );
  const text = await response.text();
  expect(response.status, text).toBe(200);
  return (
    JSON.parse(text) as { resources: { error?: string; viewerActions?: { action: string; operations: string[] }[] }[] }
  ).resources[0]!;
}

async function publicOpening(catalogueId: string, actor: Actor = { kind: 'anonymous' }) {
  const deps = dependencies();
  const context = { actor, deadline: deadline() };
  const check = await prepareManuscriptPublic(deps, catalogueId, context);
  try {
    return (await snapshot(deps, catalogueId, context, check)).value;
  } catch (error) {
    if (error instanceof ContentNotFoundError) return false;
    throw error;
  }
}

test('a new author with only manuscript scopes receives one private catalogue role and no Post rights', async () => {
  const { author, other } = system.actors;
  const pool = system.database.pool;
  const authorId = author.actor.accountId;
  const route = routeOf(authorId)!;
  expect(system.actions.get('manuscript:create')).toMatchObject({ anonymous: false, authority: 'own-account' });
  expect(system.actions.get('manuscript:read')?.anonymous).toBe(true);
  expect(system.actions.get('manuscript:revise')?.['x-resource-types']).toContain('content.media');
  expect(resourceRoleCatalogue(system.access)?.roles.get('content.manuscript.owner')).toEqual([
    'manuscript:delete',
    'manuscript:manage_editors',
    'manuscript:read',
    'manuscript:revise',
  ]);
  expect(resourceRoleCatalogue(system.access)?.roles.get('content.manuscript.title_editor')).toEqual([
    'manuscript:edit_title',
  ]);
  expect(resourceRoleCatalogue(system.access)?.roles.get('content.manuscript.order_editor')).toEqual([
    'manuscript:reorder_chapters',
  ]);
  expect(author.actor.scopes).not.toContain('post:revise');
  expect(author.actor.scopes).not.toContain('thread:create');
  expect(author.actor.scopes).not.toContain('account:update');

  const createOnly = await system.auth.issue({
    accountId: authorId,
    clientId: system.auth.ordinaryClient.id,
    scopes: ['manuscript:create'],
  });
  const key = crypto.randomUUID();
  const { catalogueId } = await book(createOnly.bearer, key);
  expect([403, 404]).toContain((await request(createOnly.bearer, '', input, key)).status);
  expect(routeOf(catalogueId)).toBe(route);
  const roles = await pool.query(
    `SELECT i.resource_type,i.creator_id,g.subject_id,g.subject_kind,g.subject_role,g.grant_role
       FROM access.resource_initialization i JOIN access.resource_role_grant g USING (route,resource_id)
      WHERE i.route=$1 AND i.resource_id=$2`,
    [route, catalogueId],
  );
  expect(roles.rows).toEqual([
    {
      resource_type: 'content.manuscript',
      creator_id: authorId,
      subject_id: authorId,
      subject_kind: 'identity',
      subject_role: '',
      grant_role: 'content.manuscript.owner',
    },
  ]);
  const path = '/' + catalogueId + '/documents/' + catalogueId;
  expect((await request(author.bearer, path)).status).toBe(200);
  const ownerActions = (await viewerActions(author.bearer, catalogueId)).viewerActions;
  const edits = ownerActions?.find(({ action }) => action === 'manuscript:revise')?.operations;
  expect(edits).toEqual(
    expect.arrayContaining([
      'manuscript.get_document',
      'hosted_catalogue.revise',
      'hosted_catalogue.bind_chapter_language',
      'hosted_catalogue.history',
      'hosted_catalogue.review_gamebook',
      'hosted_catalogue.publish_chapter',
      'hosted_catalogue.prepare_release_activate',
    ]),
  );
  expect(edits).not.toContain('hosted_catalogue.create');
  expect(ownerActions?.some(({ action }) => action.startsWith('post:'))).toBe(false);
  expect(ownerActions?.find(({ action }) => action === 'manuscript:read')?.operations).toContain(
    'hosted_catalogue.resolve',
  );
  expect((await viewerActions(other.bearer, catalogueId)).error).toBe('not_found');
  expect((await request(other.bearer, path)).status).toBe(404);
  const actor = await system.access.authenticate(author.bearer, { pool, deadline: deadline() });
  const erase = await accessCheck(
    system.access,
    actor,
    'manuscript:delete',
    { route, id: catalogueId },
    { pool, deadline: deadline() },
  );
  expect(await erase(pool)).toBe(true);
  expect(await publicOpening(catalogueId)).toBe(false);
  expect(await publicOpening(catalogueId, actor)).toBe(false);

  const narrowed = await system.auth.issue({
    accountId: authorId,
    clientId: system.auth.ordinaryClient.id,
    scopes: ['manuscript:read'],
  });
  expect((await request(narrowed.bearer, '', input)).status).toBe(403);
  expect((await viewerActions(narrowed.bearer, catalogueId)).error).toBe('not_found');
  expect([403, 404]).toContain((await request(narrowed.bearer, path)).status);
});

async function changeBeforeCheckout(
  actor: AccountActor,
  catalogueId: string,
  change: () => Promise<{ rowCount: number | null }>,
  denial: typeof GrantDeniedError | typeof ContentNotFoundError,
) {
  const deps = dependencies();
  const route = routeOf(catalogueId)!;
  const context = { deadline: deadline(), idempotencyKey: crypto.randomUUID(), requestId: crypto.randomUUID() };
  const base = manuscriptAuthorization(deps, actor, catalogueId, context);
  let changed = false;
  let executed = false;
  const command = runCommand(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      deadline: context.deadline,
      partition: partitionOf(route),
      authorization: {
        ...base,
        async prepare(attempt) {
          const proof = await base.prepare!(attempt);
          // Inject the fault after the first grant check, before the writer has its snapshot.
          changed = (await change()).rowCount === 1;
          return proof;
        },
      },
    },
    async () => {
      executed = true;
      return noEffect(null);
    },
  );
  await expect(command).rejects.toBeInstanceOf(denial);
  expect(changed).toBe(true);
  expect(executed).toBe(false);
}

test('an authentication floor change between admission and checkout fences the writer', async () => {
  const deps = dependencies();
  const { bearer } = system.actors.moderator;
  const { catalogueId } = await book(bearer);
  const actor = await deps.access.authenticate(bearer, { pool: deps.pool, deadline: deadline() });
  await changeBeforeCheckout(
    actor,
    catalogueId,
    () =>
      deps.pool.query(
        'UPDATE access.account SET minimum_authn_epoch = minimum_authn_epoch + 1 WHERE route=$1 AND account_id=$2',
        [routeOf(actor.accountId), actor.accountId],
      ),
    ContentNotFoundError,
  );
});

test('a lost role between preparation and checkout stops a write and both kinds of receipt replay', async () => {
  const deps = dependencies();
  const { bearer } = system.actors.author;
  const key = crypto.randomUUID();
  const created = await book(bearer, key);
  expect(await book(bearer, key)).toEqual(created);
  const { catalogueId } = created;
  const route = routeOf(catalogueId)!;
  const path = '/' + catalogueId + '/documents';
  const chapterKey = crypto.randomUUID();
  expect((await request(bearer, path, input, chapterKey)).status).toBe(201);
  const actor = await deps.access.authenticate(bearer, { pool: deps.pool, deadline: deadline() });
  await changeBeforeCheckout(
    actor,
    catalogueId,
    () =>
      deps.pool.query(
        `DELETE FROM access.resource_role_grant
         WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND grant_role='content.manuscript.owner'`,
        [route, catalogueId, actor.accountId],
      ),
    GrantDeniedError,
  );
  const check = await prepareManuscriptOwner(deps, catalogueId, { actor, deadline: deadline() });
  expect(await check(deps.pool)).toBe(false);
  for (const response of [await request(bearer, '', input, key), await request(bearer, path, input, chapterKey)]) {
    expect([403, 404]).toContain(response.status);
    expect(await response.text()).not.toContain(catalogueId);
  }
});

test('a published opening stays out of private reader APIs and closing the author fence withholds it', async () => {
  const { author, other } = system.actors;
  const { pool } = dependencies();
  const key = crypto.randomUUID();
  const { catalogueId, revisionId } = await book(other.bearer, key);
  const response = await request(
    other.bearer,
    '/' + catalogueId + '/visibility',
    { visibility: 'published' },
    crypto.randomUUID(),
    revisionId,
  );
  const published = (await response.json()) as { revisionId: string };
  expect(response.status).toBe(200);
  const pending = await request(
    other.bearer,
    '/' + catalogueId + '/documents/' + catalogueId,
    { ...input, title: 'Unpublished correction' },
    crypto.randomUUID(),
    published.revisionId,
  );
  expect(pending.status).toBe(200);
  expect(await publicOpening(catalogueId)).toBe(true);
  const reader = await system.access.authenticate(author.bearer, { pool, deadline: deadline() });
  expect(await publicOpening(catalogueId, reader)).toBe(true);
  expect((await viewerActions(author.bearer, catalogueId)).error).toBe('not_found');
  expect((await request(author.bearer, '/' + catalogueId + '/documents/' + catalogueId)).status).toBe(404);
  await pool.query(
    `INSERT INTO access.resource_denial(route,resource_id,subject_id,subject_role,action,reason,valid,transaction_id)
     VALUES ($1,$2,$3,'','manuscript:read','resource','(,)', $4)`,
    [routeOf(catalogueId), catalogueId, reader.accountId, crypto.randomUUID()],
  );
  expect(await publicOpening(catalogueId, reader)).toBe(false);
  expect(await publicOpening(catalogueId)).toBe(true);
  const fence = await pool.query(
    'UPDATE content.erasure_fence SET closed_at=transaction_timestamp() WHERE route=$1 AND account_id=$2',
    [routeOf(catalogueId), other.actor.accountId],
  );
  expect(fence.rowCount).toBe(1);
  expect(await publicOpening(catalogueId)).toBe(false);
  expect([403, 404]).toContain((await request(other.bearer, '', input, key)).status);
  expect([403, 404]).toContain((await request(other.bearer, '', input)).status);
});
