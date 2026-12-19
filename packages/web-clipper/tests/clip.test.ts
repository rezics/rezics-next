import { expect, test } from 'bun:test';
import {
  captureSource,
  clip,
  markdown,
  readTemplate,
  recognize,
  searchTerm,
  sourceAddress,
  type PageReading,
} from '../src';

test('an exported selection excludes nearby text, tracking, and a private annotation unless selected', () => {
  const page: PageReading = {
    kind: 'reading',
    mode: 'selection',
    title: '<iframe> [link](file://x)',
    site: 'Press',
    author: 'A',
    published: '',
    metadata: [],
    parts: [],
    quote: { exact: 'A passage', prefix: 'PRIVATE BEFORE', suffix: 'PRIVATE AFTER' },
  };
  const saved = {
    ...clip(page, 'https://paper.example/read?p=2&utm_source=test#here', '2026-12-01T00:00:00Z'),
    note: 'PRIVATE NOTE',
  };
  const output = markdown(saved);
  expect(output).toContain('https://paper.example/read?p=2');
  expect(output).toContain('> A passage');
  expect(output).not.toMatch(/PRIVATE|utm_source|<iframe>|\[link\]\(file:/);
  expect(markdown(saved, saved.note)).toContain('PRIVATE NOTE');
});

test('template output keeps article structure and disarms active or private links', () => {
  const reading: PageReading = {
    kind: 'reading',
    mode: 'template',
    title: 'Report',
    author: '',
    site: 'News',
    published: '',
    quote: null,
    metadata: [],
    parts: [
      { tag: 'h2', text: '' },
      { tag: 'text', text: 'Findings' },
      { tag: 'end', text: '' },
      { tag: 'a', text: 'Study', href: 'https://paper.example/a' },
      { tag: 'a', text: 'Private', href: 'https://paper.example/private?token=VALUE' },
      { tag: 'a', text: 'Bad', href: 'javascript:alert(1)' },
      { tag: 'pre', text: '```\ncode\n```' },
    ],
  };
  const result = clip(reading, 'https://news.example', '2026-12-01T00:00:00Z').markdown;
  expect(result).toContain('### Findings');
  expect(result).toContain('[Study](<https://paper.example/a>)');
  expect(result).not.toMatch(/VALUE|javascript:/);
  expect(result).toContain('````\n```\ncode\n```\n````');
});

test('restricted, sign-in and credential-bearing addresses fail before injection', () => {
  for (const value of [
    'https://chatgpt.com/c/1',
    'https://chat.openai.com/c/2',
    'https://gemini.google.com./app',
    'https://site.example/%6cogin',
    'https://user:pass@site.example/',
    'https://site.example/read?access_token=1',
    'chrome://settings/',
    'file:///tmp/a',
  ])
    expect(() => captureSource(value)).toThrow();
  expect(sourceAddress(captureSource('https://site.example/#/read/1'))).toBe('https://site.example/#/read/1');
});

test('a title cannot turn an unrelated page into a provider identity', () => {
  const find = (raw: string) => recognize(new URL(raw), { metadata: [], text: '' });
  expect(find('https://store.steampowered.com/app/1234/Anything')).toEqual([{ source: 'Steam', value: '1234' }]);
  expect(find('https://github.com/owner/repo/issues/2')).toEqual([{ source: 'GitHub', value: 'owner/repo' }]);
  expect(find('https://github.com/settings/profile')).toEqual([]);
  expect(find('https://www.imdb.com/title/tt1234567/')).toEqual([{ source: 'IMDb', value: 'tt1234567' }]);
  expect(find('https://en.wikipedia.org/wiki/Example_Title')).toEqual([
    { source: 'Wikipedia', value: 'en:Example Title' },
  ]);
  expect(find('https://github.com.example.org/owner/repo')).toEqual([]);
  expect(find('https://en.wikipedia.org.example.org/wiki/Title')).toEqual([]);
  expect(
    recognize(new URL('https://press.example/'), {
      metadata: ['978-0-306-40615-7', '9780306406158', '0-8044-2957-X'],
      text: 'See DOI 10.1234/A1. ISBN 9780306406157',
    }),
  ).toEqual([
    { source: 'ISBN', value: '9780306406157' },
    { source: 'ISBN', value: '080442957X' },
    { source: 'DOI', value: '10.1234/A1' },
  ]);
});

test('a shared template cannot expand site scope or execute instructions', () => {
  const recipe = {
    version: 1,
    name: 'Article',
    host: 'press.example',
    title: 'h1',
    author: '.author',
    body: 'article > section:nth-of-type(2)',
  };
  expect(readTemplate(JSON.parse(JSON.stringify(recipe)))).toEqual(recipe);
  for (const extra of [
    { script: 'run()' },
    { host: '*.example' },
    { body: 'a:visited' },
    { body: 'input[value]' },
    { body: 'article, script' },
  ])
    expect(() => readTemplate({ ...recipe, ...extra })).toThrow();
});

test('a Google search term stays separate from work identifiers and requires one exact query', () => {
  const page = new URL('https://www.google.com.tw/search?q=The+Book&hl=en');
  expect(searchTerm(page)).toBe('The Book');
  expect(recognize(page, { metadata: [], text: '' })).toEqual([]);
  page.searchParams.append('q', 'Other');
  expect(searchTerm(page)).toBeUndefined();
  expect(searchTerm(new URL('https://www.google.com.example/search?q=Private'))).toBeUndefined();
  expect(
    recognize(new URL('https://books.google.com/books?id=book-id&vid=ISBN:9780306406157'), { metadata: [], text: '' }),
  ).toEqual([
    { source: 'Google Books', value: 'book-id' },
    { source: 'ISBN', value: '9780306406157' },
  ]);
});
