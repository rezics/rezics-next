import { expect, test } from 'bun:test';
import { newId } from '../../src/route/route.ts';
import { checkHits } from '../../src/search/disclosure/check.ts';
import type { IndexedSubject } from '../../src/search/source.ts';
import { searchQuantityFacet } from '../../src/semantic/search-quantity.ts';
import { createFakeSource } from './support/fake-source.ts';
import type { FilterDocument } from '@rezics/filter';
import {
  matchNativeConceptFilter,
  type ConceptNativeConditionResolver,
  type ConceptStatementCut,
  type ConceptStatementReader,
} from '../../src/search/concept-browse-statements.ts';

const subject = newId(0),
  root = newId(0),
  child = newId(0),
  scheme = newId(0);
const property = 'schema:keywords';
const observation = 'a'.repeat(64);
const selection = { property, concept: root, scheme, includeChildren: true as const };
const binding = {
  release: 'release',
  graph: 'graph',
  membership: 'members',
  scheme,
  principal: 'reader',
  request: 'search',
};
const condition = (includeChildren: boolean): FilterDocument => ({
  statement: { property, in: [root], concept: { scheme, includeChildren } },
});
function fixture(options: { changed?: boolean; concealed?: boolean; full?: boolean; lostCut?: boolean } = {}) {
  const reads: boolean[] = [],
    validations: number[] = [];
  let retired = 0,
    lateMembership = false;
  const cut: ConceptStatementCut = {
    state: { version: 1, selection, binding, retained: { id: 'retained', revision: '1' } },
    source: {
      observe: async () => ({ status: 'current', binding }),
      children: async () => {
        throw new Error('No graph expansion during Boolean matching');
      },
    },
    store: {
      create: async () => {
        throw new Error('Matching does not create cuts');
      },
      advance: async () => {
        throw new Error('Matching does not advance cuts');
      },
      seal: async () => {
        throw new Error('Matching does not seal cuts');
      },
      read: async () => ({ status: options.lostCut ? 'retired' : 'complete' }),
      retire: async () => {
        retired++;
      },
      contains: async () => {
        expect(validations).toEqual([]);
        if (reads.length > 1) lateMembership = true;
        return true;
      },
    },
  };
  const reader: ConceptStatementReader = async (_partition, request, _after, limit) => {
    const index = reads.length;
    reads.push(request.selection.includeChildren ?? false);
    return {
      status: 'current',
      page: {
        statements: options.concealed
          ? []
          : [{ property, value: child, qualifiers: [{ property: 'rezics:spoilerLevel', value: '0' }] }],
        examined: options.full ? limit : 1,
        terminal: !options.full,
        complete: !options.full && !options.concealed,
        ...(options.concealed ? {} : { readyPrefix: observation }),
        after: {
          slot: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
          candidate: '00000000-0000-4000-8000-000000000001',
          observation,
        },
      },
      revalidate: async () => {
        validations.push(index);
        return options.changed && index === 0 && lateMembership ? 'changed' : 'current';
      },
    };
  };
  const match = (filter: FilterDocument, windows = 4, rows = 256) =>
    matchNativeConceptFilter(reader, 0, { subject, filter, spoilerThreshold: 0 }, () => cut, { windows, rows });
  return { match, reads, validations, retired: () => retired, reader, cut };
}

test('exact exclusion and descendant inclusion share current Boolean interpretation and deduplicated leaves', async () => {
  const f = fixture();
  const exact = condition(false),
    descendants = condition(true);
  expect(await f.match({ and: [{ not: exact }, { or: [descendants, descendants] }] })).toMatchObject({
    status: 'current',
    match: true,
    complete: true,
    windows: 2,
    examined: 2,
  });
  expect(f.reads).toEqual([false, true]);
  expect(f.validations).toEqual([0, 1]);
});

test('current Book counts support either polarity only while the holder has a value', async () => {
  const source = createFakeSource();
  const book: IndexedSubject = {
    id: subject,
    type: 'schema:Book',
    visibility: 'visible',
    redirect: null,
    securityRevision: 1,
    labels: [{ language: 'en', value: 'River' }],
    aliases: [],
    descriptions: [],
    statements: [{ property, value: child, facet: { kind: 'item' } }],
  };
  const hit = { id: subject, partition: 0, securityRevision: 1, matched: [] };
  // The Book has the child tag and a complete absence of the exact root tag.
  const tags = [condition(true), { not: condition(false) }];
  const typed = { type: { in: [book.type] } };
  for (const [count, withConcepts] of [
    ['schema:wordCount', false],
    ['rezics:chapterCount', true],
  ] as const) {
    const range = withConcepts ? { type: 'quantity' as const, unit: '1', gte: '100' } : { unit: '1', gte: 100 };
    const bound = { statement: { property: count, range } };
    const read = async (criterion: FilterDocument) => {
      const { reader, cut } = fixture();
      const result = await checkHits(source, [hit], new Map(), {
        filter: { and: [typed, criterion, ...(withConcepts ? tags : [])] },
        currentText: async (row) => row.labels[0]?.value === 'River',
        ...(withConcepts && { conceptFilter: { reader, resolveCut: () => cut } }),
        includeOutcomes: true,
      });
      expect(result.relationRejected).toBeUndefined();
      expect(result.outcomes).toEqual([result.passed.length === 1]);
      return result.passed.length === 1;
    };
    const both = async () => [await read(bound), await read({ not: bound })];
    source.put(book);
    expect(await both()).toEqual([false, false]);
    for (const value of ['+0', '+99', '+100']) {
      source.put({
        ...book,
        statements: [
          ...book.statements,
          {
            property: count,
            value,
            facet: searchQuantityFacet(value, '1', {}),
          },
        ],
      });
      expect(await both()).toEqual(value === '+100' ? [true, false] : [false, true]);
    }
    // Replay the same index nomination after the only supporting statement leaves the public projection.
    source.put(book);
    expect(await both()).toEqual([false, false]);
  }
});

test('a rejected candidate mutation during later-leaf membership invalidates the entire Boolean result', async () => {
  const f = fixture({ changed: true });
  expect(await f.match({ and: [{ not: condition(false) }, condition(true)] })).toMatchObject({
    status: 'restart',
    match: 'not_proven',
    complete: false,
  });
  expect(f.retired()).toBeGreaterThan(0);
});

test('a later unavailable leaf cannot conceal mutation in an earlier rejected exact leaf', async () => {
  const f = fixture();
  const reader: ConceptStatementReader = async (...args) => {
    if (args[1].selection.includeChildren) return { status: 'unavailable' };
    const read = await f.reader(...args);
    return read.status === 'current' ? { ...read, revalidate: async () => 'changed' as const } : read;
  };
  expect(
    await matchNativeConceptFilter(
      reader,
      0,
      { subject, filter: { and: [{ not: condition(false) }, condition(true)] } },
      () => f.cut,
      { windows: 2, rows: 128 },
    ),
  ).toMatchObject({ status: 'restart', match: 'not_proven', complete: false });
  expect(f.retired()).toBeGreaterThan(0);
});

test('native allowance is shared across leaves and concealed evidence cannot satisfy NOT', async () => {
  const full = fixture({ full: true });
  expect(await full.match({ and: [condition(true), { not: condition(false) }] }, 1, 64)).toMatchObject({
    status: 'current',
    match: 'not_proven',
    complete: false,
    windows: 1,
    examined: 64,
  });
  expect(full.reads).toEqual([true]);
  expect(full.validations).toEqual([0]);
  const concealed = fixture({ concealed: true });
  expect(await concealed.match({ not: condition(false) })).toMatchObject({ match: 'not_proven', complete: false });
});

test('missing or lost retained cuts preserve unknown, and unsupported leaves are rejected before native I/O', async () => {
  const f = fixture();
  expect(
    await matchNativeConceptFilter(f.reader, 0, { subject, filter: condition(true) }, () => null, {
      windows: 1,
      rows: 64,
    }),
  ).toMatchObject({ status: 'preparing', match: 'not_proven', windows: 0 });
  await expect(f.match({ or: [condition(true), { type: { in: ['schema:Book'] } }] })).rejects.toThrow(
    'scheme-bound concept leaves',
  );
  expect(f.reads).toEqual([]);
  const lost = fixture({ lostCut: true });
  expect(await lost.match({ not: condition(false) })).toMatchObject({
    status: 'current',
    match: 'not_proven',
    complete: false,
  });
  expect(lost.validations).toEqual([0]);
});

test('mixed native conditions use one deduplicated Boolean plan and finalize after all concept membership', async () => {
  const f = fixture();
  let reads = 0;
  const type: FilterDocument = { type: { in: ['schema:Book'] } };
  const resolve: ConceptNativeConditionResolver = (request) => {
    expect(request).toMatchObject({ subject, partition: 0, spoilerThreshold: 0 });
    expect(Object.isFrozen(request.leaf)).toBe(true);
    expect(request.leaf.kind === 'catalogue' && Object.isFrozen(request.leaf.clause)).toBe(true);
    return {
      read: async () => {
        reads++;
        return {
          status: 'current',
          match: false,
          revalidate: async () => {
            expect(f.reads).toEqual([false, true]);
            return 'current';
          },
        };
      },
    };
  };
  expect(
    await matchNativeConceptFilter(
      f.reader,
      0,
      {
        subject,
        spoilerThreshold: 0,
        filter: { and: [{ not: type }, { not: condition(false) }, condition(true), { not: type }] },
      },
      () => f.cut,
      { windows: 2, rows: 128 },
      resolve,
    ),
  ).toMatchObject({ status: 'current', match: true, complete: true, windows: 2 });
  expect(reads).toBe(1);
  expect(f.validations).toEqual([0, 1]);
});

test('a rejected native condition changing during later concept membership restarts every cut', async () => {
  const f = fixture();
  expect(
    await matchNativeConceptFilter(
      f.reader,
      0,
      { subject, filter: { or: [{ type: { in: ['schema:Book'] } }, condition(true)] } },
      () => f.cut,
      { windows: 1, rows: 64 },
      () => ({
        read: async () => ({
          status: 'current',
          match: false,
          revalidate: async () => (f.reads.length ? 'changed' : 'current'),
        }),
      }),
    ),
  ).toMatchObject({ status: 'restart', match: 'not_proven', complete: false });
  expect(f.retired()).toBeGreaterThan(0);
});

test('missing, incomplete or unavailable native evidence cannot satisfy mixed exclusion', async () => {
  for (const evidence of ['missing', 'unknown', 'unavailable'] as const) {
    const f = fixture();
    const resolve: ConceptNativeConditionResolver = () =>
      evidence === 'missing'
        ? null
        : {
            read: async () =>
              evidence === 'unavailable'
                ? { status: 'unavailable' }
                : { status: 'current', match: 'not_proven', revalidate: async () => 'current' },
          };
    expect(
      await matchNativeConceptFilter(
        f.reader,
        0,
        { subject, filter: { and: [condition(true), { not: { type: { in: ['schema:Book'] } } }] } },
        () => f.cut,
        { windows: 1, rows: 64 },
        resolve,
      ),
    ).toMatchObject({
      status: evidence === 'missing' ? 'preparing' : evidence === 'unavailable' ? 'unavailable' : 'current',
      match: 'not_proven',
      complete: false,
    });
    if (evidence === 'missing') expect(f.reads).toEqual([]);
  }
});

test('interrupted mixed traversal revalidates rejected witnesses in either native owner', async () => {
  const type: FilterDocument = { type: { in: ['schema:Book'] } };
  for (const nativeFirst of [false, true]) {
    const f = fixture();
    const reader: ConceptStatementReader = async (...args) => {
      if (nativeFirst) return { status: 'unavailable' };
      const read = await f.reader(...args);
      return read.status === 'current' ? { ...read, revalidate: async () => 'changed' as const } : read;
    };
    expect(
      await matchNativeConceptFilter(
        reader,
        0,
        { subject, filter: { or: nativeFirst ? [type, condition(true)] : [condition(false), type] } },
        () => f.cut,
        { windows: 1, rows: 64 },
        () => ({
          read: async () =>
            nativeFirst
              ? { status: 'current', match: false, revalidate: async () => 'changed' }
              : { status: 'unavailable' },
        }),
      ),
    ).toMatchObject({ status: 'restart', match: 'not_proven', complete: false });
    expect(f.retired()).toBeGreaterThan(0);
  }
});
