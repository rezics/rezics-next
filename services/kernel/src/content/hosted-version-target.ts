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

/** Repinning can select a new revision, but the same immutable revision cannot acquire a new digest. */
export function assertHostedRepin(current: HostedChapterTarget, next: HostedChapterTarget): void {
  if (!sameHostedSource(current, next) || (current.revisionId === next.revisionId && current.sha256 !== next.sha256))
    throw new InvalidHostedStructureError('Invalid hosted chapter repin');
}

export type HostedVersionBinding = Readonly<{ kind: 'chapter' | 'part'; target: HostedChapterTarget | null }>;

/** Decode the product fields separately from the generic ordered index payload.
 * An unavailable entry retains only kind and membership. */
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
