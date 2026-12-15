import { expect, spyOn, test } from 'bun:test';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { SubjectDocument } from '../../src/search/document.ts';
import {
  createOpenSearch,
  OpenSearchError,
  SearchUnavailableError,
  type OpenSearch,
} from '../../src/search/opensearch.ts';
import {
  decodeRejectedSubjectRelay,
  decodeSubjectRelayReady,
  decodeSubjectRelayRetry,
  findSubjectRelayReplayCandidates,
  matchSubjectRelayReplay,
  proveSubjectRelayDispatch,
  retainSubjectRelayReady,
  retainSubjectRelayRetry,
  submitSubjectRelay,
  subjectRelayIntent,
} from '../../src/search/subject-relay-recovery.ts';
import { IndexWriteError } from '../../src/search/write-actions.ts';
import {
  createSubjectAllocationReader,
  createSubjectBirthWindow,
  SUBJECT_BIRTH_WINDOW,
} from '../../src/search/subject-birth-window.ts';

const index = 'subjects';
const action = { op: 'index', id: 'applied', version: 2n, document: { id: 'applied' } as SubjectDocument } as const;
const missing = { ...action, id: 'missing', document: { id: 'missing' } as SubjectDocument };
const expected = new Map([
  [action.id, subjectRelayIntent(action)],
  [missing.id, subjectRelayIntent(missing)],
]);
const hit = { _index: index, _id: action.id, _version: 2, _source: action.document };
const predecessor = { _index: index, _id: missing.id, _version: 1, _source: { id: missing.id, names: ['old'] } };

function transport(hits: unknown[], failed = 0): OpenSearch {
  return {
    async request<T>() {
      return {
        status: 200,
        body: {
          timed_out: false,
          _shards: { total: 1, successful: 1 - failed, skipped: 0, failed },
          hits: { hits },
        } as T,
      };
    },
    async bulk() {
      throw new Error('The evidence reader does not write');
    },
  };
}

test('a complete read keeps the exact original and identifies the missing sibling', async () => {
  await expect(proveSubjectRelayDispatch(transport([hit]), index, expected)).resolves.toEqual({
    actions: new Map([[action.id, action]]),
    missingIds: ['missing'],
    unconfirmedDeleteIds: [],
  });
  await expect(
    proveSubjectRelayDispatch(transport([hit]), index, new Map([[action.id, subjectRelayIntent(action)]])),
  ).resolves.toEqual({ actions: new Map([[action.id, action]]), missingIds: [], unconfirmedDeleteIds: [] });
});

test('an unacknowledged delete leaves the exact index sibling independently provable', async () => {
  const originalDelete = { op: 'delete', id: 'deleted', version: 2n } as const;
  const expected = new Map([
    [originalDelete.id, subjectRelayIntent(originalDelete)],
    [action.id, subjectRelayIntent(action)],
  ]);
  const requests: Parameters<OpenSearch['request']>[] = [];
  const underlying = transport([hit]);
  const search: OpenSearch = {
    ...underlying,
    request<T>(...args: Parameters<OpenSearch['request']>) {
      requests.push(args);
      return underlying.request<T>(...args);
    },
  };
  await expect(proveSubjectRelayDispatch(search, index, expected)).resolves.toEqual({
    actions: new Map([[action.id, action]]),
    missingIds: [],
    unconfirmedDeleteIds: [originalDelete.id],
  });
  expect(requests).toEqual([
    [
      'POST',
      `/${index}/_search`,
      { size: 1, version: true, track_total_hits: false, query: { ids: { values: [action.id] } } },
      { query: { allow_partial_search_results: false } },
    ],
  ]);
});

test('delete-only uncertainty has no engine readback or candidate for replay', async () => {
  const search: OpenSearch = {
    ...transport([]),
    async request() {
      throw new Error('Search absence cannot acknowledge a delete');
    },
  };
  await expect(proveSubjectRelayDispatch(search, index, new Map([['deleted', '2:delete']]))).resolves.toEqual({
    actions: new Map(),
    missingIds: [],
    unconfirmedDeleteIds: ['deleted'],
  });
  await expect(
    proveSubjectRelayDispatch(search, index, new Map([['deleted', '9007199254740992:delete']])),
  ).rejects.toThrow('invalid version');
});

test.each([
  [transport([{ ...hit, _source: { ...action.document, names: ['different'] } }]), 'conflicts'],
  [transport([hit], 1), 'shard completion'],
] as const)('an unverified subset cannot identify replay candidates', async (search, message) => {
  const proof = proveSubjectRelayDispatch(search, index, expected);
  await expect(proof).rejects.toThrow(message);
  await expect(proof).rejects.not.toHaveProperty('missingIds', ['missing']);
});

test('a complete proof identifies a visible predecessor without replaying its exact sibling', async () => {
  await expect(proveSubjectRelayDispatch(transport([hit, predecessor]), index, expected)).resolves.toEqual({
    actions: new Map([[action.id, action]]),
    missingIds: [missing.id],
    unconfirmedDeleteIds: [],
  });
});

test.each([
  ['equal version with a different digest', [hit, { ...predecessor, _version: 2 }], 0, 'conflicts'],
  [
    'newer version with the same document',
    [hit, { ...predecessor, _version: 3, _source: missing.document }],
    0,
    'conflicts',
  ],
  ['duplicate predecessors', [predecessor, predecessor], 0, 'conflicts'],
  ['a foreign original', [hit, { ...predecessor, _id: 'foreign', _source: { id: 'foreign' } }], 0, 'conflicts'],
  ['incomplete shards', [hit, predecessor], 1, 'shard completion'],
] as const)('%s cannot identify replay candidates', async (_name, hits, failed, message) => {
  const proof = proveSubjectRelayDispatch(transport([...hits], failed), index, expected);
  await expect(proof).rejects.toThrow(message);
  const error = await proof.catch((failure: unknown) => failure);
  expect((error as { missingIds?: unknown }).missingIds).toBeUndefined();
  expect((error as { actions?: unknown }).actions).toBeUndefined();
});

function realtime(result: { status: number; body: unknown } | OpenSearchError) {
  const requests: Parameters<OpenSearch['request']>[] = [];
  const search: OpenSearch = {
    ...transport([]),
    async request<T>(...request: Parameters<OpenSearch['request']>) {
      requests.push(request);
      if (result instanceof OpenSearchError) throw result;
      return { status: result.status, body: result.body as T };
    },
  };
  return { search, requests };
}

const absent = (id: string) => ({ _index: index, _id: id, found: false });
const present = (id: string, version: number) => ({ _index: index, _id: id, found: true, _version: version });

test.each([
  [present('older', 3), absent('missing')],
  [absent('missing'), present('older', 3)],
] as const)('one ordered realtime read retains all absent or older originals in order', async (first, second) => {
  const ids = ['newer', 'exact', first._id, second._id];
  const versions = new Map(ids.map((id) => [id, 4n]));
  const { search, requests } = realtime({
    status: 200,
    body: { docs: [present('newer', 5), present('exact', 4), first, second] },
  });
  await expect(findSubjectRelayReplayCandidates(search, index, versions)).resolves.toEqual([first._id, second._id]);
  expect(requests).toEqual([
    ['POST', `/${index}/_mget`, { ids }, { query: { realtime: true, refresh: false, _source: false } }],
  ]);
});

const missingFirst = absent('first');
const exactSecond = present('second', 4);
const twoVersions = new Map([
  ['first', 4n],
  ['second', 4n],
]);

test.each([
  ['too few', [missingFirst]],
  ['too many', [missingFirst, exactSecond, absent('extra')]],
  ['out of order', [exactSecond, missingFirst]],
  ['wrong index', [missingFirst, { ...exactSecond, _index: 'retired' }]],
  ['wrong ID', [missingFirst, present('other', 4)]],
  ['duplicate ID', [missingFirst, missingFirst]],
  ['invalid found', [missingFirst, { ...exactSecond, found: 'true' }]],
  ['missing version', [missingFirst, { ...exactSecond, _version: undefined }]],
  ['unsafe version', [missingFirst, present('second', Number.MAX_SAFE_INTEGER + 1)]],
  ['item error', [missingFirst, { ...exactSecond, error: { type: 'shard_not_available_exception' } }]],
] as const)('realtime docs that are %s invalidate the whole candidate read', async (_name, docs) => {
  const { search } = realtime({ status: 200, body: { docs } });
  await expect(findSubjectRelayReplayCandidates(search, index, twoVersions)).resolves.toEqual([]);
});

test('a single original uses GET and requires an exact missing or older document', async () => {
  const id = 'original';
  const versions = new Map([[id, 4n]]);
  for (const [response, candidate] of [
    [new OpenSearchError(404, absent(id)), id],
    [{ status: 200, body: present(id, 3) }, id],
    [{ status: 200, body: present(id, 4) }, undefined],
    [{ status: 200, body: present(id, 5) }, undefined],
    [{ status: 200, body: absent(id) }, undefined],
    [new OpenSearchError(404, { ...absent(id), _index: 'retired' }), undefined],
    [new OpenSearchError(404, { ...present(id, 3) }), undefined],
  ] as const) {
    const { search, requests } = realtime(response);
    await expect(findSubjectRelayReplayCandidates(search, index, versions)).resolves.toEqual(
      candidate ? [candidate] : [],
    );
    expect(requests).toEqual([
      ['GET', `/${index}/_doc/${id}`, undefined, { query: { realtime: true, refresh: false, _source: false } }],
    ]);
  }
});

test('replay matching skips changed Source and binds a preserved sibling to its original version', () => {
  const retained = retainSubjectRelayRetry(action);
  const intent = subjectRelayIntent(action);
  expect(matchSubjectRelayReplay({ ...action, version: 9n }, action.version, intent, retained)).toEqual(action);
  expect(matchSubjectRelayReplay({ ...action, version: 9n }, action.version, intent, null)).toEqual(action);
  expect(
    matchSubjectRelayReplay(
      { ...action, document: { ...action.document, names: ['Changed Book'] } },
      action.version,
      intent,
      retained,
    ),
  ).toBeUndefined();
  expect(
    matchSubjectRelayReplay({ op: 'delete', id: action.id, version: 9n }, action.version, intent, retained),
  ).toBeUndefined();
  expect(matchSubjectRelayReplay(action, action.version, intent, retainSubjectRelayRetry(missing))).toBeUndefined();
});

const writeAlias = 'subjects-writer';
const confirmed = {
  _index: index,
  _id: action.id,
  _version: 2,
  _seq_no: 8,
  _primary_term: 1,
  status: 201,
  result: 'created',
  _shards: { total: 2, successful: 2, failed: 0 },
  forced_refresh: true,
};
const failed = {
  _index: index,
  _id: missing.id,
  status: 409,
  error: {
    type: 'version_conflict_engine_exception',
    reason: 'current version is higher or equal to the one provided',
    index,
    index_uuid: 'physical-generation',
    shard: '0',
  },
};
const responseItem = { index: confirmed };
const failedItem = { index: failed };

function bulkReply(response: unknown) {
  const requests: Parameters<OpenSearch['bulk']>[] = [];
  const search: OpenSearch = {
    ...transport([]),
    async bulk<T>(...request: Parameters<OpenSearch['bulk']>) {
      requests.push(request);
      if (response instanceof Error) throw response;
      return response as T;
    },
  };
  return { search, requests };
}

const book = (id: string) => ({ ...action, id, document: { id, type: 'schema:Book' } as SubjectDocument });

test('post-bulk custody never borrows a pending preflight and a failed observation cannot poison the next', async () => {
  const old = Promise.withResolvers<string>();
  let requests = 0;
  const observe = createSubjectAllocationReader(async () => {
    requests++;
    if (requests === 1) return old.promise;
    if (requests === 2) return 'replacement';
    if (requests === 3) throw new Error('missing alias');
    return 'fresh';
  });
  const prior = observe();
  await Promise.resolve();
  expect(requests).toBe(1);
  const later = await Promise.all([observe(), observe(), observe()]);
  expect(later).toEqual(['replacement', 'replacement', 'replacement']);
  expect(requests).toBe(2);
  old.resolve('original');
  expect(await prior).toBe('original');
  const failed = await Promise.allSettled([observe(), observe()]);
  expect(failed.map(({ status }) => status)).toEqual(['rejected', 'rejected']);
  expect(await observe()).toBe('fresh');
  expect(requests).toBe(4);
});

test('one ordered visibility window returns only the exact receipts for thirty-two independent origins', async () => {
  const ids = Array.from({ length: SUBJECT_BIRTH_WINDOW }, (_, i) => `subject-${i}`);
  const items = ids.map((_id) => ({ index: { ...confirmed, _id } }));
  const { search, requests } = bulkReply({ errors: false, items });
  const send = createSubjectBirthWindow(search, index);
  const replies = await Promise.all(ids.map((id, home) => send(home, writeAlias, book(id))));
  expect(requests).toHaveLength(1);
  expect(requests[0]![0]).toHaveLength(ids.length * 2);
  expect(requests[0]![1]?.query).toEqual({ require_alias: true, wait_for_active_shards: 'all', refresh: 'wait_for' });
  for (const [i, reply] of replies.entries()) {
    expect(reply.kind).toBe('response');
    expect(reply.failure).toBeUndefined();
    expect(reply.items).toHaveLength(1);
    expect(JSON.parse(reply.items[0]!)).toEqual({
      op: 'index',
      version: '2',
      bulk: { errors: false, items: [items[i]] },
    });
  }
});

test('an ordered item conflict keeps only the failed owner pending, while a swapped reply rejects both', async () => {
  for (const reverse of [false, true]) {
    const { search, requests } = bulkReply({
      errors: true,
      items: reverse ? [failedItem, responseItem] : [responseItem, failedItem],
    });
    const send = createSubjectBirthWindow(search, index);
    const results = await Promise.allSettled([
      send(1, writeAlias, book(action.id)),
      send(2, writeAlias, book(missing.id)),
    ]);
    expect(requests).toHaveLength(1);
    if (reverse) {
      expect(results.every((r) => r.status === 'rejected' && r.reason instanceof IndexWriteError)).toBe(true);
      continue;
    }
    if (results[0].status !== 'fulfilled' || results[1].status !== 'fulfilled')
      throw new Error('Lost individual outcomes');
    expect(results[0].value.items[0]).toBeString();
    expect(results[0].value.failure).toBeUndefined();
    expect(results[1].value.items).toEqual([null]);
    expect(results[1].value.failure).toBeInstanceOf(IndexWriteError);
  }
});

test.each(['before', 'after'])(
  'a lost reply %s the next Subject group closes cannot borrow its receipt',
  async (loss) => {
    const first = Promise.withResolvers<unknown>();
    const began = Promise.withResolvers<void>();
    const calls: number[] = [];
    const send = createSubjectBirthWindow(
      {
        ...transport([]),
        async bulk<T>(lines: readonly unknown[]) {
          calls.push(lines.length);
          if (calls.length === 1) {
            began.resolve();
            return (await first.promise) as T;
          }
          return {
            errors: false,
            items: [{ index: { ...confirmed, _id: 'second' } }, { index: { ...confirmed, _id: 'third' } }],
          } as T;
        },
      },
      index,
    );
    const lost = send(1, writeAlias, book('first'));
    await began.promise;
    const timers = spyOn(globalThis, 'setTimeout');
    const live = Promise.all([send(2, writeAlias, book('second')), send(3, writeAlias, book('third'))]);
    const delay = timers.mock.calls[0]?.[1] ?? 0;
    timers.mockRestore();
    try {
      expect(calls).toEqual([2]);
      expect(delay).toBeLessThanOrEqual(48);
      if (loss === 'after') await live;
    } finally {
      first.reject(new Error('lost'));
      await expect(lost).rejects.toThrow('lost');
    }
    expect((await live).map((r) => JSON.parse(r.items[0]!).bulk.items[0].index._id)).toEqual(['second', 'third']);
    expect(calls).toEqual([2, 4]);
  },
);

test('ordinary Subject transport keeps exact proof after the accepted bulk loses its response', async () => {
  const initial = { ...action, document: { ...action.document, names: ['Original Book'] } };
  const revised = { ...initial, version: 3n, document: { ...initial.document, names: ['Revised Book'] } };
  const requests: { method: string | undefined; url: string | undefined; type: string | undefined; body: string }[] =
    [];
  let visible: { _index: string; _id: string; _version: number; _source: SubjectDocument } | undefined;
  const engine = createServer(async (request, response) => {
    try {
      request.setEncoding('utf8');
      let body = '';
      for await (const part of request) body += String(part);
      requests.push({ method: request.method, url: request.url, type: request.headers['content-type'], body });
      const path = request.url?.split('?', 1)[0];
      if (path === '/_bulk') {
        const [metadata, source] = body.split('\n');
        const { index: item } = JSON.parse(metadata!) as { index: { _id: string; version: number } };
        visible = { _index: index, _id: item._id, _version: item.version, _source: JSON.parse(source!) };
        if (item.version === 3) {
          request.socket.destroy();
          return;
        }
        response.end(JSON.stringify({ errors: false, items: [{ index: { ...confirmed, _id: item._id } }] }));
        return;
      }
      if (path === `/${index}/_search`) {
        response.end(
          JSON.stringify({
            timed_out: false,
            _shards: { total: 1, successful: 1, skipped: 0, failed: 0 },
            hits: { hits: visible ? [visible] : [] },
          }),
        );
        return;
      }
      response.writeHead(404).end();
    } catch {
      response.writeHead(500).end();
    }
  });
  engine.listen(0, '127.0.0.1');
  try {
    await once(engine, 'listening');
    const address = engine.address();
    if (!address || typeof address === 'string') throw new Error('The Subject loopback did not bind');
    const search = createOpenSearch(`http://127.0.0.1:${address.port}`, { timeoutMs: 1_000 });

    const received = await submitSubjectRelay(search, index, writeAlias, [initial]);
    expect(received.kind).toBe('response');
    expect(JSON.parse(received.items[0]!)).toMatchObject({
      op: 'index',
      version: '2',
      bulk: { items: [responseItem] },
    });
    await expect(submitSubjectRelay(search, index, writeAlias, [revised])).rejects.toBeInstanceOf(
      SearchUnavailableError,
    );
    expect(visible).toEqual({ _index: index, _id: revised.id, _version: 3, _source: revised.document });
    await expect(
      proveSubjectRelayDispatch(search, index, new Map([[revised.id, subjectRelayIntent(revised)]])),
    ).resolves.toEqual({ actions: new Map([[revised.id, revised]]), missingIds: [], unconfirmedDeleteIds: [] });
    await expect(
      proveSubjectRelayDispatch(
        search,
        index,
        new Map([[revised.id, subjectRelayIntent({ ...initial, version: revised.version })]]),
      ),
    ).rejects.toThrow('conflicts');
    await expect(
      proveSubjectRelayDispatch(
        search,
        index,
        new Map([[revised.id, subjectRelayIntent({ ...revised, version: initial.version })]]),
      ),
    ).rejects.toThrow('conflicts');

    const bulkRequests = [initial, revised].map(({ id, version, document }) => ({
      method: 'POST',
      url: '/_bulk?require_alias=true&wait_for_active_shards=all&refresh=wait_for',
      type: 'application/x-ndjson',
      body: `${JSON.stringify({ index: { _index: writeAlias, _id: id, version: Number(version), version_type: 'external' } })}\n${JSON.stringify(document)}\n`,
    }));
    const proofRequest = {
      method: 'POST',
      url: `/${index}/_search?allow_partial_search_results=false`,
      type: 'application/json',
      body: JSON.stringify({
        size: 1,
        version: true,
        track_total_hits: false,
        query: { ids: { values: [revised.id] } },
      }),
    };
    expect(requests).toEqual([...bulkRequests, proofRequest, proofRequest, proofRequest]);
  } finally {
    engine.closeAllConnections();
    await new Promise<void>((resolve, reject) => engine.close((error) => (error ? reject(error) : resolve())));
  }
});

test.each([false, true])('a complete mixed bulk retains only the exact success (reverse=%s)', async (reverse) => {
  const actions = reverse ? [missing, action] : [action, missing];
  const items = reverse ? [failedItem, responseItem] : [responseItem, failedItem];
  const { search, requests } = bulkReply({ took: 4, errors: true, items });
  const outcome = await submitSubjectRelay(search, index, writeAlias, actions);
  const receipt = { op: 'index', version: '2', bulk: { errors: false, items: [responseItem] } };
  expect(outcome.kind).toBe('response');
  expect(outcome.failure).toBeInstanceOf(IndexWriteError);
  expect(outcome.items.map((item) => (item === null ? null : JSON.parse(item)))).toEqual(
    reverse ? [null, receipt] : [receipt, null],
  );
  expect(requests).toEqual([
    [
      actions.flatMap(({ id, version, document }) => [
        { index: { _index: writeAlias, _id: id, version: Number(version), version_type: 'external' } },
        document,
      ]),
      { query: { require_alias: true, wait_for_active_shards: 'all', refresh: 'wait_for' } },
    ],
  ]);
});

test('a native delete-not-found receipt remains positive beside an item mapping failure', async () => {
  const deletion = { op: 'delete', id: action.id, version: action.version } as const;
  const deleteReceipt = { delete: { ...confirmed, status: 404, result: 'not_found' } };
  const mappingError = {
    index: {
      _index: index,
      _id: missing.id,
      status: 400,
      error: { type: 'mapper_parsing_exception', reason: 'failed to parse field' },
    },
  };
  const { search } = bulkReply({ errors: true, items: [deleteReceipt, mappingError] });
  const outcome = await submitSubjectRelay(search, index, writeAlias, [deletion, missing]);
  expect(outcome.kind).toBe('response');
  expect(outcome.failure).toBeInstanceOf(IndexWriteError);
  expect(outcome.items.map((item) => (item === null ? null : JSON.parse(item)))).toEqual([
    { op: 'delete', version: '2', bulk: { errors: false, items: [deleteReceipt] } },
    null,
  ]);
});

test.each([
  ['invalid top-level flag', 'true', [responseItem, failedItem]],
  ['unreported failure', false, [responseItem, failedItem]],
  ['reported failure without a failed item', true, [responseItem, { index: { ...confirmed, _id: missing.id } }]],
  ['wrong count', true, [responseItem]],
  ['wrong order', true, [failedItem, responseItem]],
  ['different action', true, [responseItem, { delete: failed }]],
  ['foreign index', true, [responseItem, { index: { ...failed, _index: 'retired' } }]],
  ['foreign ID', true, [responseItem, { index: { ...failed, _id: action.id } }]],
  ['malformed error', true, [responseItem, { index: { ...failed, error: 'failed' } }]],
  ['foreign error index', true, [responseItem, { index: { ...failed, error: { ...failed.error, index: 'retired' } } }]],
  ['positive fields on a failure', true, [responseItem, { index: { ...failed, _version: 2 } }]],
  ['invalid positive version', true, [{ index: { ...confirmed, _version: 1 } }, failedItem]],
  [
    'incomplete positive shards',
    true,
    [{ index: { ...confirmed, _shards: { total: 2, successful: 1, failed: 1 } } }, failedItem],
  ],
] as const)('a bulk with %s cannot retain any receipt', async (_name, errors, items) => {
  const { search } = bulkReply({ errors, items });
  await expect(submitSubjectRelay(search, index, writeAlias, [action, missing])).rejects.toBeInstanceOf(
    IndexWriteError,
  );
});

test('a request-wide HTTP breaker rejection retains replayable actions without engine receipts', async () => {
  const failure = new OpenSearchError(429, {
    error: { type: 'circuit_breaking_exception', reason: '[parent] Data too large, data for [<http_request>]' },
  });
  const { search } = bulkReply(failure);
  const deletion = { op: 'delete', id: missing.id, version: action.version } as const;
  const outcome = await submitSubjectRelay(search, index, writeAlias, [action, deletion]);
  expect(outcome.kind).toBe('not_sent');
  expect(outcome.failure).toBe(failure);
  expect(outcome.items.map((item) => decodeRejectedSubjectRelay(item!))).toEqual([action, deletion]);
  expect(JSON.parse(outcome.items[0]!)).toMatchObject({ rejected: 'http_request', proof: 'initial_index_not_sent' });
  expect(JSON.parse(outcome.items[1]!)).not.toHaveProperty('proof');
  const { proof: _proof, ...historical } = JSON.parse(outcome.items[0]!);
  expect(decodeRejectedSubjectRelay(JSON.stringify(historical))).toEqual(action);
});

test('a pre-send breaker rejection leaves an earlier uncertain Subject dispatch unresolved', async () => {
  const failure = new OpenSearchError(429, {
    error: { type: 'circuit_breaking_exception', reason: '[parent] Data too large, data for [<http_request>]' },
  });
  const { search } = bulkReply(failure);
  await expect(
    submitSubjectRelay(search, index, writeAlias, [action], { previousOutcomeUncertain: true }),
  ).rejects.toBe(failure);

  const accepted = bulkReply({ errors: false, items: [responseItem] });
  const outcome = await submitSubjectRelay(accepted.search, index, writeAlias, [action], {
    previousOutcomeUncertain: true,
  });
  expect(outcome.kind).toBe('response');
  expect(JSON.parse(outcome.items[0]!).bulk.items).toEqual([responseItem]);
});

test('a retained Subject retry keeps the exact action and cannot decode as a known rejection', () => {
  const stored = retainSubjectRelayRetry(action);
  expect(JSON.parse(stored)).not.toHaveProperty('proof');
  expect(decodeSubjectRelayRetry(stored)).toEqual(action);
  expect(() => decodeRejectedSubjectRelay(stored)).toThrow('Invalid retained Subject relay rejection');
  expect(() =>
    decodeSubjectRelayRetry(
      JSON.stringify({
        ...JSON.parse(stored),
        action: { op: 'delete', id: action.id, version: String(action.version) },
      }),
    ),
  ).toThrow('Invalid retained Subject relay retry');
});

test('an unsent Subject ready record preserves only a safe exact index action', () => {
  const stored = retainSubjectRelayReady(action);
  expect(decodeSubjectRelayReady(stored)).toEqual(action);
  expect(subjectRelayIntent(decodeSubjectRelayReady(stored))).toBe(subjectRelayIntent(action));
  expect(() => decodeSubjectRelayRetry(stored)).toThrow('Invalid retained Subject relay rejection');
  expect(() => decodeRejectedSubjectRelay(stored)).toThrow('Invalid retained Subject relay rejection');
  const invalidVersion = BigInt(Number.MAX_SAFE_INTEGER) + 1n;
  expect(() => retainSubjectRelayReady({ ...action, version: invalidVersion })).toThrow(
    'Invalid retained Subject relay ready action',
  );
  expect(() =>
    decodeSubjectRelayReady(
      JSON.stringify({ ...JSON.parse(stored), action: { ...action, version: String(invalidVersion) } }),
    ),
  ).toThrow('Invalid retained Subject relay ready action');
  expect(() =>
    decodeSubjectRelayReady(
      JSON.stringify({
        ...JSON.parse(stored),
        action: { op: 'delete', id: action.id, version: String(action.version) },
      }),
    ),
  ).toThrow('Invalid retained Subject relay ready action');
});

test('ambiguous transport errors propagate with no rejected-action receipt', async () => {
  for (const failure of [
    new Error('transport ended before its response'),
    new OpenSearchError(429, {
      error: { type: 'circuit_breaking_exception', reason: '[parent] Data too large, data for [<transport_request>]' },
    }),
  ]) {
    const { search } = bulkReply(failure);
    await expect(submitSubjectRelay(search, index, writeAlias, [action, missing])).rejects.toBe(failure);
  }
});
