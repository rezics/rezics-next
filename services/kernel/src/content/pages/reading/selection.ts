import { currentPageChoices, type PublishedSummary } from '@rezics/blog';
import type { PageRead } from '../operation.ts';

export type Release = {
  article_id: string;
  revision_id: string;
  starts_at: Date;
  published_at: Date;
  visibility: PublishedSummary['visibility'];
  choices: string[];
  kind: PublishedSummary['kind'];
  slug: string;
  language: string;
  author_id: string | null;
  title: string;
  summary: string;
  cover_url: string | null;
  byline: string | null;
  original_date: Date | null;
  comments_enabled: boolean;
};

export function selection(ctx: PageRead) {
  return { route: ctx.route, page_id: ctx.pageId, at: ctx.now.toISOString() };
}

export function summary(ctx: PageRead, row: Release): PublishedSummary {
  const policy = ctx.page.classification;
  const publishedAt = row.published_at.toISOString();
  return {
    pageId: ctx.pageId,
    articleId: row.article_id,
    revisionId: row.revision_id,
    visibility: row.visibility,
    publishedAt,
    // The head can change privately long after the selected edition went live.
    updatedAt: row.starts_at.toISOString(),
    kind: row.kind,
    slug: row.slug,
    language: row.language,
    authorId: row.author_id,
    title: row.title,
    summary: row.summary,
    ...(row.cover_url === null ? {} : { coverUrl: row.cover_url }),
    ...(row.byline === null ? {} : { byline: row.byline }),
    ...(row.original_date === null ? {} : { originalDate: row.original_date.toISOString() }),
    commentsEnabled: row.comments_enabled,
    filing: { policyRevision: policy.revision, choices: currentPageChoices(policy, row.choices) },
  };
}
