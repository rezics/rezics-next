import { seedResourceDenial } from './support/disclosure-fixtures.ts';
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { IDEMPOTENCY_HEADER, SESSION_HEADER } from '@rezics/operations/protocol';
import type { HostedDocumentTarget } from '../../src/content/hosted-chapters-model.ts';
import type { ManuscriptPage, ManuscriptView } from '../../src/content/manuscript-model.ts';
import { PROBLEMS, type ProblemCode } from '../../src/http/problem-error.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { decodeSession } from '../../src/tokens/session.ts';
import {
  createNativeContentSystemWithOrdinaryScopes,
  nativeGrantor,
  type NativeContentSystem,
} from './support/native-system.ts';
import { observeSql } from './support/sql-observer.ts';

setDefaultTimeout(180_000);
let system: NativeContentSystem;
beforeAll(async () => {
  system = await createNativeContentSystemWithOrdinaryScopes({ databaseUrl: process.env.DATABASE_URL! }, [
    'manuscript:create',
    'manuscript:read',
    'manuscript:revise',
  ]);
});
afterAll(async () => {
  await system?.close();
});

const books = '/v1/manuscripts';
const input = (title: string) => ({
  title,
  body: fromPlainText('Private text for ' + title),
  licence: 'MIT',
  subjectIds: [],
});
const digest = (body: ManuscriptView['body']) => createHash('sha256').update(serializeDocument(body)).digest('hex');

type Options = {
  method?: 'POST' | 'PUT';
  body?: unknown;
  key?: string | null;
  match?: string;
  bearer?: string | null;
};

async function request<T>(path: string, status: number, options: Options = {}) {
  const { method = 'GET', body, key = crypto.randomUUID(), match, bearer = system.actors.author.bearer } = options;
  const result = await system.kernel.handle(
    new Request('https://content.test' + path, {
      method,
      headers: {
        ...(bearer === null ? {} : { authorization: 'Bearer ' + bearer }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(method === 'GET' || key === null ? {} : { [IDEMPOTENCY_HEADER]: JSON.stringify(key) }),
        ...(match === undefined ? {} : { 'if-match': match }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  const value = (await result.json()) as T;
  expect(result.status, result.status === status ? undefined : JSON.stringify(value)).toBe(status);
  expect(result.headers.get('cache-control')).toBe('private, no-store');
  if (status < 300) expect(result.headers.get(SESSION_HEADER)).toBeTruthy();
  return { value, headers: result.headers };
}

async function problem(path: string, status: number, code: ProblemCode, options: Options = {}) {
  const { value } = await request<{ code: string; title: string }>(path, status, options);
  expect(value.code).toBe(code);
  expect(value.title).toBe(PROBLEMS[code].title);
  for (const field of ['body', 'items', 'sha256', 'revisionId', 'headRevisionId', 'documentId'])
    expect(value).not.toHaveProperty(field);
}

async function create(path: string, title: string) {
  const body = input(title);
  const { value } = await request<HostedDocumentTarget>(path, 201, { method: 'POST', body });
  expect(value).toEqual({
    catalogueId: expect.any(String),
    documentId: expect.any(String),
    revisionId: expect.any(String),
    sha256: digest(body.body),
  });
  return { ...value, body };
}

test('an author without forum scopes can save privately and withdraw without losing a pending update', async () => {
  expect(system.actions.get('manuscript:create')).toMatchObject({ anonymous: false, authority: 'own-account' });
  expect(system.actions.get('manuscript:revise')?.anonymous).toBe(false);
  const book = await create(books, 'First opening');
  const { catalogueId } = book;
  const documents = books + '/' + catalogueId + '/documents';
  const opening = documents + '/' + catalogueId;
  const visibility = books + '/' + catalogueId + '/visibility';
  const authorId = system.actors.author.actor.accountId;
  expect(book.documentId).toBe(catalogueId);
  expect(routeOf(catalogueId)).toBe(routeOf(authorId));
  const initial = await request<ManuscriptView>(opening, 200);
  expect(initial.headers.get('etag')).toBe(JSON.stringify(book.revisionId));
  expect(initial.value).toEqual({
    ...book.body,
    accountLabel: '@author',
    byline: null,
    catalogueId,
    documentId: catalogueId,
    revisionId: book.revisionId,
    headRevisionId: book.revisionId,
    authorId,
    visibility: 'draft',
    sha256: book.sha256,
  });
  expect((await request<ManuscriptPage>(documents, 200)).value).toEqual({ items: [], nextCursor: null });
  const chapter = await create(documents, 'First chapter');
  const path = documents + '/' + chapter.documentId;
  expect(chapter.documentId).not.toBe(catalogueId);
  const changed = input('Second draft');
  const save = {
    method: 'PUT',
    body: changed,
    key: crypto.randomUUID(),
    match: JSON.stringify(chapter.revisionId),
  } as const;
  const saved = await request<HostedDocumentTarget>(path, 200, save);
  expect(saved.value).toEqual({
    catalogueId,
    documentId: chapter.documentId,
    revisionId: expect.any(String),
    sha256: digest(changed.body),
  });
  expect(saved.value.revisionId).not.toBe(chapter.revisionId);
  const current = await request<ManuscriptView>(path, 200);
  expect(current.headers.get('etag')).toBe(JSON.stringify(saved.value.revisionId));
  expect(current.value).toEqual({
    ...changed,
    ...saved.value,
    headRevisionId: saved.value.revisionId,
    authorId,
    visibility: 'draft',
  });
  const exact = await request<ManuscriptView>(path + '?revisionId=' + chapter.revisionId, 200);
  expect(exact.headers.has('etag')).toBe(false);
  expect(exact.value).toEqual({
    ...chapter.body,
    catalogueId,
    documentId: chapter.documentId,
    revisionId: chapter.revisionId,
    sha256: chapter.sha256,
    headRevisionId: saved.value.revisionId,
    authorId,
    visibility: 'draft',
  });
  await problem(path, 412, 'precondition_failed', { ...save, key: crypto.randomUUID() });
  await problem(path, 422, 'idempotency_conflict', { ...save, body: input('Different request') });
  const later = await request<HostedDocumentTarget>(path, 200, {
    method: 'PUT',
    body: input('Later draft'),
    match: current.headers.get('etag')!,
  });
  const replay = await request<HostedDocumentTarget>(path, 200, save);
  expect(replay.value).toEqual(saved.value);
  expect((await request<ManuscriptView>(path, 200)).value.revisionId).toBe(later.value.revisionId);
  expect(replay.headers.get(SESSION_HEADER)).toBe(saved.headers.get(SESSION_HEADER));
  expect(decodeSession(system.tokenKeys, 'account:' + authorId, replay.headers.get(SESSION_HEADER)!)).toEqual([
    { partition: partitionOf(routeOf(authorId)!), epoch: expect.any(Number), position: expect.any(BigInt) },
  ]);

  const publish = { method: 'PUT', body: { visibility: 'published' }, match: JSON.stringify(book.revisionId) } as const;
  const published = (await request<HostedDocumentTarget>(visibility, 200, publish)).value;
  expect(published.revisionId).not.toBe(book.revisionId);
  expect(published.sha256).toBe(book.sha256);
  await problem(visibility, 412, 'precondition_failed', { ...publish, body: { visibility: 'draft' } });
  const edit = { method: 'PUT', body: input('New opening'), match: JSON.stringify(published.revisionId) } as const;
  const pending = (await request<HostedDocumentTarget>(opening, 200, edit)).value;
  expect((await request<ManuscriptView>(opening, 200)).value).toEqual({
    ...edit.body,
    ...pending,
    accountLabel: '@author',
    byline: null,
    authorId,
    visibility: 'published',
    headRevisionId: pending.revisionId,
    publishedRevisionId: published.revisionId,
    openingChanged: true,
  });
  await problem(opening, 412, 'precondition_failed', edit);
  await problem(visibility, 412, 'precondition_failed', { ...publish, match: edit.match });
  await problem(opening, 404, 'not_found', { bearer: system.actors.other.bearer });
  await problem(path, 401, 'authentication_required', { bearer: null });
  const withdrawn = (
    await request<HostedDocumentTarget>(visibility, 200, {
      ...publish,
      match: JSON.stringify(pending.revisionId),
      body: { visibility: 'draft' },
    })
  ).value;
  expect(withdrawn.revisionId).not.toBe(pending.revisionId);
  expect((await request<ManuscriptView>(opening, 200)).value).toEqual({
    ...edit.body,
    ...withdrawn,
    accountLabel: '@author',
    byline: null,
    authorId,
    visibility: 'draft',
    headRevisionId: withdrawn.revisionId,
  });
});

test('closed writer requests reject unknown fields, missing keys, invalid validators and unauthorized access', async () => {
  const book = await create(books, 'Validation');
  const path = books + '/' + book.catalogueId;
  const opening = path + '/documents/' + book.catalogueId;
  const body = input('Invalid request');
  const post = { method: 'POST', body } as const;
  await problem(books, 400, 'invalid_request', { ...post, key: null });
  for (const invalid of [
    { ...body, visibility: 'published' },
    { ...body, threadId: book.catalogueId },
    { ...body, body: { ...body.body, extra: true } },
    { ...body, title: 'x'.repeat(257) },
    { ...body, licence: 'invalid licence' },
    { ...body, subjectIds: [book.catalogueId, book.catalogueId] },
  ])
    await problem(books, 400, 'invalid_request', { ...post, body: invalid });
  const put = { method: 'PUT', body } as const;
  await problem(opening, 400, 'invalid_request', put);
  for (const match of [
    '*',
    book.revisionId,
    'W/"' + book.revisionId + '"',
    '"' + book.revisionId + '", "' + book.revisionId + '"',
  ])
    await problem(opening, 400, 'invalid_request', { ...put, match });
  await problem(path + '/visibility', 400, 'invalid_request', {
    ...put,
    match: JSON.stringify(book.revisionId),
    body: { visibility: 'draft', documentId: book.catalogueId },
  });
  await problem(opening + '?head=true', 400, 'invalid_request');
  await problem(opening + '?revisionId=' + newId(routeOf(book.catalogueId)!), 404, 'not_found');
  const missing = path + '/documents/' + newId(routeOf(book.catalogueId)!);
  await problem(missing, 404, 'not_found');
  await problem(missing + '/revisions', 404, 'not_found');
  await problem(books, 401, 'authentication_required', { ...post, bearer: null });
  const reader = await system.auth.issue({
    clientId: system.auth.ordinaryClient.id,
    accountId: system.actors.moderator.actor.accountId,
    scopes: ['manuscript:read'],
  });
  await problem(books, 403, 'forbidden', { ...post, bearer: reader.bearer });
  expect((await request<ManuscriptView>(opening, 200)).value.headRevisionId).toBe(book.revisionId);
});

test('inventory and history seek bounded metadata and recheck current ownership on every continuation', async () => {
  const { catalogueId } = await create(books, 'Inventory');
  const documents = books + '/' + catalogueId + '/documents';
  const first = await create(documents, 'First chapter');
  const second = await create(documents, 'Other draft');
  const path = documents + '/' + first.documentId;
  const history = path + '/revisions';
  const changed = await request<HostedDocumentTarget>(path, 200, {
    method: 'PUT',
    body: input('Revised chapter'),
    match: JSON.stringify(first.revisionId),
  });
  await problem(path + '?revisionId=' + second.revisionId, 404, 'not_found');
  const review = path + '?view=review&revisionId=' + changed.value.revisionId;
  const pair = review + '&compareRevisionId=' + first.revisionId;
  for (const invalid of [
    path + '?view=review',
    path + '?revisionId=' + first.revisionId + '&compareRevisionId=' + changed.value.revisionId,
    pair + '&view=review',
    pair + '&compareRevisionId=' + first.revisionId,
  ])
    await problem(invalid, 400, 'invalid_request');
  await problem(review + '&compareRevisionId=' + second.revisionId, 404, 'not_found');

  const observer = observeSql(system.database.pool);
  async function page(address: string, cursor?: string) {
    const start = observer.records.length;
    const { value } = await request<ManuscriptPage>(
      address + '?limit=1' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''),
      200,
    );
    const queries = observer.records.slice(start);
    const seeks = queries.filter(
      ({ statement }) =>
        statement.includes('WITH candidates AS MATERIALIZED') && statement.includes('content.manuscript_revision'),
    );
    expect(seeks).toHaveLength(1);
    expect(seeks[0]!.parameters.at(-1)).toBe(2);
    expect(queries.some(({ statement }) => /\br\.body\b|\bcontent\.(post|thread)\b/i.test(statement))).toBe(false);
    return value;
  }
  try {
    const evidence = await request<{ items: Omit<ManuscriptView, 'body'>[] }>(pair, 200);
    expect(evidence.headers.has('etag')).toBe(false);
    expect(evidence.value.items).toMatchObject([
      { ...changed.value, title: 'Revised chapter' },
      { revisionId: first.revisionId, sha256: first.sha256, headRevisionId: changed.value.revisionId },
    ]);
    for (const item of evidence.value.items) expect(item).not.toHaveProperty('body');
    const reads = observer.records.filter(({ statement }) => statement.includes('content.manuscript_revision'));
    expect(reads.some(({ statement }) => /\br\.body\b|WITH candidates AS MATERIALIZED/i.test(statement))).toBe(false);
    const points = reads.filter(({ parameters }) =>
      parameters.some((arg) => Array.isArray(arg) && arg.includes(first.revisionId)),
    );
    expect(points).toHaveLength(1);
    expect(points[0]!.parameters).toContainEqual([changed.value.revisionId, first.revisionId]);
    const inventory = await page(documents);
    expect(inventory).not.toHaveProperty('headRevisionId');
    expect(inventory.nextCursor).toBeTruthy();
    const remaining = await page(documents, inventory.nextCursor!);
    expect(remaining.nextCursor).toBeNull();
    const ids = [...inventory.items, ...remaining.items].map((item) => item.documentId);
    expect(ids.sort()).toEqual([first.documentId, second.documentId].sort());
    const current = await page(history);
    expect(current.items).toEqual([{ ...changed.value, title: 'Revised chapter', updatedAt: expect.any(String) }]);
    expect(current.nextCursor).toBeTruthy();
    const earlier = await page(history, current.nextCursor!);
    expect(earlier.headRevisionId).toBe(changed.value.revisionId);
    expect(earlier.items).toEqual([
      {
        catalogueId,
        documentId: first.documentId,
        revisionId: first.revisionId,
        sha256: first.sha256,
        title: 'First chapter',
        updatedAt: expect.any(String),
      },
    ]);
    expect(earlier.nextCursor).toBeNull();
    const token = encodeURIComponent(current.nextCursor!);
    for (const query of ['limit=0', 'limit=21', 'before=unbounded'])
      await problem(history + '?' + query, 400, 'invalid_request');
    for (const address of [
      documents + '?limit=1',
      history + '?limit=2',
      documents + '/' + second.documentId + '/revisions?limit=1',
    ])
      await problem(address + '&cursor=' + token, 400, 'invalid_cursor');
    const continuation = history + '?limit=1&cursor=' + token;
    for (const address of [documents, continuation, pair, path + '?revisionId=' + first.revisionId]) {
      await problem(address, 401, 'authentication_required', { bearer: null });
      await problem(address, 404, 'not_found', { bearer: system.actors.other.bearer });
    }
    const route = routeOf(catalogueId)!;
    const authorId = system.actors.author.actor.accountId;
    const role = 'content.manuscript.owner';
    const grant = await system.database.pool.query<{ valid: string }>(
      'SELECT valid::text FROM access.resource_role_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND grant_role=$4',
      [route, catalogueId, authorId, role],
    );
    const revoked = await system.kernel.handle(
      new Request('https://content.test/v1/roleGrants:revoke', {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + nativeGrantor(system).bearer,
          'content-type': 'application/json',
          [IDEMPOTENCY_HEADER]: JSON.stringify(crypto.randomUUID()),
        },
        body: JSON.stringify({
          resource: { route, id: catalogueId },
          subject: { kind: 'account', id: authorId },
          role,
          valid: grant.rows[0]!.valid,
        }),
      }),
    );
    // Generic grant administration cannot transfer or revoke a manuscript.
    expect(revoked.status, await revoked.clone().text()).toBe(403);
    expect(await revoked.json()).toMatchObject({ code: 'forbidden', effect_status: 'not_applied' });
    await request(continuation, 200);
    // With the original role still present, a current exact denial must conceal every continuation.
    await seedResourceDenial(system.database.pool, route, catalogueId, authorId, ['manuscript:read']);
    await problem(continuation, 404, 'not_found');
    await problem(pair, 404, 'not_found');
    await problem(path, 404, 'not_found');
    await problem(documents + '?limit=1&cursor=' + encodeURIComponent(inventory.nextCursor!), 404, 'not_found');
  } finally {
    await observer.close();
  }
});
