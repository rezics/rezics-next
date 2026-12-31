import { t } from 'elysia';
import { MAX_LANGUAGE_KEY_LENGTH, MAX_LANGUAGE_PREFERENCES_LENGTH } from '@rezics/definitions/language-limits';
import { memoizedValue } from '../memoized.ts';
import { MAX_DOCUMENT_BYTES } from './document-limits.ts';
import { HOSTED_DEPTH_LIMIT, HOSTED_PLACEMENT_LIMIT, HOSTED_PAGE_LIMIT } from './contract/hosted-chapters-limits.ts';

const closed = { additionalProperties: false } as const;
export const HostedIdSchema = t.String({
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
});
export const HostedBylineSchema = t.Object(
  { subjectId: t.Optional(HostedIdSchema), label: t.String({ minLength: 1, maxLength: 512 }) },
  closed,
);
const nullableId = t.Union([HostedIdSchema, t.Null()]);
const digest = t.String({ pattern: '^[0-9a-f]{64}$' });
const title = t.String({ minLength: 1, maxLength: 256 });
export const HostedLanguageKeySchema = t.String({
  minLength: 1,
  maxLength: MAX_LANGUAGE_KEY_LENGTH,
});
const selectedLanguage = t.Optional(t.Union([HostedLanguageKeySchema, t.Null()]));
export const HostedPostTargetSchema = t.Object(
  {
    threadId: HostedIdSchema,
    postId: HostedIdSchema,
    revisionId: HostedIdSchema,
    sha256: digest,
  },
  closed,
);
export const HostedDocumentTargetSchema = t.Object(
  { catalogueId: HostedIdSchema, documentId: HostedIdSchema, revisionId: HostedIdSchema, sha256: digest },
  closed,
);
export const HostedChapterTargetSchema = t.Union([HostedPostTargetSchema, HostedDocumentTargetSchema]);
const target = HostedChapterTargetSchema;
const address = {
  occurrenceId: HostedIdSchema,
  parentId: nullableId,
  position: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
};
// A full replacement is one bounded request, not a total-book ceiling.
// Ordered read positions remain exact and are never truncated or renumbered.
const replacementAddress = {
  ...address,
  position: t.Integer({ minimum: 0, maximum: HOSTED_PLACEMENT_LIMIT - 1 }),
};
const chapterRole = t.Union([t.Literal('main'), t.Literal('bonus')]);
const placement = t.Union([
  t.Object({ ...replacementAddress, title, kind: t.Literal('part') }, closed),
  t.Object(
    { ...replacementAddress, title, kind: t.Literal('chapter'), target, chapterRole: t.Optional(chapterRole) },
    closed,
  ),
]);
const placements = t.Array(placement, { maxItems: HOSTED_PLACEMENT_LIMIT });
export const HostedCreateSchema = t.Object({ postId: HostedIdSchema, threadId: HostedIdSchema, placements }, closed);
export const HostedReviseSchema = t.Object({ expectedRevisionId: HostedIdSchema, placements }, closed);
export const HostedRootAppendSchema = t.Object(
  {
    expectedRevisionId: HostedIdSchema,
    occurrenceId: HostedIdSchema,
    title,
    target,
    chapterRole: t.Optional(chapterRole),
  },
  closed,
);
const draftPointPlacement = t.Union([
  t.Object({ kind: t.Literal('part') }, closed),
  t.Object({ kind: t.Literal('chapter'), target, chapterRole: t.Optional(chapterRole) }, closed),
]);
export const HostedInsertDraftPointSchema = t.Object(
  {
    expectedRevisionId: HostedIdSchema,
    occurrenceId: HostedIdSchema,
    parentId: nullableId,
    beforeOccurrenceId: nullableId,
    title,
    placement: draftPointPlacement,
  },
  closed,
);
export const HostedRemoveDraftPointSchema = t.Object(
  { expectedRevisionId: HostedIdSchema, occurrenceId: HostedIdSchema },
  closed,
);
export const HostedUpdateDraftPointSchema = t.Object(
  {
    expectedRevisionId: HostedIdSchema,
    occurrenceId: HostedIdSchema,
    title,
    target: t.Union([HostedChapterTargetSchema, t.Null()]),
    chapterRole: t.Optional(t.Union([chapterRole, t.Null()])),
  },
  closed,
);
export const HostedMoveDraftPointSchema = t.Object(
  {
    expectedRevisionId: HostedIdSchema,
    occurrenceId: HostedIdSchema,
    parentId: nullableId,
    beforeOccurrenceId: nullableId,
  },
  closed,
);
const directSelection = {
  expectedRevisionId: HostedIdSchema,
  expectedPublicationId: nullableId,
  occurrenceIds: t.Array(HostedIdSchema, { maxItems: HOSTED_PLACEMENT_LIMIT, uniqueItems: true }),
};
export const HostedPublishSchema = t.Object(
  { gamebookEntryId: t.Optional(HostedIdSchema), ...directSelection },
  closed,
);
export const HostedGamebookReviewSchema = t.Object({ gamebookEntryId: HostedIdSchema, ...directSelection }, closed);
/** Point commands carry one exact source selection and name only public-version anchors. */
export const HostedPublishChapterSchema = t.Object(
  {
    expectedRevisionId: HostedIdSchema,
    expectedPublicationId: HostedIdSchema,
    occurrenceId: HostedIdSchema,
    target,
    parentId: nullableId,
    beforeOccurrenceId: nullableId,
    selectedAncestors: t.Array(t.Object({ occurrenceId: HostedIdSchema, beforeOccurrenceId: nullableId }, closed), {
      maxItems: HOSTED_DEPTH_LIMIT - 1,
      uniqueItems: true,
    }),
  },
  closed,
);
export const HostedReplacePublishedChapterSchema = t.Object(
  {
    expectedRevisionId: HostedIdSchema,
    expectedPublicationId: HostedIdSchema,
    occurrenceId: HostedIdSchema,
    target,
  },
  closed,
);
export const HostedCommandSchema = t.Object({ catalogueId: HostedIdSchema, revisionId: HostedIdSchema }, closed);
const revision = {
  catalogueId: HostedIdSchema,
  revisionId: HostedIdSchema,
  kind: t.Union([t.Literal('structure'), t.Literal('publication')]),
  sourceRevisionId: nullableId,
};
export const HostedRevisionSchema = t.Object(
  { ...revision, title: t.Optional(t.String({ maxLength: 512 })), gamebookEntryId: t.Optional(HostedIdSchema) },
  closed,
);
export const HostedCatalogueDescriptionSchema = t.Object(
  {
    ...HostedRevisionSchema.properties,
    estimates: t.Optional(
      t.Object(
        {
          chapterCount: t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
          characterCount: t.Optional(t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER })),
          wordCount: t.Optional(t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER })),
        },
        closed,
      ),
    ),
  },
  closed,
);
const withheld = t.Object(
  { ...address, kind: t.Union([t.Literal('part'), t.Literal('chapter')]), availability: t.Literal('unavailable') },
  closed,
);
const visiblePart = t.Object(
  { ...address, kind: t.Literal('part'), availability: t.Literal('available'), title, target: t.Null() },
  closed,
);
const visibleChapter = {
  ...address,
  kind: t.Literal('chapter'),
  availability: t.Literal('available'),
  title,
  target,
  selectedLanguage,
};
const occurrence = t.Union([withheld, visiblePart, t.Object(visibleChapter, closed)]);
const outlineOccurrence = t.Union([
  withheld,
  visiblePart,
  t.Object({ ...visibleChapter, chapterRole: t.Optional(chapterRole) }, closed),
]);
export const HostedPageSchema = t.Object(
  {
    ...revision,
    originChapter: t.Optional(t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER })),
    items: t.Array(occurrence, { maxItems: HOSTED_PAGE_LIMIT }),
    nextCursor: t.Union([t.String({ maxLength: 4096 }), t.Null()]),
  },
  closed,
);
export const HostedChildrenPageSchema = t.Object(
  {
    ...HostedPageSchema.properties,
    previousCursor: t.Optional(t.Union([t.String({ minLength: 1, maxLength: 4096 }), t.Null()])),
  },
  closed,
);
export const HostedOutlinePageSchema = t.Object(
  { ...HostedPageSchema.properties, items: t.Array(outlineOccurrence, { maxItems: HOSTED_PAGE_LIMIT }) },
  closed,
);
const chapterNumber = t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
const chapterBoundary = t.String({ pattern: '^[1-9][0-9]{0,15}$' });
export const HostedChapterWindowQuerySchema = t.Object(
  {
    revisionId: HostedIdSchema,
    around: t.Optional(HostedIdSchema),
    fromChapter: t.Optional(chapterBoundary),
    throughChapter: t.Optional(chapterBoundary),
    search: t.Optional(t.String({ minLength: 1, maxLength: 512 })),
  },
  closed,
);
export const HostedChapterWindowSchema = t.Object(
  {
    catalogueId: HostedIdSchema,
    revisionId: HostedIdSchema,
    chapterCount: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
    firstChapter: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
    lastChapter: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
    items: t.Array(
      t.Object(
        {
          occurrenceId: HostedIdSchema,
          number: chapterNumber,
          parts: t.Array(title, { maxItems: HOSTED_DEPTH_LIMIT }),
          title,
          target,
          selectedLanguage,
        },
        closed,
      ),
      { maxItems: HOSTED_PAGE_LIMIT },
    ),
  },
  closed,
);
export const HostedOccurrenceMetadataSchema = t.Object({ ...revision, occurrence, selectedLanguage }, closed);
export const HostedPartPathQuerySchema = t.Object({ revisionId: HostedIdSchema }, closed);
const publicationRevision = { ...revision, kind: t.Literal('publication') };
export const HostedPartPathSchema = t.Union([
  t.Object(
    {
      ...publicationRevision,
      state: t.Literal('available'),
      parts: t.Array(t.Object({ occurrenceId: HostedIdSchema, parentId: nullableId, title }, closed), {
        minItems: 1,
        maxItems: HOSTED_DEPTH_LIMIT,
      }),
    },
    closed,
  ),
  t.Object({ ...publicationRevision, state: t.Literal('unavailable') }, closed),
]);
export const HostedResolutionSchema = t.Object(
  {
    ...revision,
    occurrence,
    document: t.Union([
      t.Null(),
      t.Object(
        {
          encoding: t.Literal('base64'),
          canonicalBytes: t.String({ maxLength: Math.ceil(MAX_DOCUMENT_BYTES / 3) * 4 }),
          sha256: digest,
          authorId: HostedIdSchema,
          byline: t.Optional(HostedBylineSchema),
          licence: t.String({ minLength: 1, maxLength: 128 }),
          subjectIds: t.Optional(t.Array(HostedIdSchema, { maxItems: 128, uniqueItems: true })),
        },
        closed,
      ),
    ]),
  },
  closed,
);
const selection = {
  revisionId: t.Optional(HostedIdSchema),
  kind: t.Optional(t.Union([t.Literal('structure'), t.Literal('publication')])),
};
export const HostedSelectionFields = selection;
export const HostedSelectionSchema = t.Object(selection, closed);
/** The point GET alone may opt into the current published opening label. */
export const HostedCatalogueQuerySchema = t.Object(
  { ...selection, includeTitle: t.Optional(t.Literal('1')), includeEstimates: t.Optional(t.Literal('1')) },
  closed,
);

export function hostedPagingSchemas() {
  return memoizedValue(hostedPagingSchemas, buildHostedPagingSchemas);
}

function buildHostedPagingSchemas() {
  const HostedLanguagePreferenceQueryFields = {
    language: t.Optional(HostedLanguageKeySchema),
    preferredLanguages: t.Optional(t.String({ minLength: 1, maxLength: MAX_LANGUAGE_PREFERENCES_LENGTH })),
  };
  const paging = {
    ...selection,
    ...HostedLanguagePreferenceQueryFields,
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
    limit: t.Optional(t.String({ pattern: '^(?:[1-9]|1[0-9]|20)$' })),
  };
  /** Outline has no parent or navigation origin and reuses the bounded page wire. */
  const HostedOutlineQuerySchema = t.Object(paging, closed);
  const HostedChildrenQuerySchema = t.Object(
    {
      ...paging,
      parentId: t.Optional(HostedIdSchema),
      around: t.Optional(HostedIdSchema),
      outlineWindow: t.Optional(t.Union([t.Literal('1'), t.Literal('last')])),
    },
    closed,
  );
  const HostedNavigationQuerySchema = t.Object(
    { ...paging, direction: t.Union([t.Literal('previous'), t.Literal('next')]) },
    closed,
  );
  return {
    HostedLanguagePreferenceQueryFields,
    HostedOutlineQuerySchema,
    HostedChildrenQuerySchema,
    HostedNavigationQuerySchema,
  };
}

const ownerScope = t.Object(
  {
    kind: t.Union([t.Literal('same-home'), t.Literal('all-homes')]),
    route: t.Integer({ minimum: 0, maximum: 65535 }),
    crossHome: t.Union([t.Literal('unavailable'), t.Literal('partial'), t.Literal('complete')]),
  },
  closed,
);
const ownerViewer = t.Object({ accountId: HostedIdSchema, authnEpoch: t.Integer({ minimum: 0 }) }, closed);
const ownerAddress = {
  catalogueId: HostedIdSchema,
  createdAt: t.String({ format: 'date-time' }),
  headRevisionId: HostedIdSchema,
  publicationId: nullableId,
};
const ownerEntry = t.Union([
  t.Object(
    {
      ...ownerAddress,
      threadId: HostedIdSchema,
      postRevisionId: HostedIdSchema,
      postVisibility: t.Union([t.Literal('draft'), t.Literal('published'), t.Literal('protected')]),
      title: t.Optional(t.String({ maxLength: 512 })),
    },
    closed,
  ),
  t.Object(
    {
      ...ownerAddress,
      threadId: t.Null(),
      documentRevisionId: HostedIdSchema,
      publishedRevisionId: t.Optional(HostedIdSchema),
      openingChanged: t.Optional(t.Boolean()),
      visibility: t.Union([t.Literal('draft'), t.Literal('published')]),
      title: t.Union([title, t.Literal('')]),
    },
    closed,
  ),
]);
export const HostedOwnerInventoryQuerySchema = t.Object(
  {
    scope: t.Optional(t.Union([t.Literal('same-home'), t.Literal('all-homes')])),
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
    limit: t.Optional(t.String({ pattern: '^(?:[1-9]|1[0-9]|20)$' })),
  },
  closed,
);
export const HostedOwnerInventorySchema = t.Object(
  {
    scope: ownerScope,
    viewer: ownerViewer,
    items: t.Array(ownerEntry, { maxItems: HOSTED_PAGE_LIMIT }),
    nextCursor: t.Union([t.String({ maxLength: 4096 }), t.Null()]),
  },
  closed,
);
export const HostedOwnerInventoryReadSchema = t.Object(
  { scope: ownerScope, viewer: ownerViewer, item: ownerEntry },
  closed,
);

/** History intentionally has no target, occurrence, title or document fields. */
export const HostedHistoryQuerySchema = t.Object(
  {
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
    limit: t.Optional(t.String({ pattern: '^(?:[1-9]|1[0-9]|20)$' })),
  },
  closed,
);
export const HostedHistoryPageSchema = t.Object(
  {
    catalogueId: HostedIdSchema,
    items: t.Array(
      t.Object(
        {
          ...revision,
          createdAt: t.String({ format: 'date-time' }),
          isCurrentDraft: t.Boolean(),
          isCurrentRelease: t.Boolean(),
        },
        closed,
      ),
      { maxItems: HOSTED_PAGE_LIMIT },
    ),
    nextCursor: t.Union([t.String({ maxLength: 4096 }), t.Null()]),
  },
  closed,
);
