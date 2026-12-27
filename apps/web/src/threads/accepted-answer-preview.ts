export type AcceptedAnswerPreview = Readonly<{ postId: string; revisionId: string; excerpt: string | null }>;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Only the exact reply disclosed alongside a current discussion opening can be an answer. */
export function receiveAcceptedAnswer(value: unknown, openingId: string): AcceptedAnswerPreview | null {
  if (
    !value ||
    typeof value !== 'object' ||
    !('postId' in value) ||
    typeof value.postId !== 'string' ||
    !uuid.test(value.postId) ||
    value.postId === openingId ||
    !('revisionId' in value) ||
    typeof value.revisionId !== 'string' ||
    !uuid.test(value.revisionId) ||
    !('excerpt' in value) ||
    (value.excerpt !== null && (typeof value.excerpt !== 'string' || value.excerpt.length > 320))
  )
    return null;
  return { postId: value.postId, revisionId: value.revisionId, excerpt: value.excerpt };
}
