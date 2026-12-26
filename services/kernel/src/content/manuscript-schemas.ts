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
export const ManuscriptPageSchema = t.Object(
  {
    items: t.Array(
      t.Object(
        {
          ...HostedDocumentTargetSchema.properties,
          title,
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
