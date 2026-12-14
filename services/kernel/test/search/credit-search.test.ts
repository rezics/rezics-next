import { describe, expect, test } from 'bun:test';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool } from 'pg';
import subjectsMapping from '../../db/search/indices/subjects.json';
import { withRelayTransportParking } from '../../src/events/relay-transport.ts';
import { createBookIndexSourceAdmission } from '../../src/search/credit-index.ts';
import type { SubjectSnapshot, SubjectSource } from '../../src/search/source.ts';
import {
  CREDIT_SEARCH_LIMITS,
  currentCreditSearchMatch,
  projectCreditSearch,
  type CreditSearchEntry,
  type CreditSearchSource,
} from '../../src/search/credit-search.ts';
import { creditSearchIndexDefinition } from '../../src/search/credit-search-mapping.ts';
import { subjectIndexDefinition } from '../../src/search/indices.ts';
import { calendarIndexDefinition } from '../../src/search/release-search-calendar.ts';

const entry = (id = 'statement', targetId = 'creator'): CreditSearchEntry => ({
  witness: {
    workId: 'work',
    statementId: id,
    targetId,
    direction: 'outgoing',
    revision: 1,
    release: 'release',
    property: 'released-credit-property',
    qualifiers: [{ property: 'role', value: 'writer' }],
    nameRevision: 'name-1',
  },
  names: [{ language: 'en', value: 'Name absent from title and description' }],
  namesComplete: true,
});
function native(entries: readonly CreditSearchEntry[] = [entry()]): CreditSearchSource {
  return {
    page: async () => ({ state: 'current', workId: 'work', observation: 'cut', entries, next: null }),
    current: async () => true,
    unchanged: async () => true,
  };
}

describe('bounded credited-name projection consumer', () => {
  test('retains homonyms as distinct exact native statements and names', async () => {
    const source = native([entry('a', 'person-a'), entry('b', 'person-b')]);
    const projection = await projectCreditSearch(source, 'work');
    expect(projection.state).toBe('complete');
    if (projection.state !== 'complete') throw new Error('complete projection required');
    expect(projection.names.map((w) => w.targetId)).toEqual(['person-a', 'person-b']);
    expect(await currentCreditSearchMatch(source, projection, projection.names[1]!)).toBe('current');
    expect(
      await currentCreditSearchMatch(source, projection, {
        ...projection.names[1]!,
        qualifiers: [{ property: 'role', value: 'composer' }],
      }),
    ).toBe('unavailable');
    source.current = async () => false; // renamed, concealed, merged or retired supporting identity
    expect(await currentCreditSearchMatch(source, projection, projection.names[1]!)).toBe('restart');
  });

  test('missing support and partial creator labels never prove an empty complete population', async () => {
    expect(await projectCreditSearch(undefined, 'work')).toEqual({ state: 'unavailable' });
    expect(await projectCreditSearch(native([{ ...entry(), namesComplete: false }]), 'work')).toEqual({
      state: 'incomplete',
    });
    const names = Array.from({ length: CREDIT_SEARCH_LIMITS.namesPerCreator + 1 }, () => entry().names[0]!);
    expect(await projectCreditSearch(native([{ ...entry(), names }]), 'work')).toEqual({ state: 'incomplete' });
  });

  test('seeks at most four native pages with independent expansion bounds', async () => {
    const source = native();
    let calls = 0;
    source.page = async (input) => {
      expect(input.limits).toBe(CREDIT_SEARCH_LIMITS);
      expect(input.after).toBe(calls ? `cursor-${calls}` : null);
      calls++;
      return {
        state: 'current',
        workId: 'work',
        observation: 'cut',
        entries: [entry(`statement-${calls}`)],
        next: `cursor-${calls}`,
      };
    };
    expect(await projectCreditSearch(source, 'work')).toEqual({ state: 'incomplete' });
    expect(calls).toBe(4);
  });

  test('rejects source replacement at final disclosure and across pages', async () => {
    const source = native();
    const projection = await projectCreditSearch(source, 'work');
    if (projection.state !== 'complete') throw new Error('complete projection required');
    source.unchanged = async () => false;
    expect(await currentCreditSearchMatch(source, projection, projection.names[0]!)).toBe('restart');
    let calls = 0;
    source.page = async () => ({
      state: 'current',
      workId: 'work',
      observation: `cut-${calls++}`,
      entries: [entry()],
      next: 'next',
    });
    expect(await projectCreditSearch(source, 'work')).toEqual({ state: 'restart' });
  });

  test('additive mapping preserves the installed analyzer, names and sort definitions', () => {
    const base = calendarIndexDefinition(subjectsMapping);
    const before = structuredClone(base);
    const mapped = creditSearchIndexDefinition(base) as {
      mappings: { _meta: Record<string, unknown>; properties: Record<string, unknown> };
    };
    expect(base).toEqual(before);
    expect<unknown>(mapped).toEqual(subjectIndexDefinition());
    expect(mapped.mappings.properties.credited_names).toMatchObject({ type: 'nested', dynamic: 'strict' });
    expect(mapped.mappings.properties.credit_search_complete).toEqual({ type: 'boolean' });
    expect(mapped.mappings._meta.credit_search_format).toBe(1);
    delete mapped.mappings.properties.credited_names;
    delete mapped.mappings.properties.credit_search_complete;
    delete mapped.mappings._meta.credit_search_format;
    expect(mapped as Record<string, unknown>).toEqual(base);
  });
});

test('only pre-read Subject and Discovery writers can share one input on the same pool and Source', async () => {
  const pool = {} as Pool;
  let reads = 0;
  const start = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const source: SubjectSource = {
    async read(partition) {
      const position = BigInt(++reads);
      if (position === 1n) {
        start.resolve();
        await finish.promise;
      }
      return { partition, position, subjects: [], creditSearch: new Map() };
    },
    async count() {
      throw new Error('Unexpected count');
    },
    async readBookIndexCohort() {
      throw new Error('A single key must use the native single-key reader');
    },
  };
  const subject = createBookIndexSourceAdmission(source, pool, 'subject');
  const discovery = createBookIndexSourceAdmission(source, pool, 'discovery');
  const left = subject(1, 'A').read(1n);
  await new Promise<void>((resolve) => setImmediate(resolve));
  const right = discovery(1, 'A').read(0n);
  await start.promise;
  const afterCut = subject(1, 'A').read(2n);
  finish.resolve();
  const [a, b, c] = await Promise.all([left, right, afterCut]);
  expect([a.position, b.position, c.position]).toEqual([1n, 1n, 2n]);
  expect(a.creditSearch).not.toBe(b.creditSearch);
  const [ready, behind] = await Promise.all([subject(1, 'A').read(3n), discovery(1, 'A').read(4n)]);
  expect([ready.position, behind.position]).toEqual([3n, 4n]);
  const foreign = createBookIndexSourceAdmission(source, {} as Pool, 'subject');
  await Promise.all([foreign(1, 'A').read(0n), discovery(1, 'A').read(0n)]);
  expect(reads).toBe(6);
});

test('waiting Book Source peers return their grants and check their own floor after resuming', async () => {
  const pool = {} as Pool;
  const owner = new AsyncLocalStorage<number>();
  const dispatched = Promise.withResolvers<readonly string[]>();
  const complete = Promise.withResolvers<ReadonlyMap<string, SubjectSnapshot>>();
  const followerCanResume = Promise.withResolvers<void>();
  const followerWaitingToResume = Promise.withResolvers<void>();
  const parked: number[] = [];
  const stock: number[] = [];
  const leaderReady = Promise.withResolvers<void>();
  const leaderResume = Promise.withResolvers<void>();
  let reads = 0;
  const source: Pick<SubjectSource, 'read' | 'count' | 'readBookIndexCohort'> = {
    async read(partition) {
      stock.push(partition);
      return { partition, position: 99n, subjects: [] };
    },
    async count() {
      throw new Error('Unexpected Subject count');
    },
    async readBookIndexCohort(ids) {
      reads++;
      expect(owner.getStore()).toBe(1);
      dispatched.resolve(ids);
      return complete.promise;
    },
  };
  const admit = createBookIndexSourceAdmission(source, pool);
  // The first admission has not reached its Source floor when the second is ready.
  const follower = admit(2, 'two');
  const leader = admit(1, 'one');
  const slow = admit(3, 'three');
  const first = owner.run(1, () =>
    withRelayTransportParking(
      pool,
      async (wait, phase) => {
        expect(phase).toBeUndefined();
        parked.push(1);
        const result = await wait();
        leaderReady.resolve();
        await leaderResume.promise;
        return result;
      },
      () => leader.read(8n),
    ),
  );
  const second = owner.run(2, () =>
    withRelayTransportParking(
      pool,
      async (wait, phase) => {
        expect(phase).toBeUndefined();
        parked.push(2);
        const result = await wait();
        followerWaitingToResume.resolve();
        await followerCanResume.promise;
        return result;
      },
      () => follower.read(5n),
    ),
  );
  await Promise.race([leaderReady.promise, dispatched.promise]);
  expect(reads).toBe(0);
  expect(parked).toEqual([1, 2]);
  leaderResume.resolve();
  expect(await dispatched.promise).toEqual(['two', 'one']);
  expect(reads).toBe(1);
  expect(await slow.read(4n)).toMatchObject({ partition: 3, position: 99n });
  expect(stock).toEqual([3]);
  complete.resolve(
    new Map([
      ['one', { partition: 1, position: 8n, subjects: [] }],
      ['two', { partition: 2, position: 4n, subjects: [] }],
    ]),
  );
  expect(await first).toMatchObject({ partition: 1, position: 8n });
  await followerWaitingToResume.promise;
  expect(stock).toEqual([3]);
  followerCanResume.resolve();
  expect(await second).toMatchObject({ partition: 2, position: 99n });
  expect(stock).toEqual([3, 2]);
});
