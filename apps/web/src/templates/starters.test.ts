import { expect, test } from 'bun:test';
import { checkDocument } from '@rezics/document';
import { instantiateTemplate, isTemplateDefinition, templateBoards, templateKind } from '@rezics/document/templates';
import { starterDefinition } from './starters';

const id = '0192f3a0-6c1e-7b2a-9d4e-000000000004';
test('each board starter binds an editable Subject pool to its own board', () => {
  for (const layout of ['tier', 'reaction', 'grid', 'matrix', 'ranking'] as const) {
    const source = starterDefinition(layout, 'My layout');
    expect(isTemplateDefinition(source)).toBe(true);
    expect(templateKind(source)).toBe('board');
    const first = instantiateTemplate(source, { candidates: [id] });
    expect(templateBoards(first)[0]!.board.items[0]).toMatchObject({ subjectId: id, cell: -1 });
    expect(templateBoards(instantiateTemplate(source, {}))[0]!.board.items).toHaveLength(0);
  }
});
test('a short review accepts the displayed rating and remains an ordinary Post', () => {
  const source = starterDefinition('review', 'Short review');
  const rating = source.fields.find((field) => field.type === 'choice');
  if (rating?.type !== 'choice') throw new Error('Missing rating');
  expect(
    checkDocument(instantiateTemplate(source, { work: id, rating: rating.options[1], note: 'I liked the art.' })),
  ).toBe(true);
  expect(() => instantiateTemplate(source, { work: id, rating: 'other' })).toThrow();
});
