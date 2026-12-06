import { expect, test } from 'bun:test';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import type { Pool } from 'pg';
import type { PublicFilterSource } from '../../src/semantic/public-filter-source-contract.ts';
import {
  BookRankCapacityError,
  BookRankGrantChangedError,
  BookRankReaderChangedError,
  BookRankWindowError,
} from '../../src/search/book-rank-receiver.ts';
import { createBookRankWindowReader } from '../../src/search/book-rank-window-reader.ts';
import { bookFilterPopulationPlan } from '../../src/search/discovery-candidate-coverage.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import { SEARCH_GLOBAL_CONTEXT } from '../../src/search/global-context.ts';
import { encode } from '../../src/search/public-filter-codec.ts';

const unused = async (): Promise<never> => {
  throw new Error('Unexpected native reader');
};

function fixture() {
  const subjects = { read: unused, count: unused, readBookAnchorsOnSnapshot: unused };
  const registry = createDiscoveryRegistry({
    release: bundledRelease,
    semantic: {
      source: subjects,
      hydrate: unused,
      icons: Object.fromEntries(Object.keys(bundledRelease.types).map((kind) => [kind, 'book'])),
    },
    accounts: {
      source: { read: unused, count: unused, page: unused },
      hydrate: unused,
      labels: { en: 'Accounts' },
      icon: 'account',
    },
  });
  const plan = bookFilterPopulationPlan(registry, bundledRelease)!;
  const target = {
    prefix: 'refused-',
    generation: 1,
    uuid: 'physical',
    incarnation: crypto.randomUUID(),
    state: 'active',
    capability: null,
    metadataKinds: [],
  };
  const index = 'refused-discovery-g1';
  const consumer = {
    physicalTarget: index,
    incarnation: target.uuid,
    consumerGeneration: '1',
    projectionGeneration: '1',
    meaningDigest: bundledDigest,
    readDefinition: crypto.randomUUID(),
    catalogue: null,
  };
  const registration = crypto.randomUUID();
  let grantId = crypto.randomUUID();
  let reader = crypto.randomUUID();
  const boot = crypto.randomUUID();
  const calls = { grant: 0, parent: 0, rank: 0, retained: 0 };
  let checkouts = 0;
  let active = true;
  const hint = () => ({ boot, id: grantId, epoch: 1, reader, expires: Date.now() + 90_000 });
  const pool = {
    async connect() {
      checkouts++;
      return {
        async query(query: { text: string; name?: string }) {
          if (/^(BEGIN|SET LOCAL|COMMIT|ROLLBACK)\b/.test(query.text)) return { rows: [] };
          if (query.text.includes('FROM search.book_rank_window w')) {
            calls.retained++;
            return { rows: [] };
          }
          if (query.name === 'book_rank_first_parent_v2') {
            calls.parent++;
            return {
              rows: [
                {
                  identity: 'original-parent',
                  registration,
                  definition: consumer.readDefinition,
                  consumer: encode(consumer),
                  predicate: JSON.stringify({ keywords: [SEARCH_GLOBAL_CONTEXT.id] }),
                },
              ],
            };
          }
          if (query.text.includes("g.state='active'")) {
            calls.grant++;
            return {
              rows: active ? [{ ...hint(), cut: reader, registration, definition: consumer.readDefinition }] : [],
            };
          }
          return unused();
        },
        release() {},
      };
    },
  } as unknown as Pool;
  const windowRefusal = new BookRankWindowError();
  let refusal: Error = windowRefusal;
  const ranked = createBookRankWindowReader(
    pool,
    new Uint8Array(32),
    {
      async rank() {
        calls.rank++;
        throw refusal;
      },
    },
    { request: unused, bulk: unused },
    'lifetime',
  );
  const visit = (overrides: Partial<Parameters<typeof ranked>[0]> = {}) =>
    ranked({
      registry,
      plan,
      target,
      meaning: { digest: bundledDigest, release: bundledRelease, head: 1 },
      source: { readPublicFilterSubjectIdentities: unused } as unknown as PublicFilterSource,
      subjects,
      deadline: Date.now() + 5_000,
      ...overrides,
    });
  return {
    calls,
    checkouts: () => checkouts,
    hint,
    close() {
      active = false;
    },
    visit,
    plan,
    target,
    consumer,
    refuse(error: Error) {
      refusal = error;
    },
    rotate() {
      grantId = crypto.randomUUID();
      reader = crypto.randomUUID();
    },
  };
}

test('a repeated first-page window refusal skips parent and rank until the request or exact grant changes', async () => {
  const f = fixture();
  expect(await f.visit()).toBeUndefined();
  expect(await f.visit()).toBeUndefined();
  expect(f.calls).toEqual({ grant: 2, parent: 1, rank: 1, retained: 0 });
  expect(await f.visit({ plan: { ...f.plan, text: { kind: 'term', value: 'other book' } } })).toBeUndefined();
  f.rotate();
  expect(await f.visit()).toBeUndefined();
  expect(f.calls).toEqual({ grant: 4, parent: 3, rank: 3, retained: 0 });
  const execution = crypto.randomUUID();
  expect(
    await f.visit({
      resume: {
        queried: {
          consumer: f.consumer,
          snapshot: { kind: 'prepared', observation: `0:${execution}`, build: execution, generation: 1n },
        },
        execution,
        consumed: 1,
      },
    }),
  ).toBeUndefined();
  expect(f.calls).toEqual({ grant: 4, parent: 3, rank: 3, retained: 1 });
});

test.each([
  ['a replaced reader', new BookRankReaderChangedError()],
  ['a closed grant', new BookRankGrantChangedError()],
])('%s skips fresh ranks for different queries until its exact allocation or grant changes', async (_name, refusal) => {
  const f = fixture();
  f.refuse(refusal);
  const anotherTitle = { ...f.plan, text: { kind: 'term' as const, value: 'other book' } };
  expect(await f.visit()).toBeUndefined();
  expect(await f.visit({ plan: anotherTitle })).toBeUndefined();
  expect(f.calls).toEqual({ grant: 2, parent: 1, rank: 1, retained: 0 });

  const execution = crypto.randomUUID();
  expect(
    await f.visit({
      resume: {
        queried: {
          consumer: f.consumer,
          snapshot: { kind: 'prepared', observation: `0:${execution}`, build: execution, generation: 1n },
        },
        execution,
        consumed: 1,
      },
    }),
  ).toBeUndefined();
  expect(f.calls.retained).toBe(1);
  expect(await f.visit({ target: { ...f.target, incarnation: crypto.randomUUID() } })).toBeUndefined();
  f.rotate();
  expect(await f.visit({ plan: anotherTitle })).toBeUndefined();
  expect(f.calls).toEqual({ grant: 4, parent: 3, rank: 3, retained: 1 });
});

test('the allocation hint skips only new openings and cannot grant authority', async () => {
  const f = fixture();
  expect(await f.visit({ rankGrantHint: null })).toBeUndefined();
  expect(await f.visit({ rankGrantHint: { ...f.hint(), expires: Date.now() } })).toBeUndefined();
  expect(f.checkouts()).toBe(0);
  const oldHint = f.hint();
  f.close();
  expect(await f.visit({ rankGrantHint: oldHint })).toBeUndefined();
  expect(f.calls).toEqual({ grant: 1, parent: 0, rank: 0, retained: 0 });
  const execution = crypto.randomUUID();
  expect(
    await f.visit({
      rankGrantHint: null,
      resume: {
        queried: {
          consumer: f.consumer,
          snapshot: { kind: 'prepared', observation: `0:${execution}`, build: execution, generation: 1n },
        },
        execution,
        consumed: 1,
      },
    }),
  ).toBeUndefined();
  expect(f.calls).toEqual({ grant: 1, parent: 0, rank: 0, retained: 1 });
  expect(f.checkouts()).toBe(2);
});

test('an authenticated reader refusal skips repeat native proofs for the exact hinted grant', async () => {
  const f = fixture();
  f.refuse(new BookRankReaderChangedError());
  const firstGrant = f.hint();
  expect(await f.visit({ rankGrantHint: firstGrant })).toBeUndefined();
  expect(
    await f.visit({ rankGrantHint: firstGrant, plan: { ...f.plan, text: { kind: 'term', value: 'other book' } } }),
  ).toBeUndefined();
  expect(f.checkouts()).toBe(1);
  expect(f.calls).toEqual({ grant: 1, parent: 1, rank: 1, retained: 0 });
  f.rotate();
  expect(await f.visit({ rankGrantHint: f.hint() })).toBeUndefined();
  expect(f.checkouts()).toBe(2);
  expect(f.calls).toEqual({ grant: 2, parent: 2, rank: 2, retained: 0 });
});

test('capacity and unverified native responses never seed a reusable Book refusal', async () => {
  const f = fixture();
  f.refuse(new BookRankCapacityError());
  expect(await f.visit()).toBeUndefined();
  expect(await f.visit()).toBeUndefined();
  expect(f.calls.rank).toBe(2);
  const failure = new Error('Native response was not authenticated');
  f.refuse(failure);
  await expect(f.visit()).rejects.toBe(failure);
  await expect(f.visit()).rejects.toBe(failure);
  expect(f.calls).toEqual({ grant: 4, parent: 4, rank: 4, retained: 0 });
});
