import { expect, test } from 'bun:test';
import { valueSchema } from '@rezics/definitions';
import { admitFilter, parseFilter } from '@rezics/filter';
import { digestA, digestB, freeText, reading, snak, stringQualifierFixture } from './string-qualifier-fixture.ts';

test('generic typed string qualifier equality admits every declared string under existing scalar constraints and preserves same statement native source values losslessly', async () => {
  const f = await stringQualifierFixture();
  try {
    const methodA = (await f.create([], 'skos:Concept')).id as string;
    const methodB = (await f.create([], 'skos:Concept')).id as string;
    const query = {
      statement: {
        property: 'ex:reading',
        in: ['A1'],
        qualifiers: [
          { property: 'ex:language', in: ['en', 'ja'] },
          { property: 'ex:digest', in: [digestA, digestB] },
          { property: 'ex:method', in: [methodA, methodB] },
          { property: 'ex:text', in: [freeText] },
        ],
      },
    };
    expect(admitFilter(parseFilter(query), f.release)).toEqual(query);
    const subject = await f.create([reading('en', digestA, methodA), reading('ja', digestB, methodB)]);
    const expected = (language: string, digest: string, method: string) => ({
      property: 'ex:reading',
      value: 'A1',
      facet: { kind: 'code' as const },
      qualifiers: [
        { property: 'ex:language', value: language },
        { property: 'ex:digest', value: digest },
        { property: 'ex:method', value: method },
        { property: 'ex:text', value: freeText },
      ],
    });
    expect((await f.read(subject.id)).subjects[0]!.statements).toEqual([
      expected('en', digestA, methodA),
      expected('ja', digestB, methodB),
    ]);
    const candidate = await f.adopt(subject.id, reading('zh-Hant', digestB, methodB));
    expect((await f.read(subject.id)).subjects[0]!.statements).toEqual([expected('zh-Hant', digestB, methodB)]);
    // The active release changes the qualifier datatype; extraction still uses each row's immutable release.
    const next = structuredClone(f.release);
    next.catalogue.version = '2';
    next.properties['ex:text'] = {
      ...next.properties['ex:text']!,
      datatype: 'monolingualtext',
      value: valueSchema('monolingualtext'),
    };
    await f.activate(next);
    expect((await f.read(subject.id)).subjects[0]!.statements).toEqual([expected('zh-Hant', digestB, methodB)]);
    await f.post(`/v1/subjects/${subject.id}/candidates/${candidate}:hide`, { reason: 'Withheld native evidence' });
    expect((await f.read(subject.id)).subjects[0]!.statements).toEqual([]);
  } finally {
    await f.close();
  }
});

test('native unknown and missing qualifier representations cannot certify complete absence', async () => {
  const f = await stringQualifierFixture();
  try {
    for (const property of ['ex:language', 'ex:digest', 'ex:method']) {
      const subject = await f.create([
        { ...snak('ex:reading', 'A1'), qualifiers: [{ property: { id: property }, value: { type: 'somevalue' } }] },
      ]);
      // Actual legacy ABI drops unknown snaks. This is an observed limitation, never a false proof under NOT.
      expect((await f.read(subject.id)).subjects[0]!.statements).toEqual([
        { property: 'ex:reading', value: 'A1', facet: { kind: 'code' } },
      ]);
    }
    const missing = await f.create([snak('ex:reading', 'A1')]);
    expect((await f.read(missing.id)).subjects[0]!.statements[0]!.qualifiers).toBeUndefined();
  } finally {
    await f.close();
  }
});
