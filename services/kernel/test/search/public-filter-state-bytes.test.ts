import { expect, test } from 'bun:test';
import {
  copyCustodyInput,
  decode,
  encode,
  encodePageWork,
  encodeRetainedWindow,
  tree,
  treeByteLength,
} from '../../src/search/public-filter-codec.ts';

test('metered bytes equal the persisted tagged UTF-8 encoding', () => {
  const strings = ['', 'en', '日本語', '🌱', '\ud800', '\udfff', 'a"b\\c', '\n\t\u0000\u001f'];
  const values = [
    null,
    undefined,
    true,
    false,
    -0,
    -1.25e-22,
    234567890123456789n,
    ...strings,
    Object.fromEntries(strings.map((key, index) => [key, [index, strings[index]]])),
    [undefined, , { earlier: [], later: 0n }],
    new Date('2026-01-01'),
    new Uint8Array([0, 1, 255]),
  ];
  for (const tag of ['scalar', 'value'] as const) {
    for (const value of values)
      expect(treeByteLength(value, tag)).toBe(Buffer.byteLength(JSON.stringify(tree(value, tag))));
    for (const value of values)
      expect(treeByteLength(value, tag, true)).toBe(Buffer.byteLength(JSON.stringify(tree(value, tag))));
  }
  for (const value of [NaN, Infinity, Symbol('key'), () => undefined]) {
    expect(() => treeByteLength(value)).toThrow(TypeError);
    expect(() => treeByteLength(value, 'value', true)).toThrow(TypeError);
    expect(treeByteLength(value, 'value')).toBe(Buffer.byteLength(JSON.stringify(['value', value])));
  }
});

test('retained windows preserve native values, owner keys and order across both storage encodings', () => {
  const key = Object.fromEntries([
    ['__proto__', 'owner'],
    ['constructor', '書'],
  ]);
  const hit = { id: 'a', key, sort: [null, 1, 'é'], evidence: ['undefined', ['bigint', '42']] };
  const raw = [hit, { ...hit, id: 'b' }];
  const window = { raw, before: undefined, position: 2n ** 61n, nested: [undefined, 0n, key] };
  const legacy = JSON.stringify(tree(window, 'value'));
  const stored = encodeRetainedWindow(window);
  expect(decode(stored)).toStrictEqual(decode(legacy));
  expect(decode(stored)).toStrictEqual(window);
  expect(encodeRetainedWindow({ ...window, raw: raw.map(({ sort, ...rest }) => ({ sort, ...rest })) })).toBe(stored);
  expect(JSON.parse(encodeRetainedWindow(raw))).toStrictEqual(['value', raw]);
  expect(Buffer.byteLength(stored)).toBeLessThan(Buffer.byteLength(legacy));
  expect(() => encodeRetainedWindow([undefined, , null])).toThrow(TypeError);
});

test('completed executions keep the original start and the order of every examined owner row', () => {
  const execution = {
    id: 'execution',
    start: { observation: 'population:opening' },
    ownRows: [
      { original: 'first', terminal: 'second' },
      { original: 'first', terminal: 'second' },
      { original: 'space', terminal: 'space', metadataKind: 'space' },
    ],
  };
  const legacy = JSON.stringify(tree(execution));
  const compact = encodeRetainedWindow(execution);
  expect(decode(compact)).toStrictEqual(decode(legacy));
  expect(decode(compact)).toStrictEqual(execution);
  expect(Buffer.byteLength(compact)).toBeLessThan(Buffer.byteLength(legacy));
});

test('coverage counters preserve the same values with a smaller native work operand', () => {
  const work = {
    inputKeys: 31,
    candidates: 10,
    accessPoints: 3,
    dependencyPoints: 13,
    engineSearches: 1,
    engineIteratorSteps: 119,
    outputSlots: 10,
    resultWrites: 2,
    frontierWrites: 4,
    statements: 8,
    rows: 20,
    bytes: 21544,
    engineRequests: 3,
  };
  const legacy = JSON.stringify(tree(work, 'value'));
  const compact = encodePageWork(work);
  expect(JSON.parse(compact)).toEqual(['value', work]);
  expect(decode(compact)).toEqual(decode(legacy));
  expect(Buffer.byteLength(legacy) - Buffer.byteLength(compact)).toBe(157);
});

test('custody owns the same canonical data without a persisted round trip', () => {
  let reads = 0;
  const row = { id: '東京', after: [undefined, null, -0, 9n] };
  const input = {
    z: row,
    get a() {
      reads++;
      return row;
    },
    ownKey: Object.fromEntries([
      ['__proto__', 'owner'],
      ['constructor', '\ud800'],
    ]),
  };
  const expected = decode(encode(input));
  const copy = copyCustodyInput(input);
  expect(reads).toBe(2);
  row.id = 'changed';
  row.after[0] = 18n;
  expect<unknown>(copy).toStrictEqual(expected);
  expect(Object.keys(copy)).toEqual(['a', 'ownKey', 'z']);
  expect(Object.is(copy.a.after[2], 0)).toBe(true);
  expect(copy.a).not.toBe(copy.z);
  expect(copy.ownKey.__proto__).toBe('owner');

  for (const invalid of [[0, , null], { weight: Infinity }, { action: () => {} }, { value: Symbol('owner') }]) {
    expect(() => decode(encode(invalid))).toThrow(TypeError);
    expect(() => copyCustodyInput(invalid)).toThrow(TypeError);
  }
});
