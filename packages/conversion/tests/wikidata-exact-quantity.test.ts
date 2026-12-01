import { expect, test } from 'bun:test';
import record from '../../../specs/fixtures/imports/wikidata/entity.json';
import { convertWikidata } from '../src/wikidata';

const subjectId = '00000000-0000-4000-8000-000000000001';
const pointer = '/claims/P6570';
type FixtureEntity = {
  id: string;
  lastrevid: number;
  claims: Record<string, Array<{ qualifiers?: Record<string, unknown[]>; [key: string]: unknown }>>;
};
function entity(qualifiers?: Record<string, unknown[]>) {
  const copy = structuredClone(record) as unknown as FixtureEntity;
  copy.claims.P6570 = [
    {
      type: 'statement',
      rank: 'normal',
      mainsnak: {
        snaktype: 'value',
        property: 'P6570',
        datatype: 'quantity',
        datavalue: { type: 'quantity', value: { amount: '+1450', unit: '1' } },
      },
      ...(qualifiers === undefined ? {} : { qualifiers }),
    },
  ];
  return copy;
}
function convert(source: ReturnType<typeof entity>) {
  return convertWikidata(
    { external_id: source.id, record_revision: String(source.lastrevid), record: source },
    { subjectId },
  );
}
const stringSnak = (property: string, value: string) => ({
  snaktype: 'value',
  property,
  datatype: 'string',
  datavalue: { type: 'string', value },
});

test('a retained real Wikidata revision keeps historical claim IDs and exact value evidence', async () => {
  const fixture = new URL('../../../specs/fixtures/imports/wikidata/Q76-2565156187.jsonl', import.meta.url);
  const source = (await Bun.file(fixture).json()) as FixtureEntity;
  const personClaim = source.claims.P31?.[0];
  expect(personClaim?.id).toMatch(/^q76\$/);

  const output = convert(source);
  const sourceUrl = 'https://www.wikidata.org/wiki/Q76?oldid=2565156187';
  expect(output.record_revision).toBe('2565156187');
  expect(output.sourceMetadata).toMatchObject({ license: 'CC0-1.0', url: sourceUrl });
  expect(output.normalizedRecord).toMatchObject({ claims: { P31: [{ id: personClaim?.id }] } });
  const statements = output.proposals.flatMap((command) => (command.op === 'propose' ? [command.statement] : []));
  expect(statements.find((statement) => statement.property.id === 'schema:birthDate')?.value).toMatchObject({
    type: 'value',
    content: { timezone: 0, before: 0, after: 0, precision: 11 },
  });
  const heights = statements.filter((statement) => statement.property.id === 'schema:height');
  expect(heights).toHaveLength(2);
  for (const height of heights) {
    expect(height.value).toMatchObject({
      type: 'value',
      content: { amount: expect.any(String), unit: expect.any(String) },
    });
    expect(height.references?.flatMap((reference) => reference.parts)).toContainEqual({
      property: { id: 'schema:url' },
      value: { type: 'value', content: sourceUrl },
    });
  }

  if (typeof personClaim?.id !== 'string') throw new Error('The fixture must retain the original statement ID');
  personClaim.id = personClaim.id.replace(/^q76\$/, 'q77$');
  expect(() => convert(source)).toThrow('Invalid Wikidata statement ID');
});

test('unqualified exact quantity remains an ordinary admitted conversion', () => {
  const output = convert(entity());
  const count = output.proposals.find(
    (command) => command.op === 'propose' && command.statement.property.id === 'schema:wordCount',
  );
  expect(count).toBeDefined();
  expect(output.diagnostics.filter((diagnostic) => diagnostic.pointer === pointer)).toEqual([]);
});

test('mapped but unadmitted qualifier withholds the whole exact quantity', () => {
  const output = convert(entity({ P1545: [stringSnak('P1545', '1')] }));
  expect(
    output.proposals.filter(
      (command) => command.op === 'propose' && command.statement.property.id === 'schema:wordCount',
    ),
  ).toEqual([]);
  expect(output.diagnostics.some((diagnostic) => diagnostic.pointer === pointer)).toBe(true);
});

test('unknown and unresolved item qualifiers withhold the whole exact quantity', () => {
  const unknown = convert(entity({ P459: [{ snaktype: 'somevalue', property: 'P459', datatype: 'wikibase-item' }] }));
  expect(
    unknown.proposals.filter(
      (command) => command.op === 'propose' && command.statement.property.id === 'schema:wordCount',
    ),
  ).toEqual([]);
  expect(unknown.diagnostics.some((diagnostic) => diagnostic.pointer === pointer)).toBe(true);

  const unresolved = convert(
    entity({ P518: [{ snaktype: 'somevalue', property: 'P518', datatype: 'wikibase-item' }] }),
  );
  expect(
    unresolved.proposals.filter(
      (command) => command.op === 'propose' && command.statement.property.id === 'schema:wordCount',
    ),
  ).toEqual([]);
  expect(unresolved.diagnostics.some((diagnostic) => diagnostic.pointer === pointer)).toBe(true);
});

test('unknown qualifier bodies are rejected without being read', () => {
  const source = entity();
  const qualifiers: Record<string, unknown[]> = {};
  Object.defineProperty(qualifiers, 'P459', {
    enumerable: true,
    get() {
      throw new Error('unknown qualifier body was read');
    },
  });
  source.claims.P6570![0]!.qualifiers = qualifiers;

  const output = convert(source);
  expect(
    output.proposals.filter(
      (command) => command.op === 'propose' && command.statement.property.id === 'schema:wordCount',
    ),
  ).toEqual([]);
  expect(output.diagnostics.some((diagnostic) => diagnostic.pointer === pointer)).toBe(true);
});

test('unknown qualifier rejection survives normalized-record serialization and reconversion', () => {
  const first = convert(entity({ P459: [{ snaktype: 'somevalue', property: 'P459', datatype: 'wikibase-item' }] }));
  const roundTripped = JSON.parse(JSON.stringify(first.normalizedRecord)) as ReturnType<typeof entity>;
  const second = convert(roundTripped);

  expect(
    second.proposals.filter(
      (command) => command.op === 'propose' && command.statement.property.id === 'schema:wordCount',
    ),
  ).toEqual([]);
  expect(second.diagnostics.some((diagnostic) => diagnostic.pointer === pointer)).toBe(true);
});

test('established nonmeasurement output remains unchanged by exact qualifier rejection', () => {
  const plain = convert(entity());
  const withRejectedMeasurement = convert(
    entity({ P459: [{ snaktype: 'somevalue', property: 'P459', datatype: 'wikibase-item' }] }),
  );
  const ordinary = (output: ReturnType<typeof convert>) =>
    output.proposals.flatMap((command) =>
      command.op === 'propose' && command.statement.property.id !== 'schema:wordCount' ? [command.statement] : [],
    );
  expect(ordinary(withRejectedMeasurement)).toEqual(ordinary(plain));
});
