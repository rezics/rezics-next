import { aboutPostTarget } from '@rezics/definitions/about-post';
import {
  checkDocument,
  documentContainsMedia,
  hasDocumentContent,
  serializeDocument,
  type DocumentSnapshot,
} from '@rezics/document/snapshot';

export type CollectionIntroduction = {
  description: DocumentSnapshot | null;
  about: { postId: string; revisionId: string; language: string } | null;
  aboutUnavailable?: true;
};
export type CollectionIntroductionPatch = Partial<Pick<CollectionIntroduction, 'about' | 'description'>>;

export function validCollectionDescription(value: unknown): value is DocumentSnapshot {
  return (
    checkDocument(value) &&
    value.profile === 'text' &&
    !documentContainsMedia(value.doc) &&
    hasDocumentContent(value) &&
    new TextEncoder().encode(serializeDocument(value)).byteLength <= 64 * 1024
  );
}

function validAbout(value: unknown): value is NonNullable<CollectionIntroduction['about']> {
  if (!value || typeof value !== 'object' || !('postId' in value && 'revisionId' in value && 'language' in value))
    return false;
  const { postId, revisionId, language } = value;
  return (
    Object.keys(value).length === 3 &&
    typeof postId === 'string' &&
    typeof revisionId === 'string' &&
    !!aboutPostTarget({ text: `/posts/${postId}/revisions/${revisionId}`, language })
  );
}

/** Check each submitted replacement. An omitted field must never clear a selection hidden from the editor. */
export function collectionIntroductionPatch(value: unknown): CollectionIntroductionPatch | undefined {
  if (!value || typeof value !== 'object' || Object.keys(value).some((key) => key !== 'description' && key !== 'about'))
    return;
  const patch: CollectionIntroductionPatch = {};
  if ('description' in value) {
    if (value.description !== null && !validCollectionDescription(value.description)) return;
    patch.description = value.description;
  }
  if ('about' in value) {
    if (value.about !== null && !validAbout(value.about)) return;
    patch.about = value.about;
  }
  if ('description' in patch || 'about' in patch) return patch;
}

export function parseCollectionIntroduction(value: unknown): CollectionIntroduction | undefined {
  if (!value || typeof value !== 'object' || !('description' in value && 'about' in value)) return;
  const { description, about } = value;
  if (description !== null && !validCollectionDescription(description)) return;
  if (about !== null && !validAbout(about)) return;
  const unavailable = 'aboutUnavailable' in value && value.aboutUnavailable === true && !about;
  return { description, about, ...(unavailable ? { aboutUnavailable: true } : {}) };
}
