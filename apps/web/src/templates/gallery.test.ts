import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import type { TemplateDetail } from '@rezics/document/template-library';
import { isTemplateDefinition, type TemplateDefinition } from '@rezics/document/templates';
import { parseSearch, stringifySearch } from '../router-search';
import { detailAddress, detailHref, galleryAddress, galleryHref, sharedTemplate, type GalleryAddress } from './address';
import { draftCommand, metadataValid, startDraft } from './draft';
import { parsePastedJson } from '../pasted-json';
import { parseDefinitionJson, templatePrompt } from './portable';

const id = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const realmId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const ownerId = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000004';
const initial: TemplateDefinition = {
  format: 1,
  body: fromPlainText('Review of {{game}}', 'blocks'),
  fields: [{ type: 'subject', key: 'game', label: 'Game', required: true }],
};

function revision(): TemplateDetail {
  return {
    ...startDraft({ initial }, 'zh-Hant'),
    title: 'My games',
    tags: ['RPG, adventure'],
    subjectIds: [subjectId],
    id,
    ownerId,
    realmId,
    source: null,
    editable: true,
    kind: 'document',
    retired: false,
    saved: false,
    saves: 0,
    uses: 0,
    visibility: 'realm',
    revision: 2,
    latest: 10,
    published: 8,
    version: 17,
    updatedAt: '2026-09-01T00:00:00Z',
    history: [],
    nextHistory: null,
    inputSchema: {},
  };
}

test('gallery links retain scoped filters, Unicode tags, and opaque cursor punctuation', () => {
  const query: GalleryAddress = {
    scope: 'realm',
    realmId,
    q: 'A+B & C',
    subjectId,
    tag: '春 #1',
    ownerId,
    kind: 'board',
    sort: 'recommended',
    language: 'zh-Hant',
    cursor: 'page/+A=B',
  };
  const url = new URL(galleryHref('ja', query), 'https://rezics.example');
  expect(url.pathname).toBe('/ja/templates');
  expect(galleryAddress(parseSearch(url.search))).toEqual(query);
  expect(stringifySearch(galleryAddress(parseSearch('?new=1')))).toBe('?new=1');
  for (const address of [
    '?scope=private',
    '?scope=realm',
    '?realmId=' + realmId,
    '?scope=mine&scope=public',
    '?scope=realm&realmId=evil',
    '?sort=other',
    '?language=zh_Hant',
    '?cursor=',
    '?q=' + 'x'.repeat(201),
  ])
    expect(galleryAddress(parseSearch(address))).toEqual({ invalid: '1' });
});

test('a pinned revision cannot silently fall back to the latest draft', () => {
  const pinned = detailHref('en', id, 2, 9);
  expect(pinned).toBe('/en/templates/' + id + '?revision=2&before=9');
  expect(stringifySearch(detailAddress(parseSearch(pinned.split('?')[1]!)))).toBe('?revision=2&before=9');
  expect(detailHref('en', id)).toBe('/en/templates/' + id);
  for (const address of [
    '?revision=-1',
    '?revision=0',
    '?revision=1.2',
    '?revision=2&revision=3',
    '?revision=2147483648',
    '?revision=3&before=',
  ])
    expect(detailAddress(parseSearch(address))).toEqual({ invalid: '1' });
});

test('opening a shared link rejects foreign origins and duplicated version parameters', () => {
  const origin = 'https://rezics.example';
  const link = detailHref('de', id, 5);
  expect(sharedTemplate(link, origin)).toEqual({ id, revision: 5 });
  expect(sharedTemplate('https://rezics.com' + link, origin)).toEqual({ id, revision: 5 });
  expect(sharedTemplate('https://other.example' + link, origin)).toBeNull();
  expect(sharedTemplate(link + '&revision=1', origin)).toBeNull();
  expect(sharedTemplate(detailHref('de', id), origin)).toBeNull();
});

test('editing an older version compares the original head and preserves that version’s draft metadata', () => {
  const card = revision();
  const selected = { initial, card };
  const draft = startDraft(selected, 'en');
  expect(draft.tags).toEqual(['RPG, adventure']);
  expect(draft.language).toBe('zh-Hant');
  expect(draftCommand(selected, draft)).toEqual({ action: 'edit', id, version: 17, draft });
  expect(draftCommand({ ...selected, fork: true }, draft)).toEqual({
    action: 'create',
    draft,
    realmId,
    source: { id, revision: 2 },
  });
  const publicVersion = { ...card, realmId: null, visibility: 'public' as const, published: card.revision };
  expect(draftCommand({ initial, card: publicVersion, fork: true, realmId }, draft)).toEqual({
    action: 'create',
    draft,
    realmId,
    source: { id, revision: 2 },
  });
  expect(draftCommand({ ...selected, fork: true, realmId: ownerId }, draft)).toEqual({
    action: 'create',
    draft,
    realmId,
    source: { id, revision: 2 },
  });
  expect(draftCommand({ initial, realmId }, draft)).toEqual({ action: 'create', draft, realmId });
  expect(draftCommand({ initial }, draft)).toEqual({ action: 'create', draft });
});

test('the editor rejects missing titles, repeated tags, duplicate Subjects and malformed languages before submission', () => {
  const draft = startDraft({ initial }, 'fr');
  expect(metadataValid(draft)).toBe(false);
  const filled = { ...draft, title: ' Game night ' };
  expect(draftCommand({ initial }, filled)).toEqual({ action: 'create', draft: { ...filled, title: 'Game night' } });
  expect(metadataValid({ ...filled, tags: ['Tactics', ' tactics '] })).toBe(false);
  expect(metadataValid({ ...filled, subjectIds: [subjectId, subjectId] })).toBe(false);
  expect(metadataValid({ ...filled, language: 'en US' })).toBe(false);
  expect(metadataValid({ ...filled, tags: ['a'.repeat(49)] })).toBe(false);
});

test('AI exchange accepts one JSON response and only validates supported template data', () => {
  const json = JSON.stringify(initial);
  expect(parsePastedJson(json)).toEqual(initial);
  const fenced = ['```json', json, '```'].join('\n');
  expect(isTemplateDefinition(parsePastedJson(fenced))).toBe(true);
  for (const source of [
    'Explanation\n' + fenced,
    fenced + '\n' + fenced,
    '(function(){return {}})()',
    json + ' '.repeat(1024 * 1024),
  ])
    expect(parsePastedJson(source)).toBeNull();
  expect(isTemplateDefinition(parsePastedJson(JSON.stringify({ ...initial, fields: [] })))).toBe(false);
  const prompt = templatePrompt({ type: 'object' }, initial, 'en', 'Add a rating.');
  expect(prompt).toContain('Add a rating.');
  expect(prompt).toContain(json);
  expect(prompt).toContain('{"type":"object"}');
  expect(() => templatePrompt({}, { ...initial, fields: [] }, 'en', '')).toThrow();
});

test('an archive can only replace the definition after the same validation as a local file', () => {
  const card = revision();
  const archive = {
    archiveVersion: 1,
    id,
    revision: 2,
    realmId,
    latest: 10,
    createdAt: card.updatedAt,
    kind: card.kind,
    formatVersion: 1,
    draft: startDraft({ initial, card }, 'ja'),
  };
  const candidate = parseDefinitionJson(JSON.stringify(archive));
  expect(candidate).toEqual(initial);
  expect(isTemplateDefinition(candidate)).toBe(true);
  expect(parseDefinitionJson(JSON.stringify({ ...archive, archiveVersion: 2 }))).toBeNull();
  expect(
    isTemplateDefinition(
      parseDefinitionJson(JSON.stringify({ ...archive, draft: { definition: { ...initial, fields: [] } } })),
    ),
  ).toBe(false);
  expect(parsePastedJson(JSON.stringify(archive))).toEqual(archive);
});
