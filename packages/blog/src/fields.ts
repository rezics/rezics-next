import type { DocumentSnapshot } from '@rezics/document/snapshot';
import type { Static } from 'typebox';
import * as t from 'typebox/type';
import { PageClassificationSchema, PageFilingSchema } from './classification.ts';
import { BlogThemeSettingsSchema } from './theme.ts';
import { blogImageSchema, blogUrlSchema as url } from './url.ts';

export const closed = { additionalProperties: false } as const;
export const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
export const text = (maxLength: number) => t.String({ minLength: 1, maxLength, pattern: '\\S' });
const optionalText = (maxLength: number) => t.String({ maxLength });
const slugExpression = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const languageExpression = /^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/;
const dateExpression = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$/;
export const slug = t.String({ minLength: 1, maxLength: 120, pattern: slugExpression.source });
export const language = t.String({ minLength: 2, maxLength: 35, pattern: languageExpression.source });
export const date = t.String({ minLength: 24, maxLength: 24, pattern: dateExpression.source });

export function isArticleSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 120 && slugExpression.test(value);
}

export function isBlogLanguage(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 35 || !languageExpression.test(value)) return false;
  try {
    return Intl.getCanonicalLocales(value).length === 1;
  } catch {
    return false;
  }
}

export function isBlogDate(value: unknown): value is string {
  if (typeof value !== 'string' || !dateExpression.test(value) || value.startsWith('0000-')) return false;
  const instant = Date.parse(value);
  return Number.isFinite(instant) && new Date(instant).toISOString() === value;
}

export const PageVisibilitySchema = t.Union([t.Literal('private'), t.Literal('unlisted'), t.Literal('public')]);
const grantedRole = t.Union([
  t.Literal('admin'),
  t.Literal('editor'),
  t.Literal('author'),
  t.Literal('designer'),
  t.Literal('analyst'),
]);
export const PageRoleSchema = t.Union([t.Literal('owner'), ...grantedRole.anyOf]);
export const PageGrantSchema = t.Object({ accountId: id, role: grantedRole }, closed);
export const grants = t.Array(PageGrantSchema, { maxItems: 32 });
export const PageSettingsSchema = t.Object(
  {
    name: text(80),
    description: optionalText(1024),
    language,
    visibility: PageVisibilitySchema,
    blogEnabled: t.Boolean(),
    commentsEnabled: t.Boolean(),
    avatarUrl: t.Optional(url),
    coverUrl: t.Optional(url),
    website: t.Optional(url),
  },
  closed,
);
export const PageCardSchema = t.Object({ ...PageSettingsSchema.properties, id }, closed);
export const ManagedPageCardSchema = t.Object(
  { ...PageCardSchema.properties, role: PageRoleSchema, versionId: id },
  closed,
);
export const PublisherPageSchema = t.Object(
  {
    ...PageCardSchema.properties,
    versionId: id,
    classification: PageClassificationSchema,
    theme: BlogThemeSettingsSchema,
  },
  closed,
);
export const ManagedPageSchema = t.Object(
  {
    ...PublisherPageSchema.properties,
    ownerId: id,
    role: PageRoleSchema,
    grants,
  },
  closed,
);

export const ArticleKindSchema = t.Union([t.Literal('article'), t.Literal('page')]);
export const articleVisibility = t.Union([t.Literal('public'), t.Literal('unlisted')]);
const title = text(256);
const articleFields = {
  title,
  summary: optionalText(1024),
  coverUrl: t.Optional(blogImageSchema),
  filing: PageFilingSchema,
  commentsEnabled: t.Boolean(),
  byline: t.Optional(text(120)),
  originalDate: t.Optional(date),
};
// HTTP validates the envelope. Content validates the complete tree with the native document profile.
const documentBody = t.Unsafe<DocumentSnapshot>(
  t.Object(
    {
      version: t.Literal('rezics-document-v1'),
      profile: t.Union([t.Literal('text'), t.Literal('blocks')]),
      doc: t.Object({ type: t.Literal('doc') }, { additionalProperties: true }),
    },
    closed,
  ),
);
const articleContent = {
  body: documentBody,
  licence: text(128),
  subjectIds: t.Array(id, { maxItems: 64, uniqueItems: true }),
};
export const ArticleDraftSchema = t.Object({ ...articleFields, ...articleContent }, closed);
export const ArticleReleaseSchema = t.Object(
  { revisionId: id, publishedAt: date, visibility: articleVisibility },
  closed,
);
const optionalRelease = t.Union([ArticleReleaseSchema, t.Null()]);
export const ArticleSummarySchema = t.Object(
  {
    pageId: id,
    articleId: id,
    kind: ArticleKindSchema,
    slug,
    language,
    authorId: t.Union([id, t.Null()]),
    ...articleFields,
  },
  closed,
);
export const ArticleRevisionSchema = t.Object(
  { revisionId: id, title, createdAt: date, editorId: t.Union([id, t.Null()]) },
  closed,
);
export const ManagedArticleSchema = t.Object(
  {
    ...ArticleSummarySchema.properties,
    versionId: id,
    headRevisionId: id,
    current: optionalRelease,
    scheduled: optionalRelease,
    updatedAt: date,
  },
  closed,
);
export const PublishedSummarySchema = t.Object(
  { ...ArticleSummarySchema.properties, ...ArticleReleaseSchema.properties, updatedAt: date },
  closed,
);
export const PublishedArticleSchema = t.Object({ ...PublishedSummarySchema.properties, ...articleContent }, closed);

const authorName = t.Union([optionalText(256), t.Null()]);
export const BlogCommentSchema = t.Object(
  {
    id,
    articleId: id,
    authorId: t.Union([id, t.Null()]),
    authorName,
    body: optionalText(4000),
    parentId: t.Union([id, t.Null()]),
    createdAt: date,
    state: t.Union([t.Literal('visible'), t.Literal('hidden')]),
    canRemove: t.Boolean(),
    canModerate: t.Boolean(),
    parentPreview: t.Optional(t.Object({ authorName, body: optionalText(180) }, closed)),
    articleSlug: t.Optional(slug),
    articleTitle: t.Optional(title),
  },
  closed,
);
export const FollowedPageSchema = t.Union([
  t.Object({ id, unavailable: t.Literal(true) }, closed),
  t.Object(
    { ...PageCardSchema.properties, subscribed: t.Boolean(), latest: t.Union([PublishedSummarySchema, t.Null()]) },
    closed,
  ),
]);

export type PageVisibility = Static<typeof PageVisibilitySchema>;
export type PageRole = Static<typeof PageRoleSchema>;
export type PageGrant = Static<typeof PageGrantSchema>;
export type PageSettings = Static<typeof PageSettingsSchema>;
export type PageCard = Static<typeof PageCardSchema>;
export type ManagedPageCard = Static<typeof ManagedPageCardSchema>;
export type PublisherPage = Static<typeof PublisherPageSchema>;
export type ManagedPage = Static<typeof ManagedPageSchema>;
export type ArticleKind = Static<typeof ArticleKindSchema>;
export type ArticleDraft = Static<typeof ArticleDraftSchema>;
export type ArticleRelease = Static<typeof ArticleReleaseSchema>;
export type ArticleSummary = Static<typeof ArticleSummarySchema>;
export type ArticleRevision = Static<typeof ArticleRevisionSchema>;
export type ManagedArticle = Static<typeof ManagedArticleSchema>;
export type PublishedSummary = Static<typeof PublishedSummarySchema>;
export type PublishedArticle = Static<typeof PublishedArticleSchema>;
export type BlogComment = Static<typeof BlogCommentSchema>;
export type FollowedPage = Static<typeof FollowedPageSchema>;
