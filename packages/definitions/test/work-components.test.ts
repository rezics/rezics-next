import { expect, test } from 'bun:test';
import { bundledRelease as release } from '../src/bundled.ts';
import { checkSubjectInput, checkStatementInput } from '../src/validate.ts';

const id = (n: number) => '01939240-28a1-7c61-870c-' + String(n).padStart(12, '0');
const value = (key: string, content: unknown) => ({ property: { id: key }, value: { type: 'value', content } });
const source = [{ parts: [value('schema:citation', id(1)), value('rezics:chapterLocator', 'Festival cut')] }];
const named = (type: string, statements: Record<string, unknown[]> = {}) => ({
  type,
  labels: { en: 'North Quay' },
  statements,
});

test('a season may belong to a series, while a special can bypass the season', () => {
  const statement = { ...value('schema:isPartOf', id(2)), references: source };
  for (const type of ['schema:TVSeason', 'schema:Episode']) {
    const create = checkSubjectInput(named(type, { 'schema:isPartOf': [statement] }), release);
    const propose = checkStatementInput(statement, release, { holderType: type });
    for (const checked of [create, propose]) {
      expect(checked.violations).toEqual([]);
      expect(checked.targets.find((entry) => entry.id === id(2))?.targets).toEqual(
        type === 'schema:TVSeason' ? ['schema:TVSeries'] : ['schema:TVSeason', 'schema:TVSeries'],
      );
    }
  }
});

test('two placements of one recording keep their own time and credit without a URL or audio', () => {
  const key = 'rezics:usesMusic';
  const use = (n: number, time: string) => ({
    ...value(key, id(2)),
    qualifiers: [
      value('schema:position', String(n)),
      value('wdt:P642', id(20 + n)),
      value('rezics:musicUse', n === 1 ? 'opening' : 'insert'),
      value('rezics:timecode', time),
      value('wdt:P1932', 'North Quay Quartet'),
      value('rezics:versionConstraint', 'Festival cut'),
    ],
    references: source,
  });
  const earlier = use(1, '00:15');
  const later = use(2, '14:20');
  const result = checkSubjectInput(named('schema:Episode', { [key]: [earlier, later] }), release);
  expect(result.violations).toEqual([]);
  expect(result.targets.filter((target) => target.id === id(2))).toHaveLength(2);
  for (const duplicate of ['wdt:P642', 'rezics:musicUse', 'schema:position']) {
    const qualifiers = [...later.qualifiers, earlier.qualifiers.find((q) => q.property.id === duplicate)!];
    expect(checkStatementInput({ ...later, qualifiers }, release).violations).toContainEqual({
      pointer: '/statement/qualifiers/6/property/id',
      code: 'out_of_range',
    });
  }
});

test('component identity and citation survive the absence of every delivery field', () => {
  const quoteTargets = release.properties['schema:about']!.targets!;
  for (const type of [
    'rezics:VideoWork',
    'rezics:Scene',
    'rezics:Performance',
    'rezics:DocumentWork',
    'rezics:RecipeStep',
    'rezics:SoftwareComponent',
    'rezics:GameEnding',
    'rezics:GameRoute',
    'rezics:GameQuest',
    'rezics:GameLevel',
    'rezics:GameEdition',
    'rezics:GameBundle',
    'schema:Recipe',
    'schema:SoftwareApplication',
    'rezics:AIModelRelease',
  ]) {
    expect(checkSubjectInput(named(type), release).violations).toEqual([]);
    expect(quoteTargets.some((target) => type === target || release.types[type]!.bases.includes(target))).toBe(true);
  }
  expect(release.properties['schema:citation']!.targets).toEqual(quoteTargets);
  const gallery = {
    ...value('rezics:galleryVideo', id(2)),
    qualifiers: [value('rezics:galleryVideoPurpose', 'opening')],
    references: source,
  };
  expect(checkStatementInput(gallery, release).targets[0]?.targets).toEqual(['rezics:VideoWork']);
  expect(
    checkStatementInput({ ...gallery, value: { type: 'value', content: 'https://example.org/teaser' } }, release)
      .violations.length,
  ).toBeGreaterThan(0);
});

test('a game release can feature the same video in two separately ordered placements', () => {
  const entry = (n: number, role: string) => ({
    ...value('rezics:galleryVideo', id(2)),
    qualifiers: [
      value('schema:position', String(n)),
      value('wdt:P642', id(10 + n)),
      value('rezics:galleryVideoPurpose', role),
    ],
    references: source,
  });
  const result = checkSubjectInput(
    named('wd:Q20631656', {
      'rezics:galleryVideo': [entry(1, 'demo'), entry(2, 'gameplay')],
    }),
    release,
  );
  expect(result.violations).toEqual([]);
  expect(result.targets.filter((target) => target.id === id(2))).toHaveLength(2);
});

test('chapter type belongs to one placement and a published reading selects at most one placement', () => {
  const kind = value('rezics:chapterKind', id(5));
  const chapter = {
    ...value('rezics:chapter', id(2)),
    qualifiers: [value('schema:position', '1600'), value('wdt:P642', id(3)), kind],
    references: source,
  };
  const reading = {
    ...value('rezics:hostedChapter', '/en/books/example/read'),
    qualifiers: [value('rezics:chapterPlacement', id(7))],
    references: source,
  };
  const result = checkSubjectInput(
    named('schema:Book', {
      'rezics:chapter': [chapter, { ...chapter, qualifiers: [value('schema:position', '16')] }],
    }),
    release,
  );
  expect(result.violations).toEqual([]);
  expect(result.targets.find((target) => target.id === id(5))?.targets).toEqual(['skos:Concept']);
  expect(checkStatementInput(reading, release).violations).toEqual([]);
  for (const statement of [chapter, reading]) {
    const qualifiers = [...statement.qualifiers, statement.qualifiers.at(-1)!];
    expect(checkStatementInput({ ...statement, qualifiers }, release).violations).toContainEqual({
      pointer: `/statement/qualifiers/${statement.qualifiers.length}/property/id`,
      code: 'out_of_range',
    });
  }
});
