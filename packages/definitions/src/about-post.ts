import { canonicalLanguageKey } from './language.ts';

export const ABOUT_POST = 'rezics:aboutPost';

export const REVIEW_SUMMARY_POST = 'rezics:reviewSummaryPost';

export function isPostPlacement(property: unknown) {
  return property === ABOUT_POST || property === REVIEW_SUMMARY_POST;
}

/** A catalogue value carries the article language independently of the visitor's URL locale. */
export function aboutPostTarget(content: unknown) {
  if (!content || typeof content !== 'object' || !('text' in content) || !('language' in content)) return;
  const { text, language } = content;
  if (typeof text !== 'string' || typeof language !== 'string' || canonicalLanguageKey(language) !== language) return;
  const path = aboutPostPath(text);
  return path && { ...path, language };
}

export function aboutPostPath(text: unknown) {
  if (typeof text !== 'string') return;
  const [, posts, postId, revisions, revisionId] = text.split('/');
  const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  if (
    posts !== 'posts' ||
    revisions !== 'revisions' ||
    !postId ||
    !revisionId ||
    !id.test(postId) ||
    !id.test(revisionId) ||
    text !== `/posts/${postId}/revisions/${revisionId}`
  )
    return;
  return { postId, revisionId };
}

export function aboutPostStatement(statement: unknown) {
  if (!statement || typeof statement !== 'object' || !('value' in statement)) return;
  const { value } = statement;
  if (!value || typeof value !== 'object' || !('type' in value) || value.type !== 'value' || !('content' in value))
    return;
  return aboutPostTarget(value.content);
}
