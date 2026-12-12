import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { hostedBookInput, hostedBookSources } from './hosted-book-start-workspace';
import type { HostedOwnedBook, HostedTarget } from './hosted-contract';
import { hostedFailure } from './hosted-native';
import type { ManuscriptNative, ManuscriptView } from './manuscript-contract';

const id = (value: number) => `00000000-0000-8000-8000-${String(value).padStart(12, '0')}`;
const catalogueId = id(1);
const viewer = { accountId: id(2), authnEpoch: 7 };
const common = { catalogueId, createdAt: '2026-11-15T00:00:00Z', headRevisionId: id(3), publicationId: null };
const original: HostedOwnedBook = {
  scope: { kind: 'all-homes', route: 0, crossHome: 'complete' },
  viewer,
  item: { ...common, threadId: null, documentRevisionId: id(4), visibility: 'draft', title: 'Sea ice' },
};
const discussion: HostedOwnedBook = {
  ...original,
  item: { ...common, threadId: id(5), postRevisionId: id(6), postVisibility: 'protected' },
};
const chapter = { catalogueId, documentId: id(7), revisionId: id(8), sha256: 'a'.repeat(64) };
const post = { postId: id(9), revisionId: id(10), sha256: 'b'.repeat(64) };
const exact: ManuscriptView = {
  ...chapter,
  authorId: viewer.accountId,
  headRevisionId: id(11),
  title: 'Earlier version',
  visibility: 'draft',
  licence: 'CC-BY-4.0',
  body: fromPlainText('Snow', 'blocks'),
  subjectIds: [],
};
const signal = new AbortController().signal;

test('an original opening never enters the Post editor, while a discussion still has a resumable opening', async () => {
  const calls: string[] = [];
  const documents = {
    open: async ({ postId }: { postId: string }) => {
      calls.push(postId);
      return hostedFailure('unavailable', 'Discussion offline');
    },
  };
  const input = await hostedBookInput(original.item, 'original', documents, 'en', signal);
  expect(input.documents.items).toEqual([]);
  expect(input.initialSelection).toBeUndefined();
  expect(input.title).toBe('Sea ice');
  expect(calls).toEqual([]);
  const reused = await hostedBookInput(discussion.item, 'reuse', documents, 'en', signal);
  expect(calls).toEqual([catalogueId]);
  expect(reused.documents.items).toEqual([
    { postId: catalogueId, revisionId: id(6), title: '', updatedAt: common.createdAt, state: 'protected' },
  ]);
});

test('only exact author-owned chapter revisions resolve, independently of a newer working head and Post picker', async () => {
  const reads: unknown[] = [];
  let response = exact;
  let current = true;
  const manuscripts: Pick<ManuscriptNative, 'readDocument'> = {
    readDocument: async (request) => {
      reads.push(request);
      return { ok: true, value: response };
    },
  };
  const sources = (owner: HostedOwnedBook) =>
    hostedBookSources(
      owner,
      manuscripts,
      () => [],
      () => {
        throw new Error('No Post selection');
      },
      () => current,
      'en',
    );
  const { resolveTarget } = sources(original);
  for (const wrong of [
    { ...chapter, catalogueId: id(12) },
    { ...chapter, documentId: catalogueId },
    { ...chapter, revisionId: '00000000-0000-8000-8000-000100000011' },
  ])
    expect(await resolveTarget(wrong, signal)).toMatchObject({ ok: false, error: { kind: 'invalid' } });
  expect((await sources(discussion).resolveTarget(chapter, signal)).ok).toBe(false);
  expect(reads).toEqual([]);
  expect(await resolveTarget(chapter, signal)).toEqual({ ok: true, value: chapter });
  expect(reads).toEqual([
    {
      expectedViewer: viewer,
      locale: 'en',
      catalogueId,
      documentId: chapter.documentId,
      revisionId: chapter.revisionId,
    },
  ]);
  for (const change of [{ authorId: id(20) }, { sha256: '0'.repeat(64) }, { revisionId: id(21) }]) {
    response = { ...exact, ...change };
    expect(await resolveTarget(chapter, signal)).toMatchObject({ ok: false, error: { kind: 'stale' } });
  }
  response = exact;
  const late = resolveTarget(chapter, signal);
  current = false;
  expect(await late).toMatchObject({ ok: false, error: { kind: 'denied' } });
});

test('only a live attached Post or an explicit draft choice admits Post operations in an original', async () => {
  const attached: HostedTarget[] = [chapter];
  const target = { ...post, threadId: id(12) };
  let chosen = false;
  const sources = hostedBookSources(
    original,
    {
      readDocument: async () => {
        throw new Error('Unexpected manuscript read');
      },
    },
    () => attached,
    () => (chosen ? { admitsPost: (id) => id === post.postId, target: () => target } : null),
    () => true,
    'en',
  );
  expect(sources.admitsPost(catalogueId)).toBe(false);
  expect(sources.admitsPost(chapter.documentId)).toBe(false);
  expect((await sources.resolveTarget(post, signal)).ok).toBe(false);
  chosen = true;
  expect(sources.admitsPost(post.postId)).toBe(true);
  expect(await sources.resolveTarget(post, signal)).toEqual({ ok: true, value: target });
  chosen = false;
  attached.push(target);
  expect(await sources.resolveTarget(post, signal)).toEqual({ ok: true, value: target });
  attached.pop();
  expect(sources.admitsPost(post.postId)).toBe(false);
});
