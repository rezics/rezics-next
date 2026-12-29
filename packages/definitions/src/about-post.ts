import { canonicalLanguageKey } from './language.ts';
import type { Release } from './portable.ts';

export const ABOUT_POST = 'rezics:aboutPost';

export function isPostPlacement(property: unknown) {
  return property === ABOUT_POST;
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

/** An ambiguous or malformed selected translation invalidates this placement. */
export function aboutTranslations(rows: Iterable<{ candidate: string | null; statement: unknown }>) {
  const translations = new Map<string, NonNullable<ReturnType<typeof aboutPostStatement>> & { candidate: string }>();
  for (const { candidate, statement } of rows) {
    if (!statement || typeof statement !== 'object' || !('rank' in statement)) return;
    if (statement.rank === 'deprecated') continue;
    const target = aboutPostStatement(statement);
    if (
      !target ||
      !candidate ||
      (statement.rank !== 'preferred' && statement.rank !== 'normal') ||
      translations.size >= 32 ||
      translations.has(target.language)
    )
      return;
    translations.set(target.language, { ...target, candidate });
  }
  return translations;
}

/** Check the property in the release pinned to this Subject, including historical reads. */
export function supportsSubjectAbout(type: string, release?: Partial<Pick<Release, 'types' | 'properties'>>) {
  const fields = release?.types?.[type]?.properties;
  const property = release?.properties?.[ABOUT_POST];
  return (
    Array.isArray(fields) &&
    fields.includes(ABOUT_POST) &&
    property?.datatype === 'monolingualtext' &&
    property.multivalued === true
  );
}

/** An unresolved choice, an invalid statement or an ambiguous language cannot supply an introduction. */
export function subjectAboutTranslations(subject: {
  resolution?: Record<string, unknown>;
  statements: Record<string, readonly { id: string; property: { id: string; data_type: string } }[]>;
}) {
  if (subject.resolution?.[ABOUT_POST]) return;
  const rows = subject.statements[ABOUT_POST];
  if (!Array.isArray(rows) || !rows.length) return;
  return aboutTranslations(
    rows.map((row) => ({
      candidate: row?.property?.id === ABOUT_POST && row.property.data_type === 'monolingualtext' ? row.id : null,
      statement: row,
    })),
  );
}
