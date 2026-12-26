import { expect, test } from 'bun:test';
import { bundledRelease } from '../src/bundled.ts';
import { valueSchema } from '../src/index.ts';
import { checkStatementInput, checkSubjectInput } from '../src/validate.ts';

const holders = ['bf:Instance', 'schema:Book'];
const counts = ['rezics:characterCount', 'schema:wordCount', 'rezics:chapterCount'];
const count = (id: string, amount: string) => ({
  property: { id },
  value: { type: 'value', content: { amount, unit: '1' } },
  references: [],
});
const subject = (type: string, statements: Record<string, unknown[]>) =>
  checkSubjectInput({ type, labels: { zh: '渡口' }, statements }, bundledRelease).violations;

test('only books and editions admit the three independent count fields for editing and filtering', () => {
  for (const id of counts) {
    const property = bundledRelease.properties[id]!;
    expect(property).toMatchObject({
      datatype: 'quantity',
      multivalued: false,
      minimum: 0,
      units: ['1'],
      qualifiers: [],
      mappings: id === 'schema:wordCount' ? ['wd:P6570'] : [],
    });
    expect(property.value).toEqual(valueSchema('quantity', { exact: true, integer: true, units: ['1'] }));
    for (const field of ['properties', 'facets'] as const) {
      const admitted = Object.entries(bundledRelease.types)
        .filter(([, type]) => type[field].includes(id))
        .map(([type]) => type)
        .sort();
      expect(admitted, id + ' ' + field).toEqual(holders);
    }
  }
});

test('ordinary creation and both stages of a correction allow uncited counts, including zero', () => {
  const statements = {
    'rezics:characterCount': [count('rezics:characterCount', '+1400000')],
    'schema:wordCount': [count('schema:wordCount', '+920000')],
    'rezics:chapterCount': [count('rezics:chapterCount', '+100')],
  };
  for (const type of holders) {
    expect(subject(type, statements)).toEqual([]);
    for (const id of counts) {
      const zero = count(id, '+0');
      expect(subject(type, { [id]: [zero] })).toEqual([]);
      expect(subject(type, { [id]: [zero, count(id, '+1')] })).toContainEqual({
        pointer: `/statements/${id}/1`,
        code: 'out_of_range',
      });
      expect(checkStatementInput(zero, undefined).violations).toEqual([]);
      expect(checkStatementInput(zero, bundledRelease, { holderType: type }).violations).toEqual([]);
      for (const state of ['somevalue', 'novalue']) {
        const missing = { property: { id }, value: { type: state } };
        expect(checkStatementInput(missing, bundledRelease, { holderType: type }).violations).toEqual([]);
        expect(missing.value).toEqual({ type: state });
      }
    }
  }
});

test('optional citations still validate and unrelated quantities keep their proposal rules', () => {
  for (const id of counts) {
    const entry = count(id, '+1400000');
    const page = {
      property: { id: 'schema:url' },
      value: { type: 'value', content: 'https://publisher.example/book' },
    };
    const cited = { ...entry, references: [{ parts: [page] }] };
    expect(checkStatementInput(cited, bundledRelease).violations).toEqual([]);
    expect(checkStatementInput({ ...entry, references: [{ parts: [] }] }, bundledRelease).violations).toContainEqual({
      pointer: '/statement/references/0/parts',
      code: 'out_of_range',
    });
    for (const amount of ['-1', '+99.5'])
      expect(checkStatementInput(count(id, amount), bundledRelease).violations).not.toEqual([]);
  }
  for (const release of [undefined, bundledRelease])
    expect(checkStatementInput(count('schema:numberOfPages', '+240'), release).violations).toContainEqual({
      pointer: '/statement/references',
      code: 'required',
    });
});
