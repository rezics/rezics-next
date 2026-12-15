import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import { withRelayTransportParking } from '../../src/events/relay-transport.ts';
import { bookBirthAnalysisFor } from '../../src/search/book-birth-analysis.ts';
import { prepareBoundedSortKeys } from '../../src/search/bounded-sort-keys.ts';
import { bulkLines, documentActions } from '../../src/search/document.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import { subjectPartition, type IndexedSubject, type SubjectSnapshot } from '../../src/search/source.ts';
import { prepareSubjectRelayActions } from '../../src/search/subject-relay-actions.ts';
import { subjectRelayIntent } from '../../src/search/subject-relay-recovery.ts';

const index = 'subjects-test-1';
const ids = [
  '00000000-0000-8000-8000-123400000001',
  '00000000-0000-8000-8000-123400000002',
  '00000000-0000-8000-8000-123400000003',
] as const;

function book(id: string, title: string, visibility: IndexedSubject['visibility'] = 'visible'): IndexedSubject {
  return {
    id,
    type: 'schema:Book',
    visibility,
    securityRevision: 1,
    redirect: null,
    labels: [{ language: 'en', value: title }],
    aliases: [],
    descriptions: [],
    statements: [],
  };
}

const snapshot: SubjectSnapshot = {
  partition: subjectPartition(ids[0]),
  position: 32n,
  subjects: [book(ids[0], 'FIRST Book'), book(ids[1], 'SECOND Book'), book(ids[2], 'Hidden Book', 'hidden')],
};

function search(onAnalyze: () => Promise<void>): OpenSearch {
  return {
    async request<T>(...args: Parameters<OpenSearch['request']>) {
      const [method, path, body] = args;
      if (method === 'GET' && path === `/${index}/_mapping`)
        return { status: 200, body: { [index]: { mappings: { properties: {} } } } as T };
      expect([method, path]).toEqual(['POST', `/${index}/_analyze`]);
      const { text, normalizer } = body as { text: string[]; normalizer: string };
      expect(normalizer).toBe('name_key');
      await onAnalyze();
      let offset = 0;
      const tokens = text.map((name, position) => {
        const token = { token: name.toLowerCase(), position, start_offset: offset, end_offset: offset + name.length };
        offset += name.length + 1;
        return token;
      });
      return { status: 200, body: { tokens } as T };
    },
    async bulk() {
      throw new Error('Ordinary Subject preparation only reads');
    },
  };
}

async function entered(...signals: Promise<void>[]) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.all(signals),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Independent Subject reads did not both start')), 1000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

test('overlapped ordinary preparation retains serial bulk bytes and exact intent digests', async () => {
  const counts = new Map([[ids[0], 4]]);
  const listingStarted = Promise.withResolvers<void>();
  const analysisStarted = Promise.withResolvers<void>();
  const listing = Promise.withResolvers<ReadonlyMap<string, number>>();
  const analysis = Promise.withResolvers<void>();
  const pool = {} as Pool;
  const yielded = Promise.withResolvers<void>();
  const ready = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  let parks = 0;
  const prepared = withRelayTransportParking(
    pool,
    async (wait, phase) => {
      expect(phase).toBeUndefined();
      parks++;
      yielded.resolve();
      const result = await wait();
      ready.resolve();
      await resume.promise;
      return result;
    },
    () =>
      prepareSubjectRelayActions(
        search(() => {
          analysisStarted.resolve();
          return analysis.promise;
        }),
        index,
        snapshot,
        ids,
        () => {
          listingStarted.resolve();
          return listing.promise;
        },
        undefined,
        pool,
      ),
  );
  let finished = false;
  void prepared.then(
    () => {
      finished = true;
    },
    () => {
      finished = true;
    },
  );
  try {
    await entered(listingStarted.promise, analysisStarted.promise);
    expect(parks).toBe(0);
    listing.resolve(counts);
    await entered(yielded.promise);
    expect(finished).toBe(false);
    analysis.resolve();
    await entered(ready.promise);
    expect(finished).toBe(false);
    expect(parks).toBe(1);
    resume.resolve();
    const actual = await prepared;
    const expected = await prepareBoundedSortKeys(
      search(async () => {}),
      index,
      documentActions(snapshot, ids, counts),
    );
    expect(actual).toMatchObject([
      { op: 'index', id: ids[0], document: { public_collection_count: 4 } },
      { op: 'index', id: ids[1], document: { public_collection_count: 0 } },
      { op: 'delete', id: ids[2] },
    ]);
    expect(JSON.stringify(bulkLines(index, actual))).toBe(JSON.stringify(bulkLines(index, expected)));
    expect(actual.map(subjectRelayIntent)).toEqual(expected.map(subjectRelayIntent));
  } finally {
    listing.resolve(counts);
    analysis.resolve();
    resume.resolve();
    await prepared.catch(() => {});
  }
});

test('ordinary preparation drains a failing analysis and preserves listing failure precedence', async () => {
  const analysisStarted = Promise.withResolvers<void>();
  const analysis = Promise.withResolvers<void>();
  const listingFailure = new Error('listing failed');
  const analysisFailure = new Error('analysis failed');
  const prepared = prepareSubjectRelayActions(
    search(async () => {
      analysisStarted.resolve();
      await analysis.promise;
      throw analysisFailure;
    }),
    index,
    snapshot,
    ids,
    () => {
      throw listingFailure;
    },
  );
  let failed = false;
  void prepared.catch(() => {
    failed = true;
  });
  try {
    await entered(analysisStarted.promise);
    await Bun.sleep(0);
    expect(failed).toBe(false);
    analysis.resolve();
    await expect(prepared).rejects.toBe(listingFailure);
  } finally {
    analysis.resolve();
    await prepared.catch(() => {});
  }
});

test('the shared Subject name request seals before transport, isolates rotations and preserves each dispatch digest', async () => {
  const started = Promise.withResolvers<void>();
  const failed = Promise.withResolvers<void>();
  const failure = new Error('Initial analysis response lost');
  let calls = 0;
  const transport = search(async () => {
    if (++calls === 1) {
      started.resolve();
      await failed.promise;
      throw failure;
    }
  });
  const forTarget = bookBirthAnalysisFor(transport, index);
  const first = forTarget('one', 'alias');
  const prepare = (i: number, birth = first) => {
    const item = { ...snapshot, subjects: [snapshot.subjects[i]!] };
    return prepareSubjectRelayActions(transport, index, item, [ids[i]!], async () => new Map([[ids[i]!, i]]), birth);
  };
  const pending = Promise.allSettled([prepare(0), prepare(1)]);
  try {
    await entered(started.promise);
    const concurrent = await Promise.all([prepare(0), prepare(1)]);
    expect(calls).toBe(2);
    const split = await Promise.all([prepare(0), prepare(1, forTarget('two', 'alias'))]);
    expect(calls).toBe(4);
    expect(split).toEqual(concurrent);
    const rotated = await Promise.all([prepare(0, forTarget('two', 'alias')), prepare(1, forTarget('two', 'new'))]);
    expect(calls).toBe(6);
    const intents = (results: Awaited<ReturnType<typeof prepare>>[]) =>
      results.map((actions) => actions.map(subjectRelayIntent));
    expect(intents(rotated)).toEqual(intents(concurrent));
  } finally {
    failed.resolve();
  }
  expect(await pending).toEqual([
    { status: 'rejected', reason: failure },
    { status: 'rejected', reason: failure },
  ]);
  expect(calls).toBe(6);
});

test('an unproved owner boundary discards the complete response before independent name preparation', async () => {
  const native = search(async () => {});
  let calls = 0;
  const transport: OpenSearch = {
    ...native,
    async request<T>(...args: Parameters<OpenSearch['request']>) {
      if (++calls === 1) return { status: 200, body: { tokens: [] } as T };
      return native.request<T>(...args);
    },
  };
  const birth = bookBirthAnalysisFor(transport, index)('one', 'alias');
  const values = await Promise.all([birth.names(['FIRST']), birth.names(['second'])]);
  expect(values.map(([group]) => group?.[0]?.token)).toEqual(['first', 'second']);
  expect(calls).toBe(3);
});
