import { expect, test } from 'bun:test';
import { decode, encode, encodeRetainedWindow, tree, treeByteLength } from '../../src/search/public-filter-codec.ts';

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
  }
  for (const value of values)
    expect(treeByteLength(value, 'strict-value')).toBe(Buffer.byteLength(JSON.stringify(tree(value, 'value'))));
  for (const value of [NaN, Infinity, Symbol('key'), () => undefined]) {
    expect(() => treeByteLength(value)).toThrow(TypeError);
    expect(() => treeByteLength(value, 'strict-value')).toThrow(TypeError);
    expect(treeByteLength(value, 'value')).toBe(Buffer.byteLength(JSON.stringify(['value', value])));
  }
});

test('native object decoding preserves prototype-named data properties and the last repeated value', () => {
  const actual = decode<Record<string, unknown>>(
    JSON.stringify([
      'object',
      [
        ['__proto__', ['scalar', 'first']],
        ['constructor', ['scalar', 'value']],
        ['__proto__', ['scalar', 'last']],
      ],
    ]),
  );
  expect(Object.getPrototypeOf(actual)).toBe(Object.prototype);
  expect(Object.getOwnPropertyDescriptor(actual, '__proto__')).toEqual({
    value: 'last',
    enumerable: true,
    writable: true,
    configurable: true,
  });
  expect(decode(encode(actual))).toEqual(actual);
});

test('retained windows preserve native values, owner keys and order across both storage encodings', () => {
  const key = Object.fromEntries([['__proto__', 'owner'], ['constructor', '書']]);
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
