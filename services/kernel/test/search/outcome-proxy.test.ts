import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { searchProxy } from './support/outcome-proxy.ts';

const bulkPath = '/_bulk?require_alias=true&wait_for_active_shards=all&refresh=wait_for';
const alias = 'test-subjects-write';
const id = '7a1d6fc8-f361-4646-8855-9b19bbc63ecd';
const otherId = '016839c8-f361-4646-8855-9b19bbc63ecd';

async function withProxy(run: (proxy: Awaited<ReturnType<typeof searchProxy>>, seen: string[]) => Promise<void>) {
  const seen: string[] = [];
  const origin = createServer(async (incoming, outgoing) => {
    const chunks: Buffer[] = [];
    for await (const chunk of incoming) chunks.push(Buffer.from(chunk));
    const body = Buffer.concat(chunks).toString();
    seen.push(body);
    outgoing.end(body);
  });
  origin.listen({ host: '127.0.0.1', port: 0 });
  try {
    await once(origin, 'listening');
    const address = origin.address();
    if (!address || typeof address === 'string') throw new Error('Loopback endpoint did not bind');
    const proxy = await searchProxy('http://127.0.0.1:' + address.port);
    try {
      await run(proxy, seen);
    } finally {
      await proxy.close();
    }
  } finally {
    const closed = new Promise<void>((resolve) => origin.close(() => resolve()));
    origin.closeAllConnections();
    await closed;
  }
}

async function reached(gate: { reached: Promise<void> }) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      gate.reached,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Loopback gate was not reached')), 2000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

const action = (operation: 'index' | 'delete', index: string, subject: string) =>
  JSON.stringify({ [operation]: { _index: index, _id: subject } });

function post(url: string, body: string, timeout = 2000) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-ndjson' },
    body,
    signal: AbortSignal.timeout(timeout),
  });
}

function send(url: string, body: string, timeout = 2000) {
  return post(url, body, timeout).then((reply) => reply.text());
}

test.each(['index', 'delete'] as const)('bulk %s gates match the exact action in both phases', async (operation) => {
  await withProxy(async (proxy, seen) => {
    const gate = { method: 'POST', path: bulkPath, bulkItem: { index: alias, id } } as const;
    const beforeSend = proxy.barrier({ ...gate, phase: 'request' });
    const afterSend = proxy.barrier({ ...gate, phase: 'response' });
    const endpoint = proxy.url + bulkPath;
    const unrelated = action('index', alias, otherId) + '\n' + action('index', alias, id) + '\n';
    const differentAlias = action('delete', 'different-write-alias', id) + '\n';
    const target = [
      action('index', alias, otherId),
      '{ "name": "é" }',
      action(operation, alias, id),
      ...(operation === 'index' ? ['{ "name": "別" }'] : []),
      '',
    ].join('\n');
    let received = false;
    const delivery = send(endpoint, target).then((body) => {
      received = true;
      return body;
    });
    void delivery.catch(() => {});
    await reached(beforeSend);
    expect(await send(endpoint, unrelated)).toBe(unrelated);
    expect(seen).toEqual([unrelated]);

    beforeSend.release();
    await reached(afterSend);
    expect(await send(endpoint, differentAlias)).toBe(differentAlias);
    expect(seen).toEqual([unrelated, target, differentAlias]);
    expect(received).toBe(false);

    afterSend.release();
    expect(await delivery).toBe(target);
  });
});

test('an exact pre-send breaker leaves the request barrier for the retry', async () => {
  await withProxy(async (proxy, seen) => {
    const selector = { path: bulkPath, bulkItem: { index: alias, id } };
    const clearRejection = proxy.rejectBulkRequestOnce(selector);
    const retryGate = proxy.barrier({ ...selector, method: 'POST', phase: 'request' });
    const endpoint = proxy.url + bulkPath;
    const differentId = action('delete', alias, otherId) + '\n';
    const differentAlias = action('delete', 'different-write-alias', id) + '\n';
    const target = action('index', alias, id) + '\n{"name":"old"}\n';
    const replacement = action('index', alias, id) + '\n{"name":"replacement"}\n';

    try {
      expect(await send(endpoint, differentId)).toBe(differentId);
      expect(await send(endpoint, differentAlias)).toBe(differentAlias);
      const rejected = await post(endpoint, target);
      expect(rejected.status).toBe(429);
      expect(await rejected.json()).toMatchObject({
        status: 429,
        error: {
          type: 'circuit_breaking_exception',
          reason: expect.stringContaining('[in_flight_requests] Data too large, data for [<http_request>]'),
        },
      });
      expect(seen).toEqual([differentId, differentAlias]);

      const retry = request(endpoint, { method: 'POST', agent: false });
      const failed = once(retry, 'error');
      try {
        retry.end(target);
        await reached(retryGate);
        expect(seen).toEqual([differentId, differentAlias]);
        retry.destroy();
        await reached({ reached: retryGate.disconnected });
        await failed;
      } finally {
        retry.destroy();
        retryGate.release();
      }

      proxy.rejectBulkRequestOnce(selector)();
      expect(await send(endpoint, replacement)).toBe(replacement);
      expect(seen).toEqual([differentId, differentAlias, replacement]);
    } finally {
      clearRejection();
      retryGate.release();
    }
  });
});

test('discard closes an exact held bulk without forwarding it', async () => {
  await withProxy(async (proxy, seen) => {
    const gate = proxy.barrier({
      path: bulkPath,
      method: 'POST',
      phase: 'request',
      bulkItem: { index: alias, id },
      repeat: true,
    });
    const endpoint = proxy.url + bulkPath;
    const held = action('index', alias, id) + '\n{"name":"discarded"}\n';
    const replacement = action('index', alias, id) + '\n{"name":"replacement"}\n';
    const pending = request(endpoint, { method: 'POST', agent: false });
    const failed = once(pending, 'error');
    try {
      pending.end(held);
      await reached(gate);
      gate.discard();
      await reached({ reached: failed.then(() => {}) });
      expect(await send(endpoint, replacement)).toBe(replacement);
      expect(seen).toEqual([replacement]);
    } finally {
      pending.destroy();
      gate.discard();
    }
  });
});

test('discard also excludes an exact bulk whose body is still being received', async () => {
  await withProxy(async (proxy, seen) => {
    const witness = proxy.observeBulkWire({ path: bulkPath, bulkItem: { index: alias, id } });
    const gate = proxy.barrier({ path: bulkPath, method: 'POST', phase: 'request', bulkItem: { index: alias, id } });
    const body = action('index', alias, id) + '\n{"name":"buffered"}\n';
    const endpoint = proxy.url + bulkPath;
    const pending = request(endpoint, {
      method: 'POST',
      agent: false,
      headers: { expect: '100-continue', 'content-length': Buffer.byteLength(body) },
    });
    const ready = once(pending, 'continue').then(() => {});
    const failed = once(pending, 'error').then(() => {});
    try {
      pending.flushHeaders();
      await reached({ reached: ready });
      expect(witness.snapshot()).toMatchObject({ pendingRequests: 1, actions: [] });
      gate.discard();
      pending.end(body);
      await reached({ reached: failed });
      const replacement = action('index', alias, id) + '\n{"name":"replacement"}\n';
      expect(await send(endpoint, replacement)).toBe(replacement);
      expect(seen).toEqual([replacement]);
      expect(witness.snapshot()).toEqual({
        actions: [
          { op: 'index', version: null, intent: null, disposition: 'discarded' },
          { op: 'index', version: null, intent: null, disposition: 'forwarded' },
        ],
        pendingRequests: 0,
        dropped: 0,
        unobservedRequests: 0,
      });
    } finally {
      pending.destroy();
      gate.discard();
    }
  });
});

test('wire evidence separates a rejected original, a parked retry and each actually forwarded action', async () => {
  await withProxy(async (proxy, seen) => {
    const selector = { path: bulkPath, bulkItem: { index: alias, id } };
    const witness = proxy.observeBulkWire(selector);
    const endpoint = proxy.url + bulkPath;
    const metadata = (op: 'index' | 'delete', version: number) =>
      JSON.stringify({ [op]: { _id: id, _index: alias, version, version_type: 'external' } }) + '\n';
    const original = metadata('index', 23) + JSON.stringify({ names: ['Old Book'], id }) + '\n';
    const revised = metadata('index', 42) + JSON.stringify({ names: ['New Book'], id }) + '\n';
    const intent = (version: number, title: string) =>
      `${version}:${createHash('sha256')
        .update(JSON.stringify({ id, names: [title] }))
        .digest('hex')}`;
    const originalAction = { op: 'index', version: '23', intent: intent(23, 'Old Book') } as const;
    const revisedAction = {
      op: 'index',
      version: '42',
      intent: intent(42, 'New Book'),
      disposition: 'forwarded',
    } as const;
    const gate = proxy.barrier({ ...selector, method: 'POST', phase: 'request' });
    proxy.rejectBulkRequestOnce(selector);
    const response = await post(endpoint, original);
    expect(response.status).toBe(429);
    await response.json();
    expect(witness.snapshot().actions).toEqual([{ ...originalAction, disposition: 'rejected' }]);

    const retry = request(endpoint, { method: 'POST', agent: false });
    const failed = once(retry, 'error').then(() => {});
    try {
      retry.end(original);
      await reached(gate);
      expect(witness.snapshot().actions[1]).toEqual({ ...originalAction, disposition: 'pending' });
      gate.discard();
      await reached({ reached: failed });
    } finally {
      retry.destroy();
      gate.discard();
    }

    const unrelated = action('delete', 'different-write-alias', id) + '\n';
    const multiple = revised + revised + metadata('delete', 43);
    expect(await send(endpoint, unrelated)).toBe(unrelated);
    expect(await send(endpoint, multiple)).toBe(multiple);
    expect(seen).toEqual([unrelated, multiple]);
    const terminal = witness.snapshot();
    expect(terminal).toEqual({
      actions: [
        { ...originalAction, disposition: 'rejected' },
        { ...originalAction, disposition: 'discarded' },
        revisedAction,
        revisedAction,
        { op: 'delete', version: '43', intent: '43:delete', disposition: 'forwarded' },
      ],
      pendingRequests: 0,
      dropped: 0,
      unobservedRequests: 0,
    });
    witness.stop();
    expect(await send(endpoint, revised)).toBe(revised);
    expect(witness.snapshot()).toEqual(terminal);
  });
});

test('bounded wire evidence exposes dropped and unreadable matching-path requests', async () => {
  await withProxy(async (proxy, seen) => {
    const wire = proxy.observeBulkWire({ path: bulkPath, bulkItem: { index: alias, id } }, { maxActions: 1 });
    const endpoint = proxy.url + bulkPath;
    const body = action('delete', alias, id) + '\n';
    expect(await send(endpoint, body + body)).toBe(body + body);
    expect(await send(endpoint, 'unreadable')).toBe('unreadable');
    expect(seen).toEqual([body + body, 'unreadable']);
    expect(wire.snapshot()).toEqual({
      actions: [{ op: 'delete', version: null, intent: null, disposition: 'forwarded' }],
      pendingRequests: 0,
      dropped: 1,
      unobservedRequests: 1,
    });
  });
});

test('repeating path gate holds a retried request until released', async () => {
  await withProxy(async (proxy, seen) => {
    const path = '/physical-index/_search?allow_partial_search_results=false';
    const gate = proxy.barrier({ method: 'POST', path, phase: 'request', repeat: true });
    const endpoint = proxy.url + path;
    const first = send(endpoint, 'first');
    void first.catch(() => {});
    await reached(gate);

    await expect(send(endpoint, 'retry', 100)).rejects.toThrow();
    expect(seen).toEqual([]);
    gate.release();
    expect(await first).toBe('first');
    expect(await send(endpoint, 'resumed')).toBe('resumed');
    expect(seen).toEqual(['first', 'resumed']);
  });
});

test('a gated alias request can still lose only the selected successful response', async () => {
  await withProxy(async (proxy, seen) => {
    const path = '/_aliases';
    const body = JSON.stringify({ actions: [{ add: { alias } }] });
    proxy.loseAliasResponse(alias);
    const gate = proxy.barrier({ method: 'POST', path, phase: 'request', repeat: true });
    const first = send(proxy.url + path, body);
    void first.catch(() => {});
    await reached(gate);
    gate.release();
    await expect(first).rejects.toThrow();
    expect(proxy.lostAliasResponses()).toBe(1);
    expect(await send(proxy.url + path, body)).toBe(body);
    expect(seen).toEqual([body, body]);
  });
});

test('a large chunked request still forwards while an exact gate is armed', async () => {
  await withProxy(async (proxy, seen) => {
    proxy.barrier({ method: 'POST', path: bulkPath, phase: 'request', bulkItem: { index: alias, id } });
    const content = action('index', alias, otherId) + '\n' + JSON.stringify({ large: 'x'.repeat(1024 * 1024) }) + '\n';
    const bytes = await new Promise<number>((resolve, reject) => {
      const outgoing = request(proxy.url + bulkPath, { method: 'POST' }, (reply) => {
        let size = 0;
        reply.on('data', (chunk: Buffer) => (size += chunk.length));
        reply.once('error', reject);
        reply.once('end', () => resolve(size));
      });
      outgoing.once('error', reject);
      outgoing.setTimeout(2000, () => outgoing.destroy(new Error('Chunked loopback request timed out')));
      for (let offset = 0; offset < content.length; offset += 65_536) {
        outgoing.write(content.slice(offset, offset + 65_536));
      }
      outgoing.end();
    });
    expect(bytes).toBe(content.length);
    expect(seen).toEqual([content]);
  });
});
