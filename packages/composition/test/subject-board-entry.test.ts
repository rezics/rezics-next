import { expect, test } from 'bun:test';
import { literaryReaderType, PAGE_GLOBAL_CONTEXT, planReads, platformRegistry } from '../src/index.ts';

const subject = '00000000-0000-8000-8000-000000000010';
const board = '00000000-0000-8000-8000-000000000070';
const document = {
  root: { props: {} },
  content: [
    { type: 'SubjectHeader', props: { id: 'header' } },
    { type: 'ThreadList', props: { id: 'discussion' } },
  ],
};
const threadReads = (page: Parameters<typeof planReads>[2]) =>
  Object.values(planReads(platformRegistry, document, page).reads).filter((read) => read.kind === 'subjectThreads');

test('a supplied Board reaches the Subject threads read as its exact operand', () => {
  const [read] = threadReads({ subject, board });
  expect(read).toMatchObject({ kind: 'subjectThreads', id: subject, threadKind: 'discussion', board });
});

test('a page without a Board plans the unchanged Subject threads read', () => {
  const [read] = threadReads({ subject });
  expect(read).toBeDefined();
  expect(read).not.toHaveProperty('board');
});

test('only admitted literary overviews widen the review read in either population', () => {
  const documentWithReviews = {
    ...document,
    content: [...document.content, { type: 'ReviewList', props: { id: 'reviews' } }],
  };
  const realm = '00000000-0000-8000-8000-000000000020';
  for (const [type, bases, expected] of [
    ['schema:Book', [], true],
    ['schema:BookSeries', [], true],
    ['bf:Instance', [], true],
    ['example:Novel', ['schema:Book'], true],
    ['schema:VideoGame', ['schema:CreativeWork'], false],
    ['schema:Movie', ['schema:CreativeWork'], false],
  ] as const) {
    const literaryReviewPreview = literaryReaderType(type, bases);
    expect(literaryReviewPreview).toBe(expected);
    for (const context of [
      { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' } },
      { id: realm, population: { kind: 'realm', id: realm, title: 'Readers' } },
    ] as const) {
      const { nodes, reads } = planReads(platformRegistry, documentWithReviews, {
        subject,
        board,
        context,
        literaryReviewPreview,
      });
      const ordinaryLimit = context.population.kind === 'realm' ? 5 : 6;
      expect(reads[nodes.discussion!]).toMatchObject({ limit: ordinaryLimit });
      expect(reads[nodes.reviews!]).toMatchObject({
        limit: expected ? 10 : ordinaryLimit,
        place: context.id,
        board,
      });
    }
  }
});
