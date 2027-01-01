import { expect, test } from 'bun:test';
import {
  checkPublicTypeLabels,
  hasCurrentSubjectEvidence,
  homeReadOutcome,
  matchesPublicSearchOrder,
  matchesPublicSearchPage,
} from './search-evidence.js';

test('Home keeps failed lanes and incomplete pages out of the successful sample', () => {
  const ready = { discovery: 'ready' };
  const feedItems = Array.from({ length: 20 }, (_, i) => ({ id: String(i) }));
  expect(homeReadOutcome({ sources: ready, feedItems })).toBe(true);
  for (const discovery of ['preparing', 'unavailable']) {
    expect(homeReadOutcome({ sources: { discovery }, feedItems: [] })).toBe(`home_${discovery}`);
  }
  expect(homeReadOutcome({ sources: { discovery: 'private value' }, feedItems })).toBe('home_source_invalid');
  expect(homeReadOutcome({ sources: ready, feedItems: feedItems.slice(1) })).toBe('home_width');
  expect(homeReadOutcome({ sources: ready, feedItems: [null, ...feedItems.slice(1)] })).toBe('home_missing_id');
  expect(homeReadOutcome({ sources: ready, feedItems: [feedItems[1], ...feedItems.slice(1)] })).toBe('home_duplicate_id');
});

test('rank qualification checks exact order, membership and owner identity', () => {
  const order = [
    ['semantic', 'schema:Book', 'first'],
    ['accounts', 'account', 'second'],
  ];
  const hits = order.map(([owner, kind, id]) => ({ key: { owner, kind, id } }));
  expect(matchesPublicSearchOrder(hits, order)).toBe(true);
  for (const wrong of [
    [...hits].reverse(),
    hits.slice(0, 1),
    [...hits, hits[0]],
    [hits[0], hits[0]],
    [hits[0], { key: { ...hits[1].key, owner: 'semantic' } }],
    [hits[0], {}],
  ]) {
    expect(matchesPublicSearchOrder(wrong, order)).toBe(false);
  }
});

test('the two-page walk rejects a strictly increasing result that skipped the fourth key', () => {
  const order = Array.from({ length: 6 }, (_, i) => ['semantic', 'schema:Book', String(i + 1)]);
  const hits = [1, 2, 3, 5, 6, 7].map((id) => ({ key: { owner: 'semantic', kind: 'schema:Book', id: String(id) } }));
  expect(matchesPublicSearchOrder(hits, order)).toBe(false);
});

test('a reference can require an exhausted page even when all 20 slots are filled', () => {
  const order = Array.from({ length: 20 }, (_, i) => ['semantic', 'schema:Book', String(i)]);
  const hits = order.map(([owner, kind, id]) => ({ key: { owner, kind, id } }));
  expect(matchesPublicSearchPage({ hits, next: null }, order, true)).toBe(true);
  for (const page of [{ hits, next: 'private-cursor' }, { hits }, { hits, next: '' }]) {
    expect(matchesPublicSearchPage(page, order, true)).toBe(false);
    expect(matchesPublicSearchPage(page, order, false)).toBe(true);
  }
  expect(matchesPublicSearchPage({ hits: [...hits].reverse(), next: null }, order, true)).toBe(false);
});

test('original-title acceptance requires usable highlights from the expected Subject', () => {
  const id = 'ab19c346-7a23-4787-8cb7-0c9708b94945';
  const reason = { field: 'title', language: 'ja', text: '本𠮷', spans: [{ start: 1, end: 3 }] };
  const evidence = { state: 'current', source: { id, revision: 1 }, query: '1'.repeat(64), reasons: [reason] };
  const accepts = (matchEvidence) => hasCurrentSubjectEvidence({ matchEvidence }, id);
  expect(accepts(evidence)).toBe(true);
  for (const replacement of [
    { state: 'absent' },
    { source: { id: 'another-subject', revision: 1 } },
    { query: '' },
    { reasons: [] },
    { reasons: [reason, { ...reason, language: '' }] },
    { reasons: [{ ...reason, spans: [] }] },
    { reasons: [{ ...reason, spans: [{ start: 1, end: 2 }] }] },
    { reasons: [{ ...reason, spans: [{ start: 2, end: 3 }] }] },
    { reasons: [{ ...reason, spans: [{ start: 1, end: 4 }] }] },
  ]) {
    expect(accepts({ ...evidence, ...replacement })).toBe(false);
  }
});

test('the same ranked work has a different released type term for each requested language order', () => {
  const reference = {
    en: { 'schema:VideoGame': { en: 'video game' } },
    'zh-Hant,en': { 'schema:VideoGame': { 'zh-Hant': '電子遊戲' } },
  };
  const hit = (labels) => ({
    key: { owner: 'semantic', kind: 'schema:VideoGame', id: 'same-work' },
    workContext: { state: 'current', type: { id: 'schema:VideoGame', labels } },
  });
  const en = hit({ en: 'video game' });
  const zh = hit({ 'zh-Hant': '電子遊戲' });
  const order = [['semantic', 'schema:VideoGame', 'same-work']];
  expect(matchesPublicSearchOrder([zh], order)).toBe(true);
  expect(checkPublicTypeLabels([zh], ['en'], reference)).toEqual({ valid: false, checked: 0 });
  expect(checkPublicTypeLabels([en, zh], ['en'], reference)).toEqual({ valid: false, checked: 1 });
  expect(checkPublicTypeLabels([en], ['en'], reference)).toEqual({ valid: true, checked: 1 });
  expect(checkPublicTypeLabels([zh], ['zh-Hant', 'en'], reference)).toEqual({ valid: true, checked: 1 });
  expect(checkPublicTypeLabels([zh], ['en', 'zh-Hant'], reference).valid).toBe(false);
  expect(checkPublicTypeLabels([{ workContext: { state: 'unavailable' } }], ['en'], reference)).toEqual({
    valid: true,
    checked: 0,
  });
});
