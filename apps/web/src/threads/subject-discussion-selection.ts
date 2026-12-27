export const subjectReplyStatuses = ['no-replies', 'unaccepted', 'answered'] as const;
export type SubjectReplyStatus = (typeof subjectReplyStatuses)[number];

export function subjectReplyStatus(value: unknown) {
  return subjectReplyStatuses.find((status) => status === value);
}

/** Both the feed and private reply search use this selection. The Realm only chooses where to publish. */
export function subjectDiscussionSelection(
  view: 'discussion' | 'questions',
  sort: 'newest' | 'oldest' | 'active' | undefined,
  replyStatus: SubjectReplyStatus | undefined,
) {
  return {
    kind: view === 'questions' ? 'question' : replyStatus || sort === 'active' ? 'discussion' : 'all',
    sort: sort ?? 'newest',
    ...(replyStatus ? { replyStatus } : {}),
  } as const;
}

export function subjectDiscussionSelectionFromParams(view: 'discussion' | 'questions', params: URLSearchParams) {
  const sort = params.get('sort');
  return subjectDiscussionSelection(
    view,
    sort === 'active' || sort === 'oldest' ? sort : 'newest',
    subjectReplyStatus(params.get('replyStatus')),
  );
}
