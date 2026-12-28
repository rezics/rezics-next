import { expect, test } from 'bun:test';
import type { KernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT, planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import type { Item, Section } from '../src/features/pages/overview-context';
import type { SubjectPageData } from '../src/features/pages/page-model';
import { enrichWorkCharacters } from '../src/features/pages/character-directory/read';
import {
  characterProperty,
  characterPerformances,
  workCharacterRows,
  characterType,
} from '../src/features/pages/character-directory/model';
import { gameId, gameSnak, gameStatement, gameSubjectRead, visualNovel } from '../src/kernel/fixtures/game-showcase';
import { characterProfileExcerpt } from '../src/features/pages/character-directory/profile';
import recording from '../src/stories/support/vndb/ever17-characters.json';

const WORK = '01a2e170-0000-7000-8000-000000000017';
const ONE = '01a2e170-0000-7000-8000-000000000001';
const TWO = '01a2e170-0000-7000-8000-000000000002';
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
    type: characterType,
    summary: { id, type: characterType },
    statement: {
      ...gameStatement(characterProperty, id),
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
    summary: { id, type: characterType },
    label: { text: 'The same name', lang: undefined },
    statement: ['a', 'b', 'c'][index],
    notes: [],
    qualified: [{ property: 'wdt:P3831', text: 'Role', subject: { id: 'role', label: 'main' } }],
    gated: index > 0,
  }));
  const options = { locale: 'en', unlabelled: 'Untitled' };
  expect(workCharacterRows(items, section, options, 0).map(({ key }) => key)).toEqual(['a']);
  expect(workCharacterRows(items, section, options, 1).map(({ key }) => key)).toEqual(['a', 'b']);
  expect(workCharacterRows(items, section, options, 2).map(({ key, role }) => [key, role])).toEqual([
    ['a', 'protagonists'],
    ['b', 'protagonists'],
  ]);
});

test('book appearances share a single exact profile per target and retain independent failures', async () => {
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
              type: characterType,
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
  const header: CompositionDocument = {
    root: { props: {} },
    content: [{ type: 'SubjectHeader', props: { id: 'identity' } }],
  };
  const headerKey = planReads(platformRegistry, header, { subject: WORK }).nodes.identity!;
  const book = { id: WORK, type: 'schema:Book', context: PAGE_GLOBAL_CONTEXT, statements: {} };
  const enriched = await enrichWorkCharacters(client, page, 'en', undefined, undefined, {
    ...page,
    requestedView: 'overview',
    document: header,
    reads: { [headerKey]: { status: 200, body: { subject: book, related: {} } } },
  });
  expect(reads).toEqual([
    { id: ONE, context: PAGE_GLOBAL_CONTEXT },
    { id: TWO, context: PAGE_GLOBAL_CONTEXT },
  ]);
  expect(enriched.reads[key]?.body).toMatchObject({
    characterProfiles: {
      [ONE]: {
        original: '名前',
        facts: [
          { label: 'Stated age', values: [{ text: '24 years', level: 0 }] },
          { label: 'Birthday', values: [{ text: 'February 29', level: 0 }] },
        ],
      },
    },
  });
  expect((enriched.reads[key]!.body as { characterProfiles: object }).characterProfiles).not.toHaveProperty(TWO);
});

test('a visible name alone does not disclose a performer or a matching voice spoiler', () => {
  const work = gameSubjectRead(visualNovel.id);
  const voice = 'wdt:P725';
  const performer = gameId(9);
  const credit = (level: string) =>
    gameStatement(voice, performer, [
      gameSnak('wdt:P453', ONE),
      gameSnak('schema:inLanguage', 'en'),
      gameSnak('rezics:spoilerLevel', { amount: level, unit: '1' }),
    ]);
  const statements = { [voice]: [credit('+1'), credit('invalid'), gameStatement(voice, performer)] };
  const voices = characterPerformances(
    { ...work, subject: { ...work.subject, statements } },
    new Set([ONE, TWO]),
    'en',
  );
  const section: Extract<Section, { ok: true }> = {
    ok: true,
    read,
    body: { relations: [relation(ONE, 'a', '+0'), relation(TWO, 'b', '+0')], characterPerformances: voices },
  };
  const items = [ONE, TWO].map((id, index) => ({
    id,
    summary: { id, type: characterType },
    label: { text: 'Same', lang: undefined },
    statement: index ? 'b' : 'a',
    notes: [],
    gated: false,
  }));
  function names(level: 0 | 1 | 2) {
    return workCharacterRows(items, section, { locale: 'en', unlabelled: 'Untitled' }, level).map((row) =>
      row.performances?.map((entry) => [entry.text, entry.languages]),
    );
  }
  expect(names(0)).toEqual([[], []]);
  expect(names(1)).toEqual([[['Sam Rivera', ['English']]], []]);
  expect(names(2)).toEqual(names(1));
});

test('part, performance kind, credited name and age stay on their exact appearance', () => {
  const work = gameSubjectRead(visualNovel.id);
  const performer = gameId(9);
  const scene = gameId(500);
  const other = gameId(501);
  const player = gameStatement('wdt:P161', performer, [
    gameSnak('wdt:P453', ONE),
    gameSnak('wdt:P1932', 'S. Rivera'),
    gameSnak('wdt:P518', scene),
    gameSnak('schema:inLanguage', 'en'),
  ]);
  const otherVoice = gameStatement('wdt:P725', performer, [
    gameSnak('wdt:P453', ONE),
    gameSnak('wdt:P518', other),
    gameSnak('rezics:spoilerLevel', { amount: '+2', unit: '1' }),
  ]);
  const performances = characterPerformances(
    {
      subject: { ...work.subject, statements: { 'wdt:P161': [player], 'wdt:P725': [otherVoice] } },
      related: { ...work.related, [scene]: { labels: { en: 'Chapter one' } } },
    },
    new Set([ONE]),
    'en',
  );
  const appearance = {
    ...relation(ONE, 'a', '+0'),
    statement: {
      ...gameStatement(characterProperty, ONE, [
        gameSnak('wdt:P518', scene),
        gameSnak('wdt:P3629', { amount: '+18', unit: 'http://www.wikidata.org/entity/Q577' }),
      ]),
      id: 'a',
    },
  };
  const item = {
    id: ONE,
    label: { text: 'Name', lang: undefined },
    summary: appearance.summary,
    statement: 'a',
    notes: [],
    gated: false,
    qualified: [{ property: 'wdt:P3831', text: '角色', subject: { id: 'role', label: '主要角色' } }],
  };
  const second = {
    ...appearance,
    statement: { ...gameStatement(characterProperty, ONE, [gameSnak('wdt:P518', other)]), id: 'b' },
  };
  const section = {
    ok: true as const,
    read,
    body: { relations: [appearance, second], characterPerformances: performances },
  };
  const value = { locale: 'zh-Hans', unlabelled: 'Untitled' };
  const items = [item, { ...item, statement: 'b' }];
  const [row, otherPart] = workCharacterRows(items, section, value, 2);
  expect(row?.role).toBe('main');
  expect(row?.facts[0]).toMatchObject({ property: 'wdt:P3629', values: [{ text: '18 岁' }] });
  expect(row?.performances).toMatchObject([
    { kind: 'actor', statement: player.id, creditedAs: 'S. Rivera', languages: ['English'], part: 'Chapter one' },
  ]);
  expect(row?.hasSpoilers).toBe(false);
  expect(otherPart?.hasSpoilers).toBe(true);
  expect(otherPart?.facts.some((fact) => fact.property === 'wdt:P3629')).toBe(false);
  expect(otherPart?.performances).toMatchObject([{ kind: 'voice', statement: otherVoice.id }]);
  expect(workCharacterRows(items, section, value, 0)[1]?.performances).toEqual([]);
  expect(workCharacterRows([{ ...item, summary: null }], section, value, 2)).toBeEmpty();
});

test('a profile keeps alternate names and linked traits, concealing gated statements and withheld targets', () => {
  const readProfile = gameSubjectRead(visualNovel.id);
  const trait = gameId(500);
  const withheld = gameId(501);
  const profile = characterProfileExcerpt(
    {
      ...readProfile,
      subject: {
        ...readProfile.subject,
        id: ONE,
        type: characterType,
        labels: { en: 'Cleo', ja: 'クレオ' },
        descriptions: { en: 'Station master' },
        aliases: { en: ['Clem'] },
        statements: {
          'schema:keywords': [
            gameStatement('schema:keywords', trait, [gameSnak('rezics:spoilerLevel', { amount: '+1', unit: '1' })]),
            gameStatement('schema:keywords', withheld),
          ],
        },
      },
      related: { [trait]: { labels: { en: 'Time traveller' } } },
    },
    'en',
  );
  const appearance = relation(ONE, 'a', '+0');
  const item: Item = {
    id: ONE,
    summary: appearance.summary,
    label: { text: 'Cleo', lang: undefined },
    statement: 'a',
    notes: [],
    gated: false,
  };
  const section = { ok: true as const, read, body: { relations: [appearance], characterProfiles: { [ONE]: profile } } };
  const at = (level: 0 | 1) => workCharacterRows([item], section, { locale: 'en', unlabelled: 'Untitled' }, level)[0]!;
  expect(at(0)).toMatchObject({
    hasSpoilers: true,
    original: 'クレオ',
    summary: { text: 'Station master' },
    facts: [{ property: 'schema:alternateName', values: [{ text: 'Clem' }] }],
  });
  const visible = at(1).facts.find((fact) => fact.property === 'schema:keywords')!;
  expect(visible.values).toHaveLength(1);
  expect(visible.values[0]?.text).toBe('Time traveller');
  expect(visible.values[0]?.href).toContain(trait);
});
