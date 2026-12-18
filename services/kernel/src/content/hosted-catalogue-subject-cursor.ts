import { createHash } from 'node:crypto';
import type { ListCursorBinding } from '../tokens/list-cursor.ts';
import type { ReadContext } from './model.ts';

export function hostedViewerKey(context: ReadContext): string {
  const actor = context.actor;
  if (actor.kind === 'anonymous') return 'anonymous';
  return createHash('sha256')
    .update(
      JSON.stringify([actor.accountId, actor.clientId, actor.requestedBy, actor.authnEpoch, [...actor.scopes].sort()]),
    )
    .digest('hex');
}

export function hostedSubjectCursorBinding(
  subjectId: string,
  context: ReadContext,
  limit: number,
  includeTitle = false,
  includeLatestChapter = false,
): ListCursorBinding {
  return {
    route: 'content.hosted-catalogue.for-subject',
    viewer: context.actor.kind === 'anonymous' ? null : context.actor.accountId,
    query: {
      subjectId,
      limit,
      viewer: hostedViewerKey(context),
      ...(includeTitle ? { includeTitle: true } : {}),
      ...(includeLatestChapter ? { includeLatestChapter: true } : {}),
    },
  };
}
