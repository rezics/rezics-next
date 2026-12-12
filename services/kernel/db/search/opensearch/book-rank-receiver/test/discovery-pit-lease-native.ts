// Run against a disposable single-node OpenSearch with the plugin and no rank configuration.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const origin = process.env.OPENSEARCH_URL?.replace(/\/$/, '');
assert.ok(origin, 'Set OPENSEARCH_URL to the disposable native fixture');
const prefix = 'lease-' + randomUUID();
const index = prefix + '-discovery-g1';
const other = prefix + '-discovery-g2';
const alias = prefix + '-filter';
const indices = new Set<string>();
const pits = new Set<string>();

function send(method: string, path: string, payload?: unknown) {
  return fetch(origin + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: typeof payload === 'string' ? payload : JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  });
}

async function request<T = unknown>(method: string, path: string, payload?: unknown) {
  const response = await send(method, path, payload);
  assert.ok(response.ok, method + ' ' + path.split('?')[0] + ' returned HTTP ' + response.status);
  return (await response.json()) as T;
}

async function create(name: string, shards: number) {
  await request('PUT', '/' + name, {
    settings: { number_of_shards: shards, number_of_replicas: 0, refresh_interval: '-1' },
  });
  indices.add(name);
  const settings = await request<Record<string, { settings: { index: { uuid: string } } }>>('GET', '/' + name + '/_settings');
  return settings[name]!.settings.index.uuid;
}

async function open(name: string, ttl = 300_000) {
  const result = await request<{ pit_id: string }>(
    'POST',
    '/' + name + '/_search/point_in_time?allow_partial_pit_creation=false&keep_alive=' + ttl + 'ms',
  );
  assert.ok(result.pit_id);
  pits.add(result.pit_id);
  return result.pit_id;
}

async function close(id: string) {
  const result = await request<{ pits: unknown[] }>('DELETE', '/_search/point_in_time', { pit_id: [id] });
  assert.deepEqual(result.pits, [{ pit_id: id, successful: true }]);
  pits.delete(id);
}

async function stock() {
  const result = await request<{ _all: { total: { search: Record<string, number> } } }>(
    'GET',
    '/' + index + '/_stats/search',
  );
  const { point_in_time_current, point_in_time_total, query_total, fetch_total } = result._all.total.search;
  assert.ok([point_in_time_current, point_in_time_total, query_total, fetch_total].every(Number.isSafeInteger));
  return { point_in_time_current, point_in_time_total, query_total, fetch_total };
}

function endpoint(name: string, uuid: string, ttl = '300000') {
  return '/_rezics_discovery_pit/' + name + '?index_uuid=' + encodeURIComponent(uuid) + '&keep_alive_ms=' + ttl;
}

async function probe(name: string, uuid: string, id: string, same: boolean) {
  const result = await request('POST', endpoint(name, uuid), { pit_id: id });
  assert.deepEqual(result, same ? { same: true, live_uuid: uuid, pit_id: id } : { same: false });
}

async function contents(id: string) {
  const result = await request<{ pit_id: string; hits: { hits: { _id: string }[] } }>(
    'POST',
    '/_search?allow_partial_search_results=false',
    { pit: { id }, query: { match_all: {} }, size: 4, _source: false, track_total_hits: false },
  );
  assert.equal(result.pit_id, id);
  return result.hits.hits.map((hit) => hit._id).sort();
}

try {
  const uuid = await create(index, 1);
  await request('PUT', '/' + index + '/_doc/first?refresh=true', { title: 'before' });
  // OpenSearch 3.10.1 first installs a 30-second context, then takes the larger keep-alive.
  const original = await open(index, 31_000);
  const expired = await open(index, 31_000);
  const pair = await stock();
  assert.equal(pair.point_in_time_current, 2);
  await Promise.all(Array.from({ length: 8 }, () => probe(index, uuid, original, true)));
  assert.deepEqual(await stock(), pair, 'a lease cannot open, close or execute a search');
  await delay(32_000);
  await probe(index, uuid, expired, false);
  await close(expired);
  const baseline = await stock();
  assert.equal(baseline.point_in_time_current, 1);
  await probe(index, uuid, original, true);
  assert.deepEqual(await stock(), baseline);

  await probe(index, randomUUID(), original, false);
  await probe(other, uuid, original, false);
  // Remove native base64 padding or add it. A noncanonical spelling can decode to the same node-local reader.
  const alternate = original.endsWith('=') ? original.replace(/=+$/, '') : original + '=';
  await probe(index, uuid, alternate, false);
  for (const duration of ['0', '-1', '300001', '5000ms', '000001', '1.5']) {
    const response = await send('POST', endpoint(index, uuid, duration), { pit_id: original });
    assert.equal(response.status, 400);
  }
  for (const body of [null, [], {}, { pit_id: [original] }, { pit_id: original, query: {} },
    { pit_id: '' }, { pit_id: 'x'.repeat(4097) }, '{"pit_id":"x","pit_id":"y"}', '{"pit_id":"x"}{}']) {
    const response = await send('POST', endpoint(index, uuid), body);
    assert.equal(response.status, 400);
  }
  assert.deepEqual(await stock(), baseline);
  await request('PUT', '/' + index + '/_doc/second?refresh=true', { title: 'after' });
  await probe(index, uuid, original, false);
  assert.deepEqual(await stock(), baseline, 'a stale candidate remains owned');
  const successor = await open(index);
  await probe(index, uuid, successor, true);
  assert.deepEqual(await contents(original), ['first']);
  assert.deepEqual(await contents(successor), ['first', 'second']);
  await close(original);
  await probe(index, uuid, original, false);
  await probe(index, uuid, successor, true);

  const otherUuid = await create(other, 2);
  const multi = await open(other);
  await probe(other, otherUuid, multi, false);
  await close(multi);
  await request('PUT', '/' + index + '/_alias/' + alias, { filter: { term: { title: 'before' } } });
  const filtered = await open(alias);
  await probe(index, uuid, filtered, false);
  await close(filtered);
  await request('PUT', '/' + index + '/_settings', { index: { number_of_replicas: 1 } });
  await probe(index, uuid, successor, false);
  await close(successor);
  await request('DELETE', '/' + index);
  indices.delete(index);
  const replacement = await create(index, 1);
  assert.notEqual(replacement, uuid);
  const current = await open(index);
  await probe(index, replacement, successor, false);
  await probe(index, uuid, current, false);
  await probe(index, replacement, current, true);
  await close(current);
  await probe(index, replacement, current, false);
} finally {
  try {
    for (const pit of pits) await close(pit);
  } finally {
    for (const name of indices) await request('DELETE', '/' + name);
  }
}
