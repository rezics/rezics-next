import { expect, test } from 'bun:test';
import { createBoundedPublicGet, createImportFetch } from '../src/api/import-fetch.ts';
const origin = 'https://api.example.test';
const body = JSON.stringify({
  commands: [{ op: 'create', key: 'stable-command-1', source: { source: 'bangumi', external_id: '1' } }],
});
const request = () =>
  new Request(origin + '/v1/subjects:batchWrite', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'rezics-session-token': 'opaque-session' },
    body,
  });

test('public read cancellation and deadline cover headers and every body read', async () => {
  for (const stage of ['headers', 'first byte', 'mid-body']) {
    for (const stop of ['caller', 'deadline']) {
      const caller = new AbortController();
      const blocked = Promise.withResolvers<void>();
      const headers = Promise.withResolvers<Response>();
      const disposed = Promise.withResolvers<void>();
      let partial = stage === 'mid-body';
      const stream = new ReadableStream<Uint8Array>(
        {
          pull(controller) {
            if (partial) {
              partial = false;
              controller.enqueue(new Uint8Array([42]));
            } else blocked.resolve();
          },
          cancel() {
            disposed.resolve();
          },
        },
        { highWaterMark: 0 },
      );
      let deadline: (() => void) | undefined;
      let sends = 0;
      const get = createBoundedPublicGet({
        origin,
        pathPrefix: '/',
        schedule(callback) {
          deadline = callback;
          return () => {
            deadline = undefined;
          };
        },
        fetch: (async () => {
          if (++sends > 1) return new Response('complete');
          if (stage !== 'headers') return new Response(stream);
          blocked.resolve();
          return headers.promise;
        }) as typeof fetch,
      });
      const pending = get(origin, caller.signal);
      await blocked.promise;
      expect(deadline).toBeDefined();
      if (stop === 'caller') caller.abort();
      else deadline!();
      await expect(pending).rejects.toMatchObject({ name: stop === 'caller' ? 'AbortError' : 'TimeoutError' });
      expect(deadline).toBeUndefined();
      if (stage === 'headers') headers.resolve(new Response(stream));
      await disposed.promise;
      expect(stream.locked).toBe(false);
      expect(await (await get(origin)).text()).toBe('complete');
      expect(deadline).toBeUndefined();
      expect(sends).toBe(2);
    }
  }
});

test('429 waits for Retry-After and retries the exact idempotent request', async () => {
  const sent: {
    url: string;
    method: string;
    body: string;
    token: string | null;
    session: string | null;
    redirect: string;
  }[] = [];
  const waits: number[] = [];
  let wallTime = 10_000;
  const upstream = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    sent.push({
      url: req.url,
      method: req.method,
      body: await req.text(),
      token: req.headers.get('authorization'),
      session: req.headers.get('rezics-session-token'),
      redirect: req.redirect,
    });
    return sent.length === 1
      ? Response.json({ code: 'rate_limited' }, { status: 429, headers: { 'retry-after': '2' } })
      : Response.json({ results: [{ key: 'stable-command-1', status: 201, value: { revision: 1 } }] });
  };
  const client = createImportFetch({
    origin,
    token: async () => 'ordinary-actor-token',
    fetch: upstream as typeof fetch,
    now: () => wallTime,
    sleep: async (ms) => {
      waits.push(ms);
      wallTime += ms;
    },
  });
  expect((await client(request())).status).toBe(200);
  expect(waits).toEqual([2000]);
  expect(sent).toHaveLength(2);
  expect(sent[0]).toEqual(sent[1]);
  expect(sent[0]).toEqual({
    url: origin + '/v1/subjects:batchWrite',
    method: 'POST',
    body,
    token: 'Bearer ordinary-actor-token',
    session: 'opaque-session',
    redirect: 'manual',
  });
});

test('401 renews once while other denials are not retried and unsafe origins receive no credentials', async () => {
  const refreshCalls: boolean[] = [];
  const requests: { wire: unknown[]; authorization: string | null }[] = [];
  const scheduled: number[] = [];
  const refreshed = createImportFetch({
    origin,
    token: async (fresh = false) => {
      refreshCalls.push(fresh);
      return fresh ? 'renewed-token' : 'expired-token';
    },
    now: () => 10_000,
    deadlineMs: 1_200,
    schedule: (_callback, ms) => {
      scheduled.push(ms);
      return () => {};
    },
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const sent = new Request(input, init);
      requests.push({
        wire: [
          sent.url,
          sent.method,
          await sent.text(),
          sent.headers.get('idempotency-key'),
          sent.headers.get('rezics-session-token'),
          sent.redirect,
        ],
        authorization: sent.headers.get('authorization'),
      });
      return requests.length === 1 ? new Response(null, { status: 401 }) : Response.json({ results: [] });
    }) as typeof fetch,
  });
  const sealed = request();
  sealed.headers.set('idempotency-key', '"stable-command-1"');
  expect((await refreshed(sealed)).status).toBe(200);
  expect(refreshCalls).toEqual([false, true]);
  expect(requests).toHaveLength(2);
  expect(requests[0]!.wire).toEqual([
    origin + '/v1/subjects:batchWrite',
    'POST',
    body,
    '"stable-command-1"',
    'opaque-session',
    'manual',
  ]);
  expect(requests[1]!.wire).toEqual(requests[0]!.wire);
  expect(requests.map(({ authorization }) => authorization)).toEqual(['Bearer expired-token', 'Bearer renewed-token']);
  expect(scheduled).toEqual([1_200]);

  for (const status of [401, 403, 404, 409, 422]) {
    let calls = 0;
    const tokenCalls: boolean[] = [];
    const client = createImportFetch({
      origin,
      token: async (fresh) => {
        tokenCalls.push(fresh === true);
        return fresh ? 'renewed-token' : 'token';
      },
      fetch: (async (_input: RequestInfo | URL, _init?: RequestInit) => {
        calls++;
        return new Response('', { status });
      }) as typeof fetch,
      sleep: async () => {
        throw new Error('denial retried');
      },
    });
    expect((await client(request())).status).toBe(status);
    expect(calls).toBe(status === 401 ? 2 : 1);
    expect(tokenCalls).toEqual(status === 401 ? [false, true] : [false]);
  }
  let sent = 0,
    credentials = 0;
  const client = createImportFetch({
    origin,
    token: async () => {
      credentials++;
      return 'secret';
    },
    fetch: (async (_input: RequestInfo | URL, _init?: RequestInit) => {
      sent++;
      return new Response();
    }) as typeof fetch,
  });
  await expect(client('https://evil.example.test/v1/subjects')).rejects.toThrow();
  await expect(client(origin + '/outside-api')).rejects.toThrow();
  expect(sent).toBe(0);
  expect(credentials).toBe(0);
});

test('uncertain keyed writes retry while unkeyed writes do not', async () => {
  const seen: string[] = [];
  const client = createImportFetch({
    origin,
    token: async () => 'token',
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(await new Request(input, init).text());
      if (seen.length === 1) throw new TypeError('connection reset');
      return Response.json({ results: [] });
    }) as typeof fetch,
    sleep: async () => {},
  });
  expect((await client(request())).status).toBe(200);
  expect(seen).toEqual([body, body]);
  let calls = 0;
  const noKey = createImportFetch({
    origin,
    token: async () => 'token',
    fetch: (async (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
      calls++;
      throw new TypeError('connection reset');
    }) as typeof fetch,
    sleep: async () => {},
  });
  await expect(noKey(new Request(origin + '/v1/media:importFromUrl', { method: 'POST', body: '{}' }))).rejects.toThrow(
    'connection reset',
  );
  expect(calls).toBe(1);
});

const statisticPath = '/v1/subjects/00000000-0000-4000-8000-000000000101/source-statistics/vndb';

test('only the exact keyed VNDB statistic PUT retries uncertainty with unchanged wire bytes and headers', async () => {
  const sent: { url: string; method: string; headers: [string, string][]; body: string }[] = [];
  const client = createImportFetch({
    origin,
    token: async () => 'statistic-actor',
    sleep: async () => {},
    fetch: (async (input, init) => {
      const req = new Request(input, init);
      sent.push({ url: req.url, method: req.method, headers: [...req.headers], body: await req.text() });
      if (sent.length === 1) throw new TypeError('Committed response lost');
      return Response.json({ mean: 8.1 });
    }) as typeof fetch,
  });
  expect(
    (
      await client(origin + statisticPath, {
        method: 'PUT',
        headers: {
          'idempotency-key': '"statistic-refresh"',
          'content-type': 'application/json',
          'rezics-session-token': 'session',
        },
        body: '{ "mean": 8.1, "count": 20 }',
      })
    ).status,
  ).toBe(200);
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect(sent[0]!.body).toBe('{ "mean": 8.1, "count": 20 }');
  expect(new Headers(sent[0]!.headers).get('authorization')).toBe('Bearer statistic-actor');
});

test('unrelated PUT routes and absent or malformed statistic keys never retry', async () => {
  const cases: [string, string | null][] = [
    [statisticPath, null],
    [statisticPath, 'unquoted'],
    [statisticPath, '""'],
    [statisticPath, '"unterminated'],
    [statisticPath, '"a", "b"'],
    [statisticPath, JSON.stringify('x'.repeat(256))],
    [statisticPath + '/extra', '"key"'],
    [statisticPath + '/', '"key"'],
    [statisticPath.replace('/vndb', '/bangumi'), '"key"'],
    [statisticPath.replace('00000000-0000-4000-8000-000000000101', 'not-a-subject'), '"key"'],
    ['/v1/subjects/00000000-0000-4000-8000-000000000101', '"key"'],
  ];
  for (const [path, key] of cases) {
    let calls = 0;
    const client = createImportFetch({
      origin,
      token: async () => 'actor',
      sleep: async () => {},
      fetch: (async (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
        calls++;
        throw new TypeError('Uncertain write');
      }) as typeof fetch,
    });
    await expect(
      client(origin + path, {
        method: 'PUT',
        headers: key === null ? {} : { 'idempotency-key': key },
        body: '{}',
      }),
    ).rejects.toThrow('Uncertain write');
    expect(calls).toBe(1);
  }
});
