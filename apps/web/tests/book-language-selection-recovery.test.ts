import { expect, test } from 'bun:test';
import { createBookLanguageVisit } from '../src/books/reader/language-state';
import { createIllustrativeHostedBook } from '../src/books/reader/illustrative-source';

test('a failed translation selection retains the page and lets the reader retry that choice', async () => {
  const address = await createIllustrativeHostedBook().chapter();
  const selection = { ...address.selection, bodyLanguage: 'ja' };
  const choices = [{ language: 'ja', title: '翻訳', selection }] as const;
  const preferred = { language: 'ja', preferredLanguages: ['ja'] } as const;
  const selected: unknown[] = [];
  let lists = 0;
  let attempts = 0;
  const visit = createBookLanguageVisit(
    {
      list: async () => {
        lists++;
        return { state: 'ready', value: { choices, nextCursor: 'more' } };
      },
      select: async () =>
        ++attempts === 1
          ? { state: 'unavailable' }
          : { state: 'ready', value: { address: { ...address, selection }, language: 'ja', title: '翻訳' } },
    },
    address,
    () => true,
    (destination, keyboard) => selected.push([destination, keyboard]),
  );
  await visit.load(null);
  await visit.choose(preferred, false);
  expect(visit.getSnapshot()).toEqual({
    state: 'ready',
    choices,
    cursor: null,
    nextCursor: 'more',
    selectionFailed: true,
  });
  await visit.choose(preferred, true);
  expect(selected).toEqual([[{ ...address, selection, languagePreference: preferred }, true]]);
  expect(lists).toBe(1);
});
