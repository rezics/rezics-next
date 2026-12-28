import { expect, test } from 'bun:test';
import { observePublicBody } from '../../src/http/public-representation.ts';
import { withPublicBodyObservation } from '../../src/http/public-body-observation.ts';

function body(text: string, headers: Record<string, string> = {}, status = 200) {
  return new Response(text, {
    status,
    headers: {
      etag: '"1"',
      'cache-control': 'no-cache',
      'content-type': 'application/json; charset=utf-8',
      ...headers,
    },
  });
}

test('the response proof is local to its dispatch, even if callers share a Request object', async () => {
  const request = new Request('http://kernel.test');
  const barrier = Promise.withResolvers<void>();
  const captures: string[] = [];
  const visit = (text: string, pending: boolean) =>
    withPublicBodyObservation(request, async () => {
      observePublicBody(request, '"1"', (value) => captures.push(text + value));
      if (pending) await barrier.promise;
      return body(text);
    });
  const first = visit('"第一"', true);
  const second = await visit('"第二"', false);
  barrier.resolve();
  expect(await (await first).text()).toBe('"第一"');
  expect(await second.text()).toBe('"第二"');
  expect(captures).toEqual(['"第二""第二"', '"第一""第一"']);
});

test('private, replaced, aborted, oversized, ambiguous and failed bodies never publish', async () => {
  const captures: string[] = [];
  const text = '{"subject":true}';
  const capture = async (response: Response, kind?: 'abort' | 'double' | 'throw') => {
    const controller = new AbortController();
    const request = new Request('http://kernel.test', { signal: controller.signal });
    const result = await withPublicBodyObservation(request, async () => {
      observePublicBody(request, '"1"', (value) => {
        if (kind === 'throw') throw new Error('Optional retention failed');
        captures.push(value);
      });
      if (kind === 'abort') controller.abort();
      if (kind === 'double') observePublicBody(request, '"1"', (value) => captures.push(value));
      return response;
    });
    expect(result).toBe(response);
    return result.text();
  };
  for (const headers of [
    { 'cache-control': 'private, no-store' },
    { 'set-cookie': 'private=true' },
    { etag: '"2"' },
    { 'content-encoding': 'gzip' },
    { 'content-type': 'text/html' },
  ])
    expect(await capture(body(text, headers))).toBe(text);
  for (const kind of ['abort', 'double', 'throw'] as const) expect(await capture(body(text), kind)).toBe(text);
  expect(await capture(body(text, {}, 503))).toBe(text);
  const oversized = '"' + '書'.repeat(22_000) + '"';
  expect(await capture(body(oversized))).toBe(oversized);
  expect(captures).toEqual([]);
});
