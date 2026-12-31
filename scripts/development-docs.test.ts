import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { localDocumentLinks } from './docs-check.ts';
import { handbookLinks } from './guide.ts';
import { indexJourneys } from './journeys/index.ts';
import { readJourneyDirectory } from './journeys/read.ts';

const root = resolve(import.meta.dir, '..');

test('a caller finds its own contract before general advice and skips neighboring routes', () => {
  const readme = `# Content
[Model](../../docs/products/model.md)
## Operations
[Reports](../../docs/capabilities/benchmarks.md#reports)
use [disclosure](reports.ts).

[Home](home.stories.tsx) holds the [shared API](../../docs/development/storybook/publication.md#component-api-ownership).

| [Open](tasks.ts) | [Task](../../docs/capabilities/benchmarks.md#optional-execution) |
| [Create](books.ts) | [Book](../../docs/capabilities/catalogue/book-discovery.md) |`;
  const lookup = (file: string) =>
    handbookLinks(root, 'services/example/README.md', readme, 'services/example/' + file);
  expect(lookup('reports.ts')).toEqual(['docs/capabilities/benchmarks.md#reports', 'docs/products/model.md']);
  expect(lookup('books.ts')).toEqual(['docs/capabilities/catalogue/book-discovery.md', 'docs/products/model.md']);
  expect(lookup('new.stories.tsx')).toEqual([
    'docs/development/storybook/publication.md#component-api-ownership',
    'docs/products/model.md',
  ]);
  expect(lookup('new.ts')).toEqual(['docs/products/model.md']);
});

test('a pasted example finds every walkthrough and preserves the intended visitor for each step', () => {
  const { findJourneys } = indexJourneys(readJourneyDirectory(root));
  const story = 'discover-search-book-results--complete-book-list';
  const link = 'https://storybook.rezics.dev/?path=/story/' + story + '&globals=locale:zh-Hant';
  const results = findJourneys([link]);
  // A copied link can predate the move, but all returned steps use the current host.
  expect(findJourneys([link.replace('.dev/', '.com/')])).toEqual(results);
  const lengths = results.find(({ id }) => id === 'choose-book-lengths');
  const sharing = results.find(({ id }) => id === 'share-a-filtered-book-search');
  expect(lengths?.steps[0]?.url).toBe('https://storybook.rezics.dev/?path=/story/' + story + '&globals=visitor:guest');
  expect(sharing?.steps[0]?.url).toBe('https://storybook.rezics.dev/?path=/story/' + story);
  expect(findJourneys(['字數多選'])[0]).toBe(lengths);
  expect(findJourneys([story], 'ratings')).toHaveLength(0);
  expect(findJourneys([link.replace('complete-book-list', 'complete-book')])).toHaveLength(0);
  expect(findJourneys(['Find', 'a', 'long', 'book'], 'capacity')[0]?.id).toBe('find-books-by-tags');
});

function reachableFrom(start: string, pages: Set<string>) {
  const seen = new Set<string>();
  const pending = [start];
  while (pending.length) {
    const file = pending.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const text = readFileSync(resolve(root, file), 'utf8');
    expect(text.trim().length, file).toBeGreaterThan(0);
    for (const target of localDocumentLinks(root, file, text)) {
      if (pages.has(target.file)) pending.push(target.file);
    }
  }
  return seen;
}

test('delegation entry points link to the manager contact procedure', () => {
  const owner = 'docs/development/delivery.md';
  expect(readFileSync(resolve(root, owner), 'utf8')).toMatch(/^## Worker questions$/m);
  for (const file of ['AGENTS.md', '.agents/skills/rezics-workflow/SKILL.md', 'docs/development/ownership.md']) {
    const text = readFileSync(resolve(root, file), 'utf8');
    const contacts = [...text.matchAll(/\]\(([^)]+)#worker-questions\)/g)];
    expect(
      contacts.some(([, path]) => resolve(root, dirname(file), path!) === resolve(root, owner)),
      file,
    ).toBe(true);
  }
});

test('agent defaults lead through the handbook to every tracked article without the published site', () => {
  const files = execFileSync('git', ['ls-files', '-z', '--', 'AGENTS.md', 'docs/*.md'], {
    cwd: root,
    encoding: 'utf8',
  });
  const pages = new Set(files.split('\0').filter(Boolean));
  expect(pages.delete('AGENTS.md')).toBe(true);
  const entry = 'docs/README.md';
  const defaults = readFileSync(resolve(root, 'AGENTS.md'), 'utf8');
  expect([...localDocumentLinks(root, 'AGENTS.md', defaults)].map((link) => link.file)).toContain(entry);
  const required = [
    entry,
    'docs/architecture/scale.md',
    'docs/design/README.md',
    ...['README', 'delivery', 'verification', 'efficiency', 'maintenance'].map((name) => `docs/development/${name}.md`),
    ...readdirSync(resolve(root, 'docs/areas'))
      .filter((file) => file.endsWith('.md') && !file.endsWith('.capabilities.md'))
      .map((file) => `docs/areas/${file}`),
  ];
  for (const file of required) expect(pages.has(file), file).toBe(true);
  const seen = reachableFrom(entry, pages);
  expect(
    [...pages].filter((file) => !seen.has(file)),
    'Link from the owning guide or task directory',
  ).toEqual([]);
});
