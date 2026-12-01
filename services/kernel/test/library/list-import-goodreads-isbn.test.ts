import { expect, test } from 'bun:test';
import { goodreadsRowIsbn } from '../../src/composition/library-goodreads.ts';

test('matches equivalent ISBN-10 and ISBN-13 source fields to one Edition lookup key', () => {
  expect(goodreadsRowIsbn({ isbn: '0-8044-2957-x', isbn13: '978 0 8044 2957 3' })).toBe('9780804429573');
  expect(goodreadsRowIsbn({ isbn: '0-8044-2957-X', isbn13: '9780804429574' })).toBe('9780804429573');
  expect(goodreadsRowIsbn({ isbn: '080442958X', isbn13: '9780804429573' })).toBe('9780804429573');
});

test('neither invalid nor conflicting identifiers select an ISBN', () => {
  expect(goodreadsRowIsbn({ isbn: '080442958X', isbn13: '9780804429574' })).toBeNull();
  expect(goodreadsRowIsbn({ isbn: '080442957X', isbn13: '9780374602642' })).toBeNull();
});
