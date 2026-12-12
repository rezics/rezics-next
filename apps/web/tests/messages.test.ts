import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import settings from '../project.inlang/settings.json';
import { locales as runtimeLocales } from '../src/paraglide/runtime.js';

const messagesDirectory = join(import.meta.dir, '..', 'messages');

// Code-point order, with `$schema` first when present.
function sortedKeys(keys: readonly string[]): string[] {
  const rest = keys.filter((key) => key !== '$schema').sort();
  return keys.includes('$schema') ? ['$schema', ...rest] : rest;
}

function interpolationNames(message: string): string[] {
  return (message.match(/\{\w+\}/g) ?? []).sort();
}

// JSON.parse keeps only the final value for a repeated key. Consume whole strings so quoted text
// inside a translation cannot be confused with a key in these flat message files.
function readMessages(source: string, locale: string): Record<string, unknown> {
  const messages = JSON.parse(source) as Record<string, unknown>;
  const seen = new Set<string>();
  for (const [, token, colon] of source.matchAll(/("(?:\\.|[^"\\])*")\s*(:)?/g)) {
    if (!colon) continue;
    const name = JSON.parse(token!) as string;
    if (seen.has(name)) throw new Error(locale + ' contains a duplicate message key ' + name);
    seen.add(name);
  }
  return messages;
}

test('duplicate detection compares decoded keys and skips quoted text in translations', () => {
  const quoted = JSON.stringify({ title: 'The label "title": Chapter one' });
  expect(readMessages(quoted, 'en')).toEqual({ title: 'The label "title": Chapter one' });
  expect(() => readMessages('{"title":"One","titl\\u0065":"Two"}', 'en')).toThrow('duplicate message key title');
});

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
    if (typeof message === 'string') interpolations.set(key, interpolationNames(message).join());
  }
  const invalidMessages: string[] = [];

  for (const { locale, messages } of locales) {
    const keys = Object.keys(messages);
    expect(keys, `${locale} keys are sorted`).toEqual(sortedKeys(keys));
    expect(keys, `${locale} keys match English`).toEqual(expectedKeys);
    for (const key of expectedKeys) {
      if (key === '$schema') continue;
      const message = messages[key];
      if (typeof message !== 'string' || !message.trim()) {
        invalidMessages.push(`${locale}/${key} has no message text`);
      } else if (locale !== 'en' && interpolationNames(message).join() !== interpolations.get(key)) {
        invalidMessages.push(`${locale}/${key} has different interpolation names`);
      }
    }
  }
  expect(invalidMessages).toEqual([]);
});
