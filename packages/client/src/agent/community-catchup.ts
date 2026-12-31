import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { checkDocument, documentTextOutsideSpoilers } from '@rezics/document';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { ContributedPostEntry, KernelClient } from '../index.ts';
import { forumMarkTools } from './community-catchup-mark.ts';
import { forumStateTools, readFrontier, readPosition } from './community-catchup-state.ts';
import { cursor, invalid, nextCursor, requireOperations } from './community-common.ts';
import { textWindow } from './community-reading.ts';
import { AgentError, closed, id, result, tool, type AgentContext } from './runtime.ts';

type Thread = ReturnType<KernelClient['threads']>;
type NativePost = NonNullable<Awaited<ReturnType<Thread['posts']['get']>>['data']>['posts'][number];
const limit = 20;
const start = t.Union([t.Literal('unread'), t.Literal('saved'), t.Literal('tail')]);
const selection = t.Object(
  { threadId: id, start: t.Optional(start), cursor },
  { ...closed, minProperties: 2, maxProperties: 2 },
);

function changed(): never {
  throw new AgentError('The selected Post changed or is unavailable. Check its current discussion again.', {
    code: 'selection_changed',
    next: 'review_state',
  });
}

// A body can only come from the current viewer's own native disclosure. Never infer an
// author from an old revision, expand a withheld parent or reuse an earlier visible body.
function excerpt(post: NativePost | ContributedPostEntry, threadId: string, length = 640, offset = 0) {
  if (post.threadId !== threadId || !Value.Check(id, post.id)) throw invalid();
  if (post.availability !== 'available' || 'removed' in post) return;
  if (post.visibility !== 'published' && post.visibility !== 'protected') return;
  if (!Value.Check(id, post.boardId) || !Value.Check(id, post.revisionId) || !checkDocument(post.body)) throw invalid();
  return {
    postId: post.id,
    revisionId: post.revisionId,
    visibility: post.visibility,
    kind: post.parentId === null ? ('opening' as const) : ('reply' as const),
    ...textWindow(documentTextOutsideSpoilers(post.body).join('\n'), length, offset),
  };
}

async function catchUp(context: AgentContext, { threadId, start, cursor }: Static<typeof selection>) {
  requireOperations(context, 'post.list');
  const route = context.kernel().threads({ id: threadId });
  let target: string | undefined;
  if (start === 'tail') {
    requireOperations(context, 'thread.reply_tail');
    cursor = nextCursor(result(await route['reply-tail'].get()).cursor) ?? undefined;
  } else if (start === 'saved') {
    const position = await readPosition(context, threadId);
    if (position.state !== 'saved') return { threadId, state: position.state };
    target = position.postId;
  } else if (start === 'unread') {
    const frontier = await readFrontier(context, threadId);
    if (frontier.state !== 'marked') return { threadId, state: frontier.state };
    if (frontier.next.state === 'caught_up') return { threadId, state: 'caught_up' };
    if (frontier.next.state === 'more') cursor = frontier.next.cursor;
    else target = frontier.next.postId;
  } else if (!cursor) throw invalid();

  // Locate exactly once. A continuation is already an exclusive native key, including after a sparse window.
  if (target) {
    requireOperations(context, 'post.locate');
    const location = result(await route.posts({ postId: target }).location.get());
    cursor = nextCursor(location.cursor) ?? undefined;
  }
  const page = result(await route.posts.get({ query: { limit, ...(cursor && { cursor }) } }));
  if (!Array.isArray(page.posts) || page.posts.length > limit) throw invalid();
  const seen = new Set<string>();
  let board: string | undefined;
  const items = [];
  for (const post of page.posts) {
    if (seen.has(post.id)) throw invalid();
    seen.add(post.id);
    const item = excerpt(post, threadId);
    if (!item || post.availability !== 'available') continue;
    board ??= post.boardId;
    if (board !== post.boardId) throw invalid();
    if (item.kind === 'reply' || target === item.postId) items.push(item);
  }
  // Disappearance between the locator and the list must not quietly skip what the person asked to reopen.
  if (target && (page.posts[0]?.id !== target || items[0]?.postId !== target)) changed();
  return { threadId, state: 'page', items, nextCursor: nextCursor(page.next, cursor) };
}

const address = { threadId: id, postId: id };

async function history(context: AgentContext, threadId: string, postId: string, cursor?: string) {
  const route = context.kernel().posts({ id: postId });
  const { post } = result(await route.get());
  const head = excerpt(post, threadId);
  if (!head || post.availability !== 'available' || head.postId !== postId) changed();
  const { page, revisions, next } = result(
    await route.revisions.get({ query: { limit, ...(cursor && { cursor }) } }),
  );
  const { viewer, conversation, place, currentness } = page;
  if (
    viewer.kind !== 'account' ||
    viewer.id !== context.account() ||
    conversation.id !== threadId ||
    conversation.boardId !== post.boardId ||
    conversation.placeId !== place.id ||
    !Value.Check(id, place.id) ||
    place.kind !== (place.id === PAGE_GLOBAL_CONTEXT ? 'global' : 'realm') ||
    currentness.source !== 'current' ||
    currentness.conversation !== 'current' ||
    currentness.place !== 'current' ||
    currentness.head !== 'current' ||
    page.head.postId !== postId ||
    !Array.isArray(revisions) ||
    revisions.length > limit
  )
    throw invalid();
  if (page.head.state !== 'current' || page.head.revisionId !== head.revisionId) changed();
  const seen = new Set<string>();
  const items = [];
  for (const row of revisions) {
    if (row.id !== postId || row.boardId !== post.boardId || seen.has(row.revisionId)) throw invalid();
    seen.add(row.revisionId);
    const item = excerpt(row, threadId);
    if (item) items.push(item);
  }
  return { threadId, head, items, nextCursor: nextCursor(next, cursor) };
}

export function forumReadingTools(context: AgentContext) {
  return [
    ...forumStateTools(context),
    tool(
      'discussion_catch_up',
      'Read one private page. Start at unread, saved or tail, or pass the returned cursor alone with threadId. A tail is a recent interval. Continue after empty pages. No marking or spoiler reveals.',
      selection,
      (input) => catchUp(context, input),
      {
        access: 'private',
        operations: ['thread.read_frontier', 'thread.reading_position', 'thread.reply_tail', 'post.locate', 'post.list'],
        anyOf: ['post.list'],
      },
    ),
    tool(
      'discussion_history',
      'Compare one current Post with a page of its disclosed revisions, oldest first. Continue with the same threadId and postId after sparse pages. Keep the exact revisionId for discussion_revision.',
      t.Object({ ...address, cursor }, closed),
      ({ threadId, postId, cursor }) => history(context, threadId, postId, cursor),
      { access: 'private', operations: ['post.get', 'post.history'] },
    ),
    tool(
      'discussion_revision',
      'Read one spoiler-free text window from the exact selected Post revision. Repeat with nextOffset as offset until null. Never substitutes the current text.',
      t.Object({ ...address, revisionId: id, offset: t.Optional(t.Integer({ minimum: 0 })) }, closed),
      async ({ threadId, postId, revisionId, offset }) => {
        const { post } = result(await context.kernel().posts({ id: postId }).revisions({ revisionId }).get());
        const item = excerpt(post, threadId, 4096, offset);
        if (!item || item.postId !== postId || item.revisionId !== revisionId) changed();
        return { threadId, ...item };
      },
      { access: 'private', operations: ['post.revision'] },
    ),
    ...forumMarkTools(context),
  ];
}
