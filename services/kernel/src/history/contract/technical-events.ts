import { EVENT_CLASSIFICATIONS } from './contracts.ts';

// Command validates the closed wire schema first. A technical branch on an
// otherwise personal type also needs the resource witness below.
export const TECHNICAL_EVENT_SUBJECTS = Object.freeze({
  'com.rezics.library.subject.listed.v1': 'subjectId',
  'com.rezics.rating.public_figure.changed.v1': 'subjectId',
  'com.rezics.rating.realm_rank.changed.v1': 'subjectId',
  'com.rezics.content.review-discovery.opened.v1': 'id',
  'com.rezics.content.review-discovery.progress.v1': 'id',
  'com.rezics.content.post.erased.v1': 'postId',
  'com.rezics.content.moderation.erasure.v1': null,
  'com.rezics.content.media.collection-pending.v1': 'mediaId',
  'com.rezics.content.media.collected.v1': 'mediaId',
  'com.rezics.content.media.purged.v1': 'mediaId',
  'com.rezics.content.report-target.projected.v1': 'targetId',
  'com.rezics.content.report.resolved.v1': 'reportId',
} as const);

export function technicalHistoryEvent(event: { type: string; subject?: string | undefined; data: unknown }) {
  const { type, subject } = event;
  if (!Object.hasOwn(TECHNICAL_EVENT_SUBJECTS, type))
    return (
      subject === undefined &&
      Object.hasOwn(EVENT_CLASSIFICATIONS, type) &&
      EVENT_CLASSIFICATIONS[type as keyof typeof EVENT_CLASSIFICATIONS].kind === 'non-personal'
    );
  const key = TECHNICAL_EVENT_SUBJECTS[type as keyof typeof TECHNICAL_EVENT_SUBJECTS];
  if (!event.data || typeof event.data !== 'object') return false;
  const data = event.data as Record<string, unknown>;
  if (key === null)
    return (
      subject === undefined &&
      Array.isArray(data.postIds) &&
      !data.postIds.length &&
      Array.isArray(data.mediaIds) &&
      !data.mediaIds.length
    );
  if (subject === undefined || subject !== data[key]) return false;
  switch (key) {
    case 'reportId':
      return Object.keys(data).length === 1;
    case 'targetId':
      return ['board', 'thread', 'post', 'subject', 'realm', 'manuscript'].includes(String(data.targetKind));
    case 'postId':
      return data.accountErasure === true;
    case 'mediaId':
      return typeof data.containerId === 'string';
    case 'id':
      return typeof data.route === 'number' && data.route % 16 === 0;
    case 'subjectId':
      return true;
  }
}

/** These service commands must retain a write basis for the original Semantic
 * disposition. The account-agent case additionally requires a same-transaction
 * terminal Source record, independently verified by the writer at commit. */
export function semanticHistoryCheckpoint(
  event: { type: string; subject?: string | undefined; data: unknown },
  basis: { actorAccountId: string | null; clientId: string | null; requestedBy: string | null },
  count: number,
) {
  if (event.subject !== undefined || basis.requestedBy !== null || !basis.actorAccountId) return false;
  if (basis.clientId === 'semantic-account-agent')
    return count === 1 && event.type === 'com.rezics.semantic.erasure.checkpoint.v1';
  if (basis.actorAccountId !== '00000000-0000-8000-8000-000000000001') return false;
  if (basis.clientId === 'internal-semantic-context-directory')
    return event.type === 'com.rezics.semantic.context-directory.changed.v1';
  if (
    basis.clientId === 'internal-semantic-erasure' &&
    (event.type === 'com.rezics.semantic.canonical-generation.committed.v1' ||
      event.type === 'com.rezics.semantic.identity-epoch.bootstrap-scheduled.v1')
  )
    return true;
  return (
    (basis.clientId === 'internal-semantic-erasure' || basis.clientId === 'internal-semantic-erasure-source') &&
    (event.type === 'com.rezics.semantic.erasure.checkpoint.v1' ||
      event.type === 'com.rezics.semantic.erasure.scheduled.v1')
  );
}
