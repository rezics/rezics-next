import { InvalidHostedStructureError, type HostedChapterTarget } from './hosted-chapters-model.ts';
import { sameHostedSource, validateHostedTarget } from './hosted-target.ts';

export type HostedSourceColumns = Readonly<{
  thread_id: string | null;
  post_id: string | null;
  document_id: string | null;
}>;

export type HostedOccurrenceIdentity = HostedSourceColumns & Readonly<{ kind: 'part' | 'chapter' }>;

export function hostedSourceColumns(target: HostedChapterTarget | null): HostedSourceColumns {
  if (target === null) return { thread_id: null, post_id: null, document_id: null };
  return 'documentId' in target
    ? { thread_id: null, post_id: null, document_id: target.documentId }
    : { thread_id: target.threadId, post_id: target.postId, document_id: null };
}

/** A retained chapter revision gets its source from the enclosing Book's permanent occurrence. */
export function hostedStoredTarget(
  catalogueId: string,
  row: HostedSourceColumns & Readonly<{ target_revision_id: string | null; sha256: string | null }>,
): HostedChapterTarget {
  if (row.target_revision_id === null || row.sha256 === null) throw new InvalidHostedStructureError();
  const pin = { revisionId: row.target_revision_id, sha256: row.sha256 };
  let target: HostedChapterTarget;
  if (row.document_id !== null && row.thread_id === null && row.post_id === null) {
    target = { catalogueId, documentId: row.document_id, ...pin };
  } else if (row.document_id === null && row.thread_id !== null && row.post_id !== null) {
    target = { threadId: row.thread_id, postId: row.post_id, ...pin };
  } else {
    throw new InvalidHostedStructureError('Invalid hosted chapter binding');
  }
  validateHostedTarget(target, catalogueId);
  return target;
}

export type HostedBuilderTargetColumns = Readonly<{
  target_thread_id: string | null;
  target_post_id: string | null;
  target_document_id: string | null;
  target_revision_id: string | null;
  target_sha256: string | null;
}>;

export function hostedBuilderTargetColumns(
  catalogueId: string,
  target: HostedChapterTarget | null,
): HostedBuilderTargetColumns {
  if (target !== null) validateHostedTarget(target, catalogueId);
  const source = hostedSourceColumns(target);
  return {
    target_thread_id: source.thread_id,
    target_post_id: source.post_id,
    target_document_id: source.document_id,
    target_revision_id: target?.revisionId ?? null,
    target_sha256: target?.sha256 ?? null,
  };
}

export function hostedBuilderTarget(
  catalogueId: string,
  row: HostedBuilderTargetColumns & Readonly<{ kind: 'part' | 'chapter'; title: string | null }>,
): HostedChapterTarget | null {
  if (
    row.target_thread_id === null &&
    row.target_post_id === null &&
    row.target_document_id === null &&
    row.target_revision_id === null &&
    row.target_sha256 === null &&
    (row.kind === 'part' || row.title === null)
  )
    return null;
  if (row.kind !== 'chapter') throw new InvalidHostedStructureError();
  return hostedStoredTarget(catalogueId, {
    thread_id: row.target_thread_id,
    post_id: row.target_post_id,
    document_id: row.target_document_id,
    target_revision_id: row.target_revision_id,
    sha256: row.target_sha256,
  });
}

/** Repinning can select a new revision, but the same immutable revision cannot acquire a new digest. */
export function assertHostedRepin(current: HostedChapterTarget, next: HostedChapterTarget): void {
  if (!sameHostedSource(current, next) || (current.revisionId === next.revisionId && current.sha256 !== next.sha256))
    throw new InvalidHostedStructureError('Invalid hosted chapter repin');
}

export type HostedVersionBinding = Readonly<{ kind: 'chapter' | 'part'; target: HostedChapterTarget | null }>;

/** Decode the product fields separately from the generic ordered index payload.
 * An unavailable maintenance entry retains only kind and membership. */
export function hostedVersionBinding(catalogueId: string, value: unknown): HostedVersionBinding {
  if (!value || typeof value !== 'object' || !('kind' in value)) throw new InvalidHostedStructureError();
  const target = 'target' in value ? value.target : undefined;
  if (value.kind === 'part' && (target === null || target === undefined)) return { kind: 'part', target: null };
  if (value.kind !== 'chapter') throw new InvalidHostedStructureError();
  if (target === null && 'title' in value && value.title === null) return { kind: 'chapter', target: null };
  if (!target || typeof target !== 'object') throw new InvalidHostedStructureError();
  const pin = target as HostedChapterTarget;
  validateHostedTarget(pin, catalogueId);
  return { kind: 'chapter', target: pin };
}

export function assertHostedVersionIdentity(
  catalogueId: string,
  identity: HostedOccurrenceIdentity,
  value: unknown,
): void {
  const binding = hostedVersionBinding(catalogueId, value);
  if (identity.kind !== binding.kind) throw new InvalidHostedStructureError('Invalid hosted occurrence kind');
  if (binding.kind === 'chapter' && binding.target === null) return;
  const source = hostedSourceColumns(binding.target);
  if (
    source.thread_id !== identity.thread_id ||
    source.post_id !== identity.post_id ||
    source.document_id !== identity.document_id
  )
    throw new InvalidHostedStructureError('Invalid hosted occurrence source');
}
