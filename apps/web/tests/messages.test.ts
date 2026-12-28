import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readMessages, sortedKeys } from '../../../scripts/format.ts';
import settings from '../project.inlang/settings.json';
import { locales as runtimeLocales } from '../src/paraglide/runtime.js';

const messagesDirectory = join(import.meta.dir, '..', 'messages');

function interpolationNames(message: string): string[] {
  return (message.match(/\{\w+\}/g) ?? []).sort();
}

test("every locale's site messages have the same keys, sorted by key", () => {
  const files = readdirSync(messagesDirectory)
    .filter((file) => file.endsWith('.json'))
    .sort();
  expect(runtimeLocales).toEqual(settings.locales);
  expect(files).toEqual(settings.locales.map((locale) => `${locale}.json`).sort());
  const locales = files.map((file) => ({
    locale: file.slice(0, -5),
    messages: readMessages(readFileSync(join(messagesDirectory, file), 'utf8'), file),
  }));
  const english = locales.find((entry) => entry.locale === 'en');
  expect(english, 'English messages').toBeDefined();
  const expectedKeys = sortedKeys(Object.keys(english!.messages));
  const interpolations = new Map<string, string>();
  for (const [key, message] of Object.entries(english!.messages)) {
    interpolations.set(key, interpolationNames(message).join());
  }
  const invalidMessages: string[] = [];

  for (const { locale, messages } of locales) {
    const keys = Object.keys(messages);
    expect(keys, `${locale} keys are sorted`).toEqual(sortedKeys(keys));
    expect(keys, `${locale} keys match English`).toEqual(expectedKeys);
    for (const key of expectedKeys) {
      if (key === '$schema') continue;
      const message = messages[key];
      if (!message?.trim()) {
        invalidMessages.push(`${locale}/${key} has no message text`);
      } else if (locale !== 'en' && interpolationNames(message).join() !== interpolations.get(key)) {
        invalidMessages.push(`${locale}/${key} has different interpolation names`);
      }
    }
  }
  expect(invalidMessages).toEqual([]);
});
