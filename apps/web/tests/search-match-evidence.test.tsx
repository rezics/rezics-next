import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { discoveryExample } from '../src/kernel/fake/search-discovery';
import { locales } from '../src/paraglide/runtime.js';
import { DiscoveryResults } from '../src/search/discovery-results';
import { parseDiscoveryPage, type DiscoveryPage } from '../src/search/discovery';

function pageWithEvidence(evidence: unknown): unknown {
  const page = structuredClone(discoveryExample) as DiscoveryPage;
  const subject = page.hits.find((hit) => hit.summary.kind === 'subject');
  if (!subject || subject.summary.kind !== 'subject') throw new Error('Expected a catalogue result');
  return { ...page, hits: page.hits.map((hit) => (hit === subject ? { ...hit, matchEvidence: evidence } : hit)) };
}

test('the live mixed result row shows current alias and description matches as safe text with actual languages', () => {
  const id = discoveryExample.hits[0]!.key.id;
  const page = parseDiscoveryPage(
    pageWithEvidence({
      state: 'current',
      source: { id, revision: 1 },
      query: 'a'.repeat(64),
      reasons: [
        { field: 'alias', language: 'zh-Hant', text: '<Harbor> & Silence', spans: [{ start: 1, end: 7 }] },
        { field: 'description', language: 'ja', text: 'A story at blue hour', spans: [{ start: 11, end: 14 }] },
      ],
    }),
  );
  expect(page).toBeDefined();
  const html = renderToStaticMarkup(
    createElement(DiscoveryResults, { state: { status: 'ready', page: page! }, locale: 'en' }),
  );
  expect(html).toContain('data-slot="search-match-primary"');
  expect(html).toContain('lang="zh-Hant"');
  expect(html).toContain('lang="ja"');
  expect(html).toContain('&lt;<mark');
  expect(html).toContain('Harbor</mark>&gt; &amp; Silence');
  expect(html).toContain('<details');
  expect(html).not.toContain('<Harbor> & Silence');
  for (const locale of locales) {
    const translated = renderToStaticMarkup(
      createElement(DiscoveryResults, { state: { status: 'ready', page: page! }, locale }),
    );
    expect(translated).toContain('data-slot="search-match-primary"');
    expect(translated).not.toContain('undefined');
  }
});

test('unavailable evidence retires an old excerpt, while unsupported owner evidence is explicit', () => {
  const page = parseDiscoveryPage(pageWithEvidence({ state: 'unavailable' }));
  expect(page).toBeDefined();
  const html = renderToStaticMarkup(
    createElement(DiscoveryResults, { state: { status: 'ready', page: page! }, locale: 'en' }),
  );
  expect(html).toContain('Match details are unavailable.');
  expect(html).toContain('Match details are not supported for this result.');
  expect(html).not.toContain('old excerpt');
});

test('CJK and Latin alias evidence stays separate from reader labels and canonical destinations', () => {
  for (const [locale, language, title] of [
    ['en', 'en', 'Steins;Gate'],
    ['zh-Hant', 'zh-Hant', '命運石之門'],
    ['ja', 'ja', 'STEINS;GATE'],
    ['zh-Hant', 'und', 'STEINS;GATE'],
  ]) {
    const page = structuredClone(discoveryExample);
    const hit = page.hits[0]!;
    if (hit.summary.kind !== 'subject') throw new Error('Expected catalogue work');
    hit.labels = { [language!]: title! };
    hit.summary.value.label = { language: language!, value: title! };
    hit.matchEvidence = {
      state: 'current',
      source: { id: hit.key.id, revision: 1 },
      query: 'a'.repeat(64),
      reasons: [{ field: 'alias', language: 'und', text: 'Shutage', spans: [{ start: 0, end: 7 }] }],
    };
    const html = renderToStaticMarkup(
      createElement(DiscoveryResults, { state: { status: 'ready', page }, locale: locale! }),
    );
    expect(html).toContain(`lang="${language}"`);
    expect(html).toContain(title!);
    expect(html).toContain(`/${locale}/subjects/${hit.key.id}/`);
    expect(html).toContain('Shutage</mark>');
    expect(html).not.toContain('命運石之門</mark>');
  }
});

test('a Chinese alias keeps its language and targets the Japanese-titled book beside a same-title manga', () => {
  const source = discoveryExample.hits.find((hit) => hit.key.kind === 'schema:Book');
  if (!source || source.summary.kind !== 'subject') throw new Error('Expected a catalogue book');
  const title = '金色の港';
  const alias = '金色港灣';
  const label = { value: title, language: 'ja' };
  const mangaId = '00000000-0000-4000-8000-000000000814';
  const page = parseDiscoveryPage({
    ...discoveryExample,
    hits: [
      {
        ...source,
        summary: { kind: 'subject', value: { ...source.summary.value, label } },
        matchEvidence: {
          state: 'current',
          source: { id: source.key.id, revision: 1 },
          query: 'a'.repeat(64),
          reasons: [{ field: 'alias', language: 'zh-Hant', text: alias, spans: [{ start: 0, end: alias.length }] }],
        },
      },
      {
        key: { ...source.key, kind: 'schema:ComicSeries', id: mangaId },
        summary: {
          kind: 'subject',
          value: {
            ...source.summary.value,
            id: mangaId,
            type: 'schema:ComicSeries',
            types: ['schema:ComicSeries', 'schema:CreativeWork'],
            label,
          },
        },
        matchEvidence: { state: 'absent' },
      },
    ],
    kinds: {
      values: [
        { id: 'schema:Book', labels: { en: 'Book' }, icon: 'book' },
        { id: 'schema:ComicSeries', labels: { en: 'Manga' }, icon: 'book' },
      ],
      next: null,
    },
  });
  expect(page).toBeDefined();
  const html = renderToStaticMarkup(
    createElement(DiscoveryResults, { state: { status: 'ready', page: page! }, locale: 'en' }),
  );
  const [, bookRow, mangaRow] = html.split('data-slot="item-content"');
  const bookLink = bookRow?.match(/<a\b[^>]*data-slot="list-row-link"[^>]*>/)?.[0];
  const mangaLink = mangaRow?.match(/<a\b[^>]*data-slot="list-row-link"[^>]*>/)?.[0];
  expect(bookLink).toContain(`href="/en/subjects/${source.key.id}/`);
  expect(mangaLink).toContain(`href="/en/subjects/${mangaId}/`);
  expect(bookLink).toContain('lang="ja"');
  expect(mangaLink).toContain('lang="ja"');
  expect(bookRow).toContain(`>${title}</span>`);
  expect(mangaRow).toContain(`>${title}</span>`);
  expect(bookRow).toContain('>Book</span>');
  expect(mangaRow).toContain('>Manga</span>');
  expect(bookRow).toContain('<span class="font-medium" lang="en">Matched alternate title:</span>');
  expect(bookRow).toContain('<span lang="zh-Hant" dir="auto"><mark');
  expect(bookRow).toContain(`>${alias}</mark>`);
  expect(mangaRow).not.toContain('data-slot="search-match-evidence"');
});

test('malformed spans, overlong UTF-8 excerpts and a different source identity are refused', () => {
  const base = {
    state: 'current',
    source: { id: discoveryExample.hits[0]!.key.id, revision: 1 },
    query: 'a'.repeat(64),
    reasons: [{ field: 'alias', language: 'zh-Hant', text: 'Harbor', spans: [{ start: 0, end: 6 }] }],
  };
  for (const evidence of [
    { ...base, source: { id: discoveryExample.hits[3]!.key.id, revision: 1 } },
    { ...base, reasons: [{ ...base.reasons[0]!, spans: [{ start: 0, end: 7 }] }] },
    { ...base, reasons: [{ ...base.reasons[0]!, text: '海'.repeat(100), spans: [{ start: 0, end: 1 }] }] },
  ]) {
    expect(parseDiscoveryPage(pageWithEvidence(evidence))).toBeUndefined();
  }
});
