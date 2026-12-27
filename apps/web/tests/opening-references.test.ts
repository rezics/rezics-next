import { expect, test } from 'bun:test';
import { changeOpeningLinks, matchesOpening, openingReferenceSource } from '../src/threads/opening-references';
import type { ReadingPage } from '../src/threads/thread-page';
import { recordedReadingPage } from './thread-reading-fixture';

const id = (n: number) => '0193af62-81f1-734c-807e-' + String(n).padStart(12, '0');

function original(subjectIds: string[], primarySubjectId: string | null): ReadingPage {
  const page = recordedReadingPage();
  const post = page.thread.firstPost;
  if (post.availability !== 'available') throw new Error('Expected an available opening');
  return {
    ...page,
    thread: { ...page.thread, subjectIds, firstPost: { ...post, subjectIds } },
    viewer: { kind: 'account', id: page.thread.authorId },
    openingReferences: { revisionId: post.revisionId, primarySubjectId },
  };
}

test('a question, first slot and preview cannot confer edit authority or establish a primary', () => {
  const page = original([id(1), id(2)], null);
  const { openingReferences: proof, ...absent } = page;
  if (!proof || page.thread.firstPost.availability !== 'available') throw new Error('Expected a source');
  const post = page.thread.firstPost;
  const thread = { ...page.thread, question: true as const };
  expect(openingReferenceSource({ ...absent, thread })).toBeUndefined();
  const source = openingReferenceSource({ ...page, thread })!;
  const delegated = {
    ...thread,
    publishedByDelegate: true as const,
    firstPost: { ...post, publishedByDelegate: true as const },
  };
  expect(openingReferenceSource({ ...absent, thread: delegated })).toBeUndefined();
  expect(openingReferenceSource({ ...page, thread: delegated })).toEqual(source);
  expect(matchesOpening(source, delegated.firstPost, source.authorId)).toBe(true);
  expect(changeOpeningLinks(source, source.subjectIds, id(1), 'remove')).toEqual([id(2)]);
  expect(matchesOpening(source, post, id(88))).toBe(false);
  expect(matchesOpening(source, { ...post, revisionId: id(88) }, source.authorId)).toBe(false);
  for (const bad of [
    { viewer: { kind: 'anonymous' } },
    { viewer: { kind: 'account', id: id(12) } },
    { openingReferences: { ...proof, revisionId: id(12) } },
    { openingReferences: { ...proof, primarySubjectId: id(2) } },
    { thread: { ...thread, kind: 'review' } },
    { thread: { ...thread, firstPost: { ...post, visibility: 'draft' } } },
    { thread: { ...thread, firstPost: { ...post, parentId: id(4) } } },
    { thread: { ...thread, subjectIds: [id(2), id(1)] } },
    { thread: { ...thread, subjectIds: [id(1)] } },
  ] satisfies Partial<ReadingPage>[])
    expect(openingReferenceSource({ ...page, ...bad })).toBeUndefined();
  expect(openingReferenceSource(original([id(1), id(1)], null))).toBeUndefined();
});

test('all 128 positions count, including a fixed primary and undisclosed slots outside the current window', () => {
  const ids = Array.from({ length: 128 }, (_, index) => id(index + 1));
  const source = openingReferenceSource(original(ids, id(1)))!;
  expect(changeOpeningLinks(source, ids, id(1), 'remove')).toBeUndefined();
  expect(changeOpeningLinks(source, ids, id(129), 'add')).toBeUndefined();
  expect(openingReferenceSource(original([...ids, id(129)], null))).toBeUndefined();
  const removed = changeOpeningLinks(source, ids, id(9), 'remove')!;
  expect(changeOpeningLinks(source, removed, id(128), 'add')).toBeUndefined();
  expect(changeOpeningLinks(source, removed, id(129), 'add')).toEqual([...ids.slice(0, 8), ...ids.slice(9), id(129)]);
  expect(changeOpeningLinks(source, removed, id(9), 'add')).toEqual(ids);
});
