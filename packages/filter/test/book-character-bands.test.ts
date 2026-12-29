import { expect, test } from 'bun:test';
import { bookCharacterFilter, readBookCharacterBands, readBookCharacterSearch } from '../src/index.ts';

const books = { type: { in: ['schema:Book'] } };
const shorter = {
  statement: {
    property: 'rezics:characterCount',
    range: { type: 'quantity', unit: '1', gte: '100000', lte: '199999' },
  },
};

test('two selected lengths survive the native condition without filling the gap', () => {
  const choice = bookCharacterFilter(['500k-1m', '100k-200k']);
  expect(choice).toEqual({
    or: [
      shorter,
      {
        statement: {
          property: 'rezics:characterCount',
          range: { type: 'quantity', unit: '1', gte: '500000', lte: '999999' },
        },
      },
    ],
  });
  expect(readBookCharacterSearch({ and: [books, choice] })).toEqual(['100k-200k', '500k-1m']);
  expect(readBookCharacterBands(bookCharacterFilter(['200k-500k']))).toEqual(['200k-500k']);
});

test('manual, incomplete and more restrictive conditions never become a quick choice', () => {
  const range = { ...shorter.statement.range, lte: '200000' };
  const privateChoice = { owner: { presence: true } };
  for (const group of [
    { statement: { ...shorter.statement, range } },
    { statement: { ...shorter.statement, qualifiers: [{ property: 'schema:author', in: ['a'] }] } },
    { or: [shorter, shorter] },
    { or: [shorter, privateChoice] },
    { not: shorter },
    { ...shorter, unknown: true },
  ]) {
    expect(readBookCharacterSearch({ and: [books, group] })).toBeUndefined();
  }
  expect(readBookCharacterSearch({ and: [books, shorter, privateChoice] })).toBeUndefined();
  expect(readBookCharacterSearch({ and: [{ type: { in: ['bf:Instance'] } }, shorter] })).toBeUndefined();
});
