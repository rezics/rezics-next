import { t } from 'elysia';
import type { Static } from 'typebox';
import { memoizedValue } from '../memoized.ts';
import { ProblemError } from '../http/problem-error.ts';
import { listBoardOpeningThreads, type ContentBoardDependencies } from './boards.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
import { readPublicationPolicy } from './publication-policy.ts';
import { BoardThreadsQuerySchema, SubjectCommunityQuerySchema } from './schemas.ts';
import { selectionSearchSchemas } from './selection-search-schema.ts';
import { searchDiscussionSelection } from './selection-search.ts';
import { listSubjectCommunity } from './subject-community-feed.ts';
import type { SubjectThreadDependencies } from './subject-threads.ts';

export function discussionSearchInputs() {
  return memoizedValue(discussionSearchInputs, buildDiscussionSearchInputs);
}

function buildDiscussionSearchInputs() {
  const { selectionSearchFields } = selectionSearchSchemas();
  const closed = { additionalProperties: false } as const;
  const board = BoardThreadsQuerySchema().properties;
  const BoardSearchInput = t.Object(
    {
      ...selectionSearchFields,
      selection: t.Object(
        {
          sort: board.sort,
          query: board.query,
          questionsOnly: board.questionsOnly,
          replyStatus: board.replyStatus,
        },
        closed,
      ),
    },
    closed,
  );

  const SubjectSearchInput = t.Object(
    {
      ...selectionSearchFields,
      selection: t.Object(
        {
          kind: t.Union([t.Literal('all'), t.Literal('discussion'), t.Literal('question')]),
          sort: SubjectCommunityQuerySchema().properties.sort,
          replyStatus: SubjectCommunityQuerySchema().properties.replyStatus,
        },
        closed,
      ),
    },
    closed,
  );
  return { BoardSearchInput, SubjectSearchInput };
}

type DiscussionSearchInputs = ReturnType<typeof discussionSearchInputs>;
type Observe = (anchor: AnchoredPosition) => void;

/** Keep all filter predicates. Mutable ranks cannot serve as an exhaustive traversal key. */
export async function searchBoardReplies(
  deps: ContentBoardDependencies,
  context: ReadContext,
  placeId: string,
  input: Static<DiscussionSearchInputs['BoardSearchInput']>,
  observe: Observe,
) {
  const scope = { placeId, kind: 'discussion' } as const;
  const boardId = await readPublicationPolicy(deps.pool, scope, context.deadline);
  if (!boardId) throw new ProblemError('not_found');
  const { sort = 'newest', query, questionsOnly, replyStatus } = input.selection;
  const selection = { placeId, boardId, sort, query, questionsOnly, replyStatus };
  const result = await searchDiscussionSelection(
    deps,
    context,
    { ...input, source: 'publication_place.search_discussions', selection },
    async (cursor) => {
      const page = await listBoardOpeningThreads(
        deps,
        boardId,
        context,
        {
          ...input.selection,
          sort: sort === 'oldest' ? 'oldest' : 'newest',
          ...(cursor ? { cursor } : {}),
        },
        'search',
      );
      for (const anchor of page.anchors) observe(anchor);
      const discussions = [...page.pinnedThreads, ...page.entries].flatMap((thread) =>
        thread.placeId === placeId &&
        thread.kind === 'discussion' &&
        thread.availability === 'available' &&
        thread.firstPost.availability === 'available'
          ? [{ id: thread.id, title: thread.title }]
          : [],
      );
      return { discussions, nextCursor: page.nextCursor, coverage: 'current' };
    },
  );
  if ((await readPublicationPolicy(deps.pool, scope, context.deadline)) !== boardId)
    throw new ProblemError('not_found');
  return result;
}

/** A question's chosen writing place does not narrow a Subject-wide read. */
export function searchSubjectReplies(
  deps: SubjectThreadDependencies,
  context: ReadContext,
  subjectId: string,
  input: Static<DiscussionSearchInputs['SubjectSearchInput']>,
  observe: Observe,
) {
  const { kind, sort = 'newest', replyStatus } = input.selection;
  if ((sort === 'active' || replyStatus) && kind === 'all') throw new ProblemError('invalid_request');
  const selection = { subjectId, kind, sort, replyStatus };
  return searchDiscussionSelection(
    deps,
    context,
    { ...input, source: 'subject_community.search_discussions', selection },
    async (cursor) => {
      const page = await listSubjectCommunity(
        deps,
        subjectId,
        context,
        {
          kind,
          ...(replyStatus ? { replyStatus } : {}),
          sort: sort === 'oldest' ? 'oldest' : 'newest',
          limit: 8,
          ...(cursor ? { cursor } : {}),
        },
        false,
      );
      for (const anchor of page.anchors) observe(anchor);
      const discussions = page.entries.flatMap((entry) =>
        entry.kind === 'quotation' ? [] : [{ id: entry.thread.id, title: entry.thread.title }],
      );
      return { discussions, nextCursor: page.next, coverage: 'current' };
    },
  );
}
