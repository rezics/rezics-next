import { expect, test } from 'bun:test';
import { documentText, subjectExtension } from '@rezics/document';
import { instantiateTemplate, isTemplateDefinition, templateBoards, templateKind } from '@rezics/document/templates';
import { starterDefinition } from './starters';

const id = '0192f3a0-6c1e-7b2a-9d4e-000000000004';
test('each board starter binds an editable Subject pool to its own board', () => {
  for (const layout of ['tier', 'reaction', 'grid', 'matrix', 'ranking'] as const) {
    const source = starterDefinition(layout, 'My layout');
    expect(isTemplateDefinition(source)).toBe(true);
    expect(templateKind(source)).toBe('board');
    const first = instantiateTemplate(source, { candidates: [id] });
    const { board } = templateBoards(first)[0]!;
    expect(board.kind).toBe(layout === 'reaction' ? 'tier' : layout);
    if (board.kind === 'tier') expect(board.rows).toHaveLength(layout === 'reaction' ? 3 : 5);
    expect(board.items[0]).toMatchObject({ subjectId: id, cell: -1 });
    expect(templateBoards(instantiateTemplate(source, {}))[0]!.board.items).toHaveLength(0);
  }
});
test('a short review accepts the displayed rating and remains an ordinary Post', () => {
  const source = starterDefinition('review', 'Short review');
  const rating = source.fields.find((field) => field.type === 'choice');
  if (rating?.type !== 'choice') throw new Error('Missing rating');
  const selected = rating.options[1]!;
  const note = 'I liked the art.';
  const review = structuredClone(instantiateTemplate(source, { work: id, rating: selected, note }));
  const text = documentText(review);
  expect(text).toContain(selected);
  expect(text).toContain(note);
  const inline = review.doc.content!.flatMap((block) => block.content ?? []);
  expect(inline.map(subjectExtension)).toContainEqual({ subjectId: id });
  expect(() => instantiateTemplate(source, { work: id, rating: 'other' })).toThrow();
});
