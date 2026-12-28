import { expect, test } from 'bun:test';
import { parseFilter, validateFilter } from '@rezics/filter';
import { sharedCopyTypes } from './support/library-profiles.ts';
import { bundledRelease as release } from '../src/bundled.ts';
import { checkStatementInput, checkSubjectInput } from '../src/validate.ts';

const property = 'rezics:distributedOn';
const platform = '0193cb00-0001-7000-8000-000000000001';
const region = '0193cb00-0001-7000-8000-000000000002';
const part = (id: string, content: string) => ({ property: { id }, value: { type: 'value', content } });
const listing = {
  ...part(property, platform),
  references: [{ parts: [part('schema:url', 'https://publisher.example/works')] }],
  qualifiers: [
    part('rezics:market', region),
    part('rezics:platformItemId', 'vol-3'),
    part('schema:inLanguage', 'ja'),
    part('rezics:purchaseUrl', 'https://shop.example/books/3'),
  ],
};

test('the same platform can be discovered on different media without conflating runtime support or publisher', () => {
  expect(release.properties[property]).toMatchObject({
    multivalued: true,
    targets: ['rezics:Platform'],
    relation: { inverse: 'rezics:distributes', slotKey: 'rezics:market' },
  });
  expect(release.properties['schema:gamePlatform']?.targets).toEqual(['skos:Concept']);
  expect(release.properties['rezics:operatedBy']?.targets).toEqual(['schema:Organization']);
  expect(release.properties['rezics:clientOf']?.targets).toEqual(['rezics:Platform']);
  for (const type of [
    'schema:Book',
    'bf:Instance',
    'schema:VideoGame',
    'wd:Q20631656',
    'schema:MusicRecording',
    'rezics:AIModel',
    'rezics:AIModelRelease',
    'schema:SoftwareApplication',
  ]) {
    const input = { type, labels: { en: 'Night' }, statements: { [property]: [listing] } };
    const { violations, targets } = checkSubjectInput(input, release);
    expect(violations, type).toEqual([]);
    expect(targets.map(({ id }) => id)).toEqual([platform, region]);
    expect(release.types[type]?.facets).toContain(property);
    expect(
      validateFilter({ and: [{ type: { in: [type] } }, { statement: { property, in: [platform] } }] }, release),
    ).toEqual([]);
  }
});

test('a listing may omit a purchase action, but its URL and market are unambiguous when supplied', () => {
  expect(checkStatementInput({ ...listing, qualifiers: [] }, release).violations).toEqual([]);
  for (const extra of [listing.qualifiers[0], listing.qualifiers[3]]) {
    const copy = { ...listing, qualifiers: [...listing.qualifiers, extra] };
    expect(checkStatementInput(copy, release).violations).toContainEqual({
      pointer: '/statement/qualifiers/4/property/id',
      code: 'out_of_range',
    });
  }
  for (const url of ['http://shop.example/x', 'https://seller@shop.example', 'https:///shop.example']) {
    const bad = { ...listing, qualifiers: [part('rezics:purchaseUrl', url)] };
    expect(checkStatementInput(bad, release).violations).toContainEqual({
      pointer: '/statement/qualifiers/0/value/content',
      code: 'invalid_format',
    });
  }
});

test('every listed medium supports private copies without invented progress or a platform fallback', () => {
  const copyOnly: string[] = [];
  const scopes = Object.values(release.filters ?? {}).map(({ filter }) => parseFilter(filter));
  for (const [id, type] of Object.entries(release.types)) {
    if (!type.properties.includes(property)) continue;
    // A site can start from a neutral scope, then select the platform in a TypeList.
    expect(
      scopes.some((filter) => 'type' in filter && filter.type.in.includes(id)),
      id,
    ).toBe(true);
    const profile = release.libraryProfiles![type.library!.profileId]!;
    const digital = profile.copies?.kinds.find((kind) => kind.id === 'digital');
    expect(
      digital?.statuses.map((status) => status.id),
      id,
    ).toContain('owned');
    if (profile.id === 'catalogue.copies') copyOnly.push(id);
  }
  expect(copyOnly.sort()).toEqual([...sharedCopyTypes].sort());
  expect(release.libraryProfiles!['catalogue.copies']!.copies).toEqual(
    release.libraryProfiles!['book.reading']!.copies,
  );
  const music = release.libraryProfiles!['music.release']!;
  expect(release.types['schema:MusicRelease']!.library).toEqual({ profileId: music.id });
  const [physical, digital] = release.libraryProfiles!['catalogue.copies']!.copies!.kinds;
  expect(music).toEqual({
    id: 'music.release',
    copies: { kinds: [{ ...physical, condition: 'physical-v1' }, digital] },
  });
  expect(release.types['rezics:Platform']!.library).toBeUndefined();
  expect(release.types['schema:MediaObject']!.library).toBeUndefined();
});
