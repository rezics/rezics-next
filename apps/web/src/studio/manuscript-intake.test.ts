import { expect, test } from 'bun:test';
import { documentText } from '@rezics/document';
import { manuscriptBoundaries, prepareManuscriptPassage, readManuscriptSource } from './manuscript-intake';

test('a repeated underlined title can move without taking a private note or rewriting literal prose', async () => {
  const file = new File(
    ['\uFEFF# East\r\n## Pier\r\nOne.\r\n\r\nPier\r\n----\r\n  **Two**\r\n\r\n🎟️\r\n[edit]: now'],
    'book.md',
  );
  const source = await readManuscriptSource(file);
  if (typeof source === 'string') throw new Error(source);
  const twins = manuscriptBoundaries(source, null).filter((row) => row.title === 'Pier');
  expect(twins.map(({ first, last, parentIndex }) => [first, last, parentIndex])).toEqual([
    [2, 4, 0],
    [5, 10, 0],
  ]);
  const selection = { first: twins[1]!.first, last: 9, moveTitle: true, markdown: false };
  const draft = prepareManuscriptPassage(source, selection);
  if (typeof draft === 'string') throw new Error(draft);
  expect(draft.title).toBe('Pier');
  expect(documentText(draft.body)).toBe('  **Two**\n\n🎟️');
  expect(prepareManuscriptPassage(source, { ...selection, last: 10, markdown: true })).toBe('format');
});

test('a short but valid UTF-8 read cannot masquerade as the whole manuscript', async () => {
  const file = new File(['Chapter one\nChapter two'], 'work.txt');
  Object.defineProperty(file, 'arrayBuffer', { value: () => file.slice(0, 11).arrayBuffer() });
  expect(await readManuscriptSource(file)).toBe('read');
});
