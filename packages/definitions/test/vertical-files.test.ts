import { expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { bundledSources } from '../src/bundled.ts';

const locales = ['de', 'en', 'es', 'fr', 'ja', 'ko', 'zh-Hans', 'zh-Hant'];

const yamlNames = (directory: URL) =>
  readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.yaml'))
    .map((entry) => entry.name)
    .sort();

test('every catalogue and presentation file is bundled with no code edit', () => {
  const sources = bundledSources();
  const catalogue = new URL('../catalogue/', import.meta.url);
  expect(Object.keys(sources.schemas).sort()).toEqual(yamlNames(catalogue));

  const presentation = new URL('../presentation/', import.meta.url);
  const keys: string[] = [];
  const groups = readdirSync(presentation, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const group of groups) {
    expect(group).toMatch(/^[a-z][a-z0-9-]{0,63}$/u);
    const groupLocales = yamlNames(new URL(`${group}/`, presentation)).map((name) => name.replace(/\.yaml$/u, ''));
    if (groupLocales.length === 0) {
      const zone = JSON.parse(readFileSync(new URL(`${group}/zone.json`, presentation), 'utf8'));
      expect(Object.keys(zone.labels).sort()).toEqual(locales);
      continue;
    }
    expect(groupLocales).toEqual(locales);
    for (const locale of groupLocales) keys.push(`${group}/${locale}`);
  }
  expect(Object.keys(sources.presentation).sort()).toEqual(keys.sort());
});
