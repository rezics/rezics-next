import {
  isArticleSlug,
  isBlogDate,
  isBlogLanguage,
  isBlogImage,
  blogImageId,
  validatePageFiling,
  type ArticleDraft,
  type ArticleKind,
  type ManagedPage,
  type PageResultFor,
} from '@rezics/blog';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import { fromPlainText, hasDocumentContent, documentPhotoAlts } from '@rezics/document';
import { m } from '../../paraglide/messages.js';
import type { BlogPrivateProps } from '../bridge';

export type EditorProps = BlogPrivateProps & {
  pageId: string;
  articleId?: string;
  kind?: ArticleKind;
};
export type SavedDraft = PageResultFor<'draft'>;
export type Address = { kind: ArticleKind; language: string; slug: string };
export type WorkingDraft = Address & { draft: ArticleDraft };

export function openDraft(page: ManagedPage, saved: SavedDraft | null, kind: ArticleKind): WorkingDraft {
  if (saved) {
    const { kind, language, slug } = saved.article;
    return { kind, language, slug, draft: saved.draft };
  }
  return {
    kind,
    language: page.language,
    slug: '',
    draft: {
      title: '',
      summary: '',
      licence: 'LicenseRef-All-Rights-Reserved',
      body: fromPlainText('', 'blocks'),
      subjectIds: [],
      commentsEnabled: kind === 'article' && page.commentsEnabled,
      filing: { policyRevision: page.classification.revision, choices: [] },
    },
  };
}

export function suggestedSlug(title: string, fallback: string) {
  return (
    title
      .normalize('NFKD')
      .toLowerCase()
      .replace(/\p{M}/gu, '')
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 120)
      .replace(/^-|-$/g, '') || fallback
  );
}

export function normalized(work: WorkingDraft): WorkingDraft {
  const { coverUrl, originalDate, byline, ...draft } = work.draft;
  return {
    ...work,
    language: canonicalLanguageKey(work.language.trim()) ?? work.language,
    slug: work.slug.trim(),
    draft: {
      ...draft,
      title: draft.title.trim(),
      summary: draft.summary.trim(),
      licence: draft.licence.trim(),
      ...(coverUrl?.trim() ? { coverUrl: coverUrl.trim() } : {}),
      ...(originalDate ? { originalDate } : {}),
      ...(byline?.trim() ? { byline: byline.trim() } : {}),
    },
  };
}

export function validateDraft(work: WorkingDraft, page: ManagedPage, saved: SavedDraft | null, publish = false) {
  const { draft, slug, language } = work;
  if (!draft.title || (publish && !hasDocumentContent(draft.body))) return m.blog_editor_incomplete();
  if (!isArticleSlug(slug)) return m.blog_editor_invalid_slug();
  if (!isBlogLanguage(language)) return m.editor_behavior_invalid_language();
  if (!draft.licence) return m.blog_editor_licence_hint();
  if (draft.originalDate && (!isBlogDate(draft.originalDate) || draft.originalDate.startsWith('0000')))
    return m.blog_editor_invalid_date();
  if (draft.coverUrl && !isBlogImage(draft.coverUrl)) return m.blog_editor_invalid_cover();
  const native = new Set<string>();
  for (const src of [draft.coverUrl, ...documentPhotoAlts(draft.body.doc, true).keys()]) {
    if (!src) continue;
    if (!isBlogImage(src)) return m.blog_editor_invalid_cover();
    const id = blogImageId(src);
    if (id) native.add(id);
  }
  if (native.size > 32) return m.blog_editor_image_limit();
  if (
    validatePageFiling({
      classification: page.classification,
      filing: publish ? { ...draft.filing, policyRevision: page.classification.revision } : draft.filing,
      previous: saved?.draft.filing.choices ?? [],
      manager: page.role === 'owner' || page.role === 'admin',
      required: publish && work.kind === 'article',
    })
  )
    return m.blog_editor_check_fields();
  return '';
}

export function exactTime(iso: string, locale: string) {
  return new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'long' });
}

export function localInput(iso: string) {
  if (!isBlogDate(iso)) return '';
  const time = new Date(iso);
  return new Date(time.getTime() - time.getTimezoneOffset() * 60_000).toISOString().slice(0, 23);
}

/** Refuse skipped local times. Display the resolved offset beside a scheduled time before publication. */
export function fromLocal(value: string): string | null {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{1,3})?)?$/.test(value)) return null;
  const time = new Date(value);
  if (!Number.isFinite(time.getTime())) return null;
  const iso = time.toISOString();
  return localInput(iso).startsWith(value) ? iso : null;
}
