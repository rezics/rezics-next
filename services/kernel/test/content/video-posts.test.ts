import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { VideoReference, VideoTarget } from '@rezics/definitions/video';
import { normalizeDocument, type DocumentNode } from '@rezics/document';
import { eraseAccountAuthoredItem } from '../../src/content/account-erasure-authored.ts';
import readChain from '../../src/content/read-chain.sql';
import { postVideoNodes } from '../../src/content/video/post-index.ts';
import { canReadVideoPost, readVideoPostAppearances } from '../../src/content/video/posts.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { accountDeletionRuntime, deletePersona, drainEffects } from '../support/account-deletion.ts';
import { postPublicationFixture, type PublicationPost } from './support/post-publication-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

setDefaultTimeout(180_000);
let f: Awaited<ReturnType<typeof postPublicationFixture>>;
beforeAll(async () => {
  f = await postPublicationFixture();
});
afterAll(async () => {
  await f?.close();
});

const guest = { kind: 'anonymous' } as const;
const deadline = () => Date.now() + 30_000;
const deps = (fixture = f) => ({
  pool: fixture.pool,
  access: fixture.system.access,
  tokens: fixture.system.tokenKeys,
  clock: () => new Date(),
});
const video = (id: string, reference: VideoReference, conceal = false): DocumentNode => ({
  type: 'video',
  attrs: { id, reference, caption: 'Do not copy the caption', conceal },
});
const body = (...content: DocumentNode[]) =>
  normalizeDocument({ version: 'rezics-document-v1', profile: 'blocks', doc: { type: 'doc', content } });
const target = (threadId: string, post: PublicationPost, nodeId: string, reference: VideoReference): VideoTarget => ({
  context: GLOBAL_CONTEXT,
  use: 'embed',
  reference,
  post: { threadId, postId: post.id, revisionId: post.revisionId, nodeId },
});
const point = (input: VideoTarget) => canReadVideoPost(deps(), guest, input, deadline());
const page = (subjectId: string, cursor?: string) =>
  readVideoPostAppearances(deps(), guest, subjectId, cursor, deadline());
const projection = async (postId: string, fixture = f) =>
  (
    await fixture.pool.query('SELECT revision_id FROM content.post_video WHERE route=$1 AND post_id=$2', [
      routeOf(postId),
      postId,
    ])
  ).rows;

test('preview concealment follows ancestors and ignores lookalikes inside extension payloads', () => {
  const reference = { subjectId: newId(40) };
  const nodes = postVideoNodes({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        { type: 'blockquote', marks: [{ type: 'spoiler' }], content: [video('nested', reference)] },
        { type: 'extensionBlock', attrs: { payload: { content: [video('embedded', reference)] } } },
        video('sibling', reference),
      ],
    },
  });
  expect(nodes.map((node) => node.concealed)).toEqual([true, false]);
});

test('publishing creates a placement without changing topics and a readable older revision cannot keep it', async () => {
  const reference = {
    subjectId: newId(22),
    timelineId: newId(33),
    packageRevisionId: newId(44),
    startMs: 0,
    endMs: 1200,
  };
  const nodeId = 'excerpt "one"';
  const document = body(video(nodeId, reference));
  const { id, firstPost } = await f.thread('draft', document);
  expect(await projection(firstPost.id)).toEqual([]);
  const author = await f.authenticate('author', deadline());
  expect(await canReadVideoPost(deps(), author, target(id, firstPost, nodeId, reference), deadline())).toBe(false);
  const published = await f.revise(firstPost, { body: document, visibility: 'published' });
  expect(published.status).toBe(200);
  const post = published.value.post;
  expect(post.subjectIds).toEqual([]);
  const input = target(id, post, nodeId, reference);
  const trace = observeSql(f.pool);
  try {
    expect(await point(input)).toBe(true);
    const reads = trace.records.filter((row) => row.statement === readChain.sql);
    expect(reads.some((row) => row.parameters.includes(post.revisionId))).toBe(true);
    for (const read of reads) expect(read.parameters[readChain.params.indexOf('include_body')]).toBe(false);
  } finally {
    await trace.close();
  }
  expect(await point({ ...input, reference: { subjectId: reference.subjectId } })).toBe(false);
  expect(await point({ ...input, reference: { ...reference, subjectId: newId(22) } })).toBe(false);
  expect(await point({ ...input, reference: { ...reference, startMs: 1 } })).toBe(false);
  expect(await point({ ...input, reference: { ...reference, endMs: 1201 } })).toBe(false);
  expect(await point({ ...input, reference: { ...reference, packageRevisionId: newId(44) } })).toBe(false);
  expect(await point({ ...input, reference: { ...reference, sourceId: newId(33) } })).toBe(false);
  expect(await point({ ...input, reference: { ...reference, timelineId: newId(33) } })).toBe(false);
  expect(await point({ ...input, post: { ...input.post!, nodeId: 'another' } })).toBe(false);
  const replacement = await f.revise(post, { body: body(video(nodeId, reference, true)) });
  expect(replacement.status).toBe(200);
  expect(
    (await f.call('GET', '/v1/posts/' + post.id + '/revisions/' + post.revisionId, undefined, { anonymous: true }))
      .status,
  ).toBe(200);
  expect(await point(input)).toBe(false);
  expect(await page(reference.subjectId)).toEqual({ items: [], next: null });
  const revealed = target(id, replacement.value.post, nodeId, reference);
  expect(await point(revealed)).toBe(true);
  await f.command('/v1/posts/' + post.id + ':erase', { reason: 'Remove the embedded source' }, 200);
  expect(await point(revealed)).toBe(false);
  expect(await projection(post.id)).toEqual([]);
});

test('soft deletion suspends the placement and restoration reopens only the same head', async () => {
  const reference = { subjectId: newId(15) };
  const { id, firstPost } = await f.thread('published', body(video('trailer', reference)));
  const input = target(id, firstPost, 'trailer', reference);
  async function change(method: 'POST' | 'DELETE') {
    const path = '/v1/posts/' + firstPost.id + (method === 'POST' ? ':restore' : '');
    const response = await f.system.kernel.handle(
      new Request('https://content.test' + path, {
        method,
        headers: { authorization: 'Bearer ' + f.author.bearer, 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
      }),
    );
    expect(response.status).toBe(204);
  }
  await change('DELETE');
  expect(await point(input)).toBe(false);
  expect(await page(reference.subjectId)).toEqual({ items: [], next: null });
  await change('POST');
  expect(await point(input)).toBe(true);
  expect(await page(reference.subjectId)).toEqual({ items: [{ post: input.post, reference }], next: null });
});

test('a reply can span two windows, and losing the Thread hides every row while preserving the private seek', async () => {
  const reference = { subjectId: newId(10) };
  const { id } = await f.thread();
  const visible = Array.from({ length: 13 }, (_, index) => 'scene-' + index);
  const { post } = await f.command('/v1/threads/' + id + '/posts', {
    body: body(video('hidden', reference, true), ...visible.map((key) => video(key, reference))),
    licence: 'MIT',
  });
  const first = await page(reference.subjectId);
  expect(first.items.map((item) => item.post.nodeId)).toEqual(visible.slice(0, 12));
  expect(first.next).toBeString();
  const second = await page(reference.subjectId, first.next!);
  expect(second).toEqual({ items: [{ post: target(id, post, visible[12]!, reference).post, reference }], next: null });
  await expect(page(newId(10), first.next!)).rejects.toMatchObject({ code: 'invalid_cursor' });
  await expect(
    readVideoPostAppearances(
      deps(),
      await f.authenticate('other', deadline()),
      reference.subjectId,
      first.next!,
      deadline(),
    ),
  ).rejects.toMatchObject({ code: 'invalid_cursor' });
  await f.command('/v1/threads/' + id + ':takeDown', { reason: 'Withhold the ancestor' }, 200);
  expect(await point(target(id, post, visible[0]!, reference))).toBe(false);
  const withheld = await page(reference.subjectId);
  expect(withheld.items).toEqual([]);
  expect(withheld.next).toBeString();
  expect(await page(reference.subjectId, withheld.next!)).toEqual({ items: [], next: null });
});

test('a Post changed during another candidate read loses its appearance before disclosure', async () => {
  const reference = { subjectId: newId(14) };
  const document = body(video('scene', reference));
  const threads = [await f.thread('published', document), await f.thread('published', document)];
  const posts = new Map(threads.map(({ firstPost }) => [firstPost.id, firstPost]));
  let first: PublicationPost | undefined;
  const result = await readVideoPostAppearances(
    {
      ...deps(),
      async disclosureBarrier({ postId }) {
        if (!first) first = posts.get(postId!);
        else if (postId !== first.id) expect((await f.revise(first, {})).status).toBe(200);
      },
    },
    guest,
    reference.subjectId,
    undefined,
    deadline(),
  );
  expect(result.items.map((item) => item.post.postId)).toEqual([...posts.keys()].filter((id) => id !== first!.id));
  expect(await projection(first!.id)).toEqual([]);
});

test('author erasure cuts access before delayed Post cleanup and removes the locator even for retained text', async () => {
  const native = await postPublicationFixture();
  try {
    const { pool, system, author } = native;
    const reference = { subjectId: newId(19) };
    const { id, firstPost } = await native.thread('published', body(video('sample', reference)));
    const input = target(id, firstPost, 'sample', reference);
    expect(await canReadVideoPost(deps(native), guest, input, deadline())).toBe(true);
    const accountId = author.actor.accountId;
    await deletePersona(
      { version: 1, pool, auth: accountDeletionRuntime(system).auth },
      { accountId, bearer: author.bearer },
    );
    await drainEffects(pool, partitionOf(routeOf(accountId)!));
    expect(await projection(firstPost.id, native)).toHaveLength(1);
    expect(await canReadVideoPost(deps(native), guest, input, deadline())).toBe(false);
    expect(await readVideoPostAppearances(deps(native), guest, reference.subjectId, undefined, deadline())).toEqual({
      items: [],
      next: null,
    });
    await eraseAccountAuthoredItem({ pool }, accountId, 'post', firstPost.id);
    expect(await projection(firstPost.id, native)).toEqual([]);
  } finally {
    await native.close();
  }
});
