import { afterEach, expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { randomUUID } from 'node:crypto';
import {
  readContentEditionSaleAuthority,
  readContentEditionMechanicalSaleAuthority,
} from '../../src/content/edition-sale.ts';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import { seedGovernanceAuthority, seedResourceDenial } from './support/disclosure-fixtures.ts';
import { editionFixtures, value } from './support/edition-fixture.ts';

const { fixture, wire, close } = editionFixtures();
afterEach(close);

test('mechanical edition eligibility restores the native publisher without inventing a buyer or bypassing caller reads', async () => {
  const f = await fixture();
  const id = f.draft.editionId;
  const base = `/v1/contentEditions/${id}`;
  const deps = { clock: () => new Date(), pool: f.native.database.pool, access: f.native.access };
  const mechanical = () => readContentEditionMechanicalSaleAuthority(deps, id, { deadline: Date.now() + 10000 });
  expect(await mechanical()).toBeNull();
  await value(wire(f.token, `${base}:publish`, 'POST', {}, '1'), 200);
  const authority = await mechanical();
  expect(authority).toEqual({
    benefit: {
      kind: 'content-edition',
      resourceType: 'content.edition',
      resource: { route: f.route, id },
      version: { revisionId: f.post.revisionId, sha256: f.post.sha256 },
      action: 'edition:read',
    },
    targetSubjectId: f.targetSubjectId,
    creatorAccountId: f.author.actor.accountId,
    licence: 'CC0-1.0',
    source: { threadId: f.thread.id, postId: f.post.id, revisionId: f.post.revisionId, sha256: f.post.sha256 },
    editionRevision: '2',
  });
  // Eligibility itself neither grants this real buyer edition access nor reads its bytes.
  expect((await wire(f.buyer.bearer, `${base}/revision`)).status).toBe(404);
  await seedGovernanceAuthority(f.native.database.pool, f.route, id, f.buyer.actor.accountId, ['edition:read']);
  expect(await value(wire(f.buyer.bearer, base), 200)).toEqual({
    editionId: id,
    editionRevision: '2',
    state: 'published',
    targetSubjectId: f.targetSubjectId,
    creatorAccountId: f.author.actor.accountId,
    revisionId: f.post.revisionId,
    sha256: f.post.sha256,
    licence: 'CC0-1.0',
  });
  expect(await value(wire(f.buyer.bearer, `${base}/revision`), 200)).toEqual({
    editionId: id,
    revisionId: f.post.revisionId,
    sha256: f.post.sha256,
    licence: 'CC0-1.0',
    body: f.body,
  });
  expect((await wire(f.buyer.bearer, `/v1/posts/${f.post.id}`)).status).toBe(404);
  await seedResourceDenial(f.native.database.pool, f.route, f.thread.id, f.buyer.actor.accountId, ['thread:read']);
  expect(await mechanical()).toEqual(authority);
  expect(
    await readContentEditionSaleAuthority(deps, id, { actor: f.buyer.actor, deadline: Date.now() + 10000 }),
  ).toBeNull();
  expect(
    (
      await wire(f.buyer.bearer, `${base}/revision`, 'GET', undefined, undefined, randomUUID(), {
        'if-none-match': '*',
      })
    ).status,
  ).toBe(404);
  // A source read is an independent restored action, never reused post:revise evidence.
  await seedResourceDenial(f.native.database.pool, f.route, f.post.id, f.author.actor.accountId, ['post:read']);
  await expect(mechanical()).rejects.toBeInstanceOf(AccessUnavailableError);
});

test('mechanical edition eligibility preserves immutable subject association and refuses removed native source', async () => {
  const f = await fixture();
  const id = f.draft.editionId;
  const base = `/v1/contentEditions/${id}`;
  const deps = { clock: () => new Date(), pool: f.native.database.pool, access: f.native.access };
  const mechanical = () => readContentEditionMechanicalSaleAuthority(deps, id, { deadline: Date.now() + 10000 });
  await value(wire(f.token, `${base}:publish`, 'POST', {}, '1'), 200);
  const authority = await mechanical();
  expect(authority?.targetSubjectId).toBe(f.targetSubjectId);
  await value(
    wire(
      f.token,
      `/v1/posts/${f.post.id}/revisions`,
      'POST',
      { body: fromPlainText('A new head cannot reassociate the pinned source'), subjectIds: [] },
      f.post.revisionId,
    ),
    201,
  );
  expect(await mechanical()).toEqual(authority);
  await value(wire(f.token, `/v1/posts/${f.post.id}`, 'DELETE'), 200);
  expect(await mechanical()).toBeNull();
  expect(
    (await wire(f.token, `${base}/revision`, 'GET', undefined, undefined, randomUUID(), { 'if-none-match': '*' }))
      .status,
  ).toBe(404);
});
