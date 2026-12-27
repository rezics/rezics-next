import { DocumentSnapshotSchema, type DocumentSnapshot } from '@rezics/document';
import { t } from 'elysia';
import { CONTENT_UTC_TIMESTAMP_PATTERN } from './contract/index.ts';
import { HOSTED_PAGE_LIMIT } from './hosted-chapters-limits.ts';
import { HostedDocumentTargetSchema, HostedIdSchema } from './hosted-chapters-schemas.ts';

const closed = { additionalProperties: false } as const;
const title = t.String({ minLength: 1, maxLength: 256 });
const visibility = t.Union([t.Literal('draft'), t.Literal('published')]);

export const ManuscriptCatalogueParams = t.Object({ catalogueId: HostedIdSchema }, closed);
export const ManuscriptDocumentParams = t.Object({ catalogueId: HostedIdSchema, documentId: HostedIdSchema }, closed);
export const ManuscriptInputSchema = t.Object(
  {
    title,
    body: t.Unsafe<DocumentSnapshot>(DocumentSnapshotSchema),
    licence: t.String({ minLength: 1, maxLength: 128 }),
    subjectIds: t.Array(HostedIdSchema, { maxItems: 128, uniqueItems: true }),
  },
  closed,
);
const privateTitle = t.Union([title, t.Literal('')]);
const recipient = t.Union([
  t.Null(),
  t.Object({ kind: t.Literal('account'), id: HostedIdSchema }, closed),
  t.Object(
    {
      kind: t.Literal('organization'),
      id: HostedIdSchema,
      role: t.Union([t.Literal('member'), t.Literal('owner')]),
    },
    closed,
  ),
]);
export const ManuscriptTitleSchema = t.Object({ title }, closed);
export const ManuscriptEditorSchema = t.Object({ recipient }, closed);
export const ManuscriptTitleViewSchema = t.Object({ catalogueId: HostedIdSchema, title }, closed);
export const ManuscriptTitleEditorViewSchema = t.Object(
  { catalogueId: HostedIdSchema, title: privateTitle, recipient },
  closed,
);
export const ManuscriptEditReceiptSchema = t.Object(
  { catalogueId: HostedIdSchema, revisionId: HostedIdSchema },
  closed,
);
export const ManuscriptRevisionSchema = t.Object(
  {
    ...ManuscriptInputSchema.properties,
    titleFromRevisionId: t.Optional(HostedIdSchema),
    replaceErasedTitle: t.Optional(t.Literal(true)),
  },
  closed,
);
export const ManuscriptVisibilitySchema = t.Object({ visibility }, closed);
export const ManuscriptSelectionSchema = t.Object({ revisionId: t.Optional(HostedIdSchema) }, closed);
export const PublicManuscriptOpeningSchema = t.Object(
  { ...ManuscriptInputSchema.properties, ...HostedDocumentTargetSchema.properties },
  closed,
);
export const ManuscriptViewSchema = t.Object(
  {
    ...ManuscriptInputSchema.properties,
    ...HostedDocumentTargetSchema.properties,
    title: privateTitle,
    authorId: HostedIdSchema,
    headRevisionId: HostedIdSchema,
    publishedRevisionId: t.Optional(HostedIdSchema),
    openingChanged: t.Optional(t.Boolean()),
    visibility,
  },
  closed,
);
export const ManuscriptPageQuerySchema = t.Object(
  {
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
    limit: t.Optional(t.String({ pattern: '^(?:[1-9]|1[0-9]|20)$' })),
  },
  closed,
);
export const ManuscriptOrderQuerySchema = t.Object(
  { cursor: ManuscriptPageQuerySchema.properties.cursor, focus: t.Optional(HostedIdSchema) },
  closed,
);
export const ManuscriptOrderSchema = t.Object(
  { firstOccurrenceId: HostedIdSchema, secondOccurrenceId: HostedIdSchema },
  closed,
);
export const ManuscriptOrderViewSchema = t.Object(
  {
    ...ManuscriptEditReceiptSchema.properties,
    items: t.Array(
      t.Object(
        {
          occurrenceId: HostedIdSchema,
          ordinal: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
          title,
          canSwapNext: t.Boolean(),
        },
        closed,
      ),
      { maxItems: HOSTED_PAGE_LIMIT },
    ),
    nextCursor: t.Union([t.String({ minLength: 1, maxLength: 4096 }), t.Null()]),
  },
  closed,
);
export const ManuscriptOrderEditorViewSchema = t.Object({ ...ManuscriptOrderViewSchema.properties, recipient }, closed);
export const ManuscriptPageSchema = t.Object(
  {
    items: t.Array(
      t.Object(
        {
          ...HostedDocumentTargetSchema.properties,
          title: privateTitle,
          updatedAt: t.String({ pattern: CONTENT_UTC_TIMESTAMP_PATTERN.source }),
        },
        closed,
      ),
      { maxItems: HOSTED_PAGE_LIMIT },
    ),
    nextCursor: t.Union([t.String({ minLength: 1, maxLength: 4096 }), t.Null()]),
  },
  closed,
);
export const ManuscriptDiscoveryChoiceSchema = t.Object({ revisionId: HostedIdSchema, enabled: t.Boolean() }, closed);
export const ManuscriptDiscoverySchema = t.Object(
  {
    ...ManuscriptDiscoveryChoiceSchema.properties,
    catalogueId: HostedIdSchema,
    independent: t.Boolean(),
    title: t.Union([title, t.Null()]),
  },
  closed,
);
export const OpeningLookupQuerySchema = t.Object(
  { title, cursor: ManuscriptPageQuerySchema.properties.cursor },
  closed,
);
export const OpeningLookupPageSchema = t.Object(
  {
    items: t.Array(t.Object({ catalogueId: HostedIdSchema, revisionId: HostedIdSchema, title }, closed), {
      maxItems: 4,
    }),
    nextCursor: ManuscriptPageSchema.properties.nextCursor,
  },
  closed,
);
