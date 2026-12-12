import { afterAll, expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import * as start from '../.storybook/react-start';
import { threadSession } from './thread-reading-fixture';
import { erasePostRequest, restorePostRequest } from '../src/threads/post-writes';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
afterAll(() => mock.restore());
const { threadWriteRefusal } = await import('../src/threads/actions');

const postId = '0192f3a0-6c1e-7b2a-9d4e-000000000101';
const eraseKey = '0192f3a0-6c1e-7b2a-9d4e-000000000201';
const restoreKey = '0192f3a0-6c1e-7b2a-9d4e-000000000202';
const existingThreadId = '0192f3a0-6c1e-7b2a-9d4e-000000000301';
const { env, cookie, csrf } = threadSession();
const request = () =>
  new Request('https://site.test/_serverfn/post', {
    method: 'POST',
    headers: { cookie, origin: 'https://site.test', 'x-csrf-token': csrf },
  });

test('Undo uses its own structured command key and replays it unchanged after a lost response', async () => {
  const calls: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      calls.push(new Request(input, init));
      if (calls.length === 2) throw new Error('Restore response lost');
      return new Response(null, { status: 204 });
    }) as typeof fetch,
  });
  const undo = () =>
    restorePostRequest({ postId, idempotencyKey: restoreKey }, request(), env, client, threadWriteRefusal);

  const erased = await erasePostRequest({ postId, idempotencyKey: eraseKey }, request(), env, client, threadWriteRefusal);
  expect(erased).toEqual({ ok: true });
  expect(await undo()).toEqual({ ok: false, reason: 'unavailable' });
  expect(await undo()).toEqual({ ok: true });

  const path = `/v1/posts/${postId}`;
  expect(calls.map((call) => [call.method, new URL(call.url).pathname, call.headers.get('idempotency-key')])).toEqual([
    ['DELETE', path, JSON.stringify(eraseKey)],
    ['POST', `${path}:restore`, JSON.stringify(restoreKey)],
    ['POST', `${path}:restore`, JSON.stringify(restoreKey)],
  ]);
  expect(calls.every((call) => call.headers.get('authorization') === 'Bearer member')).toBe(true);
});

test('a restore conflict offers only the replacement review identified by the kernel', async () => {
  for (const reference of [{ existingThreadId }, {}]) {
    const calls: Request[] = [];
    const client = createKernelClient('https://kernel.test', {
      fetch: (async (input, init) => {
        calls.push(new Request(input, init));
        return Response.json({ code: 'conflict', ...reference }, { status: 409 });
      }) as typeof fetch,
    });
    const result = await restorePostRequest(
      { postId, idempotencyKey: restoreKey },
      request(),
      env,
      client,
      threadWriteRefusal,
    );
    expect(result).toEqual({
      ok: false,
      reason: 'conflict',
      ...('existingThreadId' in reference ? { existingReviewId: existingThreadId } : {}),
    });
    expect(calls).toHaveLength(1);
  }
});
