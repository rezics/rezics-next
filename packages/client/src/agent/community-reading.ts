import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { checkDocument, documentTextOutsideSpoilers } from '@rezics/document';
import { Type as t } from 'typebox';
import type { PublicationThreadsResponse, ReadingPageResponse, SelectionSearchPage } from '../index.ts';
import { alternatives, cursor, invalid, nextCursor, requireOperations } from './community-common.ts';
import { AgentError, closed, id, result, tool, type AgentContext } from './runtime.ts';

type Thread = ReadingPageResponse['thread'] | PublicationThreadsResponse['threads'][number];
type Post = Thread['firstPost'] | ReadingPageResponse['replies']['items'][number];

type Container = { id: string; boardId?: string };

function visible(post: Post, thread: Container, personal: boolean) {
  if (!post.id || post.threadId !== thread.id) throw invalid();
  if (post.availability !== 'available' || 'removed' in post) return;
  if (post.visibility !== 'published' && (!personal || post.visibility !== 'protected')) return;
  if (
    !post.boardId ||
    (thread.boardId !== undefined && post.boardId !== thread.boardId) ||
    !post.revisionId ||
    !checkDocument(post.body)
  )
    throw invalid();
  return post;
}

// Never expose the document, translations, mention identities, media or concealed text.
// Offsets refer only to this projection, pinned to its Post revision.
export function textWindow(text: string, limit: number, offset = 0) {
  if (offset > text.length || /[\uDC00-\uDFFF]/u.test(text.charAt(offset)))
    throw new AgentError('Use the returned text offset with its original revision.');
  let end = Math.min(text.length, offset + limit);
  if (/[\uD800-\uDBFF]/u.test(text.charAt(end - 1))) end--;
  return { text: text.slice(offset, end), nextOffset: end < text.length ? end : null };
}

function excerpt(post: Post, thread: Container, personal: boolean, limit: number, offset = 0) {
  const item = visible(post, thread, personal);
  if (!item) return { availability: post.availability === 'erased' ? 'erased' : 'withheld' } as const;
  const { id, revisionId, parentId, authorId, publishedByDelegate, createdAt, visibility } = item;
  return {
    availability: 'available' as const,
    postId: id,
    revisionId,
    parentId,
    authorId,
    ...(publishedByDelegate && { publishedByDelegate }),
    createdAt,
    visibility,
    ...textWindow(documentTextOutsideSpoilers(item.body).join('\n'), limit, offset),
  };
}

function opening(thread: Thread, personal: boolean) {
  return (
    thread.availability === 'available' &&
    (thread.visibility === 'published' || (personal && thread.visibility === 'protected')) &&
    !!thread.boardId &&
    thread.firstPost.parentId === null &&
    thread.firstPost.availability === 'available' &&
    thread.firstPost.authorId === thread.authorId &&
    visible(thread.firstPost, thread, personal)
  );
}

export async function readThread(
  context: AgentContext,
  viewerId: string | null,
  threadId: string,
  position: { cursor?: string; sort?: 'new' } = {},
) {
  const page = result(await context.kernel().threads({ id: threadId })['reading-page'].get({ query: position }));
  const { viewer, thread, target, currentness, query, replies } = page;
  if (
    (viewerId === null ? viewer.kind !== 'anonymous' : viewer.kind !== 'account' || viewer.id !== viewerId) ||
    thread.id !== threadId ||
    target.threadId !== threadId ||
    !thread.boardId ||
    target.boardId !== thread.boardId ||
    !thread.placeId ||
    currentness.source !== 'current' ||
    currentness.place !== 'current' ||
    !opening(thread, viewerId !== null)
  )
    throw new AgentError('This discussion is unavailable for the current reader.');
  if (query.cursor !== (position.cursor ?? null) || query.limit !== 20 || replies.items.length > query.limit)
    throw invalid();
  nextCursor(replies.next, position.cursor);
  return page;
}

/** A location is only a position. The current reading page must still disclose the exact Post. */
export async function locatePost(
  context: AgentContext,
  viewerId: string | null,
  threadId: string,
  postId: string,
  revisionId?: string,
) {
  const route = context.kernel().threads({ id: threadId });
  const location = result(await route.posts({ postId }).location.get());
  const cursor = nextCursor(location.cursor);
  const page = await readThread(context, viewerId, threadId, cursor ? { cursor } : {});
  const found = [page.thread.firstPost, ...page.replies.items].find((item) => item.id === postId);
  const post = found && visible(found, page.thread, viewerId !== null);
  if (!post || (revisionId !== undefined && revisionId !== post.revisionId))
    throw new AgentError('The selected Post is unavailable or changed. Read the discussion again.');
  return { page, post };
}

const phrase = t.String({ minLength: 1, maxLength: 256, pattern: '\\S' });
export const filters = {
  query: t.Optional(phrase),
  questionsOnly: t.Optional(t.Literal('yes')),
  replyStatus: t.Optional(t.Union([t.Literal('no-replies'), t.Literal('unaccepted'), t.Literal('answered')])),
};
const selection = t.Object(
  {
    ...filters,
    sort: t.Optional(
      t.Union([t.Literal('newest'), t.Literal('oldest'), t.Literal('active'), t.Literal('recent'), t.Literal('hot')]),
    ),
  },
  closed,
);

const subjectSelection = t.Object(
  {
    kind: t.Union([t.Literal('discussion'), t.Literal('question')]),
    sort: t.Optional(t.Union([t.Literal('newest'), t.Literal('oldest'), t.Literal('active')])),
    replyStatus: filters.replyStatus,
  },
  closed,
);
export const searchFields = {
  phrase,
  includeOpenings: t.Optional(t.Boolean()),
  cursor: t.Optional(t.String({ minLength: 1, maxLength: 4864 })),
};

export function searchResult(page: SelectionSearchPage, query: { cursor?: string; includeOpenings?: boolean }) {
  if (page.matches.length > 12 || (page.coverage !== 'current' && page.coverage !== 'incomplete')) throw invalid();
  const matches = page.matches.map((hit) => {
    if (!query.includeOpenings && hit.kind !== 'reply') throw invalid();
    const { kind, title, excerpt, threadId } = hit;
    return {
      kind,
      title,
      excerpt,
      threadId,
      ...(hit.kind !== 'title' && { postId: hit.postId, revisionId: hit.revisionId }),
    };
  });
  return { matches, coverage: page.coverage, nextCursor: nextCursor(page.nextCursor, query.cursor, 4864) };
}

export function discussionReaders(context: AgentContext, personal: boolean) {
  const access = personal ? 'private' : 'read';
  const viewer = () => (personal ? context.account() : null);
  return [
    tool(
      'discussion_list',
      'List one page of discussions in Global by default or one placeId. Filter opening text, questions and reply status. Use recent for latest visible activity. Continue with nextCursor even after an empty page.',
      t.Object({ placeId: t.Optional(id), selection: t.Optional(selection), cursor }, closed),
      async ({ placeId = PAGE_GLOBAL_CONTEXT, selection, cursor }) => {
        const page = result(
          await context
            .kernel()
            ['publication-places']({ placeId })
            .threads.get({
              query: { kind: 'discussion', limit: 20, ...selection, ...(cursor && { cursor }) },
            }),
        );
        if (page.placeId !== placeId || page.pinnedThreads.length > (cursor ? 0 : 5) || page.threads.length > 20)
          throw invalid();
        const seen = new Set<string>();
        const questions = new Map(page.questions?.map((item) => [item.threadId, item]));
        const project = (thread: Thread) => {
          if (thread.placeId !== placeId || thread.kind !== 'discussion') throw invalid();
          if (!opening(thread, personal) || seen.has(thread.id)) return [];
          seen.add(thread.id);
          const { id, title, question, activity, publishedAt, firstPost } = thread;
          if (
            (selection?.questionsOnly && !question) ||
            (selection?.replyStatus && activity?.replyStatus !== selection.replyStatus)
          )
            throw invalid();
          const answer = questions.get(id)?.answer;
          return [
            {
              threadId: id,
              title,
              question: !!question,
              publishedAt,
              replyStatus: activity?.replyStatus,
              latestReply: activity?.latestReply,
              ...(answer && { acceptedAnswer: { postId: answer.postId, revisionId: answer.revisionId } }),
              opening: excerpt(firstPost, thread, personal, 280),
            },
          ];
        };
        return {
          placeId,
          pinned: page.pinnedThreads.flatMap(project),
          items: page.threads.flatMap(project),
          rankRefreshedAt: page.rankRefreshedAt,
          nextCursor: nextCursor(page.next, cursor),
        };
      },
      { access, operations: ['publication_place.threads'] },
    ),
    tool(
      'discussion_search',
      'Search replies privately across a filtered place, Global by default. Set includeOpenings for titles and openings too. Keep the phrase and selection with each search cursor. Incomplete coverage is partial.',
      t.Object(
        {
          placeId: t.Optional(id),
          selection: t.Optional(selection),
          ...searchFields,
        },
        closed,
      ),
      async ({ placeId = PAGE_GLOBAL_CONTEXT, selection = {}, ...query }) => {
        const page = result(
          await context
            .kernel()
            ['publication-places']({ placeId })
            ['discussion-search'].post({ selection, ...query }),
        );
        return { placeId, ...searchResult(page, query) };
      },
      { access, operations: ['publication_place.search_discussions'] },
    ),
    tool(
      'author_discussions',
      'Read a page of visible discussion openings or replies by one account, optionally in a Realm. Use the account authorId, and keep the same kind, order and Realm with nextCursor. Replies can also be on reviews.',
      t.Object(
        {
          authorId: id,
          kind: t.Union([t.Literal('opening'), t.Literal('reply')]),
          realmId: t.Optional(id),
          order: t.Optional(t.Union([t.Literal('newest'), t.Literal('oldest')])),
          cursor,
        },
        closed,
      ),
      async ({ authorId, kind, ...selection }) => {
        requireOperations(context, kind === 'reply' ? 'author_posts.list' : 'author_threads.list');
        const author = context.kernel().accounts({ accountId: authorId });
        const query = { ...selection, limit: '20' };
        if (kind === 'reply') {
          const { posts, next } = result(await author.posts.get({ query }));
          if (posts.length > 20) throw invalid();
          const items = posts.flatMap((post) => {
            if (post.authorId !== authorId || post.threadId !== post.thread.id) throw invalid();
            const reply = excerpt(post, post.thread, personal, 480);
            if (reply.availability !== 'available') return [];
            return [{ threadId: post.threadId, title: post.thread.title, reply }];
          });
          return { authorId, kind, items, nextCursor: nextCursor(next, selection.cursor) };
        }
        const { threads, next } = result(await author.threads.get({ query: { ...query, kind: 'discussion' } }));
        if (threads.length > 20) throw invalid();
        const items = threads.flatMap((thread) => {
          if (
            thread.authorId !== authorId ||
            thread.kind !== 'discussion' ||
            (selection.realmId && thread.placeId !== selection.realmId)
          )
            throw invalid();
          if (!opening(thread, personal)) return [];
          return [
            {
              threadId: thread.id,
              placeId: thread.placeId,
              title: thread.title,
              opening: excerpt(thread.firstPost, thread, personal, 480),
            },
          ];
        });
        return { authorId, kind, items, nextCursor: nextCursor(next, selection.cursor) };
      },
      alternatives(access, ['author_threads.list', 'author_posts.list']),
    ),
    tool(
      'subject_discussions',
      'Browse discussions or questions for one Subject across admitted places. Direct opening links and dedicated Realm sources are distinct. Keep the same selection while paging.',
      t.Object({ subjectId: id, selection: subjectSelection, cursor }, closed),
      async ({ subjectId, selection, cursor }) => {
        const page = result(
          await context
            .kernel()
            .subjects({ id: subjectId })
            .community.get({
              query: { ...selection, limit: '20', ...(cursor && { cursor }) },
            }),
        );
        if (page.entries.length > 20) throw invalid();
        const items = page.entries.flatMap((entry) => {
          if (entry.kind === 'quotation' || entry.kind !== selection.kind || entry.context.subject.id !== subjectId)
            throw invalid();
          const {
            thread,
            activity,
            source,
            context: { place },
          } = entry;
          if (
            thread.placeId !== place.id ||
            thread.kind !== 'discussion' ||
            (thread.question === true) !== (entry.kind === 'question') ||
            thread.card.currentness.source !== 'current' ||
            thread.card.currentness.place !== 'current' ||
            (selection.replyStatus && activity?.replyStatus !== selection.replyStatus)
          )
            throw invalid();
          if (
            (!personal && place.kind === 'realm' && place.visibility !== 'public') ||
            thread.card.state !== 'current' ||
            !opening(thread, personal)
          )
            return [];
          const reply = thread.card.acceptedAnswer;
          return [
            {
              threadId: thread.id,
              title: thread.title,
              place,
              source,
              publishedAt: entry.publishedAt,
              replyStatus: activity?.replyStatus,
              latestReply: activity?.latestReply,
              ...(reply && { acceptedAnswer: { postId: reply.postId, revisionId: reply.revisionId } }),
            },
          ];
        });
        return { subjectId, items, nextCursor: nextCursor(page.next, cursor) };
      },
      { access, operations: ['subject_community.list'] },
    ),
    tool(
      'subject_discussion_search',
      'Search replies by private phrase across a Subject discussion selection. Keep search cursors separate from list cursors and report incomplete coverage.',
      t.Object({ subjectId: id, selection: subjectSelection, ...searchFields }, closed),
      async ({ subjectId, ...query }) => {
        const page = result(await context.kernel().subjects({ id: subjectId })['community-search'].post(query));
        return { subjectId, ...searchResult(page, query) };
      },
      { access, operations: ['subject_community.search_discussions'] },
    ),
    tool(
      'discussion_read',
      'Read the current opening and one reply page without advancing reading marks. Keep sort and threadId with nextCursor. Use discussion_post for longer visible text. No spoiler reveals.',
      t.Object({ threadId: id, cursor, sort: t.Optional(t.Literal('new')) }, closed),
      async ({ threadId, ...position }) => {
        const { thread, replies, actions, acceptedAnswer, slowMode } = await readThread(
          context,
          viewer(),
          threadId,
          position,
        );
        const seen = new Set([thread.firstPost.id]);
        return {
          threadId,
          placeId: thread.placeId,
          kind: thread.kind,
          title: thread.title,
          question: !!thread.question,
          reply: actions.reply.state,
          slowMode,
          ...(acceptedAnswer && {
            acceptedAnswer: { postId: acceptedAnswer.postId, revisionId: acceptedAnswer.revisionId },
          }),
          opening: excerpt(thread.firstPost, thread, personal, 1600),
          replies: replies.items.map((post) => {
            if (seen.has(post.id)) throw invalid();
            seen.add(post.id);
            return excerpt(post, thread, personal, 640);
          }),
          nextCursor: replies.next,
        };
      },
      { access, operations: ['thread.reading_page'] },
    ),
    tool(
      'discussion_post',
      'Locate an exact current Post and read one window of spoiler-free plain text. Continue with its revisionId and nextOffset as offset. An edited or unavailable selection needs fresh review.',
      t.Object(
        { threadId: id, postId: id, revisionId: t.Optional(id), offset: t.Optional(t.Integer({ minimum: 0 })) },
        closed,
      ),
      async ({ threadId, postId, revisionId, offset }) => {
        if (offset && !revisionId) throw new AgentError('Continue with the original Post revision.');
        const { page, post } = await locatePost(context, viewer(), threadId, postId, revisionId);
        return { threadId, placeId: page.thread.placeId, ...excerpt(post, page.thread, personal, 4096, offset) };
      },
      { access, operations: ['post.locate', 'thread.reading_page'] },
    ),
  ];
}
