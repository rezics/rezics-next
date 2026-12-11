import { expect, test } from 'bun:test';
import {
  literaryReaderType,
  PAGE_GLOBAL_CONTEXT,
  planReads,
  platformRegistry,
  validateComposition,
} from '../src/index.ts';

const subject = '00000000-0000-8000-8000-000000000010';
const contextId = '00000000-0000-8000-8000-000000000070';
const realm = '00000000-0000-8000-8000-000000000020';
const document = {
  root: { props: {} },
  content: [
    { type: 'SubjectHeader', props: { id: 'header' } },
    { type: 'ThreadList', props: { id: 'discussion' } },
  ],
};
const threadReads = (page: Parameters<typeof planReads>[2]) =>
  Object.values(planReads(platformRegistry, document, page).reads).filter((read) => read.kind === 'subjectThreads');

test('the guarded Realm population supplies the publication place independently of factual context', () => {
  const [read] = threadReads({
    subject,
    context: { id: contextId, population: { kind: 'realm', id: realm, title: 'Readers' } },
  });
  expect(read).toEqual({ kind: 'subjectThreads', id: subject, threadKind: 'discussion', place: realm, limit: 5 });
});

test('the default and explicit Global populations both use the Global publication place', () => {
  for (const context of [undefined, { id: contextId, population: { kind: 'global' } }] as const) {
    const [read] = threadReads({ subject, ...(context ? { context } : {}) });
    expect(read).toEqual({
      kind: 'subjectThreads',
      id: subject,
      threadKind: 'discussion',
      place: PAGE_GLOBAL_CONTEXT,
      limit: 6,
    });
  }
});

test('authored thread and review nodes cannot override a publication place or choose a Board', () => {
  for (const type of ['ThreadList', 'ReviewList']) {
    for (const field of ['board', 'place']) {
      const content = [{ type, props: { id: 'list', [field]: realm } }];
      expect(validateComposition(platformRegistry, { root: document.root, content })).toEqual([
        { pointer: `/content/0/props/${field}`, code: 'invalid' },
      ]);
    }
  }
});

test('only admitted literary overviews widen the review read in either population', () => {
  const documentWithReviews = {
    ...document,
    content: [...document.content, { type: 'ReviewList', props: { id: 'reviews' } }],
  };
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
      { id: contextId, population: { kind: 'global' } },
      { id: contextId, population: { kind: 'realm', id: realm, title: 'Readers' } },
    ] as const) {
      const { nodes, reads } = planReads(platformRegistry, documentWithReviews, {
        subject,
        context,
        literaryReviewPreview,
      });
      const ordinaryLimit = context.population.kind === 'realm' ? 5 : 6;
      const place = context.population.kind === 'realm' ? realm : PAGE_GLOBAL_CONTEXT;
      expect(reads[nodes.discussion!]).toMatchObject({ limit: ordinaryLimit, place });
      expect(reads[nodes.reviews!]).toMatchObject({
        limit: expected ? 10 : ordinaryLimit,
        place,
      });
    }
  }
});
