import { expect, test } from 'bun:test';
import type { KernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT, planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import type { Item, Section } from '../src/features/pages/overview';
import type { SubjectPageData } from '../src/features/pages/page-model';
import { enrichVisualNovelCharacters } from '../src/features/pages/visual-novel-characters/read';
import {
  characterProperty,
  visualNovelCharacterRows,
  visualNovelType,
} from '../src/features/pages/visual-novel-characters/model';
import recording from '../src/stories/support/vndb/ever17-characters.json';

const WORK = '01a2e170-0000-7000-8000-000000000017';
const ONE = '01a2e170-0000-7000-8000-000000000001';
const TWO = '01a2e170-0000-7000-8000-000000000002';
const visualNovelCharacter = 'wd:Q95074';
const document: CompositionDocument = {
  root: { props: {} },
  content: [
    {
      type: 'Appearances',
      props: { id: 'characters', property: characterProperty, direction: 'forward', limit: 24, paged: true },
    },
  ],
};
const read = Object.values(planReads(platformRegistry, document, { subject: WORK }).reads)[0]!;
const key = Object.keys(planReads(platformRegistry, document, { subject: WORK }).reads)[0]!;

function relation(id: string, statement: string, amount: string, unit = '1') {
  return {
    target: id,
    type: visualNovelCharacter,
    summary: { id, type: visualNovelCharacter },
    statement: {
      id: statement,
      qualifiers: [
        {
          property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
          value: { type: 'value', content: { amount, unit } },
        },
      ],
    },
  };
}

test('Ever17 records exact source order in each spoiler view without collapsing duplicate names', () => {
  expect(recording.map((rows) => rows.length)).toEqual([8, 10, 16]);
  expect(recording[0]!.map(({ id }) => id)).toEqual(['c24', 'c23', 'c32', 'c30', 'c31', 'c28', 'c27', 'c103515']);
  expect(recording[1]!.map(({ id }) => id)).toEqual([
    'c24',
    'c23',
    'c32',
    'c30',
    'c31',
    'c28',
    'c27',
    'c149389',
    'c103515',
    'c103516',
  ]);
  expect(recording[2]!.map(({ id }) => id)).toEqual([
    'c88537',
    'c25',
    'c26',
    'c24',
    'c23',
    'c32',
    'c30',
    'c31',
    'c29',
    'c28',
    'c27',
    'c149389',
    'c103515',
    'c103516',
    'c149084',
    'c103518',
  ]);
  expect(recording[2]!.filter(({ name }) => name === 'Kuranari Takeshi')).toHaveLength(2);
  expect(recording[0]![0]!.facts.some(({ label, values }) => label === 'Age' && values[0]?.text === '20')).toBe(true);
});

test('spoiler levels filter actual appearances and malformed qualifiers remain hidden', () => {
  const section: Extract<Section, { ok: true }> = {
    ok: true,
    read,
    body: { relations: [relation(ONE, 'a', '+0'), relation(TWO, 'b', '+1'), relation(TWO, 'c', '+0', 'invalid')] },
  };
  const items: Item[] = [ONE, TWO, TWO].map((id, index) => ({
    id,
    label: { text: 'The same name', lang: undefined },
    statement: ['a', 'b', 'c'][index],
    notes: [],
    qualified: [{ property: 'wdt:P3831', text: 'Role', subject: { id: 'role', label: 'main' } }],
    gated: index > 0,
  }));
  const options = { locale: 'en', unlabelled: 'Untitled' };
  expect(visualNovelCharacterRows(items, section, options, 0).map(({ key }) => key)).toEqual(['a']);
  expect(visualNovelCharacterRows(items, section, options, 1).map(({ key }) => key)).toEqual(['a', 'b']);
  expect(visualNovelCharacterRows(items, section, options, 2).map(({ key, role }) => [key, role])).toEqual([
    ['a', 'protagonists'],
    ['b', 'protagonists'],
  ]);
});

test('only selected character profiles are read and their exact identity is required', async () => {
  const reads: { id: string; context: string }[] = [];
  const client = {
    subjects: ({ id }: { id: string }) => ({
      get: async ({ query }: { query: { context: string } }) => {
        reads.push({ id, context: query.context });
        return {
          data: {
            related: {},
            subject: {
              id: ONE,
              type: visualNovelCharacter,
              context: PAGE_GLOBAL_CONTEXT,
              labels: { en: 'Name', ja: '名前' },
              statements: {
                'rezics:characterBirthday': [
                  {
                    rank: 'normal',
                    property: { id: 'rezics:characterBirthday', data_type: 'string' },
                    value: { type: 'value', content: '--02-29' },
                    qualifiers: [],
                  },
                ],
                'rezics:characterAge': [
                  {
                    rank: 'normal',
                    property: { id: 'rezics:characterAge', data_type: 'quantity' },
                    value: { type: 'value', content: { amount: '+24', unit: 'http://www.wikidata.org/entity/Q577' } },
                    qualifiers: [],
                  },
                ],
              },
            },
          },
        };
      },
    }),
  } as unknown as KernelClient;
  const page: SubjectPageData = {
    subject: WORK,
    profile: 'platform',
    template: { scope: 'base', key: 'schema:CreativeWork' },
    requestedView: 'characters',
    document,
    reads: {
      [key]: {
        status: 200,
        body: { relations: [relation(ONE, 'a', '+0'), relation(ONE, 'b', '+0'), relation(TWO, 'c', '+0')] },
      },
    },
  };
  expect(await enrichVisualNovelCharacters(client, page, 'en', undefined, undefined, 'schema:Book')).toBe(page);
  const enriched = await enrichVisualNovelCharacters(client, page, 'en', undefined, undefined, visualNovelType);
  expect(reads).toEqual([
    { id: ONE, context: PAGE_GLOBAL_CONTEXT },
    { id: TWO, context: PAGE_GLOBAL_CONTEXT },
  ]);
  expect(enriched.reads[key]?.body).toMatchObject({
    visualNovelCharacterProfiles: {
      [ONE]: {
        original: '名前',
        facts: [
          { label: 'Birthday', values: [{ text: 'February 29', level: 0 }] },
          { label: 'Stated age', values: [{ text: '+24 a', level: 0 }] },
        ],
      },
    },
  });
  expect(
    (enriched.reads[key]!.body as { visualNovelCharacterProfiles: object }).visualNovelCharacterProfiles,
  ).not.toHaveProperty(TWO);
});
