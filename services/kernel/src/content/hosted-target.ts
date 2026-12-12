import { routeOf } from '../route/contract.ts';
import { InvalidHostedStructureError, type HostedChapterTarget } from './hosted-chapters-model.ts';

/** A staged source carries its namespace even if a Book and Thread have identical UUIDs. */
export function hostedSourceKey(target: HostedChapterTarget): string {
  return 'documentId' in target ? `book/${target.catalogueId}` : `thread/${target.threadId}`;
}

export function hostedDocumentId(target: HostedChapterTarget): string {
  return 'documentId' in target ? target.documentId : target.postId;
}

export function hostedTargetKey(target: HostedChapterTarget): string {
  return `${hostedSourceKey(target)}/${hostedDocumentId(target)}/${target.revisionId}/${target.sha256}`;
}

export function sameHostedSource(left: HostedChapterTarget, right: HostedChapterTarget): boolean {
  return 'documentId' in left
    ? 'documentId' in right && left.catalogueId === right.catalogueId && left.documentId === right.documentId
    : 'postId' in right && left.threadId === right.threadId && left.postId === right.postId;
}

export function sameHostedTarget(left: HostedChapterTarget, right: HostedChapterTarget): boolean {
  return sameHostedSource(left, right) && left.revisionId === right.revisionId && left.sha256 === right.sha256;
}

function validateIdentity(target: HostedChapterTarget): void {
  const original = 'documentId' in target;
  const source = original ? target.catalogueId : target.threadId;
  const route = routeOf(source);
  if (
    route === null ||
    routeOf(hostedDocumentId(target)) !== route ||
    routeOf(target.revisionId) !== route ||
    typeof target.sha256 !== 'string' ||
    !/^[0-9a-f]{64}$/.test(target.sha256) ||
    (original ? 'threadId' in target || 'postId' in target : 'catalogueId' in target)
  )
    throw new InvalidHostedStructureError('Invalid chapter source');
}

/** Storage cursors also address catalogue openings. Placement checks are stricter. */
export function hostedTargetFromKey(
  sourceKey: string,
  documentId: string,
  revisionId: string,
  sha256: string,
): HostedChapterTarget {
  let target: HostedChapterTarget;
  if (sourceKey.startsWith('book/')) target = { catalogueId: sourceKey.slice(5), documentId, revisionId, sha256 };
  else if (sourceKey.startsWith('thread/'))
    target = { threadId: sourceKey.slice(7), postId: documentId, revisionId, sha256 };
  else throw new InvalidHostedStructureError('Unknown chapter source');
  validateIdentity(target);
  return target;
}

/** A Post may come from another home. A private chapter belongs to exactly one Book. */
export function validateHostedTarget(target: HostedChapterTarget, catalogueId: string): void {
  validateIdentity(target);
  if ('documentId' in target && (target.catalogueId !== catalogueId || target.documentId === catalogueId))
    throw new InvalidHostedStructureError('Invalid manuscript chapter for this Book');
}
