import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { locales } from '../src/paraglide/runtime.js';

const messagesDirectory = join(import.meta.dir, '..', 'messages');

test("every locale's messages have the same keys, sorted by key", () => {
  const files = readdirSync(messagesDirectory)
    .filter((file) => file.endsWith('.json'))
    .sort();
  expect(files).toEqual(locales.map((locale) => locale + '.json').sort());

  const catalogs = files.map((file) => ({
    locale: file.slice(0, -5),
    messages: JSON.parse(readFileSync(join(messagesDirectory, file), 'utf8')) as Record<string, string>,
  }));
  const expectedKeys = Object.keys(catalogs[0]!.messages).sort();

  for (const { locale, messages } of catalogs) {
    const keys = Object.keys(messages);
    const empty = keys.filter((key) => typeof messages[key] !== 'string' || !messages[key]!.trim());
    expect(empty, locale).toEqual([]);
    expect(keys, `${locale} keys are complete and sorted`).toEqual(expectedKeys);
  }
});
