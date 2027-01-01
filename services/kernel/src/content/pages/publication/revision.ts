import {
  blogImageId,
  isBlogDate,
  isBlogImage,
  isBlogUrl,
  type ArticleDraft,
  type ArticleRevision,
  type PageFiling,
} from '@rezics/blog';
import { documentTextWithoutSpoilers, previewUploads, type DocumentNode } from '@rezics/document';
import { jsonObjectParameter } from '../../../database/json.ts';
import { routeOf } from '../../../route/route.ts';
import { readCanonicalBody, validateContentDocument } from '../../document.ts';
import { validateFiling } from '../classification/index.ts';
import { invalid, missing, query, type PageRead, type PageWrite } from '../operation.ts';
import { claimBlogImages } from './media.ts';
import append from './append.sql';
import load from './revision.sql';

export type Metadata = {
  title: string;
  summary: string;
  comments_enabled: boolean;
  cover_url: string | null;
  byline: string | null;
  original_date: Date | null;
  filing: PageFiling;
};

export type Revision = {
  revision_id: string;
  editor_id: string | null;
  title: string;
  created_at: Date;
};

type Detail = Metadata &
  Revision & {
    licence: string;
    subject_ids: string[];
    canonical_bytes: Buffer;
    body_sha256: Buffer;
  };

export function metadata(row: Metadata) {
  return {
    title: row.title,
    summary: row.summary,
    commentsEnabled: row.comments_enabled,
    filing: row.filing,
    ...(row.cover_url === null ? {} : { coverUrl: row.cover_url }),
    ...(row.byline === null ? {} : { byline: row.byline }),
    ...(row.original_date === null ? {} : { originalDate: row.original_date.toISOString() }),
  };
}

export function revision(row: Revision): ArticleRevision {
  return {
    revisionId: row.revision_id,
    editorId: row.editor_id,
    title: row.title,
    createdAt: row.created_at.toISOString(),
  };
}

export function address(ctx: PageRead, articleId: string) {
  if (routeOf(articleId) !== ctx.route) missing();
  return { route: ctx.route, page_id: ctx.pageId, article_id: articleId };
}

export async function exactRevision(ctx: PageRead, articleId: string, revisionId: string) {
  if (routeOf(revisionId) !== ctx.route) missing();
  const { rows } = await query<Detail>(ctx.tx)(load, { ...address(ctx, articleId), revision_id: revisionId });
  const row = rows[0] ?? missing();
  const body = readCanonicalBody(row.canonical_bytes, row.body_sha256.toString('hex')) ?? missing();
  const draft: ArticleDraft = { ...metadata(row), body, licence: row.licence, subjectIds: row.subject_ids };
  return { draft, revision: revision(row) };
}

// The cover and body share one bounded set of article-owned image claims.
export function articleImages(root: DocumentNode, cover?: string) {
  const ids = new Set<string>();
  function image(src: unknown) {
    if (!isBlogImage(src)) invalid();
    const id = blogImageId(src);
    if (id) ids.add(id);
    if (ids.size > 32) invalid();
  }
  if (cover !== undefined) image(cover);
  const pending = [root];
  while (pending.length) {
    const node = pending.pop()!;
    if (node.type === 'image') image(node.attrs?.src);
    if (node.type === 'media' && !isBlogUrl(node.attrs?.src)) invalid();
    if (previewUploads(node).length) invalid();
    for (const child of node.content ?? []) pending.push(child);
  }
  return [...ids];
}

export function checkFiling(ctx: PageWrite, filing: PageFiling, previous: readonly string[], required: boolean) {
  validateFiling({
    classification: ctx.page.classification,
    filing,
    previous,
    manager: ctx.role === 'owner' || ctx.role === 'admin',
    required,
  });
}

export async function saveRevision(
  ctx: PageWrite,
  articleId: string,
  revisionId: string,
  draft: ArticleDraft,
  previous: readonly string[],
) {
  checkFiling(ctx, draft.filing, previous, false);
  const { body, licence, subjectIds, title, summary, coverUrl, byline, originalDate } = draft;
  if (
    !title.trim() ||
    [title, summary, byline ?? ''].some((text) => text.includes('\0') || !text.isWellFormed()) ||
    (byline !== undefined && !byline.trim()) ||
    (originalDate !== undefined && (!isBlogDate(originalDate) || originalDate.startsWith('0000')))
  )
    invalid();
  const validated = validateContentDocument({ body, licence, subjectIds });
  const searchText = documentTextWithoutSpoilers(validated.snapshot);
  if (searchText.includes('\0')) invalid();
  const images = articleImages(validated.snapshot.doc, coverUrl);
  await claimBlogImages(ctx, articleId, images, true);
  await query(ctx.tx)(append, {
    ...address(ctx, articleId),
    revision_id: revisionId,
    editor_id: ctx.accountId,
    at: ctx.now.toISOString(),
    title,
    summary,
    body: Buffer.from(validated.canonicalBytes),
    digest: Buffer.from(validated.sha256, 'hex'),
    search_text: searchText,
    licence: validated.licence,
    subject_ids: validated.subjectIds,
    media_ids: images,
    comments_enabled: draft.commentsEnabled,
    cover_url: coverUrl ?? null,
    byline: byline ?? null,
    original_date: originalDate ?? null,
    filing: jsonObjectParameter(draft.filing),
  });
}
