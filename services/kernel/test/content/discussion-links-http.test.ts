import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { noEffect, runCommand } from '../../src/command/command.ts';
import { eraseAccountAuthoredItem, eraseAccountAuthoredPage } from '../../src/content/account-erasure-authored.ts';
import { clearErasedPostRevisions } from '../../src/content/erased-post-cleanup.ts';
import { closeErasureFence } from '../../src/content/erasure-fence.ts';
import type { LinkInput } from '../../src/content/discussion-link-schemas.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { seedResourceDenial } from './support/disclosure-fixtures.ts';

type World = Awaited<ReturnType<typeof realmBoardWorld>>;
type Report = { id: string; title: string; firstPost: { id: string; revisionId: string } };
const key = () => crypto.randomUUID();

function admit(w: World, id: string) {
  return w.checked('POST', '/v1/grants', {
    resource: PLATFORM_RESOURCE,
    subject: { kind: 'account', id },
    actions: ['gate:realm_discussion_classification'],
    valid: '(,)',
  });
}

async function reports(w: World) {
  const realmId = w.realm.realmId as string;
  const base = '/v1/realms/' + realmId;
  const subjectId = await w.subject('rezics:AIModelRelease');
  const publish = async (
    title: string,
    status?: string,
    placeId = realmId,
    bearer = w.owner.bearer,
  ): Promise<Report> => {
    const { thread } = await w.checked(
      'POST',
      '/v1/threads',
      {
        placeId,
        subjectId,
        title,
        licence: 'MIT',
        visibility: 'published',
        body: fromPlainText(title),
        ...(status ? { classification: { policyRevision: 1, choices: [status] } } : {}),
      },
      201,
      { bearer },
    );
    return thread;
  };
  const path = (source: Report) => base + '/discussionLinks/' + source.id;
  const page = (source: Report, shared = false) =>
    (shared ? base + '/publicDiscussionLinks/' + source.id : path(source)) +
    '?openingRevisionId=' +
    source.firstPost.revisionId;
  await admit(w, w.owner.accountId);
  return { realmId, base, publish, path, page };
}

function link(source: Report, target: Report, relation: LinkInput['relation']): LinkInput {
  return {
    targetId: target.id,
    openingRevisionId: source.firstPost.revisionId,
    targetOpeningRevisionId: target.firstPost.revisionId,
    relation,
  };
}

test('a duplicate directs readers to one original while citations, status, watches and reply locks stay local', async () => {
  const w = await realmBoardWorld();
  try {
    const { base, publish, path, page } = await reports(w);
    const filing = base + '/discussionClassifications';
    const field = {
      id: key(),
      name: 'Status',
      status: true,
      source: 'assignment',
      required: false,
      maximum: 1,
      options: ['Open', 'Fixed'].map((label) => ({ id: key(), label, managerOnly: true })),
    };
    await w.checked('PUT', base + '/discussionFields', { policyRevision: 0, fields: [field] }, 200);
    const { fields } = await w.checked('GET', filing + '?fieldsOnly=yes', undefined, 200);
    const [open, fixed] = fields[0].options;
    const original = await publish('Offline model fails to load', fixed.id);
    const copy = await publish('Startup fails without a network connection', open.id);
    const other = await publish('Timeout on startup');
    const thread = (report: Report) => '/v1/threads/' + report.id;
    const reply = { body: fromPlainText('Reproduce with an empty model cache.'), licence: 'MIT' };
    const { post } = await w.checked('POST', thread(copy) + '/posts', reply);
    const revisions = '/v1/posts/' + post.id + '/revisions';
    await w.checked('POST', revisions, { ...reply, body: fromPlainText('Use a clean profile.') }, 200, {
      headers: { 'if-match': JSON.stringify(post.revisionId) },
    });
    await w.checked('PUT', thread(copy) + '/watch', undefined, 204);

    const mark = link(copy, original, 'duplicateOf');
    const receipt = { key: key() };
    const read = (report: Report) => w.checked('GET', page(report), undefined, 200);
    await w.checked('PUT', path(copy), link(copy, copy, 'related'), 400);
    await w.checked('PUT', path(copy), { ...mark, openingRevisionId: other.firstPost.revisionId }, 409);
    await w.checked('PUT', path(copy), mark, 200, receipt);
    const marked = await read(copy);
    expect(marked).toMatchObject({
      canManage: true,
      links: [{ id: original.id, relation: 'duplicateOf', linkId: expect.any(String) }],
    });
    const { linkId } = marked.links[0];
    expect(await w.checked('PUT', path(copy), mark, 200, receipt)).toEqual({ linked: true });
    expect(await read(copy)).toEqual(marked);
    expect((await read(original)).links).toMatchObject([{ id: copy.id, relation: 'duplicate', linkId }]);
    // Neither a contradictory pair nor a second hop in either direction can silently redirect a report.
    await w.checked('PUT', path(original), link(original, copy, 'duplicateOf'), 409);
    await w.checked('PUT', path(copy), link(copy, original, 'related'), 409);
    await w.checked('PUT', path(copy), link(copy, other, 'duplicateOf'), 409);
    await w.checked('PUT', path(original), link(original, other, 'duplicateOf'), 409);
    await w.checked('PUT', path(other), link(other, copy, 'duplicateOf'), 409);

    await w.checked('POST', thread(copy) + '/posts', reply);
    const lock = thread(copy) + '/reply-lock';
    await w.checked('PUT', lock, { expectedVersion: null, reason: 'concluded' }, 204);
    const { post: edited } = await w.checked(
      'POST',
      '/v1/posts/' + original.firstPost.id + '/revisions',
      { body: fromPlainText('Fixed in the latest build.'), licence: 'MIT' },
      200,
      { headers: { 'if-match': JSON.stringify(original.firstPost.revisionId) } },
    );
    expect((await read(copy)).links).toMatchObject([{ linkId, id: original.id, openingRevisionId: edited.revisionId }]);
    await w.checked('PUT', path(copy), { ...mark, removeLinkId: linkId }, 409);
    const updated = { ...original, firstPost: edited };
    const withdraw = { ...link(updated, copy, 'duplicate'), removeLinkId: linkId };
    const undo = { key: key() };
    expect(await w.checked('PUT', path(updated), withdraw, 200, undo)).toEqual({ linked: false });
    for (const [report, status, watching] of [
      [copy, open.id, true],
      [updated, fixed.id, false],
    ] as const) {
      expect((await read(report)).links).toEqual([]);
      expect((await w.checked('GET', thread(report), undefined, 200)).thread).toMatchObject({
        id: report.id,
        firstPost: { id: report.firstPost.id, revisionId: report.firstPost.revisionId },
      });
      const current = await w.checked('GET', filing + '?threadId=' + report.id, undefined, 200);
      expect(current.thread.choices).toEqual([status]);
      expect(await w.checked('GET', thread(report) + '/watch', undefined, 200)).toEqual({ watching });
    }
    await w.checked('POST', thread(copy) + '/posts', reply, 409);
    await w.checked('POST', thread(updated) + '/posts', reply);
    const cited = await w.checked('GET', revisions + '/' + post.revisionId, undefined, 200);
    expect(cited.post).toMatchObject({ threadId: copy.id, revisionId: post.revisionId, body: reply.body });

    // Withdrawing an earlier incarnation must not remove a later decision about the same pair.
    await w.checked('PUT', path(copy), link(copy, updated, 'duplicateOf'), 200);
    await w.checked('PUT', path(updated), withdraw, 200, undo);
    await w.checked('PUT', path(updated), withdraw, 409);
    expect((await read(copy)).links[0].linkId).not.toBe(linkId);
  } finally {
    await w.close();
  }
}, 120_000);

test('related links are symmetric and a hidden first window advances without disclosing either endpoint', async () => {
  const w = await realmBoardWorld();
  try {
    const { realmId, publish, path, page } = await reports(w);
    const manager = await w.person();
    const viewer = { bearer: manager.bearer };
    const report = await publish('Slow model startup');
    const targets: Report[] = [];
    for (let n = 1; n <= 6; n++) targets.push(await publish('Slow startup example ' + n));
    targets.sort((a, b) => a.id.localeCompare(b.id));
    const original = targets.pop()!;
    const first = targets[0]!;
    const last = targets[4]!;
    const other = await w.checked('POST', '/v1/realms', {
      title: 'Another support forum',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    });
    const outside = await publish('Same release in another Realm', undefined, other.realm.realmId);
    await w.checked('PUT', path(report), link(report, outside, 'related'), 404);
    await admit(w, manager.accountId);
    const delegated = {
      resource: { route: routeOf(realmId)!, id: realmId },
      subject: { kind: 'account', id: manager.accountId },
      actions: ['realm:manage'],
      valid: '(,)',
    };
    const command = link(report, first, 'related');
    const receipt = { ...viewer, key: key() };
    await w.checked('PUT', path(report), command, 403, viewer);
    await w.checked('POST', '/v1/grants', delegated);
    await w.checked('PUT', path(report), command, 200, receipt);
    const reverse = await w.checked('GET', page(first), undefined, 200, viewer);
    expect(reverse.links).toMatchObject([{ id: report.id, relation: 'related' }]);
    const { linkId } = reverse.links[0];
    await w.checked('PUT', path(first), link(first, report, 'related'), 200, viewer);
    for (const target of targets.slice(1)) await w.checked('PUT', path(target), link(target, report, 'related'), 200);
    const publicPage = page(report, true);
    await w.checked('GET', publicPage, undefined, 403, viewer);
    await w.checked('POST', '/v1/platform/exposure/realm_discussion_directory:open', undefined, 200);
    const guest = await w.kernel.handle(new Request('http://kernel.test' + publicPage));
    expect(guest.status).toBe(200);
    expect(guest.headers.get('cache-control')).toBe('private, no-store');
    const visible = await guest.json();
    expect(visible).toMatchObject({
      canManage: false,
      links: targets.slice(0, 4).map(({ id, title }) => ({ id, title, relation: 'related' })),
    });
    expect(visible).toHaveProperty('links.0.linkId', linkId);

    for (const target of targets.slice(0, 4)) {
      const id = target === first ? target.firstPost.id : target.id;
      await seedResourceDenial(w.db.admin, routeOf(id)!, id, manager.accountId, [
        target === first ? 'post:read' : 'thread:read',
      ]);
    }
    const hidden = await w.checked('GET', publicPage, undefined, 200, viewer);
    expect(hidden).toMatchObject({ links: [], nextCursor: expect.any(String) });
    expect(JSON.stringify(hidden)).not.toContain(first.id);
    expect((await w.checked('GET', page(report), undefined, 200, viewer)).links).toEqual([]);
    const after = '&cursor=' + encodeURIComponent(hidden.nextCursor);
    const resumed = await w.checked('GET', publicPage + after, undefined, 200, viewer);
    expect(resumed).toMatchObject({ links: [{ id: last.id, title: last.title }], nextCursor: null });
    await w.checked('GET', publicPage + after, undefined, 400);
    await w.checked('GET', page(report) + after, undefined, 400, viewer);
    await w.checked('GET', page(first, true), undefined, 404, viewer);
    await w.checked('PUT', path(report), command, 404, receipt);
    await w.checked('PUT', path(report), { ...command, removeLinkId: linkId }, 404, viewer);
    await w.checked('PUT', path(first), link(first, last, 'related'), 404, viewer);
    await w.checked('PUT', path(last), link(last, first, 'related'), 404, viewer);

    // A readable link still requires live local management, even for its original command.
    const remove = { ...link(last, report, 'related'), removeLinkId: resumed.links[0].linkId };
    const retry = { ...viewer, key: key() };
    await w.checked('PUT', path(last), remove, 200, retry);
    await w.checked('POST', '/v1/grants:revoke', delegated, 200);
    await w.checked('PUT', path(last), remove, 403, retry);
    expect((await w.checked('GET', page(last), undefined, 200, viewer)).links).toEqual([]);
    expect((await w.checked('GET', page(first), undefined, 200)).links).toEqual(reverse.links);

    // Even the last UUID is first when it is canonical. The fourth related link must remain reachable.
    await w.checked('PUT', path(report), link(report, original, 'duplicateOf'), 200);
    const start = await w.checked('GET', page(report), undefined, 200);
    expect(start.links).toMatchObject([
      { id: original.id, relation: 'duplicateOf' },
      ...targets.slice(0, 3).map(({ id }) => ({ id, relation: 'related' })),
    ]);
    const next = page(report) + '&cursor=' + encodeURIComponent(start.nextCursor);
    const end = await w.checked('GET', next, undefined, 200);
    expect(end).toMatchObject({ links: [{ id: targets[3]!.id, relation: 'related' }], nextCursor: null });

    // The public route closes even to a signed-in manager. A private decision still checks both ends.
    await w.checked('PATCH', '/v1/realms/' + realmId, { visibility: 'protected' }, 200, {
      headers: { 'if-match': JSON.stringify(w.realm.headRevisionId) },
    });
    await w.checked('GET', publicPage, undefined, 404);
    const restricted = await w.checked('GET', page(original), undefined, 200);
    expect(restricted.links).toMatchObject([{ id: report.id, relation: 'duplicate' }]);
    await w.checked(
      'PUT',
      path(original),
      {
        ...link(original, report, 'duplicate'),
        removeLinkId: restricted.links[0].linkId,
      },
      200,
    );
    expect((await w.checked('GET', page(original), undefined, 200)).links).toEqual([]);
  } finally {
    await w.close();
  }
}, 120_000);

test('a restorable original keeps its links until purge frees the surviving report', async () => {
  const w = await realmBoardWorld();
  try {
    const { realmId, publish, path, page } = await reports(w);
    const copy = await publish('Offline startup stalls');
    const original = await publish('Startup hangs on an empty cache');
    const replacement = await publish('Cache initialization blocks offline startup');
    const other = await publish('Model weights fail to download');
    const mark = link(copy, original, 'duplicateOf');
    const receipt = { key: key() };
    await w.checked('PUT', path(copy), mark, 200, receipt);
    await w.checked('PUT', path(original), link(original, other, 'related'), 200);
    await w.checked('PUT', path(replacement), link(replacement, other, 'related'), 200);
    const read = (report: Report) => w.checked('GET', page(report), undefined, 200);
    const before = await read(copy);
    const expired = () => new Date(Date.now() + 31 * 86_400_000);
    const { post: reply } = await w.checked('POST', '/v1/threads/' + original.id + '/posts', {
      body: fromPlainText('Reproduced on an empty cache.'),
      licence: 'MIT',
    });
    await w.checked('DELETE', '/v1/posts/' + reply.id, undefined, 204);
    await clearErasedPostRevisions(w.db.pool, { postId: reply.id }, Date.now() + 20_000, expired);
    expect(await read(copy)).toEqual(before);

    const postId = original.firstPost.id;
    const post = '/v1/posts/' + postId;
    const redirect = link(copy, replacement, 'duplicateOf');
    await w.checked('DELETE', post, undefined, 204);
    await clearErasedPostRevisions(w.db.pool, { postId }, Date.now() + 20_000);
    expect((await read(copy)).links).toEqual([]);
    await w.checked('PUT', path(copy), redirect, 409);
    await w.checked('POST', post + ':restore', undefined, 204);
    expect(await read(copy)).toEqual(before);

    await w.checked('DELETE', post, undefined, 204);
    await clearErasedPostRevisions(w.db.pool, { postId }, Date.now() + 20_000, expired);
    await w.checked('PUT', path(copy), mark, 404, receipt);
    await w.checked('PUT', path(copy), redirect, 200);
    await clearErasedPostRevisions(w.db.pool, { postId }, Date.now() + 20_000, expired);
    expect((await read(copy)).links).toMatchObject([{ id: replacement.id, relation: 'duplicateOf' }]);
    expect((await read(other)).links).toMatchObject([{ id: replacement.id, relation: 'related' }]);
    const remaining = await w.db.admin.query(
      'SELECT 1 FROM content.discussion_link WHERE route=$1 AND realm_id=$2 AND (source_id=$3 OR target_id=$3)',
      [routeOf(realmId), realmId, original.id],
    );
    expect(remaining.rows).toEqual([]);
  } finally {
    await w.close();
  }
}, 120_000);

test('account erasure resumes a high-degree duplicate and retires a late original without touching the survivors', async () => {
  const w = await realmBoardWorld();
  try {
    const { realmId, publish, path, page } = await reports(w);
    const writer = await w.person();
    const { accountId, bearer } = writer;
    const original = await publish('Offline startup hangs');
    const copy = await publish('No startup progress', undefined, realmId, bearer);
    const late = await publish('Initialization stalls on a fresh install', undefined, realmId, bearer);
    const survivor = await publish('New installs hang');
    const destination = await publish('Missing cached model prevents startup');
    await w.checked('PUT', path(copy), link(copy, original, 'duplicateOf'), 200);
    await w.checked('PUT', path(survivor), link(survivor, late, 'duplicateOf'), 200);
    await w.checked('DELETE', '/v1/posts/' + late.firstPost.id, undefined, 204, { bearer });
    const redirect = link(original, destination, 'duplicateOf');
    await w.checked('PUT', path(original), redirect, 409);

    // Only the first pair needs visible endpoints. Extra keys exercise the durable page boundary.
    const route = routeOf(realmId)!;
    const ids = () => Array.from({ length: 100 }, () => newId(route));
    const { admin, pool } = w.db;
    await admin.query(
      `INSERT INTO content.discussion_link(route,realm_id,source_id,target_id,duplicate,link_id)
       SELECT $1,$2,LEAST($3::uuid,other),GREATEST($3::uuid,other),false,edge
       FROM unnest($4::uuid[],$5::uuid[]) AS f(other,edge)`,
      [route, realmId, copy.id, ids(), ids()],
    );
    const incident = async () =>
      (
        await admin.query(
          'SELECT 1 FROM content.discussion_link WHERE route=$1 AND realm_id=$2 AND (source_id=$3 OR target_id=$3)',
          [route, realmId, copy.id],
        )
      ).rowCount;
    const home = routeOf(accountId)!;
    await admin.query(
      `INSERT INTO content.author_item(route,author_account_id,item_kind,item_id,thread_id,thread_kind,created_at,source_epoch,source_position)
       VALUES ($1,$2,'thread',$3,$3,'discussion',clock_timestamp(),1,1)`,
      [home, accountId, copy.id],
    );
    await admin.query('INSERT INTO access.erasure(route,account_id,version,at) VALUES ($1,$2,1,clock_timestamp())', [
      home,
      accountId,
    ]);
    await runCommand(pool, { maintenance: true, partition: partitionOf(home) }, async (tx) => {
      await closeErasureFence(tx, accountId);
      return noEffect(null);
    });
    const first = await eraseAccountAuthoredPage({ pool }, accountId, null);
    expect(first.next).toEqual({ itemKind: 'thread', itemId: copy.id, linkPage: 1 });
    expect(await incident()).toBe(1);
    expect(await eraseAccountAuthoredPage({ pool }, accountId, null)).toEqual(first);
    expect(await incident()).toBe(1);
    expect((await eraseAccountAuthoredPage({ pool }, accountId, first.next)).next).toBeNull();
    expect(await incident()).toBe(0);
    const retained = await admin.query(
      'SELECT availability,author_erased FROM content.post WHERE route=$1 AND post_id=$2',
      [routeOf(copy.firstPost.id), copy.firstPost.id],
    );
    expect(retained.rows).toEqual([{ availability: 'available', author_erased: true }]);
    expect((await w.checked('GET', page(original), undefined, 200)).links).toEqual([]);
    await w.checked('PUT', path(original), redirect, 200);

    const retireLate = () => eraseAccountAuthoredItem({ pool }, accountId, 'post', late.firstPost.id);
    await retireLate();
    await w.checked('PUT', path(survivor), link(survivor, destination, 'duplicateOf'), 200);
    await retireLate();
    expect((await w.checked('GET', page(survivor), undefined, 200)).links).toMatchObject([{ id: destination.id }]);
  } finally {
    await w.close();
  }
}, 120_000);
