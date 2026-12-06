import type { PublicationThreadsResponse } from '@rezics/client';

export type BoardQuestion = NonNullable<PublicationThreadsResponse['questions']>[number];
export type BoardQuestionStatus = BoardQuestion['status'];
export const boardQuestionStatuses = [
  'no-public-replies',
  'unaccepted',
  'answered',
] as const satisfies readonly BoardQuestionStatus[];

export function boardQuestionStatus(value: unknown): BoardQuestionStatus | undefined {
  return boardQuestionStatuses.find((status) => status === value);
}

/** Receive only statuses for the currently disclosed Board rows. An empty projection still enables the filter. */
export function receiveBoardQuestions(value: unknown, rows: ReadonlySet<string>): BoardQuestion[] | undefined {
  if (!Array.isArray(value) || value.length > rows.size) return;
  const seen = new Set<string>();
  const questions: BoardQuestion[] = [];
  for (const item of value as unknown[]) {
    if (!item || typeof item !== 'object' || !('threadId' in item) || typeof item.threadId !== 'string') return;
    const threadId = item.threadId;
    const status = 'status' in item ? boardQuestionStatus(item.status) : undefined;
    if (!status || !rows.has(threadId) || seen.has(threadId)) return;
    seen.add(threadId);
    questions.push({ threadId, status });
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
