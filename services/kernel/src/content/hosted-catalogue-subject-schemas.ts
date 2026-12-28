import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { HOSTED_PAGE_LIMIT } from './contract/hosted-chapters-limits.ts';
import { HostedIdSchema, HostedLanguageKeySchema } from './hosted-chapters-schemas.ts';

const closed = { additionalProperties: false } as const;

function nullableIdSchema() {
  return memoizedValue(nullableIdSchema, () => t.Union([HostedIdSchema, t.Null()]));
}

function latestChapterSchema() {
  const revision = { revisionId: HostedIdSchema, sha256: t.String({ pattern: '^[0-9a-f]{64}$' }) };
  return t.Object(
    {
      title: t.String({ minLength: 1, maxLength: 256 }),
      releasedAt: t.String({ format: 'date-time' }),
      occurrenceId: HostedIdSchema,
      language: t.Union([HostedLanguageKeySchema, t.Null()]),
      body: t.Union([
        t.Object({ postId: HostedIdSchema, ...revision }, closed),
        t.Object({ documentId: HostedIdSchema, ...revision }, closed),
      ]),
    },
    closed,
  );
}

function hostedSubjectCatalogueItemSchema() {
  return memoizedValue(hostedSubjectCatalogueItemSchema, () =>
    t.Object(
      {
        catalogueId: HostedIdSchema,
        revisionId: HostedIdSchema,
        kind: t.Literal('publication'),
        sourceRevisionId: nullableIdSchema(),
        threadId: nullableIdSchema(),
        title: t.Optional(t.String({ maxLength: 512 })),
        latestChapter: t.Optional(latestChapterSchema()),
      },
      closed,
    ),
  );
}

export function hostedSubjectCatalogueQuerySchema() {
  return memoizedValue(hostedSubjectCatalogueQuerySchema, () =>
    t.Object(
      {
        cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
        limit: t.Optional(t.String({ pattern: '^(?:[1-9]|1[0-9]|20)$' })),
        includeTitle: t.Optional(t.Literal('1')),
        includeLatestChapter: t.Optional(t.Literal('1')),
      },
      closed,
    ),
  );
}

export function hostedSubjectCataloguePageSchema() {
  return memoizedValue(hostedSubjectCataloguePageSchema, () =>
    t.Object(
      {
        subjectId: HostedIdSchema,
        items: t.Array(hostedSubjectCatalogueItemSchema(), { maxItems: HOSTED_PAGE_LIMIT }),
        nextCursor: t.Union([t.String({ maxLength: 4096 }), t.Null()]),
      },
      closed,
    ),
  );
}
