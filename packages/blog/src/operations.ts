import type { Static } from 'typebox';
import * as t from 'typebox/type';
import { PageFilterSchema, PageClassificationSchema } from './classification.ts';
import { BlogThemeSettingsSchema } from './theme.ts';
import {
  ArticleDraftSchema,
  ArticleKindSchema,
  ArticleRevisionSchema,
  BlogCommentSchema,
  ManagedPageSchema,
  ManagedPageCardSchema,
  ManagedArticleSchema,
  PublisherPageSchema,
  PublishedArticleSchema,
  PublishedSummarySchema,
  PageSettingsSchema,
  FollowedPageSchema,
  articleVisibility,
  id,
  slug,
  text,
  date,
  grants,
  closed,
  language,
} from './fields.ts';

const cursor = text(4096);
const next = t.Union([cursor, t.Null()]);
const yes = t.Optional(t.Literal('yes'));
const windowFields = {
  limit: t.Optional(t.String({ pattern: '^(?:[1-9]|[1-4][0-9]|50)$' })),
  cursor: t.Optional(cursor),
};
const filters = { kind: t.Optional(ArticleKindSchema), query: t.Optional(text(256)) };
const page = { pageId: id };
const article = { ...page, articleId: id };
const status = t.Union([t.Literal('draft'), t.Literal('published'), t.Literal('scheduled'), t.Literal('changes')]);
export const PageQuerySchema = t.Union([
  t.Object({ op: t.Literal('mine'), ...windowFields, deleted: yes }, closed),
  t.Object({ op: t.Literal('page'), ...page }, closed),
  t.Object({ op: t.Literal('manage'), ...page }, closed),
  t.Object(
    { op: t.Literal('articles'), ...page, ...windowFields, ...filters, deleted: yes, status: t.Optional(status) },
    closed,
  ),
  t.Object({ op: t.Literal('draft'), ...article, revisionId: t.Optional(id) }, closed),
  t.Object({ op: t.Literal('revisions'), ...article, ...windowFields }, closed),
  t.Object(
    {
      op: t.Literal('entries'),
      ...page,
      ...windowFields,
      ...filters,
      ...PageFilterSchema.properties,
      language: t.Optional(language),
      month: t.Optional(t.String({ pattern: '^[0-9]{4}-(?:0[1-9]|1[0-2])$' })),
      export: yes,
    },
    closed,
  ),
  t.Object({ op: t.Literal('entry'), ...page, slug, export: yes }, closed),
  t.Object({ op: t.Literal('comments'), ...article, ...windowFields, startAt: t.Optional(id) }, closed),
  t.Object({ op: t.Literal('moderation'), ...page, ...windowFields }, closed),
  t.Object({ op: t.Literal('relationship'), ...page }, closed),
  t.Object({ op: t.Literal('following'), ...windowFields }, closed),
  t.Object({ op: t.Literal('analytics'), ...page }, closed),
]);
const entryPage = { ...page, expectedVersionId: id };
const update = { ...article, expectedVersionId: id };
const relationship = { following: t.Boolean(), subscribed: t.Boolean() };
export const PageCommandSchema = t.Union([
  t.Object(
    {
      op: t.Literal('createPage'),
      settings: PageSettingsSchema,
      theme: t.Optional(BlogThemeSettingsSchema),
      organizationId: t.Optional(id),
    },
    closed,
  ),
  t.Object({ op: t.Literal('updatePage'), ...entryPage, settings: PageSettingsSchema }, closed),
  t.Object({ op: t.Literal('setTheme'), ...entryPage, theme: BlogThemeSettingsSchema }, closed),
  t.Object({ op: t.Literal('setTeam'), ...entryPage, grants }, closed),
  t.Object({ op: t.Literal('trashPage'), ...entryPage }, closed),
  t.Object({ op: t.Literal('restorePage'), ...entryPage }, closed),
  t.Object({ op: t.Literal('setFields'), ...page, policy: PageClassificationSchema }, closed),
  t.Object(
    { op: t.Literal('createArticle'), ...page, kind: ArticleKindSchema, slug, language, draft: ArticleDraftSchema },
    closed,
  ),
  t.Object({ op: t.Literal('saveArticle'), ...update, draft: ArticleDraftSchema }, closed),
  t.Object(
    { op: t.Literal('publish'), ...update, revisionId: id, visibility: articleVisibility, publishAt: t.Optional(date) },
    closed,
  ),
  t.Object({ op: t.Literal('withdraw'), ...update }, closed),
  t.Object({ op: t.Literal('cancelSchedule'), ...update }, closed),
  t.Object({ op: t.Literal('trashArticle'), ...update }, closed),
  t.Object({ op: t.Literal('restoreArticle'), ...update }, closed),
  t.Object({ op: t.Literal('comment'), ...article, parentId: t.Optional(id), body: text(4000) }, closed),
  t.Object(
    {
      op: t.Literal('moderate'),
      ...article,
      commentId: id,
      action: t.Union([t.Literal('remove'), t.Literal('hide'), t.Literal('restore')]),
    },
    closed,
  ),
]);

const total = t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
const reading = { page: PublisherPageSchema, stamp: text(256) };
export const PageResultSchema = t.Union([
  t.Object({ op: t.Literal('mine'), items: t.Array(ManagedPageCardSchema, { maxItems: 50 }), next }, closed),
  t.Object({ op: t.Literal('page'), page: PublisherPageSchema }, closed),
  t.Object({ op: t.Literal('manage'), page: ManagedPageSchema }, closed),
  t.Object({ op: t.Literal('articles'), items: t.Array(ManagedArticleSchema, { maxItems: 50 }), next }, closed),
  t.Object(
    {
      op: t.Literal('draft'),
      article: ManagedArticleSchema,
      draft: ArticleDraftSchema,
      revision: ArticleRevisionSchema,
    },
    closed,
  ),
  t.Object({ op: t.Literal('revisions'), items: t.Array(ArticleRevisionSchema, { maxItems: 50 }), next }, closed),
  t.Object(
    { op: t.Literal('entries'), ...reading, items: t.Array(PublishedSummarySchema, { maxItems: 50 }), next },
    closed,
  ),
  t.Object({ op: t.Literal('entry'), ...reading, article: PublishedArticleSchema }, closed),
  t.Object(
    { op: t.Literal('comments'), items: t.Array(BlogCommentSchema, { maxItems: 50 }), next, canComment: t.Boolean() },
    closed,
  ),
  t.Object({ op: t.Literal('moderation'), items: t.Array(BlogCommentSchema, { maxItems: 50 }), next }, closed),
  t.Object({ op: t.Literal('relationship'), ...relationship }, closed),
  t.Object({ op: t.Literal('following'), items: t.Array(FollowedPageSchema, { maxItems: 50 }), next }, closed),
  t.Object({ op: t.Literal('analytics'), followers: total, subscribers: total, comments: total }, closed),
]);
export const PageReceiptSchema = t.Object(
  {
    pageId: id,
    versionId: t.Optional(id),
    articleId: t.Optional(id),
    revisionId: t.Optional(id),
    commentId: t.Optional(id),
  },
  closed,
);

export type PageQuery = Static<typeof PageQuerySchema>;
export type PageResult = Static<typeof PageResultSchema>;
export type PageCommand = Static<typeof PageCommandSchema>;
export type PageReceipt = Static<typeof PageReceiptSchema>;
export type PageQueryFor<Op extends PageQuery['op']> = Extract<PageQuery, { op: Op }>;
export type PageResultFor<Op extends PageQuery['op']> = Extract<PageResult, { op: Op }>;
export type PageCommandFor<Op extends PageCommand['op']> = Extract<PageCommand, { op: Op }>;
