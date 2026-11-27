import { expect, test } from 'bun:test';
import { diagnoseText, formatText, literalText, parseText, readTextExpression } from '../src/index.ts';

test('ordinary text requires its words and preserves every operator as entered', () => {
  for (const input of [
    'Title -subtitle-',
    'title -omit',
    'a (b | c)',
    'name "edition"',
    String.raw`name \folder`,
    'α　-β',
  ]) {
    const words = input.split(/\p{White_Space}+/u);
    expect(literalText(input)).toEqual({ kind: 'and', children: words.map((value) => ({ kind: 'term', value })) });
    expect(diagnoseText(input, 'literal')).toBeUndefined();
  }
  expect(literalText('|')).toEqual({ kind: 'term', value: '|' });
  expect(diagnoseText('字'.repeat(171), 'literal')?.reason).toBe('byte_limit');
  expect(diagnoseText('a '.repeat(65), 'literal')?.reason).toBe('leaf_limit');
});

test('shorthand and escaped operators round-trip through structured admission and sharing', () => {
  for (const input of [
    'a -b',
    'a (b|c)',
    'a -(b|c)',
    String.raw`a \-b c\|d`,
    '"an exact phrase"',
    'a -(b -c)',
    'a -(-b)',
  ]) {
    const expression = parseText(input);
    const admitted = readTextExpression(expression);
    expect(admitted).toEqual(expression);
    expect(parseText(formatText(admitted!))).toEqual(expression);
  }
});

test('structured input has a closed shape and bounded depth, size, leaf count and phrase tokens', () => {
  const a = { kind: 'term', value: 'a' };
  for (const value of [
    null,
    {},
    { ...a, extra: true },
    { kind: 'term', value: 'a b' },
    { kind: 'and', children: [a] },
    { kind: 'not', child: null },
    { kind: 'phrase', value: '字'.repeat(33) },
    { kind: 'or', children: Array(65).fill(a) },
    { kind: 'term', value: '🍀'.repeat(129) },
  ]) {
    expect(readTextExpression(value)).toBeUndefined();
  }
  let v: unknown = a;
  for (let i = 0; i < 8; i++) v = { kind: 'not', child: v };
  expect(readTextExpression(v)).toBeUndefined();
});
