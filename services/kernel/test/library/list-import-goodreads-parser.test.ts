import { expect, test } from 'bun:test';
import {
  GOODREADS_CSV_MAX_BYTES,
  GOODREADS_CSV_MAX_ROWS,
  GoodreadsCsvError,
  parseGoodreadsCsv,
} from '../../src/library/list-import-goodreads-parser.ts';

test('reads Goodreads and StoryGraph-template identifiers and keeps only the five reviewed source fields', () => {
  const csv = [
    '\uFEFFBook Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies',
    '42,"The River, and the ""Moon""","Mira Álvarez","Álvarez, Mira",,"=""0140328726""",9780140328721,4,4.1,Press,Paperback,112,2024,2024,2025/03/10,2025/02/20,,,read,"PRIVATE\r\nSECOND LINE",,SECRET,1,0',
    '',
    '43,A Quiet Light,Mira Álvarez,,,"=""""",,0,,,,,,,,,,,To-read,,,,0,0',
  ].join('\r\n');

  expect(parseGoodreadsCsv(csv)).toEqual([
    {
      ordinal: 0,
      title: 'The River, and the "Moon"',
      author: 'Mira Álvarez',
      isbn: '0140328726',
      isbn13: '9780140328721',
      exclusiveShelf: 'read',
    },
    {
      ordinal: 1,
      title: 'A Quiet Light',
      author: 'Mira Álvarez',
      isbn: null,
      isbn13: null,
      exclusiveShelf: 'To-read',
    },
  ]);
});

test('accepts the heading order from a user-edited export and preserves duplicate source rows', () => {
  const csv = ' ISBN13 ,TITLE,Exclusive Shelf,Author\n1.2E+12,重复,"custom, shelf",\n1.2E+12,重复,"custom, shelf",';
  expect(parseGoodreadsCsv(csv)).toEqual([
    { ordinal: 0, title: '重复', author: null, isbn: null, isbn13: '1.2E+12', exclusiveShelf: 'custom, shelf' },
    { ordinal: 1, title: '重复', author: null, isbn: null, isbn13: '1.2E+12', exclusiveShelf: 'custom, shelf' },
  ]);
});

test.each([
  ['Author,ISBN\nName,123', 'invalid_header', null],
  ['Title,title\nA,B', 'invalid_header', null],
  ['Title,\nA,B', 'invalid_header', null],
  ['Title,Author\nA,Name\nB', 'invalid_row', 1],
  ['Title,Author\n,Name', 'invalid_row', 0],
  ['Title\n""', 'invalid_row', 0],
  ['Title\n"secret', 'malformed_csv', 0],
  ['Title\na"secret', 'malformed_csv', 0],
  ['Title\n"secret"x', 'malformed_csv', 0],
  ['Title\n\0', 'invalid_text', null],
  [`Title\n${'x'.repeat(1_025)}`, 'invalid_row', 0],
  [`Title,${'Column,'.repeat(63)}Another`, 'malformed_csv', null],
  [`Title\n${'r\n'.repeat(GOODREADS_CSV_MAX_ROWS + 1)}`, 'too_many_rows', GOODREADS_CSV_MAX_ROWS],
  [`Title\n${'é'.repeat(GOODREADS_CSV_MAX_BYTES / 2)}`, 'too_large', null],
] as const)('rejects malformed or oversized input %# without exposing its contents', (csv, code, ordinal) => {
  let error: unknown;
  try {
    parseGoodreadsCsv(csv);
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(GoodreadsCsvError);
  expect(error).toMatchObject({ code, ordinal });
  expect((error as GoodreadsCsvError).message).not.toContain('secret');
});
