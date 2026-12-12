import { expect, test } from 'bun:test';
import { parseQueryShare, queryShareLink, queryShareRestriction, queryShareUrl } from '../src/search/query-share';
import { searchLoaderDeps } from '../src/search/search-params';
import { discoveryRequest } from '../src/search/search-request';

test('same-origin localized link reopens full text, kinds, languages and Boolean conditions without cursor', () => {
  const filter = { or: [{ type: { in: ['rezics:Book'] } }, { not: { type: { in: ['rezics:Film'] } } }] };
  const params = new URLSearchParams({ q: '"raw phrase" | -other', condition: JSON.stringify(filter) });
  params.append('kinds', 'book');
  params.append('language', 'ja');
  params.append('language', 'en');
  params.append('sort', 'rating');
  const share = parseQueryShare({
    action: 'allowed',
    reason: 'ready',
    document: {
      text: '"raw phrase" | -other',
      filter: JSON.stringify({ and: [filter, { kind: { in: ['book'] } }] }),
      languages: ['ja', 'en'],
      sort: 'rating',
    },
    parameters: params.toString(),
    selections: [],
  });
  const url = new URL(queryShareUrl('https://example.com', 'ja', share)!);
  expect(url.origin).toBe('https://example.com');
  expect(url.pathname).toBe('/ja/search');
  const state = searchLoaderDeps({
    q: url.searchParams.get('q'),
    condition: url.searchParams.get('condition'),
    kinds: url.searchParams.getAll('kinds'),
    sort: url.searchParams.get('sort'),
    language: url.searchParams.getAll('language'),
  });
  const request = discoveryRequest(state, ['fr']);
  expect(request.text).toBe(share.document!.text);
  expect(request.languages).toEqual(['ja', 'en']);
  expect(request.filter).toEqual({ and: [filter, { kind: { in: ['book'] } }] });
  expect(request.cursor).toBeUndefined();
  expect(request.sort).toBe('rating');
  expect(url.searchParams.has('reader')).toBe(false);
  const withoutKind = share.parameters!.replace('&kinds=book', '');
  expect(queryShareUrl(url.origin, 'ja', { ...share, parameters: withoutKind })).toBeNull();
});

test('advanced text and nested discovery predicates reopen only on the admitted localized Search address', () => {
  const filter = JSON.stringify({ or: [{ kind: { in: ['schema:Book'] } }, { kind: { in: ['schema:Movie'] } }] });
  const text = '"night sky" | moon';
  const params = new URLSearchParams({ syntax: 'advanced', q: text, filter, language: 'ja' });
  const share = parseQueryShare({
    action: 'allowed',
    reason: 'ready',
    document: { text, syntax: 'advanced', filter, languages: ['ja'], sort: null },
    parameters: params.toString(),
    selections: [{ value: 'Explanation only', language: 'en' }],
  });
  const origin = 'https://example.com';
  expect(queryShareUrl(origin + '/en/library?cursor=private#search', 'zh-Hant', share)).toBe(
    origin + '/zh-Hant/search?' + params,
  );
  expect(queryShareUrl(origin, '../library', share)).toBeNull();
  expect(queryShareUrl(origin, 'xx', share)).toBeNull();
  expect(queryShareUrl(origin, 'en', { ...share, reason: 'private_context' })).toBeNull();
  for (const extra of [
    '&cursor=private',
    '&kindCursor=x',
    '&reader=me',
    '&agreementReceipt=x',
    '&history=x',
    '&returnTo=%2Fen%2Flibrary',
    '&evidence=x',
    '&q=other',
    '&language=en',
    '#search?q=other',
  ]) {
    expect(queryShareUrl(origin, 'en', { ...share, parameters: params + extra })).toBeNull();
  }
  for (const key of ['syntax', 'q', 'filter', 'language']) {
    const partial = new URLSearchParams(params);
    partial.delete(key);
    expect(queryShareUrl(origin, 'en', { ...share, parameters: partial.toString() })).toBeNull();
  }
  for (const leaf of [
    { owner: { presence: true } },
    { saved: 'reader/favourites' },
    { realm: { id: '018f0000-0000-7000-8000-00a000000001' } },
  ]) {
    const privateFilter = JSON.stringify({ and: [JSON.parse(filter), leaf] });
    const scoped = new URLSearchParams(params);
    scoped.set('filter', privateFilter);
    expect(
      queryShareUrl(origin, 'en', {
        ...share,
        document: { ...share.document!, filter: privateFilter },
        parameters: scoped.toString(),
      }),
    ).toBeNull();
  }
});

test('a reader-bound selection cannot silently become a public search during preparation', () => {
  const search = searchLoaderDeps({ q: 'Mira', sort: 'rating', cursor: 'window' });
  const id = '018f0000-0000-7000-8000-00a000000001';
  expect(queryShareRestriction(search)).toBeUndefined();
  for (const scope of [
    { ratingPopulation: id },
    { resourceScope: { kind: 'collection' as const, id } },
    { filter: JSON.stringify({ owner: { presence: true } }) },
  ]) {
    expect(queryShareRestriction({ ...search, ...scope })).toMatchObject({
      action: 'disabled',
      reason: 'private_context',
      document: null,
      parameters: null,
    });
  }
});

test('unavailable preparation, malformed references and oversized links preserve recovery without widening', () => {
  expect(parseQueryShare({ document: {} }).action).toBe('unavailable');
  expect(searchLoaderDeps({ filter: '{broken' }).invalidInput?.key).toBe('filter');
  expect(searchLoaderDeps({ q: 'x'.repeat(513) }).invalidInput?.key).toBe('q');
  expect(searchLoaderDeps({ condition: 'x'.repeat(16385) }).invalidInput?.key).toBe('condition');
  const share = parseQueryShare({
    action: 'allowed',
    reason: 'ready',
    document: { text: '', filter: null, languages: [], sort: null },
    parameters: 'q=' + 'x'.repeat(8192),
    selections: [],
  });
  expect(queryShareUrl('https://example.com', 'en', share)).toBeNull();
  expect(share.action).toBe('unavailable');
  const oversized = parseQueryShare({
    action: 'allowed',
    reason: 'ready',
    document: { text: '', filter: null, languages: ['en'], sort: null },
    parameters: 'q=' + 'x'.repeat(8180),
    selections: [],
  });
  expect(oversized.action).toBe('allowed');
  expect(queryShareLink('https://example.com', 'en', oversized).reason).toBe('oversized');
});
