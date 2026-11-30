import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ThreadPost } from '../src/threads/thread-page';
import { m } from '../src/paraglide/messages.js';
import { ThreadReviewContext, type ThreadReviewContextValue } from '../src/threads/thread-reading-context';

const threadId = '11111111-1111-4111-8111-111111111111';
const postId = '22222222-2222-4222-8222-222222222222';
const revisionId = '33333333-3333-4333-8333-333333333333';
const subjectId = '44444444-4444-4444-8444-444444444444';
const questionId = '55555555-5555-4555-8555-555555555555';

const post: Extract<ThreadPost, { availability: 'available' }> = {
  id: postId,
  threadId,
  route: 0,
  authorId: '66666666-6666-4666-8666-666666666666',
  parentId: null,
  licence: 'CC0-1.0',
  subjectIds: [],
  boardId: '77777777-7777-4777-8777-777777777777',
  visibility: 'published',
  securityRevision: '1',
  availability: 'available',
  createdAt: '2026-11-04T00:00:00.000Z',
  revisedAt: null,
  sha256: 'a'.repeat(64),
  mediaIds: [],
  voteCitation: null,
  revisionId,
  body: fromPlainText('A review post.', 'blocks'),
};
const erasedPost: Extract<ThreadPost, { availability: 'erased' }> = {
  id: postId,
  threadId,
  route: 0,
  parentId: null,
  removed: true,
  availability: 'erased',
  body: null,
  sha256: null,
};

const context: ThreadReviewContextValue = {
  source: { threadId, postId, revisionId },
  target: {
    state: 'available',
    subject: { id: subjectId, kind: 'visualNovel', label: { value: 'Reviewed work', language: 'en' } },
  },
  citations: {
    state: 'current',
    items: [
      {
        postId,
        sourceRevisionId: revisionId,
        citation: {
          state: 'available',
          questionId,
          units: 0,
          voteRevision: 3,
          metadata: { state: 'unavailable' },
        },
      },
    ],
  },
};

function view(value: ThreadReviewContextValue, posts: readonly ThreadPost[] = [post]) {
  return renderToStaticMarkup(
    <ThreadReviewContext
      context={value}
      thread={{ id: threadId, title: 'A careful review' }}
      posts={posts}
      cursor="opaque:/+?="
      boardReturn="/en/boards/77777777-7777-4777-8777-777777777777?sort=active"
      locale="en"
    />,
  );
}

test('review context follows the current target and exact published citation, preserving a zero value', () => {
  const html = view(context);
  expect(html).toContain(`data-review-subject="${subjectId}"`);
  expect(html).toContain(`href="/en/subjects/${subjectId}/reviewed-work"`);
  expect(html).toContain(`href="/en/posts/${postId}/revisions/${revisionId}"`);
  expect(html).toContain(`data-cited-value="0"`);
  expect(html).toContain(questionId);
  expect(html).toContain('historical question label and scale are unavailable');
  expect(html).not.toContain('current rating: 0');
});

test('the cited zero remains readable while exact identifiers stay in closed labelled inspection', () => {
  const html = view(context);
  const disclosure = html.indexOf('<details');
  const summaryEnd = html.indexOf('</summary>', disclosure);
  expect(disclosure).toBeGreaterThan(html.indexOf('data-cited-value="0"'));
  expect(html.slice(disclosure, summaryEnd)).toContain(m.conversation_inspect_citation());
  expect(html.slice(disclosure, html.indexOf('>', disclosure))).not.toMatch(/\bopen(?:=|\s|$)/);
  expect(html.indexOf(questionId)).toBeGreaterThan(summaryEnd);
  expect(html.indexOf(`/en/posts/${postId}/revisions/${revisionId}`)).toBeGreaterThan(summaryEnd);
});

test('the opening renders each admitted rating against its own current question scale', () => {
  const first = context.citations.items[0]!.citation;
  if (first.state !== 'available') throw new Error('A recorded citation is required');
  const secondId = '88888888-8888-4888-8888-888888888888';
  const compared = {
    ...context,
    citations: {
      ...context.citations,
      items: [
        {
          ...context.citations.items[0]!,
          citations: [
            {
              ...first,
              units: 8,
              currentQuestion: {
                id: first.questionId,
                label: 'Character writing',
                revision: 1,
                scale: { min: 0, max: 10, displayStep: 1 },
              },
            },
            {
              ...first,
              questionId: secondId,
              units: 3,
              currentQuestion: {
                id: secondId,
                label: 'Pacing',
                revision: 2,
                scale: { min: 0, max: 5, displayStep: 1 },
              },
            },
          ],
        },
      ],
    },
  };
  const html = view(compared);
  expect(html.split(m.conversation_inspect_citation()).length - 1).toBe(1);
  expect(html.split(m.search_review_historical_question_unavailable()).length - 1).toBe(1);
  expect(html.indexOf(m.search_review_historical_question_unavailable())).toBeGreaterThan(html.indexOf('<details'));
  for (const label of ['Character writing', 'Pacing', '8/10', '3/5']) expect(html).toContain(label);
});

test('withheld targets and absent citations stay explicit, and stale revisions never borrow a citation', () => {
  const hidden: ThreadReviewContextValue = {
    ...context,
    target: { state: 'withheld' },
    citations: {
      state: 'current',
      items: [{ postId, sourceRevisionId: revisionId, citation: { state: 'absent' } }],
    },
  };
  const hiddenHtml = view(hidden);
  expect(hiddenHtml).toContain(m.post_history_target_concealed());
  expect(hiddenHtml).toContain('No rating was cited for this post.');
  expect(hiddenHtml).not.toContain(subjectId);

  const newRevisionId = '88888888-8888-4888-8888-888888888888';
  const changedPost: ThreadPost = { ...post, revisionId: newRevisionId };
  const changedContext = { ...context, source: { ...context.source, revisionId: newRevisionId } };
  const staleHtml = view(changedContext, [changedPost]);
  expect(staleHtml).not.toContain(`href="/en/posts/${postId}/revisions/${revisionId}"`);
  expect(staleHtml).not.toContain('data-cited-value="0"');
  expect(staleHtml).toContain(m.post_history_context_failed());
});

test('a review context from another thread is not displayed on this visit', () => {
  const stale = { ...context, source: { ...context.source, threadId: '99999999-9999-4999-8999-999999999999' } };
  expect(view(stale)).toBe('');
  expect(view({ ...context, source: { ...context.source, revisionId: null } })).toBe('');
  expect(view(context, [erasedPost])).toBe('');
});

test('a withheld citation source stays explicit without a post destination', () => {
  const withheldPost: Extract<ThreadPost, { availability: 'withheld' }> = {
    id: '88888888-8888-4888-8888-888888888888',
    threadId,
    route: 1,
    parentId: postId,
    removed: true,
    availability: 'withheld',
    body: null,
    sha256: null,
  };
  const hidden: ThreadReviewContextValue = {
    ...context,
    citations: {
      state: 'current',
      items: [{ postId: withheldPost.id, sourceRevisionId: revisionId, citation: { state: 'withheld' } }],
    },
  };
  const html = view(hidden, [post, withheldPost]);
  expect(html).toContain('No recorded rating is disclosed for this revision.');
  expect(html).not.toContain(`post=${withheldPost.id}`);
});
