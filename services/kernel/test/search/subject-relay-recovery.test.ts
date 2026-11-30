import { expect, test } from 'bun:test';
import type { SubjectDocument } from '../../src/search/document.ts';
import { OpenSearchError, type OpenSearch } from '../../src/search/opensearch.ts';
import {
  findSubjectRelayReplayCandidate,
  proveSubjectRelayDispatch,
  subjectRelayIntent,
} from '../../src/search/subject-relay-recovery.ts';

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

test('a complete proof of a subset identifies only the missing original', async () => {
  await expect(proveSubjectRelayDispatch(transport([hit]), index, expected)).rejects.toMatchObject({
    missingIds: ['missing'],
  });
  await expect(
    proveSubjectRelayDispatch(transport([hit]), index, new Map([[action.id, subjectRelayIntent(action)]])),
  ).resolves.toEqual(new Map([[action.id, action]]));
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
  await expect(proveSubjectRelayDispatch(transport([hit, predecessor]), index, expected)).rejects.toMatchObject({
    missingIds: [missing.id],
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
] as const)('one ordered realtime read selects the first absent or older original', async (first, second) => {
  const ids = ['newer', 'exact', first._id, second._id];
  const versions = new Map(ids.map((id) => [id, 4n]));
  const { search, requests } = realtime({
    status: 200,
    body: { docs: [present('newer', 5), present('exact', 4), first, second] },
  });
  await expect(findSubjectRelayReplayCandidate(search, index, versions)).resolves.toBe(first._id);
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
  await expect(findSubjectRelayReplayCandidate(search, index, twoVersions)).resolves.toBeUndefined();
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
    await expect(findSubjectRelayReplayCandidate(search, index, versions)).resolves.toBe(candidate);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.slice(0, 2)).toEqual(['GET', `/${index}/_doc/${id}`]);
  }
});
