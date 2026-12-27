import { expect, test } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { editionChoices, entryInput } from '../src/features/catalogue/entry-lookup';

const origin = 'https://catalogue.test';
const id = '0193ee00-0000-7000-8000-000000000001';
const second = '0193ee00-0000-7000-8000-000000000002';
const entry = `/en/subjects/${id}/harbour-sessions`;

test('Cite and Compare accept only a single public identity before suggesting a title', () => {
  for (const input of [
    id.toUpperCase(),
    entry,
    origin + entry,
    `https://rezics.com/id/${id}?context=${PAGE_GLOBAL_CONTEXT}`,
  ])
    expect(entryInput(input, origin)).toEqual({ kind: 'exact', id });

  for (const input of [
    `${entry}?realm=${second}`,
    `${entry}?board=${second}`,
    `${entry}?context=${second}`,
    `${entry}?context=${PAGE_GLOBAL_CONTEXT}&context=${PAGE_GLOBAL_CONTEXT}`,
    `${entry}/sources`,
    `${entry}#statement`,
    `${entry}/%2e%2e/%2e%2e/${second}/other`,
    `https://foreign.test${entry}`,
    `https://foreign.test@${new URL(origin).host}${entry}`,
    `en/subjects/${id}`,
    id.slice(0, -1) + 'X',
    id.replaceAll('-', ''),
    '0-8044-2958-X',
    'ISBN 9780804429574',
    'https://openlibrary.org/isbn/9780804429573?realm=private',
  ])
    expect(entryInput(input, origin)).toEqual({ kind: 'invalid' });

  expect(entryInput(' 1984 ', origin)).toEqual({ kind: 'name', text: '1984' });
  expect(entryInput('海'.repeat(65), origin)).toEqual({ kind: 'limit' });
  expect(entryInput('https://openlibrary.org/isbn/0-8044-2957-X', origin)).toEqual({
    kind: 'isbn',
    isbn: '9780804429573',
  });
});

test('the same title and ISBN keep each disclosed edition distinct even when coverage is partial', async () => {
  const signal = new AbortController().signal;
  const editions = [
    { id, label: 'One', format: 'Paperback', language: 'fr' },
    { id: second, label: 'One', format: 'Hardcover', language: 'en' },
  ];
  const isbn = '9780804429573';
  const lookup = (count: number) =>
    editionChoices(
      isbn,
      'en',
      async () => ({ state: 'ready', editions: editions.slice(0, count), complete: false }),
      signal,
    );
  expect(await lookup(1)).toEqual({ kind: 'isbn-unavailable' });
  expect(await lookup(2)).toMatchObject({
    kind: 'ready',
    incomplete: true,
    items: [
      { id, title: 'One', isbn, detail: 'Paperback · fr · ISBN 9780804429573' },
      { id: second, title: 'One', isbn, detail: 'Hardcover · en · ISBN 9780804429573' },
    ],
  });
});
