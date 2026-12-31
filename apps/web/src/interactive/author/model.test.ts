import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import type { InteractiveSubmission, InteractiveTarget } from '@rezics/operations/interactive-post';
import { attachmentFor, candidateRequest, restorableSubmission, resumedSelection, reviewFingerprint } from './model';

const id = (n: number) => `01970000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const opening = { kind: 'opening', placeId: id(1), idempotencyKey: id(2) } as const;
const head = { kind: 'edit', threadId: id(3), postId: id(4), baseRevisionId: id(5) } as const;
const body = fromPlainText('夜班渡轮需要十二分钟。', 'blocks');
const approval: InteractiveSubmission = {
  approvalId: id(6),
  authorId: id(7),
  threadId: id(3),
  postId: null,
  revisionId: null,
  placeId: opening.placeId,
  target: opening,
  packageVersionId: id(8),
  state: 'approved',
  version: 2,
  title: 'Night crossings',
  reason: null,
  excerpt: '',
  source: { sha256: '1'.repeat(64), byteCount: 640 },
  output: { sha256: '2'.repeat(64), byteCount: 438 },
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  body,
  licence: 'CC-BY-4.0',
  mediaIds: [],
  subjectId: id(9),
  subjectIds: [id(9), id(10)],
};

test('the primary opening subject is canonical, while new text, placement or media never reuse approval', () => {
  const restored = restorableSubmission(approval, { ...opening, idempotencyKey: id(11) }, id(9))!;
  const selection = resumedSelection(restored);
  const input = candidateRequest(selection, {
    body,
    title: 'Night crossings',
    subjectId: id(9),
    subjectIds: [id(10)],
    mediaIds: [],
  })!;
  expect(input.target).toEqual(opening);
  expect(attachmentFor(selection, reviewFingerprint(input))?.approvalId).toBe(approval.approvalId);
  for (const changed of [
    { title: 'Another crossing' },
    { body: fromPlainText('Another route.', 'blocks') },
    { subjectIds: [] },
    { licence: 'MIT' },
    { mediaIds: [id(12)] },
    { target: { ...opening, idempotencyKey: id(11) } },
  ])
    expect(attachmentFor(selection, reviewFingerprint({ ...input, ...changed }))?.approvalId).toBeUndefined();
  expect(candidateRequest(selection, { body: fromPlainText(' — ', 'blocks'), mediaIds: [] })).toBeUndefined();
});

test('only an eligible earlier published pair on this Post becomes a fresh unapproved edit', () => {
  const earlier = { ...approval, state: 'published', earlier: true, postId: head.postId, revisionId: id(13) } as const;
  const restore = (candidate: InteractiveSubmission, target: InteractiveTarget = head) =>
    restorableSubmission(candidate, target, undefined, earlier.revisionId);
  const selection = resumedSelection(restore(earlier)!);
  expect(selection.target).toEqual(head);
  expect(selection.sealed?.packageVersionId).toBe(approval.packageVersionId);
  expect(selection.review).toBeUndefined();
  expect(restore({ ...earlier, state: 'suspended' })).toBeUndefined();
  expect(restore({ ...earlier, postId: id(14) })).toBeUndefined();
  expect(restore(earlier, { ...head, baseRevisionId: earlier.revisionId })).toBeUndefined();
  const { earlier: _flag, ...unavailable } = earlier;
  expect(restore(unavailable)).toBeUndefined();
});

test('private recovery never reassigns an approval to a different reply or head', () => {
  const reply = { kind: 'reply', threadId: head.threadId, parentId: null } as const;
  expect(
    restorableSubmission({ ...approval, target: reply }, { ...reply, parentId: head.postId }, undefined),
  ).toBeUndefined();
  expect(
    restorableSubmission({ ...approval, target: head }, { ...head, baseRevisionId: id(15) }, undefined),
  ).toBeUndefined();
  expect(
    restorableSubmission({ ...approval, target: { kind: 'opening', placeId: opening.placeId } }, opening, id(9)),
  ).toBeUndefined();
});
