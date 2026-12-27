import type { PublicationThreadsResponse } from '@rezics/client';
import { isPublicationScopeId } from './publication-scope';

export type BoardQuestion = NonNullable<PublicationThreadsResponse['questions']>[number];
export type BoardQuestionStatus = Exclude<BoardQuestion['status'], 'incomplete'>;
export const boardQuestionStatuses = [
  'no-public-replies',
  'unaccepted',
  'answered',
] as const satisfies readonly BoardQuestionStatus[];

export function boardQuestionStatus(value: unknown): BoardQuestionStatus | undefined {
  return boardQuestionStatuses.find((status) => status === value);
}

/** An empty projection still enables the filter. Never promote a reply head or excerpt into an accepted version. */
export function receiveBoardQuestions(value: unknown, rows: ReadonlySet<string>): BoardQuestion[] | undefined {
  if (!Array.isArray(value) || value.length > rows.size) return;
  const seen = new Set<string>();
  const questions: BoardQuestion[] = [];
  for (const item of value as unknown[]) {
    if (!item || typeof item !== 'object' || !('threadId' in item) || typeof item.threadId !== 'string') return;
    const threadId = item.threadId;
    const status =
      'status' in item ? (item.status === 'incomplete' ? 'incomplete' : boardQuestionStatus(item.status)) : undefined;
    if (!status || !rows.has(threadId) || seen.has(threadId)) return;
    seen.add(threadId);
    const ref = status === 'answered' && 'answer' in item ? item.answer : null;
    const answer =
      ref &&
      typeof ref === 'object' &&
      'postId' in ref &&
      isPublicationScopeId(ref.postId) &&
      'revisionId' in ref &&
      isPublicationScopeId(ref.revisionId)
        ? { postId: ref.postId, revisionId: ref.revisionId }
        : undefined;
    questions.push({ threadId, status, ...(answer ? { answer } : {}) });
  }
  return questions;
}

export function matchesBoardQuestionStatus(
  questions: readonly BoardQuestion[] | undefined,
  expected: BoardQuestionStatus | undefined,
  visibleRows: number,
): boolean {
  return (
    expected === undefined ||
    (questions !== undefined && questions.length === visibleRows && questions.every((row) => row.status === expected))
  );
}

type BoardActivity = NonNullable<PublicationThreadsResponse['threads'][number]['activity']>;

/** Carry only this reader's current reply locator. A hidden head cannot lend the list its date. */
export function receiveBoardActivity(value: unknown): BoardActivity {
  if (!value || typeof value !== 'object' || !('replyStatus' in value)) throw new TypeError('Missing activity');
  const { replyStatus } = value;
  if (
    replyStatus !== 'no-replies' &&
    replyStatus !== 'unaccepted' &&
    replyStatus !== 'answered' &&
    replyStatus !== 'unknown'
  )
    throw new TypeError('Invalid reply status');
  if (!('latestReply' in value)) return { replyStatus };
  const latest = value.latestReply;
  if (
    replyStatus === 'no-replies' ||
    replyStatus === 'unknown' ||
    !latest ||
    typeof latest !== 'object' ||
    !('postId' in latest) ||
    !isPublicationScopeId(latest.postId) ||
    !('at' in latest) ||
    typeof latest.at !== 'string' ||
    !Number.isFinite(Date.parse(latest.at))
  )
    throw new TypeError('Invalid latest reply');
  return { replyStatus, latestReply: { postId: latest.postId, at: latest.at } };
}
