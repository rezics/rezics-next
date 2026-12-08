import { expect, test } from 'bun:test';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import {
  BookRankCapacityError,
  BookRankGrantChangedError,
  BookRankReaderChangedError,
  BookRankWindowError,
  createBookRankReceiver,
  type BookRankGrant,
} from '../../src/search/book-rank-receiver.ts';
import { createOpenSearch, OpenSearchError, SearchUnavailableError } from '../../src/search/opensearch.ts';

const keys = { request: Buffer.alloc(32, 1), receipt: Buffer.alloc(32, 2) };
const target = { index: 'books-discovery-g1', indexUuid: 'physical-1' };
const boot = randomUUID();
const reader = randomUUID();
const context = () => ({ deadline: Date.now() + 5000 });
function grant(): BookRankGrant {
  return {
    boot,
    reader,
    index: target.index,
    index_uuid: target.indexUuid,
    id: randomUUID(),
    epoch: 9,
    allocation: 'allocation-1',
    cut: 'cut-1',
    slots: 8,
    active: 2,
    expires: Date.now() + 70_000,
  };
}
function signed(purpose: string, value: object, key = keys.receipt) {
  const claims = JSON.stringify(value);
  return {
    claims,
    mac: createHmac('sha256', key)
      .update(purpose + '\n' + claims)
      .digest('hex'),
  };
}
async function requestClaims(request: Request, verb: string) {
  expect(new URL(request.url).pathname).toBe('/_rezics_book_rank/' + verb);
  expect(request.method).toBe('POST');
  const outer = (await request.json()) as { claims: string; mac: string };
  expect(Object.keys(outer).sort()).toEqual(['claims', 'mac']);
  expect(outer.mac).toBe(
    createHmac('sha256', keys.request)
      .update(verb + '\n' + outer.claims)
      .digest('hex'),
  );
  return { fields: JSON.parse(outer.claims) as Record<string, unknown>, claims: outer.claims };
}

test('capture binds the fresh challenge, native boot and physical target', async () => {
  const challenges: string[] = [];
  let change: Record<string, unknown> = {};
  let receiptKey = keys.receipt;
  const history = 'native-history';
  let bootCalls = 0;
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      if (request.method === 'GET') {
        expect(new URL(request.url).pathname).toBe('/_rezics_book_rank/boot');
        bootCalls++;
        return Response.json({ boot });
      }
      const { fields } = await requestClaims(request, 'capture_reader');
      expect(fields).toEqual({ boot, index: target.index, index_uuid: target.indexUuid, nonce: expect.any(String) });
      const nonce = String(fields.nonce);
      expect(challenges).not.toContain(nonce);
      challenges.push(nonce);
      return Response.json(
        signed('reader_capture', { ...fields, reader, history_uuid: history, ...change }, receiptKey),
      );
    },
  });
  try {
    const client = createBookRankReceiver(createOpenSearch(server.url.toString()), keys);
    const accepted = await client.capture(target, context());
    expect(accepted).toEqual({
      boot,
      reader,
      history,
      ...target,
      receipt: signed('reader_capture', {
        boot,
        index: target.index,
        index_uuid: target.indexUuid,
        nonce: challenges[0],
        reader,
        history_uuid: history,
      }),
    });
    for (change of [
      { nonce: challenges[0] },
      { boot: randomUUID() },
      { reader: 'unknown' },
      { index_uuid: 'replaced' },
      { index: 'other-discovery-g1' },
      { history_uuid: null },
      { extra: true },
    ]) {
      expect(await client.capture(target, context())).toBeUndefined();
    }
    change = {};
    receiptKey = keys.request;
    expect(await client.capture(target, context())).toBeUndefined();
    const before = bootCalls;
    expect(await client.capture(target, { deadline: Date.now() - 10 })).toBeUndefined();
    expect(await client.capture(target, { ...context(), signal: AbortSignal.abort() })).toBeUndefined();
    expect(bootCalls).toBe(before);
  } finally {
    server.stop(true);
  }
});

test('stock proof binds the exact PIT and requires a fresh receipt for a later comparison', async () => {
  const pit = 'opaque-retained-pit';
  let pitDigest = createHash('sha256').update(pit).digest('hex');
  let receiptKey = keys.receipt;
  let responseNonce: unknown;
  let currentNonce: unknown;
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      if (request.method === 'GET') return Response.json({ boot });
      const verb = new URL(request.url).pathname.split('/').at(-1)!;
      const { fields } = await requestClaims(request, verb);
      const { pit: token, ...binding } = fields;
      const captured = { ...binding, reader, history_uuid: 'history' };
      if (verb === 'stock_pit_reader') {
        expect(token).toBe(pit);
        return Response.json(signed('stock_pit_reader_receipt', { ...captured, pit_digest: pitDigest }, receiptKey));
      }
      expect(verb).toBe('stock_current_reader');
      currentNonce = fields.nonce;
      return Response.json(
        signed('stock_current_reader_receipt', { ...captured, nonce: responseNonce ?? currentNonce }, receiptKey),
      );
    },
  });
  try {
    const client = createBookRankReceiver(createOpenSearch(server.url.href), keys);
    const held = { ...target, pit };
    const stamp = await client.captureStockPit(held, context());
    expect(stamp).toEqual({ ...target, boot, reader, history: 'history' });
    expect(await client.stockReaderCurrent(stamp!, context())).toBe(true);
    responseNonce = currentNonce;
    expect(await client.stockReaderCurrent(stamp!, context())).toBe(false);
    responseNonce = undefined;
    expect(await client.stockReaderCurrent({ ...stamp!, history: 'different' }, context())).toBe(false);
    receiptKey = keys.request;
    expect(await client.stockReaderCurrent(stamp!, context())).toBe(false);
    expect(await client.captureStockPit(held, context())).toBeUndefined();
    receiptKey = keys.receipt;
    pitDigest = createHash('sha256').update('a different PIT').digest('hex');
    expect(await client.captureStockPit(held, context())).toBeUndefined();
  } finally {
    server.stop(true);
  }
});

test('activation and retirement require the original native tuple, operation and bounded gate state', async () => {
  const original = grant();
  const fence = randomUUID();
  let operation: 'activate_reserved' | 'fence_reserved' = 'activate_reserved';
  let domain = 'activation_receipt';
  let change: Record<string, unknown> = {};
  let status = 200;
  let sent: ReturnType<typeof signed>;
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const { fields } = await requestClaims(request, operation);
      expect(fields).toEqual(operation === 'activate_reserved' ? original : { ...original, fence });
      const { active: limit, ...identity } = original;
      sent = signed(domain, {
        ...identity,
        limit,
        fence: operation === 'activate_reserved' ? null : fence,
        mode: operation === 'activate_reserved' ? 'active' : 'drained',
        spent: 2,
        active: 0,
        readers: 0,
        waiting: 0,
        uncertain: 0,
        ...change,
      });
      return Response.json(sent, { status });
    },
  });
  try {
    const client = createBookRankReceiver(createOpenSearch(server.url.toString()), keys);
    const row = { ...original, registration: 'only-in-custody' };
    const activated = await client.activate(row, context());
    expect(activated).toEqual({ operation: 'activation', mode: 'active', spent: 2, inFlight: 0, ...sent! });
    change = { mode: 'drained' };
    expect(await client.activate(row, context())).toMatchObject({ operation: 'activation', mode: 'drained' });
    for (change of [
      { mode: 'pending', active: 1 },
      { mode: 'drained', readers: 1 },
      { fence },
      { spent: 0, active: 1 },
    ]) {
      expect(await client.activate(row, context())).toBeUndefined();
    }
    operation = 'fence_reserved';
    domain = 'fence_receipt';
    change = { mode: 'pending', active: 1, readers: 1, uncertain: 1 };
    expect(await client.fence(row, fence, context())).toMatchObject({ operation: 'fence', mode: 'pending' });
    change = {};
    const drained = await client.fence(row, fence, context());
    expect(drained).toEqual({ operation: 'fence', mode: 'drained', ...sent! });
    for (change of [
      { boot: randomUUID() },
      { reader: randomUUID() },
      { epoch: 10 },
      { id: randomUUID() },
      { allocation: 'other' },
      { index: 'other-discovery-g1' },
      { index_uuid: 'other' },
      { cut: 'another' },
      { slots: 7 },
      { limit: 3 },
      { expires: original.expires + 1 },
      { fence: randomUUID() },
      { mode: 'active' },
      { active: 1 },
      { readers: 1 },
      { waiting: 1 },
      { uncertain: 1 },
      { spent: -1 },
      { spent: 9 },
      { spent: 1.5 },
      { extra: true },
    ]) {
      expect(await client.fence(row, fence, context())).toBeUndefined();
    }
    change = {};
    domain = 'activation_receipt';
    expect(await client.fence(row, fence, context())).toBeUndefined();
    domain = 'fence_receipt';
    status = 201;
    expect(await client.fence(row, fence, context())).toBeUndefined();
    status = 503;
    expect(await client.fence(row, fence, context())).toBeUndefined();
  } finally {
    server.stop(true);
  }
});

test('the rank receipt authenticates the original request and native UTF-8 bytes before parsing 64-bit integers', async () => {
  const permit = {
    boot,
    id: randomUUID(),
    epoch: 1,
    index: target.index,
    attempt: randomUUID(),
    expires: Date.now() + 14000,
    payload: '{"query":{"match_all":{}}}',
  };
  const extent = '{"hits":[{"id":"書","version":9007199254740993},{"id":"後","sort":[-9223372036854775808]}]}';
  let mode: 'valid' | 'cross-request' | 'changed-body' | 'wrong-key' | 'missing' | 'oversize' | 'other-status' =
    'valid';
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const { claims, fields } = await requestClaims(request, 'search_signed');
      expect(fields).toEqual({ ...permit, digest: createHash('sha256').update(permit.payload).digest('hex') });
      const requestDigest = createHash('sha256')
        .update(mode === 'cross-request' ? JSON.stringify({ ...fields, attempt: randomUUID() }) : claims)
        .digest('hex');
      const body = mode === 'oversize' ? JSON.stringify({ padding: 'x'.repeat(128 * 1024) }) : extent;
      const mac = createHmac('sha256', mode === 'wrong-key' ? keys.request : keys.receipt)
        .update('rezics-book-rank-response-v1\n' + requestDigest + '\n200\n')
        .update(body)
        .digest('hex');
      return new Response(mode === 'changed-body' ? extent.replace('書', '繪') : body, {
        status: mode === 'other-status' ? 201 : 200,
        headers: mode === 'missing' ? {} : { 'x-rezics-book-rank-receipt': mac },
      });
    },
  });
  try {
    const engine = createOpenSearch(server.url.toString());
    expect(() => createBookRankReceiver(engine, { ...keys, receipt: keys.request })).toThrow(TypeError);
    expect(() => createBookRankReceiver(engine, { ...keys, request: Buffer.alloc(31) })).toThrow(TypeError);
    const client = createBookRankReceiver(engine, keys);
    for (const attempt of ['', '0', permit.attempt.toUpperCase(), permit.attempt + '\n']) {
      await expect(client.rank({ ...permit, attempt }, context())).rejects.toBeInstanceOf(SearchUnavailableError);
    }
    expect(await client.rank(permit, context())).toEqual({
      requestDigest: expect.stringMatching(/^[0-9a-f]{64}$/),
      body: {
        hits: [
          { id: '書', version: '9007199254740993' },
          { id: '後', sort: ['-9223372036854775808'] },
        ],
      },
    });
    for (mode of ['cross-request', 'changed-body', 'wrong-key', 'missing', 'oversize', 'other-status'] as const) {
      await expect(client.rank(permit, context())).rejects.toBeInstanceOf(SearchUnavailableError);
    }
    const unsigned = createBookRankReceiver(
      {
        async request<T>() {
          return { status: 200, body: {} as T };
        },
      },
      keys,
    );
    await expect(unsigned.rank(permit, context())).rejects.toBeInstanceOf(SearchUnavailableError);
  } finally {
    server.stop(true);
  }
});

test('only a pre-score refusal signed for the exact attempt can authorize fallback', async () => {
  const permit = {
    boot,
    id: randomUUID(),
    epoch: 1,
    index: target.index,
    attempt: randomUUID(),
    expires: Date.now() + 14000,
    payload: '{"query":{"match_all":{}}}',
  };
  let mode:
    | 'valid'
    | 'window'
    | 'cross-request'
    | 'wrong-key'
    | 'unsigned'
    | 'wrong-status'
    | 'reader'
    | 'reader-cross-request'
    | 'reader-wrong-key'
    | 'reader-wrong-status'
    | 'grant'
    | 'grant-cross-request'
    | 'grant-wrong-key'
    | 'grant-wrong-status' = 'valid';
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const original = await requestClaims(request, 'search_signed');
      const wire = mode.endsWith('cross-request')
        ? JSON.stringify({ ...original.fields, attempt: randomUUID() })
        : original.claims;
      const claims = JSON.stringify({ request: createHash('sha256').update(wire).digest('hex') });
      const readerRefusal = mode.startsWith('reader');
      const grantRefusal = mode.startsWith('grant');
      let receipt = 'rank_capacity_receipt';
      if (readerRefusal) receipt = 'rank_reader_refusal_receipt';
      if (grantRefusal) receipt = 'rank_grant_changed_receipt';
      if (mode === 'window') receipt = 'rank_window_receipt';
      const mac = createHmac('sha256', mode.endsWith('wrong-key') ? keys.request : keys.receipt)
        .update(`${receipt}\n${claims}`)
        .digest('hex');
      const conflict = readerRefusal || grantRefusal || mode === 'window';
      const status = conflict !== mode.endsWith('wrong-status') ? 409 : 429;
      return Response.json(mode === 'unsigned' ? { error: { reason: 'spent_or_outside_grant' } } : { claims, mac }, {
        status,
      });
    },
  });
  try {
    const client = createBookRankReceiver(createOpenSearch(server.url.href), keys);
    await expect(client.rank(permit, context())).rejects.toBeInstanceOf(BookRankCapacityError);
    mode = 'window';
    await expect(client.rank(permit, context())).rejects.toBeInstanceOf(BookRankWindowError);
    mode = 'reader';
    await expect(client.rank(permit, context())).rejects.toBeInstanceOf(BookRankReaderChangedError);
    mode = 'grant';
    await expect(client.rank(permit, context())).rejects.toBeInstanceOf(BookRankGrantChangedError);
    for (mode of [
      'cross-request',
      'wrong-key',
      'unsigned',
      'wrong-status',
      'reader-cross-request',
      'reader-wrong-key',
      'reader-wrong-status',
      'grant-cross-request',
      'grant-wrong-key',
      'grant-wrong-status',
    ] as const) {
      await expect(client.rank(permit, context())).rejects.toBeInstanceOf(OpenSearchError);
    }
  } finally {
    server.stop(true);
  }
});
