import { expect, test } from 'bun:test';
import type { PageRead } from '@rezics/composition';
import { Compile } from 'typebox/compile';
import { observeComposedSlot } from '../../src/presentation/http/slot-observed.ts';
import { ZonePageRequestSchema, ZonePublicSchema, ZoneSubjectListResponseSchema } from '../../src/zones/contract.ts';

const id = '019a1b2c-3d4e-7f00-8a00-6a0010000001';
test('Zone page request is a closed route-or-subject target with the shared view vocabulary', () => {
  const check = Compile(ZonePageRequestSchema());
  expect(check.Check({ target: { route: '' } })).toBe(true);
  expect(check.Check({ target: { subject: id, view: 'overview' }, languages: ['en'] })).toBe(true);
  expect(check.Check({ target: { route: '', subject: id } })).toBe(false);
  expect(check.Check({ target: { account: id } })).toBe(false);
  expect(check.Check({ target: { subject: id, view: 'arbitrary-script' } })).toBe(false);
  expect(check.Check({ target: { route: '' }, ownerId: id })).toBe(false);
});

test('list selection is a bounded route-only input with exact Work Concept and scheme identities', () => {
  const check = Compile(ZonePageRequestSchema());
  expect(check.Check({ target: { route: 'games' }, selection: { tabs: { order: 'popular' } } })).toBe(true);
  const target = { route: 'works' };
  const keyword = { node: 'all', property: 'schema:keywords', scheme: id, concept: id };
  const genre = { ...keyword, property: 'schema:genre' };
  const selection = { tabs: { catalogue: 'all' }, filters: [keyword, genre] };
  expect(check.Check({ target, selection, languages: ['zh-Hant'] })).toBe(true);
  expect(check.Check({ target: { subject: id }, selection })).toBe(false);
  expect(check.Check({ target, selection, geoClusters: { viewport: [0, 0, 1, 1], zoom: 5 } })).toBe(false);
  for (const invalid of [
    { ...selection, source: id },
    { ...selection, viewer: id },
    { ...selection, sort: 'popular' },
    { tabs: { 'unbounded/route': 'all' } },
    { tabs: { catalogue: 'x'.repeat(65) } },
    { tabs: { catalogue: ['all'] } },
    { filters: [keyword, keyword] },
    { filters: [{ ...keyword, property: 'schema:author' }] },
    { filters: [{ ...keyword, concept: 'Family' }] },
    { filters: [{ ...keyword, scheme: 'tags' }] },
    { filters: [{ ...keyword, includeChildren: true }] },
    { filters: [{ ...keyword, filter: { saved: 'book/all' } }] },
  ])
    expect(check.Check({ target, selection: invalid }), JSON.stringify(invalid)).toBe(false);
});

test('public Zone schema cannot serialize private owner mount or scope descriptors', () => {
  const check = Compile(ZonePublicSchema());
  const visible = {
    id,
    revision: '1',
    labels: { en: 'A site' },
    primaryLanguage: 'en',
    visibility: 'public',
    appearance: { density: 'compact', surface: 'cards' },
    navigation: [{ route: '' }],
  };
  expect(check.Check(visible)).toBe(true);
  expect(check.Check({ ...visible, labels: {} })).toBe(true);
  expect(check.Check({ ...visible, ownerId: id })).toBe(false);
  expect(check.Check({ ...visible, mounts: [id] })).toBe(false);
  expect(check.Check({ ...visible, scope: ['private-predicate'] })).toBe(false);
  expect(check.Check({ ...visible, appearance: { css: 'secret' } })).toBe(false);
  expect(check.Check({ ...visible, appearance: { density: 'invented' } })).toBe(false);
  expect(check.Check({ ...visible, revision: 1 })).toBe(false);
});

test('both Zone subject list shapes retain the selected localized cover and a coverless companion', () => {
  const check = Compile(ZoneSubjectListResponseSchema());
  const type = 'schema:Book';
  const coverless = {
    id: '019a1b2c-3d4e-7f00-8a00-6a0010000002',
    type,
    types: [type],
    label: { language: 'en', value: 'Another book' },
    creativeWork: true,
    cover: null,
  };
  for (const [language, title, media] of [
    ['en', 'Harbour Letters', '019a1b2c-3d4e-7f00-8a00-6a0010000003'],
    ['zh-Hant', '港灣書信', '019a1b2c-3d4e-7f00-8a00-6a0010000004'],
  ] as const) {
    const covered = {
      ...coverless,
      id,
      label: { language, value: title },
      cover: {
        media,
        width: 640,
        height: 960,
        placeholder: { thumbhash: '3PcNNYSFeXh/b4B8d3h4eoiHCHxIB3AA', color: '#5a4632' },
        variants: [{ format: 'webp', width: 640 }],
        focalPoint: null,
        credit: {
          rightsHolder: 'Cover artist',
          via: { name: 'Fixture imprint', url: 'https://example.org/credit' },
          license: 'CC-BY-4.0',
          obligations: ['cc:Attribution'],
        },
      },
    };
    const body = {
      subjects: [covered, coverless].map((summary) => ({
        id: summary.id,
        type: summary.type,
        labels: { [summary.label.language]: summary.label.value },
        summary,
      })),
      next: null,
    };
    expect(check.Check(body)).toBe(true);
    const typeList = {
      kind: 'search',
      body: { filter: { type: { in: [type] } }, sort: 'name', limit: 2 },
    } satisfies PageRead;
    expect(observeComposedSlot(typeList, { status: 200, body })?.body).toEqual(body);
  }
});
