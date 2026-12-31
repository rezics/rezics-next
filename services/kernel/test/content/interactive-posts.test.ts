import { expect, test } from 'bun:test';
import { fromMarkdown, fromPlainText } from '@rezics/document';
import { buildInteractiveWeb } from '@rezics/interactive-web';
import type {
  InteractiveAdmission,
  InteractiveLaunch,
  InteractiveRequest,
  InteractiveResponse,
  InteractiveSummary,
  InteractiveTarget,
} from '@rezics/operations/interactive-post';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import type { SelectionSearchPage } from '../../src/content/selection-search-schema.ts';
import { routeOf } from '../../src/route/route.ts';
import { replayDiscussionEvents } from './support/discussion-place-seed.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeGrantor } from './support/native-system.ts';
import { postPublicationFixture, type PublicationPost } from './support/post-publication-fixture.ts';

type Native = Awaited<ReturnType<typeof postPublicationFixture>>;
type Requests = InteractiveRequest & { admission: InteractiveLaunch };
type Responses = InteractiveResponse & { admission: InteractiveAdmission };

function pointIds(post: PublicationPost) {
  return { postId: post.id, revisionId: post.revisionId };
}

async function prepare(target: InteractiveTarget, label: string) {
  const {
    manifest,
    source,
    output: sealedOutput,
  } = await buildInteractiveWeb({
    html: '<button>Next chapter</button>',
    css: 'button { color: navy }',
    js: `document.querySelector("button").onclick = function () { this.textContent = "scriptmarker ${label}" }`,
  });
  const input = { target, source: manifest.source, output: manifest.output };
  const chunk = { index: 0, base64: Buffer.from(source).toString('base64'), sha256: manifest.source.sha256 };
  const { scriptHashes, styleHashes, output } = manifest;
  return { input, chunk, sealedOutput, runtime: { ...output, scriptHashes, styleHashes } };
}

async function interactivePosts(f: Native) {
  const { author, system } = f;
  const { other: reader, moderator: reviewer } = system.actors;
  const clientId = 'interactive_approval_' + crypto.randomUUID();
  const scopes = ['access:grant', 'gate:any', 'moderation:takedown'];
  await system.nativeAuth.internal.registerClient({ clientId, firstParty: true, scopes });
  const operator = await system.auth.issue({ accountId: nativeGrantor(system).actor.accountId, clientId, scopes });
  const placeId: string = f.realm.realmId;

  async function send<K extends keyof Requests>(actor: Native['author'], op: K, body: Requests[K], status = 200) {
    const result = await f.call('POST', '/v1/interactive-posts/' + op, body, { bearer: actor.bearer });
    expect(result.status, op + ' ' + (result.status === status ? '' : JSON.stringify(result.value))).toBe(status);
    return result.value as Responses[K];
  }
  const grant = (actor: Native['author'], ...permissions: ('read' | 'run' | 'author' | 'review')[]) =>
    grantAccountActions(
      system.kernel,
      operator,
      PLATFORM_RESOURCE,
      actor.actor.accountId,
      permissions.map((permission) => 'gate:interactive_post_' + permission),
    );
  async function revokeRead() {
    const result = await f.call(
      'POST',
      '/v1/grants:revoke',
      {
        resource: PLATFORM_RESOURCE,
        subject: { kind: 'account', id: reader.actor.accountId },
        actions: ['gate:interactive_post_read'],
        valid: '(,)',
      },
      { bearer: operator.bearer },
    );
    expect(result.status, JSON.stringify(result.value)).toBe(200);
  }
  async function search(phrase: string, beyondFirstPage = false) {
    const matches: SelectionSearchPage['matches'] = [];
    let cursor: string | null = null;
    for (let index = 0; index < 32; index++) {
      const response = await f.call(
        'POST',
        `/v1/publication-places/${placeId}/discussion-search`,
        {
          selection: {},
          includeOpenings: true,
          phrase,
          ...(cursor ? { cursor } : {}),
        },
        { other: true },
      );
      expect(response.status, JSON.stringify(response.value)).toBe(200);
      const page = response.value as SelectionSearchPage;
      expect(page.coverage).toBe('current');
      if (beyondFirstPage && index === 0) {
        expect(page.matches).toEqual([]);
        expect(page.nextCursor).toBeString();
      }
      matches.push(...page.matches);
      if (!page.nextCursor) return matches;
      cursor = page.nextCursor;
    }
    throw new Error('Search did not finish within the fixture population');
  }
  async function invite() {
    // Both can moderate and author. Only the independent reviewer may approve.
    await grant(author, 'read', 'author', 'review', 'run');
    await grant(reviewer, 'read', 'review', 'run', 'author');
    await grantAccountActions(
      system.kernel,
      operator,
      { route: routeOf(placeId)!, id: placeId },
      reviewer.actor.accountId,
      ['moderation:takedown'],
    );
  }
  async function upload({ input, chunk, runtime }: Awaited<ReturnType<typeof prepare>>) {
    const { packageVersionId, threadId } = await send(author, 'begin', input);
    await send(author, 'append', { packageVersionId, ...chunk });
    expect(await send(author, 'status', { packageVersionId })).toMatchObject({ nextIndex: 1 });
    expect(await send(author, 'seal', { packageVersionId })).toMatchObject({ state: 'sealed' });
    const web = { kind: 'web', version: 1, packageVersionId } as const;
    return { threadId, packageVersionId, chunk, runtime: { packageVersionId, ...runtime }, web };
  }
  async function decide(summary: InteractiveSummary, decision: InteractiveRequest['decide']['decision']) {
    return send(reviewer, 'decide', {
      approvalId: summary.approvalId,
      expectedVersion: summary.version,
      decision,
      reason: 'Reviewed timeline and text',
    });
  }
  return { author, reader, reviewer, placeId, send, upload, decide, search, grant, invite, revokeRead };
}

test('only the approved text and interactive version publish together, and launch follows the current Post', async () => {
  const f = await postPublicationFixture();
  try {
    const { author, reader, reviewer, placeId, send, upload, decide, search, grant, invite, revokeRead } =
      await interactivePosts(f);
    const target = { kind: 'opening', placeId, idempotencyKey: crypto.randomUUID() } as const;
    const first = await prepare(target, 'first');
    await send(author, 'begin', first.input, 403);
    await invite();
    const ordinary = await f.thread();
    const ordinaryReply = { kind: 'reply', threadId: ordinary.id, parentId: null } as const;
    await send(author, 'begin', { ...first.input, target: ordinaryReply }, 404);
    const { threadId, packageVersionId, chunk, runtime, web } = await upload(first);
    const preview = { purpose: 'author', packageVersionId } as const;
    const admitted = await send(author, 'admission', preview);
    expect(admitted).toMatchObject(runtime);
    expect(await f.system.interactiveStore.read(admitted.key, admitted.byteCount, admitted.sha256)).toEqual(
      first.sealedOutput,
    );
    await send(reviewer, 'admission', preview, 404);

    const text = {
      title: 'Timeline of the reading club',
      body: fromMarkdown('The first meeting was at 湖畔书屋. >!concealed ending!<'),
      licence: 'MIT',
    };
    await send(author, 'submit', { target, packageVersionId, ...text, body: fromMarkdown('>!Hidden!<') }, 400);
    const pending = await send(author, 'submit', { target, packageVersionId, ...text });
    const { approvalId } = pending;
    expect(pending.state).toBe('pending');
    const review = { purpose: 'review', approvalId } as const;
    const candidate = await send(reviewer, 'inspect', { role: 'reviewer', approvalId });
    expect(candidate).toMatchObject({ ...text, threadId, packageVersionId });
    expect(candidate.target).toEqual({ kind: 'opening', placeId });
    expect(await send(reviewer, 'source', { ...review, index: 0 })).toEqual(chunk);
    expect(await send(reviewer, 'admission', review)).toMatchObject(runtime);
    await send(
      author,
      'decide',
      {
        approvalId,
        expectedVersion: pending.version,
        decision: 'approve',
        reason: 'Own submission',
      },
      404,
    );
    expect((await decide(pending, 'approve')).state).toBe('approved');

    const presentation = { ...web, approvalId };
    const opening = { ...text, presentation, placeId, subjectIds: [], visibility: 'published' };
    const key = target.idempotencyKey;
    expect((await f.call('POST', '/v1/threads', opening)).status).toBe(409);
    expect(
      (await f.call('POST', '/v1/threads', { ...opening, body: fromPlainText('Different account') }, { key })).status,
    ).toBe(409);
    const publish = () => f.call('POST', '/v1/threads', opening, { key });
    const published = await publish();
    expect(published.status, JSON.stringify(published.value)).toBe(201);
    expect(published.value.thread.id).toBe(threadId);
    const post: PublicationPost = published.value.thread.firstPost;
    expect((await publish()).value.thread.firstPost.revisionId).toBe(post.revisionId);
    expect((await f.state(post.id)).revisions).toBe(1);
    await replayDiscussionEvents(f.pool, routeOf(threadId)!, threadId);

    const path = '/v1/posts/' + post.id;
    const read = (url: string) => f.call('GET', url, undefined, { other: true });
    const point = (post: PublicationPost) => ({ purpose: 'read', threadId, ...pointIds(post) }) as const;
    const launch = (current: PublicationPost, status = 200) => send(reader, 'admission', point(current), status);
    expect((await read(path)).status).toBe(404);
    await grant(reader, 'read');
    const observed = await read(path);
    expect(observed.value.post.body).toEqual(text.body);
    expect(observed.value.post.presentation).toEqual({ ...web, byteCount: runtime.byteCount });
    expect(JSON.stringify(observed.value)).not.toContain('scriptmarker');
    expect(JSON.stringify(observed.value)).not.toContain(admitted.key);
    await launch(post, 403);
    await grant(reader, 'run');
    expect(await launch(post)).toMatchObject(runtime);
    expect(await search('湖畔书屋')).toMatchObject([{ ...pointIds(post), threadId, kind: 'opening' }]);
    expect(await search('scriptmarker')).toEqual([]);
    expect(await search('concealed ending')).toEqual([]);

    const edit = { kind: 'edit', threadId, postId: post.id, baseRevisionId: post.revisionId } as const;
    const updated = { ...text, body: fromPlainText('The meeting moved to a riverside library.') };
    expect((await f.revise(post, updated)).status).toBe(409);
    expect((await f.revise(post, { ...updated, presentation })).status).toBe(409);
    const replacement = await send(author, 'submit', { packageVersionId, target: edit, ...updated });
    expect(await launch(post)).toMatchObject(runtime);
    const approved = await decide(replacement, 'approve');
    const revised = await f.revise(post, { ...updated, presentation: { ...web, approvalId: approved.approvalId } });
    expect(revised.status, JSON.stringify(revised.value)).toBe(200);
    const current: PublicationPost = revised.value.post;
    await launch(post, 404);
    expect(await launch(current)).toMatchObject(runtime);
    expect(await search('湖畔书屋')).toEqual([]);
    expect(await search('riverside library')).toMatchObject([{ ...pointIds(current), threadId }]);

    const active = await send(reviewer, 'inspect', { role: 'reviewer', approvalId: approved.approvalId });
    expect(active).toMatchObject({ state: 'published', ...pointIds(current) });
    const stopped = await decide(active, 'suspend');
    await launch(current, 404);
    expect((await read(path)).value.post.body).toEqual(updated.body);
    await f.command(path, undefined, 204, 'DELETE');
    expect(await search('riverside library')).toEqual([]);
    await f.command(path + ':restore', undefined, 204);
    await launch(current, 404);
    await decide(stopped, 'restore');
    expect(await launch(current)).toMatchObject(runtime);

    // Change only the package. Withdrawing a review must not replace the live pair.
    const swap = { ...edit, baseRevisionId: current.revisionId };
    const changed = await upload(await prepare(swap, 'new chapter'));
    const submit = () =>
      send(author, 'submit', { ...updated, target: swap, packageVersionId: changed.packageVersionId });
    const replace = (approvalId: string) =>
      f.revise(current, { ...updated, presentation: { ...changed.web, approvalId } });
    const abandoned = await decide(await submit(), 'approve');
    await send(author, 'withdraw', { approvalId: abandoned.approvalId, expectedVersion: abandoned.version });
    expect((await replace(abandoned.approvalId)).status).toBe(409);
    expect(await launch(current)).toMatchObject(runtime);
    const accepted = await decide(await submit(), 'approve');
    const swapped = await replace(accepted.approvalId);
    expect(swapped.status, JSON.stringify(swapped.value)).toBe(200);
    const latest: PublicationPost = swapped.value.post;
    await launch(current, 404);
    expect(await launch(latest)).toMatchObject(changed.runtime);
    await f.command(path, undefined, 204, 'DELETE');
    await launch(latest, 404);
    await f.command(path + ':restore', undefined, 204);
    expect(await launch(latest)).toMatchObject(changed.runtime);

    // One opening and 23 ordinary replies fill a source window before the only matching reply.
    const replies = `/v1/threads/${threadId}/posts`;
    for (let index = 0; index < 23; index++)
      await f.command(replies, { body: fromPlainText('Reading notes ' + index), licence: 'MIT' });
    const replyTarget = { kind: 'reply', threadId, parentId: null } as const;
    const next = await upload(await prepare(replyTarget, 'reply'));
    const replyText = { body: fromPlainText('The map starts at 春晓渡口.'), licence: 'MIT' };
    const replyReview = await send(author, 'submit', {
      ...replyText,
      target: replyTarget,
      packageVersionId: next.packageVersionId,
    });
    await decide(replyReview, 'approve');
    const { post: reply } = await f.command(replies, {
      ...replyText,
      presentation: { ...next.web, approvalId: replyReview.approvalId },
    });
    expect(await search('春晓渡口', true)).toMatchObject([{ ...pointIds(reply), threadId, kind: 'reply' }]);
    expect(await launch(reply)).toMatchObject(next.runtime);

    const detached = await f.revise(latest, { ...updated, presentation: null });
    expect(detached.status, JSON.stringify(detached.value)).toBe(200);
    await launch(latest, 404);
    const plain = (await read(path)).value.post;
    expect(plain.body).toEqual(updated.body);
    expect(plain.presentation ?? null).toBeNull();
    const original = path + '/revisions/' + post.revisionId;
    expect((await read(original)).value.post.body).toEqual(text.body);
    expect((await f.call('GET', '/v1/threads/' + threadId, undefined, { anonymous: true })).status).toBe(404);
    await revokeRead();
    expect((await read('/v1/posts/' + ordinary.firstPost.id)).status).toBe(200);
    expect((await read(path)).status).toBe(404);
    expect((await read(original)).status).toBe(404);
    expect((await read('/v1/posts/' + reply.id)).status).toBe(404);
    expect(await search('春晓渡口')).toEqual([]);
    await launch(reply, 403);
  } finally {
    await f.close();
  }
}, 180_000);
