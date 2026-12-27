import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  decodeDiscoveryCursor,
  decodeSearchCursor,
  encodeDiscoveryCursor,
  publishedBookCursor,
  encodeSearchCursor,
  encodeTypeCollectionRankCursor,
  typeCollectionRankContinuation,
  type DiscoveryCursorState,
  type SearchSortValue,
} from '../../src/search/cursor.ts';
import {
  decodeRatingCursor,
  encodeRatingCursor,
  type RatingCursorContext,
  type RatingPhase,
} from '../../src/search/rating-cursor.ts';
import { decodeListCursor, encodeListCursor, LIST_CURSOR_BOUNDS } from '../../src/tokens/list-cursor.ts';
import { admitSearchRequest } from '../../src/search/request.ts';

const ring = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(7)]]) };
const binding = { operation: 'subjects.search', principal: 'anonymous', request: { sort: 'rating', limit: 2 } };
const context = {
  questionId: '00000000-0000-8000-8000-000000000001',
  populationId: '00000000-0000-8000-8000-000000000000',
  priorEpoch: 1,
};
const id = '00000000-0000-8000-8000-00a000000001';
const otherQuestion = '00000000-0000-7000-8000-000000000002';
const position = { generation: 3, phase: 'scored' as const, after: [0, 'A', id] };
const invalid = { ok: false, reason: 'invalid' } as const;
const restart = { ok: false, reason: 'restart' } as const;
const token = () => encodeRatingCursor(ring, binding, context, position, 1000);
const wire = (values: readonly SearchSortValue[]) =>
  encodeSearchCursor(ring, binding, { generation: 3, after: values }, 1000);
const signed = (
  overrides: {
    questionId?: SearchSortValue;
    populationId?: SearchSortValue;
    epoch?: SearchSortValue;
    phase?: SearchSortValue;
    after?: SearchSortValue[];
  } = {},
) =>
  wire([
    'rating-v1',
    overrides.questionId ?? context.questionId,
    overrides.populationId ?? context.populationId,
    Object.hasOwn(overrides, 'epoch') ? overrides.epoch! : 1,
    overrides.phase ?? 'scored',
    ...(overrides.after ?? position.after),
  ]);

test('search cursor preserves canonical requests and numeric primitive values', async () => {
  const after = [0, -0, 1.25, null, '名前 🐈'] satisfies SearchSortValue[];
  const encoded = await encodeSearchCursor(ring, binding, { generation: 3, after }, 1000);
  expect(await decodeSearchCursor(ring, { ...binding, request: { limit: 2, sort: 'rating' } }, encoded, 1001)).toEqual({
    ok: true,
    generation: 3,
    after,
  });
  expect(await decodeRatingCursor(ring, binding, context, encoded, 1001)).toEqual(invalid);
});

test('Collection rank continuations preserve the exact type revisions and raw frontier', async () => {
  const rankedBinding = { ...binding, request: { sort: 'collections', filter: { type: { in: ['schema:Movie'] } } } };
  const continuation = {
    cut: {
      physicalTarget: 'test-subjects-g3',
      incarnation: 'index-uuid',
      types: [{ type: 'schema:Movie', revision: '9007199254740993' }],
    },
    after: [0, null, id] as const,
  };
  const release = 'release-digest';
  const sealed = await encodeTypeCollectionRankCursor(ring, rankedBinding, 3, continuation, release, 1000);
  const decoded = await decodeSearchCursor(ring, rankedBinding, sealed, 1001);
  expect(decoded.ok && typeCollectionRankContinuation(decoded.after)).toEqual({ ...continuation, release });
  expect(await decodeSearchCursor(ring, binding, sealed, 1001)).toEqual(invalid);
  expect(typeCollectionRankContinuation(['type-collection-rank-v1', '{"cut":{}}'])).toBeNull();
});

test('Book preview continuation stays with its visit day across the wrap and cannot enter Catalogue', async () => {
  const request = { filter: { type: { in: ['schema:Book'] } }, languages: ['en'], descriptions: true, limit: 20 };
  const preview = (bookPreviewDay: number) => ({
    ...binding,
    request: admitSearchRequest({ ...request, bookPreviewDay }).bindingRequest,
  });
  const continuation = {
    cut: {
      physicalTarget: 'test-subjects-g3',
      incarnation: 'index-uuid',
      types: [{ type: 'schema:Book', revision: '7' }],
    },
    after: [-10, id] as [number, string],
  };
  const release = 'release-digest';
  const token = await encodeTypeCollectionRankCursor(ring, preview(0), 3, continuation, release, 1000);
  const decoded = await decodeSearchCursor(ring, preview(0), token, 1001);
  expect(decoded.ok && typeCollectionRankContinuation(decoded.after)).toEqual({ ...continuation, release });
  expect(await decodeSearchCursor(ring, preview(1), token, 1001)).toEqual(invalid);
  const catalogue = { ...binding, request: admitSearchRequest(request).bindingRequest };
  expect(await decodeSearchCursor(ring, catalogue, token, 1001)).toEqual(invalid);
  expect(() => admitSearchRequest({ ...request, bookPreviewDay: 0, sort: 'name' })).toThrow();
  expect(() => admitSearchRequest({ ...request, bookPreviewDay: 0, text: 'a' })).toThrow();
  expect(() => admitSearchRequest({ ...request, bookPreviewDay: 0, limit: 21 })).toThrow();
});

test('search cursors interoperate with the shared search profile and reject default-profile tokens', async () => {
  const scope = {
    route: binding.operation,
    viewer: null,
    query: { request: createHash('sha256').update('{"limit":2,"sort":"rating"}').digest('hex') },
  };
  const after = [0, -0, 0.125, null, '名'.repeat(250), id];
  const encodedAfter = ['n0', 'n-0', 'n0.125', 'z', `s${after[4]}`, `s${id}`];
  const now = new Date(1000);
  const encoded = await encodeSearchCursor(ring, binding, { generation: 3, after }, 1000);
  expect(await decodeListCursor(ring, scope, encoded, now, { profile: 'search' })).toEqual({
    ok: true,
    epoch: 3,
    after: encodedAfter,
  });
  expect(await decodeListCursor(ring, scope, encoded, now)).toEqual(invalid);
  const shared = await encodeListCursor(ring, scope, { epoch: 3, after: encodedAfter }, now, { profile: 'search' });
  expect(shared).not.toBe(encoded);
  expect(await decodeSearchCursor(ring, binding, shared, 1001)).toEqual({ ok: true, generation: 3, after });
  const defaultToken = await encodeListCursor(ring, scope, { epoch: 3, after: ['sA'] }, now);
  expect(await decodeSearchCursor(ring, binding, defaultToken, 1001)).toEqual(invalid);
});

test('rating cursors use the closed search wire form and retain numeric scores and UTF-8 names', async () => {
  for (const score of [0, -0, 0.125, 9.999999999999998, 10]) {
    const cursor = { ...position, after: [score, 'é e\u0301 名 🐈\u0000', id] };
    const encoded = await encodeRatingCursor(ring, binding, context, cursor, 1000);
    expect(await decodeRatingCursor(ring, binding, context, encoded, 1001)).toEqual({ ok: true, ...cursor });
    expect(await decodeSearchCursor(ring, binding, encoded, 1001)).toEqual({
      ok: true,
      generation: 3,
      after: ['rating-v1', context.questionId, context.populationId, 1, 'scored', ...cursor.after],
    });
  }
});

test('unscored cursors roundtrip with null or positive prior epochs', async () => {
  for (const epoch of [null, 1, Number.MAX_SAFE_INTEGER]) {
    const current = { ...context, priorEpoch: epoch };
    const cursor = { generation: Number.MAX_SAFE_INTEGER, phase: 'unscored' as const, after: ['', id] };
    const encoded = await encodeRatingCursor(ring, binding, current, cursor, 1000);
    expect(await decodeRatingCursor(ring, binding, current, encoded, 1001)).toEqual({ ok: true, ...cursor });
    expect(
      await decodeRatingCursor(ring, binding, { ...current, priorEpoch: epoch === null ? 1 : null }, encoded, 1001),
    ).toEqual(restart);
  }
});

test('native missing names roundtrip exactly in both rating phases', async () => {
  for (const epoch of [null, 1]) {
    const current = { ...context, priorEpoch: epoch };
    const cursors = [
      { generation: 3, phase: 'unscored' as const, after: [null, id] },
      ...(epoch === null ? [] : [{ generation: 3, phase: 'scored' as const, after: [0, null, id] }]),
    ];
    for (const cursor of cursors) {
      const encoded = await encodeRatingCursor(ring, binding, current, cursor, 1000);
      expect(await decodeRatingCursor(ring, binding, current, encoded, 1001)).toEqual({ ok: true, ...cursor });
      expect(await decodeSearchCursor(ring, binding, encoded, 1001)).toEqual({
        ok: true,
        generation: 3,
        after: ['rating-v1', context.questionId, context.populationId, epoch, cursor.phase, ...cursor.after],
      });
    }
  }
});

test('valid signed metadata changes restart only after authenticating and validating the full tuple', async () => {
  expect(
    await decodeRatingCursor(ring, binding, { ...context, questionId: otherQuestion }, await token(), 1001),
  ).toEqual(restart);
  expect(await decodeRatingCursor(ring, binding, context, await signed({ questionId: otherQuestion }), 1001)).toEqual(
    restart,
  );
  expect(await decodeRatingCursor(ring, binding, context, await signed({ epoch: 2 }), 1001)).toEqual(restart);
  expect(
    await decodeRatingCursor(ring, binding, context, await signed({ epoch: 2, after: [null, 'A', id] }), 1001),
  ).toEqual(invalid);
  expect(await decodeRatingCursor(ring, binding, context, await signed({ epoch: null }), 1001)).toEqual(invalid);
  // Current null eligibility must not invalidate an authentic formerly-scored tuple before comparison.
  expect(await decodeRatingCursor(ring, binding, { ...context, priorEpoch: null }, await token(), 1001)).toEqual(
    restart,
  );
});

test('request, viewer, operation, key and every token mutation fail authentication', async () => {
  for (const changed of [
    { ...binding, request: { ...binding.request, limit: 3 } },
    { ...binding, request: { ...binding.request, sort: 'name' } },
    { ...binding, principal: 'account:other' },
    { ...binding, operation: 'subjects.suggest' },
    { ...binding, principal: '' },
  ])
    expect(await decodeRatingCursor(ring, changed, { ...context, priorEpoch: 2 }, await token(), 1001)).toEqual(
      invalid,
    );
  const wrongKey = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(8)]]) };
  expect(await decodeRatingCursor(wrongKey, binding, context, await token(), 1001)).toEqual(invalid);
  const encoded = await token();
  for (let index = 0; index < encoded.length; index++) {
    const changed = encoded.slice(0, index) + (encoded[index] === 'A' ? 'B' : 'A') + encoded.slice(index + 1);
    expect(await decodeRatingCursor(ring, binding, context, changed, 1001)).toEqual(invalid);
  }
  const account = { ...binding, principal: `account:${id}` };
  const privateToken = await encodeRatingCursor(ring, account, context, position, 1000);
  expect(await decodeRatingCursor(ring, binding, context, privateToken, 1001)).toEqual(invalid);
});

test('expiry, future timestamps, generation and key rotation retain the shared cursor semantics', async () => {
  const encoded = await token();
  expect(await decodeRatingCursor(ring, binding, context, encoded, 901000)).toEqual({ ok: true, ...position });
  expect(await decodeRatingCursor(ring, binding, { ...context, priorEpoch: 2 }, encoded, 901001)).toEqual({
    ok: false,
    reason: 'expired',
  });
  expect(await decodeRatingCursor(ring, binding, context, encoded, -59000)).toEqual({ ok: true, ...position });
  expect(await decodeRatingCursor(ring, binding, context, encoded, -59001)).toEqual(invalid);
  const rotated = { current: 2, keys: new Map([...ring.keys, [2, new Uint8Array(32).fill(9)]]) };
  expect(await decodeRatingCursor(rotated, binding, context, encoded, 1001)).toEqual({ ok: true, ...position });
  const newToken = await encodeRatingCursor(rotated, binding, context, position, 1000);
  expect(await decodeRatingCursor(rotated, binding, context, newToken, 1001)).toEqual({ ok: true, ...position });
  expect(await decodeRatingCursor(ring, binding, context, newToken, 1001)).toEqual(invalid);
  expect(
    await decodeRatingCursor(
      { current: 2, keys: new Map([[2, rotated.keys.get(2)!]]) },
      binding,
      context,
      encoded,
      1001,
    ),
  ).toEqual(invalid);
});

test('signed malformed metadata, phases and tuple arities are invalid even with stale eligibility', async () => {
  const malformed: SearchSortValue[][] = [
    [],
    ['rating-v1'],
    ['rating-v2', context.questionId, context.populationId, 1, 'scored', ...position.after],
    ['rating-v1', context.questionId, context.populationId, 1, 'unscored', 'A', id, 'extra'],
    ...['', 'SCORED', 'other'].map((phase) => [
      'rating-v1',
      context.questionId,
      context.populationId,
      1,
      phase,
      ...position.after,
    ]),
  ];
  for (const values of malformed) {
    expect(await decodeRatingCursor(ring, binding, { ...context, priorEpoch: 2 }, await wire(values), 1001)).toEqual(
      invalid,
    );
  }
  for (const epoch of [0, -0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '1'])
    expect(await decodeRatingCursor(ring, binding, context, await signed({ epoch }), 1001)).toEqual(invalid);
  for (const questionId of [
    '',
    'bad',
    context.questionId.toUpperCase().replace('000001', '00000A'),
    id + '\n',
    id.replace('-8000-', '-4000-'),
    id.replace('-8000-8000-', '-8000-0000-'),
  ])
    expect(await decodeRatingCursor(ring, binding, context, await signed({ questionId }), 1001)).toEqual(invalid);
  expect(await decodeRatingCursor(ring, binding, context, await signed({ populationId: id }), 1001)).toEqual(invalid);
});

test('invalid ordering values throw on encode and signed malformed ordering fails closed', async () => {
  const malformed: { phase: unknown; after: unknown[] }[] = [
    ...[-1, 10.1, null, '0', Number.MAX_SAFE_INTEGER + 1].map((score) => ({
      phase: 'scored',
      after: [score, 'A', id],
    })),
    { phase: 'scored', after: ['A', id] },
    { phase: 'unscored', after: [0, 'A', id] },
    { phase: 'scored', after: [0, 'A', 'bad'] },
    { phase: 'unscored', after: [1, id] },
    { phase: 'unscored', after: ['A'] },
    { phase: 'unscored', after: ['A', id.toUpperCase()] },
    { phase: 'unscored', after: ['\ud800', id] },
    { phase: 'unscored', after: ['A', id, null] },
    { phase: null, after: ['A', id] },
    { phase: 'other', after: ['A', id] },
  ];
  for (const bad of malformed) {
    await expect(
      encodeRatingCursor(ring, binding, context, { generation: 3, ...bad } as typeof position, 1000),
    ).rejects.toThrow();
    expect(
      await decodeRatingCursor(
        ring,
        binding,
        context,
        await wire([
          'rating-v1',
          context.questionId,
          context.populationId,
          1,
          bad.phase as SearchSortValue,
          ...(bad.after as SearchSortValue[]),
        ]),
        1001,
      ),
    ).toEqual(invalid);
  }
  for (const score of [NaN, Infinity, -Infinity])
    await expect(
      encodeRatingCursor(ring, binding, context, { ...position, after: [score, 'A', id] }, 1000),
    ).rejects.toThrow();
  await expect(encodeRatingCursor(ring, binding, { ...context, priorEpoch: null }, position, 1000)).rejects.toThrow();
});

test('name slots reject runtime objects, arrays and nonfinite or nonstring primitives', async () => {
  for (const phase of ['scored', 'unscored'] as const) {
    for (const name of [undefined, {}, [], ['A'], false, 0, NaN, Infinity, -Infinity]) {
      const after = phase === 'scored' ? [0, name, id] : [name, id];
      await expect(
        encodeRatingCursor(
          ring,
          binding,
          context,
          { generation: 3, phase, after } as unknown as Parameters<typeof encodeRatingCursor>[3],
          1000,
        ),
      ).rejects.toThrow();
    }
  }
});

test('invalid current contexts and hostile runtime inputs fail closed', async () => {
  for (const bad of [
    null,
    undefined,
    [],
    {},
    { ...context, questionId: 'bad' },
    { ...context, populationId: id },
    ...[undefined, '1', 0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1].map((priorEpoch) => ({
      ...context,
      priorEpoch,
    })),
  ]) {
    await expect(encodeRatingCursor(ring, binding, bad as RatingCursorContext, position, 1000)).rejects.toThrow();
    expect(await decodeRatingCursor(ring, binding, bad as RatingCursorContext, await token(), 1001)).toEqual(invalid);
  }
  for (const bad of [
    null,
    undefined,
    1,
    {},
    [],
    '',
    'x'.repeat(LIST_CURSOR_BOUNDS.search.maxTokenLength + 1),
    (await token()) + '.',
  ])
    expect(await decodeRatingCursor(ring, binding, context, bad as string, 1001)).toEqual(invalid);
  for (const generation of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
    await expect(encodeRatingCursor(ring, binding, context, { ...position, generation }, 1000)).rejects.toThrow();
  for (const now of [NaN, Infinity, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
    await expect(encodeRatingCursor(ring, binding, context, position, now)).rejects.toThrow();
    expect(await decodeRatingCursor(ring, binding, context, await token(), now)).toEqual(invalid);
  }
});

test('encoded cursors respect native name bounds and the shared token limit including UTF-8 and JSON escaping', async () => {
  for (const name of [
    'A'.repeat(512),
    '名'.repeat(250),
    '名'.repeat(500),
    '🐈'.repeat(256),
    '\u0000'.repeat(200),
    '\u0000'.repeat(500),
  ]) {
    const cursor = { ...position, phase: 'unscored' as RatingPhase, after: [name, id] };
    const encoded = await encodeRatingCursor(ring, binding, context, cursor, 1000);
    expect(encoded.length).toBeLessThanOrEqual(LIST_CURSOR_BOUNDS.search.maxTokenLength);
    expect(await decodeRatingCursor(ring, binding, context, encoded, 1001)).toEqual({ ok: true, ...cursor });
  }
  const escaped = { ...position, after: [0, '\u0000'.repeat(500), id] };
  const encoded = await encodeRatingCursor(ring, binding, context, escaped, 1000);
  expect(encoded.length).toBeGreaterThan(4096);
  expect(encoded.length).toBeLessThanOrEqual(LIST_CURSOR_BOUNDS.search.maxTokenLength);
  expect(await decodeRatingCursor(ring, binding, context, encoded, 1001)).toEqual({ ok: true, ...escaped });
  for (const name of ['A'.repeat(4097), 'A'.repeat(3000), '名'.repeat(1000), 'A'.repeat(513), '🐈'.repeat(257)])
    await expect(
      encodeRatingCursor(ring, binding, context, { ...position, after: [0, name, id] }, 1000),
    ).rejects.toThrow();
  for (const name of ['A'.repeat(513), '🐈'.repeat(257)]) {
    for (const phase of ['scored', 'unscored'] as const) {
      const after = phase === 'scored' ? [0, name, id] : [name, id];
      expect(
        await decodeRatingCursor(ring, binding, { ...context, priorEpoch: 2 }, await signed({ phase, after }), 1001),
      ).toEqual(invalid);
    }
  }
});

test('hit cursors retain inclusive lifetime and future-skew boundaries and bind language, query and viewer', async () => {
  const request = { sort: 'id', limit: 1, languages: ['en'] };
  const scope = { ...binding, request };
  const hit = { generation: 1, after: [id] };
  const issued = 1_000_000;
  const encoded = await encodeSearchCursor(ring, scope, hit, issued);
  for (const elapsed of [15 * 60_000 - 1, 15 * 60_000, -60_000 + 1, -60_000])
    expect(await decodeSearchCursor(ring, scope, encoded, issued + elapsed)).toEqual({ ok: true, ...hit });
  expect(await decodeSearchCursor(ring, scope, encoded, issued + 15 * 60_000 + 1)).toEqual({
    ok: false,
    reason: 'expired',
  });
  expect(await decodeSearchCursor(ring, scope, encoded, issued - 60_000 - 1)).toEqual(invalid);
  for (const changed of [
    { ...scope, principal: `account:${id}` },
    { ...scope, request: { ...request, text: 'other' } },
    { ...scope, request: { ...request, languages: ['ja'] } },
  ])
    expect(await decodeSearchCursor(ring, changed, encoded, issued)).toEqual(invalid);
  for (const bad of [
    '',
    'malformed',
    `${encoded[0] === 'A' ? 'B' : 'A'}${encoded.slice(1)}`,
    'x'.repeat(LIST_CURSOR_BOUNDS.search.maxTokenLength + 1),
  ])
    expect(await decodeSearchCursor(ring, scope, bad, issued)).toEqual(invalid);
});

test('a direct Search continuation authenticates its physical UUID with the complete frontier', async () => {
  const indexUuid = 'A_b-12';
  for (const after of [[], [''], [null, 'sort'], [2, 'book-id'], Array.from({ length: 8 }, (_, i) => i)]) {
    const value = { generation: 3, indexUuid, after };
    const sealed = await encodeSearchCursor(ring, binding, value, 1000);
    expect(await decodeSearchCursor(ring, binding, sealed, 1000)).toEqual({ ok: true, ...value });
    expect(await decodeSearchCursor(ring, { ...binding, operation: 'another' }, sealed, 1000)).toEqual(invalid);
  }
  const scoped = await encodeRatingCursor(ring, binding, context, { ...position, indexUuid }, 1000);
  expect(await decodeSearchCursor(ring, binding, scoped, 1000)).toMatchObject({ ok: true, indexUuid });
  expect(await decodeRatingCursor(ring, binding, context, scoped, 1000)).toEqual({ ok: true, ...position });
});

test('a complete Book rank cursor authenticates its window, raw offset and original public ranking time', async () => {
  const search = { ...binding, request: { text: 'title', limit: 1 } };
  const consumer = {
    catalogue: null,
    physicalTarget: 'test-discovery-g1',
    incarnation: 'index-uuid',
    consumerGeneration: 'consumer',
    projectionGeneration: 'projection',
    meaningDigest: 'release',
    readDefinition: 'definition',
  };
  const build = '5906166c-57d2-4983-97b3-41111f9c4200';
  const queried = {
    consumer,
    snapshot: { kind: 'prepared', observation: `0:${build}`, build, generation: 1n },
  } as const;
  const retained = { kind: 'complete-book-window', execution: build, consumed: 2 } as const;
  const state = {
    release: 'release',
    registry: 'registry',
    queried,
    retained,
    after: [],
  } satisfies DiscoveryCursorState;
  const sealed = await encodeDiscoveryCursor(ring, search, state, 1000);
  expect(await decodeDiscoveryCursor(ring, search, sealed, 1001)).toEqual({ ok: true, state });
  const bookPublication = { as_of: '2026-11-02T12:00:00.000Z', freshness: { state: 'catching-up' } } as const;
  expect(() =>
    encodeDiscoveryCursor(ring, search, { ...state, retained: { ...retained, publication: bookPublication } }, 1000),
  ).toThrow('Invalid public Book observation');
  const published = {
    ...state,
    queried: { consumer, snapshot: { kind: 'pit', observation: `0:${build}`, pit: 'opaque' } },
    retained: { ...retained, publication: bookPublication },
  } satisfies DiscoveryCursorState;
  const issued = Date.parse(bookPublication.as_of);
  const initial = { ...published, retained };
  const original = await encodeDiscoveryCursor(ring, search, initial, issued);
  expect(publishedBookCursor(initial, original, bookPublication)).toEqual(published);
  expect(publishedBookCursor(initial, 'A'.repeat(4096), bookPublication)).toBeUndefined();
  const tooLong = { ...initial.queried, snapshot: { ...initial.queried.snapshot, pit: 'p'.repeat(2560) } };
  expect(publishedBookCursor({ ...initial, queried: tooLong }, original, bookPublication)).toBeUndefined();
  const token = await encodeDiscoveryCursor(ring, search, published, issued);
  expect(await decodeDiscoveryCursor(ring, search, token, issued + 5_001)).toEqual({ ok: true, state: published });
  expect(await decodeDiscoveryCursor(ring, search, token, issued + 900_001)).toEqual({ ok: false, reason: 'expired' });
  expect(await decodeDiscoveryCursor(ring, { ...search, principal: 'account:' + id }, token, issued)).toEqual(invalid);
  const wireBinding = { ...search, operation: 'subjects.search.discovery-v1' };
  for (const publication of [
    { ...bookPublication, freshness: { state: 'other' } },
    { ...bookPublication, as_of: '2026-11-31T12:00:00.000Z' },
    { ...bookPublication, freshness: { ...bookPublication.freshness, extra: true } },
    { ...bookPublication, deadline: issued + 1 },
    null,
  ]) {
    const wrong = await encodeSearchCursor(
      ring,
      wireBinding,
      {
        generation: 1,
        after: [
          state.release,
          state.registry,
          'mixed-public-v1',
          JSON.stringify({ queried: published.queried, retained: { ...retained, publication } }),
        ],
      },
      issued,
    );
    expect(await decodeDiscoveryCursor(ring, search, wrong, issued + 1)).toEqual(invalid);
  }
  expect(
    await decodeDiscoveryCursor(
      ring,
      { ...search, principal: 'account:da860119-c895-45e7-a60f-fd1d92798487' },
      sealed,
      1001,
    ),
  ).toEqual(invalid);
  expect(await decodeDiscoveryCursor(ring, { ...search, request: { text: 'other', limit: 1 } }, sealed, 1001)).toEqual(
    invalid,
  );

  for (const invalidLocator of [{ execution: 'other-build' }, { consumed: 0 }, { consumed: 32 }]) {
    const wrong = await encodeSearchCursor(
      ring,
      { ...search, operation: 'subjects.search.discovery-v1' },
      {
        generation: 1,
        after: [
          state.release,
          state.registry,
          'mixed-public-v1',
          JSON.stringify({
            queried: { consumer, snapshot: { ...queried.snapshot, generation: '1' } },
            retained: { ...retained, ...invalidLocator },
          }),
        ],
      },
      1000,
    );
    expect(await decodeDiscoveryCursor(ring, search, wrong, 1001)).toEqual(invalid);
  }
});
