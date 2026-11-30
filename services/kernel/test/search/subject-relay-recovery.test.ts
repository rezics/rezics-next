import { expect, test } from 'bun:test';
import type { SubjectDocument } from '../../src/search/document.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import { proveSubjectRelayDispatch, subjectRelayIntent } from '../../src/search/subject-relay-recovery.ts';

const index = 'subjects';
const action = { op: 'index', id: 'applied', version: 2n, document: { id: 'applied' } as SubjectDocument } as const;
const expected = new Map([
  [action.id, subjectRelayIntent(action)],
  ['missing', subjectRelayIntent({ ...action, id: 'missing', document: { id: 'missing' } as SubjectDocument })],
]);
const hit = { _index: index, _id: action.id, _version: 2, _source: action.document };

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
