import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { bundledRelease } from '@rezics/definitions/bundled';
import { checkSubjectInput } from '@rezics/definitions/validate';
import { newId, partitionOf } from '../../src/route/route.ts';
import { nativeHashing } from '../../src/semantic/adapters/hashing.ts';
import { nativeRouting } from '../../src/semantic/adapters/routing.ts';
import { factDataTypes, itemFacts, resolveItem } from '../../src/semantic/core/item-projection.ts';
import { createDiscoveryBookRefresh } from '../../src/search/discovery-book-visibility.ts';
import { discoveryDocumentActions } from '../../src/search/discovery-documents.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import { createOpenSearch, OpenSearchResponseTooLargeError, type OpenSearch } from '../../src/search/opensearch.ts';
import {
  verifyDiscoveryBookBirthGroups,
  verifyDiscoveryBookBirthVisibility,
  writeDiscoveryActions,
} from '../../src/search/write-actions.ts';

test('Book refresh coalesces ready acknowledgments and a later application needs a new barrier', async () => {
  const released = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const started = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  let calls = 0;
  const search: OpenSearch = {
    async request<T>(method: string, path: string) {
      assert.equal(method, 'POST');
      assert.equal(path, '/book-g1/_refresh');
      const i = calls++;
      started[i]!.resolve();
      await released[i]!.promise;
      return { status: 200, body: { _shards: { total: 1, successful: 1, failed: 0 } } as T };
    },
    async bulk() {
      assert.fail('A visibility barrier does not write documents');
    },
  };
  const refresh = createDiscoveryBookRefresh(search, 'book-g1');
  const first = refresh();
  assert.equal(refresh(), first);
  await started[0]!.promise;
  const later = refresh();
  assert.notEqual(later, first);
  assert.equal(refresh(), later);
  assert.equal(calls, 1);
  released[0]!.resolve();
  await first;
  await started[1]!.promise;
  assert.equal(calls, 2);
  released[1]!.resolve();
  await later;
});

test('a refresh with more than one serving copy withholds its group and lets later work retry', async () => {
  let total = 2;
  const search: OpenSearch = {
    async request<T>() {
      return { status: 200, body: { _shards: { total, successful: total, failed: 0 } } as T };
    },
    async bulk() {
      assert.fail('A visibility barrier does not write documents');
    },
  };
  const refresh = createDiscoveryBookRefresh(search, 'book-g1');
  const refused = refresh();
  assert.equal(refresh(), refused);
  await assert.rejects(refused, /serving copy changed/);
  total = 1;
  await refresh();
});

test.each(['present', 'missing', 'changed', 'oversized'] as const)(
  'homes share one readback and prove their own complete batch when a peer is %s',
  async (peer) => {
    const index = 'book-g1';
    const action = (id: string) =>
      ({ op: 'index', id, version: 501n, document: { id } }) as Parameters<
        typeof verifyDiscoveryBookBirthVisibility
      >[2][number];
    const first = action('home-a-1');
    const second = action('home-a-2');
    const peerAction = action('home-b-1');
    const calls: string[][] = [];
    const search: OpenSearch = {
      async request<T>(method: string, path: string, body?: unknown) {
        assert.equal(method, 'POST');
        assert.equal(path, `/${index}/_search`);
        const request = body as { seq_no_primary_term?: boolean; query: { ids: { values: string[] } } };
        const ids = request.query.ids.values;
        assert.equal(request.seq_no_primary_term, ids.includes(first.id) ? true : undefined);
        calls.push(ids);
        if (calls.length === 1 && peer === 'oversized')
          throw new OpenSearchResponseTooLargeError('Combined Book source is too large');
        const hits = ids
          .filter((id) => peer !== 'missing' || id !== peerAction.id)
          .toReversed()
          .map((id) => ({
            _index: index,
            _id: id,
            _version: 501,
            _seq_no: id === first.id ? 7 : 101,
            _primary_term: 2,
            _source: { id: peer === 'changed' && id === peerAction.id ? 'replacement' : id },
          }));
        return {
          status: 200,
          body: { timed_out: false, _shards: { total: 1, successful: 1, failed: 0, skipped: 0 }, hits: { hits } } as T,
        };
      },
      async bulk() {
        assert.fail('A visibility readback does not write documents');
      },
    };
    const firstWrite = { sequence: 7, primaryTerm: 2 };
    const writes = new Map([
      [first.id, firstWrite],
      [second.id, { sequence: 8, primaryTerm: 2 }],
    ]);
    const outcomes = await Promise.allSettled(
      verifyDiscoveryBookBirthGroups(search, index, [{ actions: [first, second], writes }, { actions: [peerAction] }]),
    );
    assert.deepEqual(outcomes[0], { status: 'fulfilled', value: new Map([[first.id, firstWrite]]) });
    const peerVisible = peer === 'present' || peer === 'oversized';
    assert.deepEqual(
      outcomes.map(({ status }) => status),
      ['fulfilled', peerVisible ? 'fulfilled' : 'rejected'],
    );
    assert.deepEqual(calls, [
      [first.id, second.id, peerAction.id],
      ...(peer === 'oversized' ? [[first.id, second.id], [peerAction.id]] : []),
    ]);
  },
);

function bookRegistry() {
  const unused = async (): Promise<never> => assert.fail('Unexpected owner lookup');
  return createDiscoveryRegistry({
    release: bundledRelease,
    semantic: {
      source: { read: unused, count: unused },
      hydrate: unused,
      icons: Object.fromEntries(Object.keys(bundledRelease.types).map((kind) => [kind, 'catalogue'])),
    },
    accounts: {
      source: { read: unused, page: unused, count: unused },
      hydrate: unused,
      labels: { en: 'Accounts' },
      icon: 'account',
    },
  });
}

test('a wide home batch proves exact Book winners after the same refresh on publication and replay', async () => {
  const index = 'book-size-discovery-g1';
  const route = 160;
  const position = 64n;
  const byteLimit = 4 * 1024 * 1024;
  const input = {
    type: 'schema:Book',
    labels: { en: 'Sample Book' },
    statements: {
      'schema:name': Array.from({ length: 18 }, (_, number) => ({
        property: { id: 'schema:name' },
        value: { type: 'value', content: { language: 'zh', text: 'v' + number + '書'.repeat(900) } },
      })),
    },
  };
  assert.deepEqual(checkSubjectInput(input, bundledRelease).violations, []);
  const registry = bookRegistry();
  const keys = Array.from({ length: 48 }, () => ({
    owner: 'semantic' as const,
    kind: input.type,
    route,
    id: newId(route),
  }));
  const first = keys[0]!;
  const facts = itemFacts(nativeRouting(), first.id, input, first.kind, bundledRelease);
  const receipt = resolveItem(nativeHashing(), first.id, facts, first.kind, factDataTypes(bundledRelease, facts), {
    revision: 1,
    release: 'a'.repeat(64),
    context: '00000000-0000-8000-8000-000000000000',
    relationCounts: {},
  });
  assert.ok(Buffer.byteLength(JSON.stringify(receipt)) <= 64 * 1024);
  const statements = input.statements['schema:name'].map(({ property, value: { content } }) => ({
    property: property.id,
    value: content.text,
    language: content.language,
  }));
  const actions = discoveryDocumentActions(
    registry,
    {
      owner: 'semantic',
      snapshot: {
        partition: partitionOf(route),
        position,
        subjects: keys.map(({ id, kind }) => ({
          id,
          type: kind,
          visibility: 'visible',
          redirect: null,
          securityRevision: 1,
          labels: [{ language: 'en', value: input.labels.en }],
          aliases: [],
          descriptions: [],
          statements,
        })),
      },
    },
    keys,
    new Map(),
  ).map((action) => {
    assert.equal(action.op, 'index');
    return action;
  });
  assert.equal(actions.length, keys.length);
  const byId = new Map(actions.map((action) => [action.id, action.document]));
  const all = actions.map(({ id }) => id);
  const half = all.length / 2;
  const searches: string[][] = [];
  const sizes: number[] = [];
  let refreshes = 0;
  let writes = 0;
  let replay = false;
  let stale = false;
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const { pathname, searchParams } = new URL(request.url);
      if (pathname === '/_bulk') {
        assert.equal(searchParams.get('refresh'), 'false');
        assert.ok(Buffer.byteLength(await request.text()) > byteLimit);
        writes++;
        return Response.json({
          errors: true,
          items: actions.map(({ id }, offset) => ({
            index:
              offset === 0
                ? {
                    _index: index,
                    _id: id,
                    status: 409,
                    error: {
                      type: 'version_conflict_engine_exception',
                      reason: 'same version already applied',
                      index,
                      index_uuid: 'index-uuid',
                      shard: '0',
                    },
                  }
                : {
                    _index: index,
                    _id: id,
                    _version: Number(position),
                    status: 201,
                    result: 'created',
                    _seq_no: offset,
                    _primary_term: 1,
                    _shards: { total: 1, successful: 1, failed: 0 },
                  },
          })),
        });
      }
      if (pathname === '/' + index + '/_refresh') {
        refreshes++;
        return Response.json({ _shards: { total: 1, successful: 1, failed: 0 } });
      }
      assert.equal(pathname, '/' + index + '/_search');
      assert.equal(searchParams.get('allow_partial_search_results'), 'false');
      const { query, version, size } = (await request.json()) as {
        query: { ids: { values: string[] } };
        version: boolean;
        size: number;
      };
      const ids = query.ids.values;
      assert.equal(version, true);
      assert.equal(size, ids.length);
      assert.equal(refreshes, writes + 1);
      searches.push(ids);
      const body = new TextEncoder().encode(
        JSON.stringify({
          timed_out: false,
          _shards: { total: 1, successful: 1, failed: 0, skipped: 0 },
          hits: {
            hits: ids.map((id) => ({
              _index: index,
              _id: id,
              _version: Number(stale && id === all.at(-1) ? position + 1n : position),
              _source: byId.get(id),
            })),
          },
        }),
      );
      sizes.push(body.length);
      return replay
        ? new Response(
            new ReadableStream({
              start(stream) {
                stream.enqueue(body.subarray(0, body.length / 2));
                stream.enqueue(body.subarray(body.length / 2));
                stream.close();
              },
            }),
          )
        : new Response(body, { headers: { 'content-length': String(body.length) } });
    },
  });
  const engine = createOpenSearch(server.url.toString());
  try {
    await createDiscoveryBookRefresh(engine, index)();
    await verifyDiscoveryBookBirthVisibility(engine, index, actions);
    const split = [all, all.slice(0, half), all.slice(half)];
    assert.deepEqual(searches, split);
    assert.ok(sizes[0]! > byteLimit);
    assert.ok(sizes.slice(1).every((size) => size < byteLimit));

    replay = true;
    searches.length = 0;
    const receipt = await writeDiscoveryActions(engine, registry, index, actions, true);
    assert.ok(receipt?.visibilityPending);
    assert.equal(receipt.bookWrites?.has(all[0]!), false);
    assert.equal(receipt.bookWrites?.size, all.length - 1);
    assert.equal(refreshes, 1);
    assert.deepEqual(searches, []);
    await createDiscoveryBookRefresh(engine, index)();
    await verifyDiscoveryBookBirthVisibility(engine, index, actions, receipt.bookWrites);
    assert.deepEqual(searches, split);

    stale = true;
    searches.length = 0;
    const staleReceipt = await writeDiscoveryActions(engine, registry, index, actions, true);
    assert.ok(staleReceipt?.visibilityPending);
    assert.deepEqual(searches, []);
    await createDiscoveryBookRefresh(engine, index)();
    await assert.rejects(
      verifyDiscoveryBookBirthVisibility(engine, index, actions, staleReceipt.bookWrites),
      /winner changed/,
    );
    assert.deepEqual(searches, split);
    assert.deepEqual([writes, refreshes], [2, 3]);
  } finally {
    await server.stop(true);
  }
});

test('a single oversized Book proves the complete refreshed source on publication and conflict replay', async () => {
  const index = 'large-book-discovery-g1';
  const route = 160;
  const position = 9_007_199_254_740_997n;
  const registry = bookRegistry();
  const key = { owner: 'semantic', id: newId(route), kind: 'schema:Book', route } as const;
  const [created] = discoveryDocumentActions(
    registry,
    {
      owner: 'semantic',
      snapshot: {
        partition: partitionOf(route),
        position,
        subjects: [
          {
            id: key.id,
            type: key.kind,
            visibility: 'visible',
            redirect: null,
            securityRevision: 1,
            labels: [{ language: 'en', value: 'Wide Book' }],
            aliases: [],
            descriptions: [],
            statements: [],
          },
        ],
      },
    },
    [key],
    new Map(),
  );
  assert.ok(created?.op === 'index');
  const facts = Array.from({ length: 85 }, () => ({
    property: 'schema:author',
    value: newId(route),
    qualifiers: Array.from({ length: 12 }, (_, slot) => 'wdt:P1932=' + slot + '書'.repeat(1400)),
  }));
  const action = { ...created, document: { ...created.document, facts } };
  const source = JSON.stringify(action.document);
  assert.ok(Buffer.byteLength(source) > 4 * 1024 * 1024);
  const wrongSource = source.replace('Wide Book', 'Old  Book');
  let fault: 'version' | 'id' | 'index' | 'source' | 'truncated' | 'trailing' | undefined;
  const calls: string[] = [];
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const { pathname, searchParams } = new URL(request.url);
      if (pathname === '/_bulk') {
        calls.push('bulk');
        assert.equal(searchParams.get('refresh'), 'false');
        assert.ok((await request.text()).endsWith('\n' + source + '\n'));
        return Response.json({
          errors: true,
          items: [
            {
              index: {
                _index: index,
                _id: action.id,
                status: 409,
                error: {
                  type: 'version_conflict_engine_exception',
                  reason: 'same version already applied',
                  index,
                  index_uuid: 'large-book-index',
                  shard: '0',
                },
              },
            },
          ],
        });
      }
      if (pathname === '/' + index + '/_refresh') {
        calls.push('refresh');
        return Response.json({ _shards: { total: 1, successful: 1, failed: 0 } });
      }
      if (pathname === '/' + index + '/_search') {
        calls.push('search');
        assert.equal(request.method, 'POST');
        return Response.json({
          timed_out: false,
          _shards: { total: 1, successful: 1, failed: 0, skipped: 0 },
          hits: { hits: [{ _index: index, _id: action.id, _version: position.toString(), _source: action.document }] },
        });
      }
      calls.push('source');
      assert.equal(pathname, '/' + index + '/_doc/' + encodeURIComponent(action.id));
      assert.equal(request.method, 'GET');
      assert.deepEqual(Object.fromEntries(searchParams), { realtime: 'false', version: position.toString() });
      const metadata = JSON.stringify({
        _index: fault === 'index' ? index + '-other' : index,
        _id: fault === 'id' ? action.id + '-other' : action.id,
      }).slice(0, -1);
      const version = fault === 'version' ? position + 1n : position;
      const header = Buffer.from(
        metadata + ',"_version":' + version + ',"_seq_no":1,"_primary_term":1,"found":true,"_so',
      );
      const body = Buffer.from('urce":' + (fault === 'source' ? wrongSource : source));
      const split = body.indexOf(Buffer.from('書')) + 1;
      return new Response(
        new ReadableStream<Uint8Array>({
          async start(stream) {
            stream.enqueue(header);
            await Bun.sleep(1);
            stream.enqueue(body.subarray(0, split));
            await Bun.sleep(1);
            stream.enqueue(body.subarray(split));
            if (fault !== 'truncated') stream.enqueue(Buffer.from(fault === 'trailing' ? '}{}' : '}'));
            stream.close();
          },
        }),
      );
    },
  });
  try {
    const engine = createOpenSearch(server.url.toString());
    await createDiscoveryBookRefresh(engine, index)();
    await verifyDiscoveryBookBirthVisibility(engine, index, [action]);
    assert.deepEqual(calls.splice(0), ['refresh', 'search', 'source']);

    const replay = await writeDiscoveryActions(engine, registry, index, [action], true);
    assert.ok(replay?.visibilityPending);
    assert.deepEqual(calls, ['bulk']);
    await createDiscoveryBookRefresh(engine, index)();
    await verifyDiscoveryBookBirthVisibility(engine, index, [action], replay.bookWrites);
    assert.deepEqual(calls.splice(0), ['bulk', 'refresh', 'search', 'source']);

    for (const changed of ['version', 'id', 'index', 'source', 'truncated', 'trailing'] as const) {
      fault = changed;
      await assert.rejects(verifyDiscoveryBookBirthVisibility(engine, index, [action]), /unavailable/);
      assert.deepEqual(calls.splice(0), ['search', 'source'], changed);
    }
  } finally {
    await server.stop(true);
  }
});
test('a refreshed Book source cannot replace a large integer string with a JSON number', async () => {
  const index = 'book-typed-discovery-g1';
  const position = '9007199254740997';
  const action = {
    op: 'index',
    id: 'book-original',
    version: BigInt(position),
    document: { source_position: position },
  } as Parameters<typeof verifyDiscoveryBookBirthVisibility>[2][number];
  let stringSource = false;
  let streamed = 0;
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request) {
      const source = `{"source_position":${stringSource ? JSON.stringify(position) : position}}`;
      const hit = `"_index":"${index}","_id":"book-original","_version":${position}`;
      if (request.method === 'POST')
        return new Response(
          `{"timed_out":false,"_shards":{"total":1,"successful":1,"failed":0,"skipped":0},"hits":{"hits":[{${hit},"_source":${source}}]}}`,
          { headers: { 'content-type': 'application/json' } },
        );
      streamed++;
      const url = new URL(request.url);
      assert.equal(url.searchParams.get('realtime'), 'false');
      assert.equal(url.searchParams.get('version'), position);
      return new Response(`{${hit},"found":true,"_source":${source}}`, {
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  try {
    const search = createOpenSearch(server.url.toString());
    await assert.rejects(verifyDiscoveryBookBirthVisibility(search, index, [action]));
    stringSource = true;
    await verifyDiscoveryBookBirthVisibility(search, index, [action]);
    assert.equal(streamed, 2);
  } finally {
    server.stop(true);
  }
});
