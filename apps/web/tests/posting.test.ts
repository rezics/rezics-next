import { afterAll, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import * as start from '../.storybook/react-start';
import { recordedReadingPage, threadSession } from './thread-reading-fixture';

const { cookie, csrf, env } = threadSession();
const thread = recordedReadingPage().thread;
const opening = thread.firstPost;
if (opening.availability !== 'available') throw new Error('Expected a readable opening');
const key = '0192f3a0-6c1e-7b2a-9d4e-000000000201';
const body = fromPlainText('Notes on the last chapter.', 'blocks');
const draft = { title: 'Reading together', body, placeId: PAGE_GLOBAL_CONTEXT, idempotencyKey: key };

let headers: Headers;
const calls: Request[] = [];
const responses: Response[] = [];
const client = createKernelClient('https://kernel.test', {
  fetch: (async (input, init) => {
    calls.push(new Request(input, init));
    const response = responses.shift();
    if (!response) throw new Error('Unexpected kernel request');
    return response;
  }) as typeof fetch,
});
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => ({
  ...start,
  getRequest: () => new Request('https://site.test/_serverfn/post', { method: 'POST', headers }),
}));
mock.module('cloudflare:workers', () => ({ env }));
const kernel = await import('../src/kernel/client');
const transport = spyOn(kernel, 'kernelClient').mockReturnValue(client);
const { startThread, replyToThread, revisePost } = await import('../src/threads/actions');
const { forgetThreadSlug, rememberedThreadSlug, threadLocation } = await import('../src/threads/thread-href');

beforeEach(() => {
  forgetThreadSlug(thread.id);
  calls.length = 0;
  responses.length = 0;
  headers = new Headers({
    origin: 'https://site.test',
    cookie,
    'x-csrf-token': csrf,
  });
});
afterAll(() => {
  forgetThreadSlug(thread.id);
  transport.mockRestore();
  mock.restore();
});

test('empty writing, retired destinations, signed-out requests and stale CSRF never reach the kernel', async () => {
  for (const data of [
    { ...draft, title: '  ' },
    { ...draft, body: fromPlainText('', 'blocks') },
    { ...draft, boardId: thread.boardId },
    { ...draft, audienceId: thread.boardId },
  ]) {
    expect(() => startThread({ data })).toThrow();
  }
  headers.set('x-csrf-token', 'B'.repeat(22));
  await expect(startThread({ data: draft })).rejects.toMatchObject({ problem: { status: 403 } });
  headers.delete('cookie');
  await expect(replyToThread({ data: { threadId: thread.id, body, idempotencyKey: key } })).rejects.toThrow();
  expect(calls).toHaveLength(0);
});

test('a refused Global opening reuses its full draft and command key, then links to the admitted title', async () => {
  const created = { ...thread, title: draft.title, firstPost: { ...opening, body } };
  responses.push(
    Response.json({ code: 'rate_limited' }, { status: 429, headers: { 'retry-after': '31' } }),
    Response.json({ thread: created }, { status: 201 }),
  );
  expect(await startThread({ data: draft })).toEqual({ ok: false, reason: 'rate-limited', retryAfter: 31 });
  expect(rememberedThreadSlug(thread.id)).toBeUndefined();
  const result = await startThread({ data: draft });
  if (!result.ok) throw new Error('Expected the admitted thread');
  expect(rememberedThreadSlug(result.thread.id)).toBe('reading-together');
  const origin = '/ja/discussions?sort=hot';
  expect(threadLocation('ja', result.thread, undefined, undefined, undefined, origin)).toBe(
    `/ja/threads/${thread.id}/reading-together?placeReturn=${encodeURIComponent(origin)}`,
  );
  expect(calls).toHaveLength(2);
  for (const request of calls) {
    expect(request.method).toBe('POST');
    expect(new URL(request.url).pathname).toBe('/v1/threads');
    expect(request.headers.get('authorization')).toBe('Bearer member');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
    expect(await request.json()).toEqual({
      body,
      title: draft.title,
      placeId: PAGE_GLOBAL_CONTEXT,
      licence: 'LicenseRef-rezics-terms',
      visibility: 'published',
    });
  }
});

test('a reply uses the selected parent and refuses an empty body before dispatch', async () => {
  const data = { threadId: thread.id, parentId: opening.id, body, idempotencyKey: key };
  expect(() => replyToThread({ data: { ...data, body: fromPlainText('', 'blocks') } })).toThrow();
  responses.push(Response.json({ code: 'thread_locked' }, { status: 409 }));
  expect(await replyToThread({ data })).toEqual({ ok: false, reason: 'thread-locked' });
  expect(calls).toHaveLength(1);
  const request = calls[0]!;
  expect(new URL(request.url).pathname).toBe(`/v1/threads/${thread.id}/posts`);
  expect(request.headers.get('authorization')).toBe('Bearer member');
  expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
  expect(await request.json()).toEqual({ body, parentId: opening.id, licence: 'LicenseRef-rezics-terms' });
});

test('editing an opening sends one conditional revision and keeps the title out of a body-only edit', async () => {
  for (const change of [{ title: draft.title }, {}]) {
    responses.push(Response.json({ post: { ...opening, body } }, { status: 201 }));
    const data = {
      postId: opening.id,
      revisionId: opening.revisionId,
      body,
      idempotencyKey: crypto.randomUUID(),
      ...change,
    };
    expect((await revisePost({ data })).ok).toBe(true);
    expect(calls).toHaveLength(1);
    const request = calls.pop()!;
    expect(request.method).toBe('POST');
    expect(new URL(request.url).pathname).toBe(`/v1/posts/${opening.id}/revisions`);
    expect(request.headers.get('authorization')).toBe('Bearer member');
    expect(request.headers.get('if-match')).toBe(JSON.stringify(opening.revisionId));
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(data.idempotencyKey));
    expect(await request.json()).toEqual({ body, mediaIds: [], ...change });
  }
});

test('a stale edit can offer the current title only when it belongs to the exact replacement opening', async () => {
  const revisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000301';
  const replacement = { ...opening, revisionId };
  for (const kind of ['discussion', 'review'] as const) {
    for (const firstPost of [opening, replacement]) {
      responses.push(
        Response.json({ code: 'precondition_failed' }, { status: 412 }),
        Response.json({ post: opening }, { headers: { etag: JSON.stringify(revisionId) } }),
        Response.json({ thread: { ...thread, kind, firstPost } }),
      );
      const result = await revisePost({
        data: {
          postId: opening.id,
          revisionId: opening.revisionId,
          idempotencyKey: key,
          title: draft.title,
          body,
          readCurrentOpeningTitle: kind,
        },
      });
      expect(result).toEqual({
        ok: false,
        reason: 'stale',
        currentPost: replacement,
        ...(firstPost === replacement ? { currentTitle: thread.title } : {}),
      });
      expect(calls.every((request) => request.headers.get('authorization') === 'Bearer member')).toBe(true);
      expect(calls.splice(0).map((request) => [request.method, new URL(request.url).pathname])).toEqual([
        ['POST', `/v1/posts/${opening.id}/revisions`],
        ['GET', `/v1/posts/${opening.id}`],
        ['GET', `/v1/threads/${thread.id}`],
      ]);
    }
  }
});

test('an opening link edit can clear the final optional subject without rewriting an empty poll or Text body', async () => {
  for (const snapshot of [fromPlainText('', 'blocks'), fromPlainText('Keep my words', 'text')]) {
    const pinned = { ...opening, body: snapshot, subjectIds: [key], mediaIds: [] };
    const revision = { ...pinned, revisionId: crypto.randomUUID(), subjectIds: [] };
    const data = {
      postId: pinned.id,
      revisionId: pinned.revisionId,
      idempotencyKey: crypto.randomUUID(),
      readCurrentOpeningTitle: 'discussion' as const,
      body: snapshot,
      subjectIds: [],
    };
    responses.push(Response.json({ post: pinned }), Response.json({ post: revision }, { status: 201 }));
    expect(await revisePost({ data })).toEqual({ ok: true, post: revision });
    expect(calls.splice(0, 1)[0]!.url).toEndWith('/posts/' + pinned.id + '/revisions/' + pinned.revisionId);
    const write = calls.shift()!;
    expect(write.headers.get('if-match')).toBe(JSON.stringify(pinned.revisionId));
    expect(await write.json()).toEqual({ body: snapshot, mediaIds: [], subjectIds: [] });
    responses.push(Response.json({ post: { ...pinned, body } }));
    expect(await revisePost({ data })).toEqual({ ok: false, reason: 'invalid' });
    expect(calls.splice(0).map((request) => request.method)).toEqual(['GET']);
  }
});
