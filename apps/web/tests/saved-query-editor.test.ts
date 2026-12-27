import { expect, test } from 'bun:test';
import { parseFilter } from '@rezics/filter';
import {
  admitSavedQuerySelection,
  hasSavedQueryInput,
  savedQueryCreateHref,
  savedQuerySeed,
  savedQuerySourceSeed,
} from '../src/library/collections/editor/rules/saved-query-editor/selection';
import { locales } from '../src/paraglide/runtime.js';

const document = parseFilter({ statement: { property: 'schema:keywords', in: ['space opera'] } });
const presence = { owner: { presence: true } };
const book = { type: { in: ['schema:Book'] } };

test('saved query admission carries the exact filter document and displayed type, never label text', () => {
  const selection = admitSavedQuerySelection({
    document,
    type: 'schema:Book',
    search: '?l.schema%3Akeywords=Space+Opera&cursor=next&layout=list',
  });
  expect(selection).toEqual({
    state: 'admitted',
    filter: parseFilter({ and: [presence, { and: [book, document] }] }),
    sort: 'id',
    source: { kind: 'owner' },
  });
  expect(savedQuerySeed(null, selection)).toEqual(selection.state === 'admitted' ? selection.filter : undefined);
  expect(savedQuerySourceSeed(null, selection)).toEqual({ kind: 'owner' });
  expect(savedQuerySeed('existing', selection)).toBeUndefined();
  expect(savedQuerySourceSeed('existing', selection)).toBeUndefined();
});

test('catalogue saved selections keep the shared predicate without injecting owner presence', () => {
  const selection = admitSavedQuerySelection({ document, source: { kind: 'catalogue' } });
  expect(selection).toEqual({ state: 'admitted', filter: document, sort: 'id', source: { kind: 'catalogue' } });
});

test('text, resource, unknown, invalid, and non-id sort selections remain unrepresentable', () => {
  for (const search of ['?q=space', '?resource=realm%3Aone', '?scope=library', '?state=reading', '?sort=rating']) {
    expect(admitSavedQuerySelection({ document, type: 'schema:Book', search }).state).toBe('invalid');
    expect(hasSavedQueryInput({ document, search })).toBe(true);
  }
  expect(admitSavedQuerySelection({ document, type: 'schema:Book', search: '?sort=id' })).toMatchObject({
    state: 'admitted',
    sort: 'id',
  });
});

test('the create link omits private predicates in every locale', () => {
  for (const locale of locales) {
    const href = savedQueryCreateHref(locale);
    expect(href).toBe(`/${locale}/library/rules/new`);
  }
});
