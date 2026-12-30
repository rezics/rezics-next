import { aboutPostPath } from '@rezics/definitions/about-post';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import { hasDocumentContent, serializeDocument, type DocumentSnapshot } from '@rezics/document/snapshot';
import {
  validCollectionDescription,
  type CollectionIntroduction,
  type CollectionIntroductionPatch,
} from '../collection-introduction';

export type IntroductionDraft = {
  description: DocumentSnapshot | null;
  snapshot: 'ready' | 'pending' | 'invalid';
  link: string;
  language: string;
  removeUnavailable: boolean;
};

/** On conflict reapply only the replacements the curator actually reviewed. */
export function introductionDraft(
  current?: CollectionIntroduction,
  changes?: CollectionIntroductionPatch,
): IntroductionDraft {
  const about = changes?.about === undefined ? current?.about : changes.about;
  return {
    description: changes?.description === undefined ? (current?.description ?? null) : changes.description,
    snapshot: 'ready',
    link: about ? `/posts/${about.postId}/revisions/${about.revisionId}` : '',
    language: about?.language ?? '',
    removeUnavailable: changes?.about === null,
  };
}

export function reviewIntroduction(current: CollectionIntroduction | undefined, draft: IntroductionDraft) {
  const patch: CollectionIntroductionPatch = {};
  const text = draft.description;
  const description = text && hasDocumentContent(text) ? text : null;
  const invalidDescription =
    draft.snapshot === 'invalid' || (!!description && !validCollectionDescription(description));
  const previous = current?.description ?? null;
  if (
    !invalidDescription &&
    description !== previous &&
    (!description || !previous || serializeDocument(description) !== serializeDocument(previous))
  )
    patch.description = description;

  const target = aboutPostPath(draft.link);
  const language = canonicalLanguageKey(draft.language.trim());
  const editing = !!(draft.link || draft.language);
  const invalidLink = editing && !target;
  const invalidLanguage = editing && !language;
  if (target && language) {
    const prior = current?.about;
    if (
      !prior ||
      target.postId !== prior.postId ||
      target.revisionId !== prior.revisionId ||
      language !== prior.language
    )
      patch.about = { ...target, language };
  } else if (!editing && (current?.about || (current?.aboutUnavailable && draft.removeUnavailable))) {
    patch.about = null;
  }

  const changed = patch.description !== undefined || patch.about !== undefined;
  const pending = draft.snapshot === 'pending';
  const invalid = invalidDescription || invalidLink || invalidLanguage;
  const value: CollectionIntroduction | undefined = changed
    ? {
        description: patch.description === undefined ? previous : patch.description,
        about: patch.about === undefined ? (current?.about ?? null) : patch.about,
        ...(patch.about === undefined && current?.aboutUnavailable ? { aboutUnavailable: true } : {}),
      }
    : current;
  return {
    value,
    pending,
    invalid,
    invalidDescription,
    invalidLink,
    invalidLanguage,
    dirty: changed || pending || invalid,
    patch: changed ? patch : undefined,
  };
}

export type IntroductionReview = ReturnType<typeof reviewIntroduction>;
