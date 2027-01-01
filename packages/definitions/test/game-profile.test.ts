import { admitFilter, parseFilter } from '@rezics/filter';
import { expect, test } from 'bun:test';
import { bundledRelease } from '../src/bundled.ts';
import { checkStatementInput, checkSubjectInput } from '../src/validate.ts';
import { readInventory } from './support/inventory.ts';

const workFacets = [
  'schema:gamePlatform',
  'schema:genre',
  'schema:keywords',
  'schema:datePublished',
  'wdt:P408',
  'schema:numberOfPlayers',
];

type Mapping = {
  status: 'existing' | 'proposed' | 'omitted';
  term?: string;
  on?: string;
  reason?: string;
  profile?: Mapping;
  value?: Mapping;
  qualifiers?: Record<string, Mapping>;
};
type Inventory = {
  infobox: { id: string; fields: { id: string; mapping: Mapping }[] }[];
  enumerations: { id: string; values: { id: number | string; mapping: Mapping }[] }[];
};

function expectBundledOrOmitted(mapping: Mapping) {
  if (mapping.status === 'omitted') {
    expect(mapping.reason?.trim().length).toBeGreaterThan(15);
    expect(mapping.term).toBeUndefined();
  } else {
    expect(mapping.status).toBe('existing');
    expect(mapping.term).toBeDefined();
    expect(mapping.on).toBeDefined();
    const type = bundledRelease.types[mapping.on!];
    expect(type).toBeDefined();
    const properties = type!.properties;
    expect(
      mapping.term === mapping.on ||
        properties.includes(mapping.term!) ||
        properties.some((property) => bundledRelease.properties[property]?.qualifiers.includes(mapping.term!)),
    ).toBe(true);
  }
  if (mapping.profile) expectBundledOrOmitted(mapping.profile);
  if (mapping.value) expectBundledOrOmitted(mapping.value);
  for (const qualifier of Object.values(mapping.qualifiers ?? {})) expectBundledOrOmitted(qualifier);
}

test('a game, its releases by platform and language and its add-ons are catalogue profiles', () => {
  const { types, properties } = bundledRelease;
  const game = types['schema:VideoGame'];
  const release = types['wd:Q20631656'];
  const addOn = types['wd:Q209163'];
  expect(game?.mappings).toContain('wd:Q7889');
  expect(addOn?.mappings).toContain('wd:Q209163');

  const shared = [
    'schema:abstract',
    'schema:alternateName',
    'schema:author',
    'schema:character',
    'schema:contributor',
    'schema:datePublished',
    'schema:director',
    'schema:gamePlatform',
    'schema:genre',
    'schema:illustrator',
    'schema:inLanguage',
    'schema:keywords',
    'schema:musicBy',
    'schema:publisher',
    'wdt:P178',
    'wdt:P179',
    'wdt:P5732',
    'wdt:P725',
  ];
  for (const type of [game, addOn]) {
    expect(type?.properties).toEqual(expect.arrayContaining(shared));
    expect(type?.facets).toEqual(expect.arrayContaining(workFacets));
    expect(type?.bases).toContain('schema:CreativeWork');
  }
  expect(game?.facets).toEqual(expect.arrayContaining(['wdt:P179', 'rezics:stylisticallyComparableTo']));
  expect(addOn?.properties).toContain('wdt:P8646');
  expect(addOn?.facets).toContain('wdt:P8646');
  expect(release?.properties).toEqual(
    expect.arrayContaining([
      'schema:exampleOfWork',
      'schema:gamePlatform',
      'schema:inLanguage',
      'schema:datePublished',
      'schema:publisher',
      'wdt:P178',
      'wdt:P2899',
      'wdt:P31',
      'wdt:P437',
    ]),
  );
  expect(release?.facets).toEqual(
    expect.arrayContaining(['schema:gamePlatform', 'schema:datePublished', 'schema:exampleOfWork']),
  );
  expect(properties['wdt:P1889']?.targets).toEqual(['schema:VideoGame']);
  expect(properties['wdt:P2899']).toMatchObject({
    datatype: 'quantity',
    units: ['http://www.wikidata.org/entity/Q577'],
  });
  for (const classification of ['wdt:P31', 'wdt:P437'])
    expect(properties[classification]).toMatchObject({ datatype: 'wikibase-item', multivalued: true });
  expect(properties['schema:gamePlatform']).toMatchObject({
    datatype: 'wikibase-item',
    multivalued: true,
    mappings: ['wd:P400'],
    targets: ['skos:Concept'],
  });
  expect(properties['schema:inLanguage']).toMatchObject({ datatype: 'string', multivalued: true });
  expect(properties['wdt:P408']).toMatchObject({ datatype: 'wikibase-item', mappings: ['wd:P408'] });
  expect(properties['schema:numberOfPlayers']).toMatchObject({
    datatype: 'quantity',
    mappings: ['wd:P1873'],
    minimum: 1,
    units: ['1'],
  });
  expect(properties['wdt:P8646']).toMatchObject({ datatype: 'wikibase-item', mappings: ['wd:P8646'] });
  expect(properties['wdt:P8646']?.targets).toEqual(expect.arrayContaining(['schema:VideoGame']));
  for (const credit of [
    'schema:author',
    'schema:contributor',
    'schema:director',
    'schema:illustrator',
    'schema:musicBy',
    'schema:publisher',
    'wdt:P178',
    'wdt:P725',
  ])
    expect(properties[credit]?.qualifiers).toEqual(
      expect.arrayContaining(['wdt:P1932', 'schema:position', 'wdt:P3831']),
    );
});

const id = (n: number) => '01939240-28a1-7c61-870c-' + String(n).padStart(12, '0');
const fact = (key: string, content: string) => ({ property: { id: key }, value: { type: 'value', content } });
const references = [{ parts: [fact('schema:citation', id(3))] }];
const create = (type: string, statements: Record<string, unknown[]>) =>
  checkSubjectInput({ type, labels: { en: 'North Quay' }, statements }, bundledRelease);

test('one game accepts multiple genres and both work IDs, while the release keeps its own ID', () => {
  const vndb = 'wdt:P3180';
  const game = create('schema:VideoGame', {
    'wdt:P5732': [fact('wdt:P5732', '123')],
    [vndb]: [fact(vndb, 'v123')],
    'schema:genre': [fact('schema:genre', id(1)), fact('schema:genre', id(2))],
  });
  expect(game.violations).toEqual([]);
  expect(create('wd:Q20631656', { [vndb]: [fact(vndb, 'r123')] }).violations).toEqual([]);
  for (const [holderType, misplaced] of [
    ['schema:VideoGame', 'r123'],
    ['wd:Q20631656', 'v123'],
  ] as const) {
    const statement = { ...fact(vndb, misplaced), references };
    expect(create(holderType, { [vndb]: [statement] }).violations).toContainEqual({
      pointer: '/statements/wdt:P3180/0/value/content',
      code: 'invalid_format',
    });
    expect(checkStatementInput(statement, bundledRelease, { holderType }).violations).toContainEqual({
      pointer: '/statement/value/content',
      code: 'invalid_format',
    });
  }
});

test('only a game release can name multiple distinct games or add-ons as its works', () => {
  const key = 'schema:exampleOfWork';
  const holderType = 'wd:Q20631656';
  const first = fact(key, id(1));
  const both = { [key]: [first, fact(key, id(2))] };
  const release = create(holderType, both);
  expect(release.violations).toEqual([]);
  expect(release.targets.map((target) => target.id)).toEqual([id(1), id(2)]);
  const proposal = checkStatementInput({ ...first, references }, bundledRelease, { holderType });
  expect(proposal.violations).toEqual([]);
  const parents = ['schema:VideoGame', 'wd:Q209163'];
  expect(proposal.targets.find((target) => target.id === id(1))?.targets).toEqual(parents);
  for (const target of release.targets) expect(target.targets).toEqual(parents);
  for (const invalid of [create(holderType, { [key]: [first, first] }), create('bf:Instance', both)]) {
    expect(invalid.violations).toContainEqual({ pointer: '/statements/schema:exampleOfWork/1', code: 'out_of_range' });
  }
});

test('independent servers can share a game and remain discoverable with incomplete connection details', () => {
  const game = '018f0000-0000-7000-8000-00a000000001';
  const link = { 'schema:game': [fact('schema:game', game)] };
  const address = (...hosts: string[]) => ({
    'rezics:serverAddress': hosts.map((host) => fact('rezics:serverAddress', host)),
  });
  const server = (name: string, statements: object) =>
    checkSubjectInput({ type: 'schema:GameServer', labels: { en: name }, statements }, bundledRelease);
  const north = server('North', {
    ...link,
    ...address('north.example:25565'),
    'rezics:serverRegion': [fact('rezics:serverRegion', 'EU West')],
    'rezics:serverVersion': [fact('rezics:serverVersion', '1.21.x')],
  });
  const south = server('South', { ...link, ...address('[2001:db8::1]') });
  for (const entry of [north, south, server('West', link)]) {
    expect(entry.violations).toEqual([]);
    expect(entry.targets).toEqual([
      { pointer: '/statements/schema:game/0/value/content', id: game, targets: ['schema:VideoGame'] },
    ]);
  }
  expect(server('East', address('east.example'))).toEqual({ violations: [], targets: [] });
  expect(server('Shared', address('a.example', 'b.example')).violations).toContainEqual({
    pointer: '/statements/rezics:serverAddress/1',
    code: 'out_of_range',
  });
  for (const invalid of ['user@north.example', 'https://north.example/invite']) {
    expect(server('North', address(invalid)).violations).toContainEqual({
      pointer: '/statements/rezics:serverAddress/0/value/content',
      code: 'invalid_format',
    });
  }

  const conditions = [
    { statement: { property: 'schema:game', in: [game] } },
    { statement: { property: 'rezics:serverRegion', in: ['EU West'] } },
    { statement: { property: 'rezics:serverVersion', in: ['1.21.x'] } },
  ];
  const filter = parseFilter({ and: [{ saved: 'game/servers' }, ...conditions] });
  expect(admitFilter(filter, bundledRelease)).toEqual({
    and: [{ type: { in: ['schema:GameServer'] } }, ...conditions],
  });
});

test('Bangumi game fields are bundled or omitted with a reason', () => {
  const data = readInventory<Inventory>('bangumi');
  const subject = data.enumerations.find(({ id }) => id === 'subject.type')!;
  expectBundledOrOmitted(subject.values.find(({ id }) => String(id) === '4')!.mapping);
  const platforms = data.enumerations.find(({ id }) => id === 'platform.game')!;
  expect(platforms.values.length).toBeGreaterThan(0);
  for (const { mapping } of platforms.values) expectBundledOrOmitted(mapping);
  for (const id of ['Game', 'doujinGame']) {
    const template = data.infobox.find((entry) => entry.id === id)!;
    expect(template.fields.length).toBeGreaterThan(0);
    for (const { mapping } of template.fields) expectBundledOrOmitted(mapping);
  }
});

test('a release can document a local pair for one platform and session in one bounded Search leaf', () => {
  const condition = {
    and: [
      { type: { in: ['wd:Q20631656'] } },
      {
        statement: {
          property: 'rezics:gamePlayMode',
          in: ['local-coop'],
          qualifiers: [
            { property: 'schema:minValue', range: { type: 'quantity', unit: '1', lte: '2' } },
            { property: 'schema:numberOfPlayers', range: { type: 'quantity', unit: '1', gte: '2' } },
            {
              property: 'rezics:gameSessionMinutes',
              range: {
                type: 'quantity',
                unit: 'http://www.wikidata.org/entity/Q7727',
                lte: '30',
              },
            },
            { property: 'schema:gamePlatform', in: ['018f0000-0000-7000-8000-00a000000009'] },
          ],
        },
      },
    ],
  };
  expect(admitFilter(parseFilter(condition), bundledRelease)).toEqual(condition);
});
