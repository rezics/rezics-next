import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import type { ReadContext } from '../../src/content/model.ts';
import {
  readStageReviewPreview,
  type StageReviewSelection,
} from '../../src/content/progress-disclosure/stage-review.ts';
import type { ThreadView } from '../../src/content/reads.ts';
import type { HostedReadingSavedMetadataView } from '../../src/library/contract/hosted-reading.ts';

const id = (value: number) => `00000000-0000-7000-8000-${String(value).padStart(12, '0')}`;
const edition = id(1);
const anchor = {
  catalogueId: id(2),
  publicationRevisionId: id(3),
  occurrenceId: id(4),
  bodyLanguage: 'ja',
  targetPostId: id(5),
  targetRevisionId: id(6),
  targetSha256: 'a'.repeat(64),
};
const selection: StageReviewSelection = {
  through: { ...anchor, subjectId: edition, documentPosition: { blockId: 'body', offset: 20 } },
  fromOffset: 10,
  review: { threadId: id(7), postId: id(8), revisionId: id(9) },
};
const context = {
  actor: { kind: 'account', accountId: id(10), clientId: 'test', scopes: [], requestedBy: null, authnEpoch: 1 },
  deadline: 1_000,
} satisfies ReadContext;
const checkpoint: HostedReadingSavedMetadataView = {
  state: 'saved',
  subjectId: edition,
  revision: '4',
  address: { ...anchor, documentPosition: { blockId: 'body', offset: 25 } },
  metadata: {
    availability: 'available',
    occurrenceId: anchor.occurrenceId,
    bodyLanguage: anchor.bodyLanguage,
    parentId: null,
    position: 1,
    kind: 'chapter',
    title: '最初の章',
    target: {
      threadId: id(11),
      postId: anchor.targetPostId,
      revisionId: anchor.targetRevisionId,
      sha256: anchor.targetSha256,
    },
  },
};
const opinion = 'A quiet opening worth continuing.';
const shared = {
  route: 0,
  authorId: id(12),
  licence: 'CC0-1.0',
  subjectIds: [edition],
  boardId: id(13),
  visibility: 'published',
  securityRevision: '1',
  availability: 'available',
  createdAt: '2026-01-02T03:04:05.000Z',
} as const;
const opening: ThreadView = {
  ...shared,
  id: selection.review.threadId,
  kind: 'review',
  title: 'Raw review title',
  placeId: id(15),
  firstPost: {
    ...shared,
    id: selection.review.postId,
    threadId: selection.review.threadId,
    parentId: null,
    revisionId: selection.review.revisionId,
    revisedAt: null,
    sha256: 'b'.repeat(64),
    mediaIds: [id(14)],
    voteCitation: null,
    body: fromPlainText(opinion, 'blocks'),
  },
};

function stageReads(laterCheckpoint = checkpoint, currentOpening: ThreadView | null = opening) {
  const calls: string[] = [];
  return {
    calls,
    reads: {
      async checkpoint(actor, subjectId, deadline) {
        expect(actor).toBe(context.actor);
        expect(subjectId).toBe(edition);
        expect(deadline).toBe(context.deadline);
        const first = calls.length === 0;
        calls.push('checkpoint');
        return first ? checkpoint : laterCheckpoint;
      },
      async opening(request, current) {
        expect(request).toBe(selection);
        expect(current).toBe(context);
        calls.push('opening');
        return {
          thread: opening,
          current: async () => {
            calls.push('current opening');
            return currentOpening;
          },
        };
      },
    } satisfies Parameters<typeof readStageReviewPreview>[0],
  };
}

test('admits one opinion for the same edition, release, language and bounded passage', async () => {
  const { calls, reads } = stageReads();
  expect(await readStageReviewPreview(reads, selection, context)).toEqual({
    editionId: edition,
    publicationRevisionId: anchor.publicationRevisionId,
    chapterTitle: '最初の章',
    bodyLanguage: 'ja',
    fromOffset: 10,
    throughOffset: 20,
    opinion,
  });
  expect(calls).toEqual(['checkpoint', 'opening', 'checkpoint', 'current opening']);
});

test('later or incomparable passages are withheld before touching Content', async () => {
  for (const address of [
    { ...checkpoint.address, documentPosition: { blockId: 'body', offset: 19 } },
    { ...checkpoint.address, documentPosition: { blockId: 'different', offset: 200 } },
    { ...checkpoint.address, publicationRevisionId: id(20) },
    { ...checkpoint.address, bodyLanguage: 'en' },
    { ...checkpoint.address, targetRevisionId: id(20) },
  ]) {
    const openingRead = async () => {
      throw new Error('Withheld progress cannot reach the review');
    };
    expect(
      await readStageReviewPreview(
        { checkpoint: async () => ({ ...checkpoint, address }), opening: openingRead },
        selection,
        context,
      ),
    ).toBeNull();
  }
  const { calls, reads } = stageReads();
  expect(await readStageReviewPreview(reads, selection, { ...context, actor: { kind: 'anonymous' } })).toBeNull();
  expect(calls).toEqual([]);
});

test('a withdrawn stage opening or regressed checkpoint supplies no preview', async () => {
  const withdrawn = stageReads(checkpoint, null);
  expect(await readStageReviewPreview(withdrawn.reads, selection, context)).toBeNull();
  expect(withdrawn.calls.at(-1)).toBe('current opening');

  const regressed = stageReads({
    ...checkpoint,
    address: { ...checkpoint.address, documentPosition: { blockId: 'body', offset: 9 } },
  });
  expect(await readStageReviewPreview(regressed.reads, selection, context)).toBeNull();
  expect(regressed.calls).toEqual(['checkpoint', 'opening', 'checkpoint']);
});

test('a changed opening revision or a marked spoiler supplies no excerpt', async () => {
  const post = opening.firstPost;
  if (post.availability !== 'available') throw new Error('Missing fixture opening');
  const revised = stageReads(checkpoint, { ...opening, firstPost: { ...post, revisionId: id(50) } });
  expect(await readStageReviewPreview(revised.reads, selection, context)).toBeNull();

  const paragraph = post.body.doc.content![0]!;
  const body = {
    ...post.body,
    doc: {
      ...post.body.doc,
      content: [{ ...paragraph, content: [{ ...paragraph.content![0]!, marks: [{ type: 'spoiler' }] }] }],
    },
  };
  const spoiler = stageReads(checkpoint, { ...opening, firstPost: { ...post, body } });
  expect(await readStageReviewPreview(spoiler.reads, selection, context)).toBeNull();
});
