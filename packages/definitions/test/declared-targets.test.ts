import { expect, test } from 'bun:test';
import { compileCatalogue } from '../src/compile.ts';

const prefixes = { linkml: 'https://w3id.org/linkml/', ex: 'https://example.org/' };

const classes = {
  Thing: { abstract: true, class_uri: 'ex:Thing' },
  Agent: { abstract: true, is_a: 'Thing' },
  Group: { abstract: true, is_a: 'Agent', class_uri: 'ex:Group' },
  Staff: { is_a: 'Group', class_uri: 'ex:Staff' },
  Person: { is_a: 'Agent', class_uri: 'ex:Person' },
  Work: { abstract: true, is_a: 'Thing', class_uri: 'ex:Work' },
  Book: { is_a: 'Work', class_uri: 'ex:Book' },
};

const slots = {
  focus: { slot_uri: 'ex:focus', range: 'Thing', annotations: { datatype: 'wikibase-item' } },
  member: { slot_uri: 'ex:member', range: 'Agent', annotations: { datatype: 'wikibase-item' } },
  about: { slot_uri: 'ex:about', range: 'Work', annotations: { datatype: 'wikibase-item' } },
  credit: {
    slot_uri: 'ex:credit',
    any_of: [{ range: 'Book' }, { range: 'Person' }],
    annotations: { datatype: 'wikibase-item' },
  },
};

const labels = {
  types: { 'ex:Staff': 'staff', 'ex:Person': 'person', 'ex:Book': 'book' },
  properties: { 'ex:focus': 'focus', 'ex:member': 'member', 'ex:about': 'about', 'ex:credit': 'credit' },
};

function input(novel = false) {
  const imported = ['linkml:types', 'core', ...(novel ? ['novel'] : [])];
  const schemas: Record<string, string> = {
    'fixture.yaml': JSON.stringify({
      id: 'https://example.org/catalogue/fixture',
      name: 'fixture',
      version: '1.0.0',
      prefixes,
      imports: imported,
    }),
    'core.yaml': JSON.stringify({
      id: 'https://example.org/catalogue/core',
      name: 'core',
      version: '1.0.0',
      prefixes,
      default_range: 'string',
      imports: ['linkml:types'],
      classes,
      slots,
    }),
  };
  const presentation: Record<string, string> = { 'core/en': JSON.stringify(labels) };
  if (novel) presentation['novel/en'] = JSON.stringify({ types: { 'ex:Novel': 'novel' } });
  if (novel)
    schemas['novel.yaml'] = JSON.stringify({
      id: 'https://example.org/catalogue/novel',
      name: 'novel',
      version: '1.0.0',
      prefixes,
      imports: ['linkml:types', 'core'],
      classes: { Novel: { is_a: 'Book', class_uri: 'ex:Novel' } },
    });
  return { root: 'fixture.yaml', schemas, presentation };
}

test('a new vertical inherits a declared range without widening existing targets', async () => {
  const first = await compileCatalogue(input());
  expect(first.properties['ex:focus']!.targets).toEqual(['ex:Thing']);
  expect(first.properties['ex:member']!.targets).toEqual(['ex:Group', 'ex:Person']);
  expect(first.properties['ex:about']!.targets).toEqual(['ex:Work']);
  expect(first.properties['ex:credit']!.targets).toEqual(['ex:Book', 'ex:Person']);

  const second = await compileCatalogue(input(true));
  expect(second.types['ex:Book']!.labels.en).toBe('book');
  expect(second.types['ex:Novel']!.labels.en).toBe('novel');
  for (const [key, property] of Object.entries(first.properties))
    expect(second.properties[key]!.targets, key).toEqual(property.targets);
});

test('one locale may span verticals without defining a term twice', async () => {
  const duplicate = input(true);
  duplicate.presentation['novel/en'] = JSON.stringify({ types: { 'ex:Novel': 'novel', 'ex:Book': 'duplicate' } });
  await expect(compileCatalogue(duplicate)).rejects.toMatchObject({
    violations: expect.arrayContaining([
      expect.objectContaining({
        file: 'presentation/novel/en',
        pointer: '/types/ex:Book',
        code: 'duplicate',
      }),
    ]),
  });
});
