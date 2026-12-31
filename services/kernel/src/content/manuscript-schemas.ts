import { DocumentSnapshotSchema, type DocumentSnapshot } from '@rezics/document';
import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { CONTENT_UTC_TIMESTAMP_PATTERN } from './contract/index.ts';
import { HOSTED_PAGE_LIMIT } from './contract/hosted-chapters-limits.ts';
import { HostedBylineSchema, HostedDocumentTargetSchema, HostedIdSchema } from './hosted-chapters-schemas.ts';

const closed = { additionalProperties: false } as const;
const title = t.String({ minLength: 1, maxLength: 256 });
const visibility = t.Union([t.Literal('draft'), t.Literal('published')]);

export function manuscriptSchemas() {
  return memoizedValue(manuscriptSchemas, buildManuscriptSchemas);
}

function buildManuscriptSchemas() {
  const ManuscriptCatalogueParams = t.Object({ catalogueId: HostedIdSchema }, closed);
  const ManuscriptDocumentParams = t.Object({ catalogueId: HostedIdSchema, documentId: HostedIdSchema }, closed);
  const ManuscriptInputSchema = t.Object(
    {
      title,
      body: t.Unsafe<DocumentSnapshot>(DocumentSnapshotSchema),
      licence: t.String({ minLength: 1, maxLength: 128 }),
      subjectIds: t.Array(HostedIdSchema, { maxItems: 128, uniqueItems: true }),
    },
    closed,
  );
  const byline = t.Optional(
    t.Union([t.Null(), t.Object({ claimId: HostedIdSchema, subjectId: HostedIdSchema, label: title }, closed)]),
  );
  const ManuscriptBookSchema = t.Object({ ...ManuscriptInputSchema.properties, byline }, closed);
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
  const ManuscriptTitleSchema = t.Object({ title }, closed);
  const ManuscriptEditorSchema = t.Object({ recipient }, closed);
  const ManuscriptTitleViewSchema = t.Object({ catalogueId: HostedIdSchema, title }, closed);
  const ManuscriptTitleEditorViewSchema = t.Object(
    { catalogueId: HostedIdSchema, title: privateTitle, recipient },
    closed,
  );
  const ManuscriptEditReceiptSchema = t.Object({ catalogueId: HostedIdSchema, revisionId: HostedIdSchema }, closed);
  const ManuscriptRevisionSchema = t.Object(
    {
      ...ManuscriptInputSchema.properties,
      byline,
      titleFromRevisionId: t.Optional(HostedIdSchema),
      replaceErasedTitle: t.Optional(t.Literal(true)),
    },
    closed,
  );
  const ManuscriptVisibilitySchema = t.Object({ visibility }, closed);
  const ManuscriptSelectionSchema = t.Object(
    {
      revisionId: t.Optional(HostedIdSchema),
      view: t.Optional(t.Literal('review')),
      compareRevisionId: t.Optional(HostedIdSchema),
    },
    closed,
  );
  const PublicManuscriptOpeningSchema = t.Object(
    {
      ...ManuscriptInputSchema.properties,
      ...HostedDocumentTargetSchema.properties,
      byline: t.Optional(HostedBylineSchema),
    },
    closed,
  );
  const documentView = t.Object(
    {
      ...ManuscriptInputSchema.properties,
      ...HostedDocumentTargetSchema.properties,
      title: privateTitle,
      byline,
      accountLabel: t.Optional(HostedBylineSchema.properties.label),
      authorId: HostedIdSchema,
      headRevisionId: HostedIdSchema,
      publishedRevisionId: t.Optional(HostedIdSchema),
      openingChanged: t.Optional(t.Boolean()),
      visibility,
    },
    closed,
  );
  const ManuscriptViewSchema = t.Union([
    documentView,
    t.Object({ items: t.Array(t.Omit(documentView, ['body'], closed), { minItems: 1, maxItems: 2 }) }, closed),
  ]);
  const ManuscriptPageQuerySchema = t.Object(
    {
      cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
      limit: t.Optional(t.String({ pattern: '^(?:[1-9]|1[0-9]|20)$' })),
    },
    closed,
  );
  const ManuscriptOrderQuerySchema = t.Object(
    { cursor: ManuscriptPageQuerySchema.properties.cursor, focus: t.Optional(HostedIdSchema) },
    closed,
  );
  const ManuscriptOrderSchema = t.Object(
    { firstOccurrenceId: HostedIdSchema, secondOccurrenceId: HostedIdSchema },
    closed,
  );
  const ManuscriptOrderViewSchema = t.Object(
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
  const ManuscriptOrderEditorViewSchema = t.Object({ ...ManuscriptOrderViewSchema.properties, recipient }, closed);
  const ManuscriptPageSchema = t.Object(
    {
      headRevisionId: t.Optional(HostedIdSchema),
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
  const ManuscriptDiscoveryChoiceSchema = t.Object({ revisionId: HostedIdSchema, enabled: t.Boolean() }, closed);
  const ManuscriptDiscoverySchema = t.Object(
    {
      ...ManuscriptDiscoveryChoiceSchema.properties,
      catalogueId: HostedIdSchema,
      independent: t.Boolean(),
      title: t.Union([title, t.Null()]),
    },
    closed,
  );
  const OpeningLookupQuerySchema = t.Object({ title, cursor: ManuscriptPageQuerySchema.properties.cursor }, closed);
  const OpeningLookupPageSchema = t.Object(
    {
      items: t.Array(t.Object({ catalogueId: HostedIdSchema, revisionId: HostedIdSchema, title }, closed), {
        maxItems: 4,
      }),
      nextCursor: ManuscriptPageSchema.properties.nextCursor,
    },
    closed,
  );
  return {
    ManuscriptCatalogueParams,
    ManuscriptDocumentParams,
    ManuscriptBookSchema,
    ManuscriptInputSchema,
    ManuscriptTitleSchema,
    ManuscriptEditorSchema,
    ManuscriptTitleViewSchema,
    ManuscriptTitleEditorViewSchema,
    ManuscriptEditReceiptSchema,
    ManuscriptRevisionSchema,
    ManuscriptVisibilitySchema,
    ManuscriptSelectionSchema,
    PublicManuscriptOpeningSchema,
    ManuscriptViewSchema,
    ManuscriptPageQuerySchema,
    ManuscriptOrderQuerySchema,
    ManuscriptOrderSchema,
    ManuscriptOrderViewSchema,
    ManuscriptOrderEditorViewSchema,
    ManuscriptPageSchema,
    ManuscriptDiscoveryChoiceSchema,
    ManuscriptDiscoverySchema,
    OpeningLookupQuerySchema,
    OpeningLookupPageSchema,
  };
}
