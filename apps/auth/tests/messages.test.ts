import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readMessages, sortedKeys } from '../../../scripts/format.ts';
import { locales } from '../src/paraglide/runtime.js';

const messagesDirectory = join(import.meta.dir, '..', 'messages');

test("every locale's messages have the same keys, sorted by key", () => {
  const files = readdirSync(messagesDirectory)
    .filter((file) => file.endsWith('.json'))
    .sort();
  expect(files).toEqual(locales.map((locale) => locale + '.json').sort());

  const catalogs = files.map((file) => ({
    locale: file.slice(0, -5),
    messages: readMessages(readFileSync(join(messagesDirectory, file), 'utf8'), file),
  }));
  const expectedKeys = sortedKeys(Object.keys(catalogs[0]!.messages));

  for (const { locale, messages } of catalogs) {
    const keys = Object.keys(messages);
    const empty = keys.filter((key) => !messages[key]!.trim());
    expect(empty, locale).toEqual([]);
    expect(keys, `${locale} keys are complete and sorted`).toEqual(expectedKeys);
  }
});
