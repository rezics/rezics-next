import type { ThreadPublication } from './new-thread-read';
import { isPublicationScopeId } from './publication-scope';

/** A new publication has no native draft or board identity. Keep its storage lookup separate. */
export type PublicationWritingScope = {
  kind: 'publication';
  placeId: string;
  postKind: 'discussion' | 'question' | 'review';
  root?: string;
  subjects: string[];
};

export const browserWritingSubjectLimit = 16;

export function isPublicationWritingScope(
  value: Record<string, unknown>,
): value is Record<string, unknown> & PublicationWritingScope {
  if (value.kind !== 'publication' || !isPublicationScopeId(value.placeId)) return false;
  if (value.postKind !== 'discussion' && value.postKind !== 'question' && value.postKind !== 'review') return false;
  if (value.root !== undefined || value.postKind !== 'discussion') {
    if (!isPublicationScopeId(value.root)) return false;
  }
  if (Object.keys(value).some((key) => !['kind', 'placeId', 'postKind', 'root', 'subjects'].includes(key)))
    return false;
  const subjects = value.subjects;
  return (
    Array.isArray(subjects) &&
    subjects.length <= browserWritingSubjectLimit &&
    subjects.every((id, index) => isPublicationScopeId(id) && id !== value.root && (!index || id > subjects[index - 1]))
  );
}

export function publicationWritingScope(
  publication: ThreadPublication,
  references: readonly string[],
): PublicationWritingScope | null {
  const scope: PublicationWritingScope = {
    kind: 'publication',
    placeId: publication.placeId,
    postKind: publication.kind === 'discussion' && publication.question ? 'question' : publication.kind,
    ...(publication.subjectId ? { root: publication.subjectId } : {}),
    subjects: [...new Set(references)].sort(),
  };
  return isPublicationWritingScope(scope) ? scope : null;
}
