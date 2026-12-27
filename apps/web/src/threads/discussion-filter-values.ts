import { boardQuestionStatus, type BoardQuestionStatus } from './board-question-status';

export type DiscussionFiltersValue = {
  query?: string;
  questionsOnly?: 'yes';
  questionStatus?: BoardQuestionStatus;
};

export function canSearchBoardReplies(filters: DiscussionFiltersValue) {
  return filters.questionStatus !== 'no-public-replies';
}

// Leave room for the native cursor and encoded listing address on Thread and revision links.
export const discussionQueryLimit = 256;

export function discussionQuery(input: unknown): string | undefined {
  if (typeof input !== 'string' || input.length > discussionQueryLimit || /[\u0000-\u001f\u007f]/u.test(input))
    return undefined;
  return input.trim() || undefined;
}

export function discussionFilters(input: Record<string, unknown>): DiscussionFiltersValue {
  const query = discussionQuery(input.query);
  const questionStatus = boardQuestionStatus(input.questionStatus);
  return {
    ...(query ? { query } : {}),
    ...(input.questionsOnly === 'yes' ? { questionsOnly: 'yes' as const } : {}),
    ...(questionStatus ? { questionStatus } : {}),
  };
}

export function discussionSort(input: unknown): 'new' | 'hot' | 'active' | 'oldest' {
  return input === 'active' || input === 'oldest' || input === 'hot' ? input : 'new';
}

/** The Board's native active rank is weighted, distinct from the visible chronology. */
export function boardRequestSort(sort: ReturnType<typeof discussionSort>) {
  return sort === 'active' ? 'recent' : sort === 'new' ? 'newest' : sort;
}
