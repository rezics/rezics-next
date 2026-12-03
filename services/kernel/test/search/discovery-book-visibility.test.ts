import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { createDiscoveryBookRefresh } from '../../src/search/discovery-book-visibility.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';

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
