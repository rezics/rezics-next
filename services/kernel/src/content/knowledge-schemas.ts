import { memoizedValue } from '../memoized.ts';
import {
  KnowledgeProvenanceSchema,
  KnowledgeReferenceSchema,
  KnowledgeReferencesSchema,
} from './knowledge-portable.ts';
import { t } from 'elysia';
import { KNOWLEDGE_BACKUP_DOCUMENT_LIMIT } from './knowledge-restore-portable.ts';

const UUID = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
function documentInput() {
  return memoizedValue(documentInput, () => ({
    title: t.String({ minLength: 1, maxLength: 512 }),
    language: t.Optional(t.Union([t.String({ minLength: 1, maxLength: 64 }), t.Null()])),
    body: t.Unknown(),
    references: t.Optional(KnowledgeReferencesSchema),
    licence: t.String({ minLength: 1, maxLength: 128 }),
    subjectIds: t.Array(UUID, { maxItems: 64, uniqueItems: true }),
  }));
}

export const KnowledgeIdSchema = UUID;
const sha256 = t.String({ pattern: '^[0-9a-f]{64}$' });
const notebookTitle = t.String({ minLength: 1, maxLength: 256 });
export const KnowledgeNotebookCreateSchema = t.Object(
  { subjectId: UUID, title: notebookTitle },
  { additionalProperties: false },
);
export const KnowledgeNotebookRenameSchema = t.Object(
  { title: notebookTitle, expectedMetadataRevisionId: UUID },
  { additionalProperties: false },
);
export const KnowledgeNotebookRenameReceiptSchema = t.Object(
  { notebookId: UUID, metadataRevisionId: UUID },
  { additionalProperties: false },
);
export const KnowledgeNotebookMetadataSchema = t.Object(
  { ...KnowledgeNotebookRenameReceiptSchema.properties, title: notebookTitle, subjectId: UUID },
  { additionalProperties: false },
);
export const KnowledgeOwnedNotebookMetadataSchema = t.Object(
  { ...KnowledgeNotebookMetadataSchema.properties, unshared: t.Boolean() },
  { additionalProperties: false },
);
export function KnowledgeDocumentCreateSchema() {
  return memoizedValue(KnowledgeDocumentCreateSchema, () =>
    t.Object(
      {
        ...documentInput(),
        expectedStructureRevisionId: UUID,
        parentPlacementId: t.Union([UUID, t.Null()]),
        requireUnshared: t.Optional(t.Literal(true)),
      },
      { additionalProperties: false },
    ),
  );
}
export function KnowledgeDocumentReviseSchema() {
  return memoizedValue(KnowledgeDocumentReviseSchema, () =>
    t.Object({ ...documentInput(), expectedHeadRevisionId: UUID }, { additionalProperties: false }),
  );
}
export function KnowledgeOwnerReviseSchema() {
  return memoizedValue(KnowledgeOwnerReviseSchema, () =>
    t.Object(
      {
        ...KnowledgeDocumentReviseSchema().properties,
        unsharedDestination: t.Optional(
          t.Object(
            { notebookId: UUID, placementId: UUID, structureRevisionId: UUID, metadataRevisionId: UUID },
            { additionalProperties: false },
          ),
        ),
      },
      { additionalProperties: false },
    ),
  );
}
const publicationPreconditions = {
  expectedHeadRevisionId: UUID,
  expectedPublicationId: t.Union([UUID, t.Null()]),
};
export const KnowledgePublicationSchema = t.Union([
  t.Object({ ...publicationPreconditions, revisionId: t.Null() }, { additionalProperties: false }),
  t.Object({ ...publicationPreconditions, revisionId: UUID, previewSha256: sha256 }, { additionalProperties: false }),
]);
export const KnowledgePublicationPreviewQuerySchema = t.Object(
  { expectedHeadRevisionId: UUID, expectedPublicationId: t.Optional(UUID), revisionId: UUID },
  { additionalProperties: false },
);
export const KnowledgeExactReadQuerySchema = t.Object(
  { revisionId: t.Optional(UUID) },
  { additionalProperties: false },
);
export const KnowledgePageQuerySchema = t.Object(
  {
    limit: t.Optional(t.Numeric({ minimum: 1, maximum: 50, multipleOf: 1 })),
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
  },
  { additionalProperties: false },
);
export const KnowledgeBacklinksQuerySchema = t.Object(
  {
    ...KnowledgePageQuerySchema.properties,
    revisionId: t.Optional(UUID),
    scope: t.Optional(t.Literal('live')),
    sourceNotebookId: t.Optional(UUID),
  },
  { additionalProperties: false },
);
const knowledgeBacklinkDigest = t.String({ pattern: '^[0-9a-f]{64}$' });
export function KnowledgeBacklinksSchema() {
  return memoizedValue(KnowledgeBacklinksSchema, () =>
    t.Object(
      {
        target: t.Object(
          { documentId: UUID, revisionId: UUID, sha256: knowledgeBacklinkDigest, scope: t.Optional(t.Literal('live')) },
          { additionalProperties: false },
        ),
        sourceNotebookId: UUID,
        items: t.Array(
          t.Object(
            {
              documentId: UUID,
              revisionId: UUID,
              title: t.String({ minLength: 1, maxLength: 512 }),
              sha256: knowledgeBacklinkDigest,
              references: t.Array(
                t.Object(
                  {
                    referenceId: KnowledgeReferenceSchema.properties.id,
                    role: KnowledgeReferenceSchema.properties.role,
                    sourceBlockId: KnowledgeReferenceSchema.properties.sourceBlockId,
                  },
                  { additionalProperties: false },
                ),
                { maxItems: 64 },
              ),
              copiedFromTarget: t.Boolean(),
            },
            { additionalProperties: false },
          ),
          { maxItems: 50 },
        ),
        next: t.Union([t.String(), t.Null()]),
      },
      { additionalProperties: false },
    ),
  );
}
export const KnowledgeOwnedNotebookPageQuerySchema = t.Object(
  { ...KnowledgePageQuerySchema.properties, subjectId: t.Optional(UUID), view: t.Optional(t.Literal('documents')) },
  { additionalProperties: false },
);
export const KnowledgeTitlePrefix = t.String({ minLength: 1, maxLength: 512 });
export const KnowledgeOutlinePageQuerySchema = t.Object(
  {
    ...KnowledgePageQuerySchema.properties,
    parentPlacementId: t.Optional(UUID),
    revisionId: t.Optional(UUID),
    appliedSubjectId: t.Optional(UUID),
    titlePrefix: t.Optional(KnowledgeTitlePrefix),
  },
  { additionalProperties: false },
);
export const KnowledgeDocumentCompareQuerySchema = t.Object(
  { leftRevisionId: UUID, rightRevisionId: UUID },
  { additionalProperties: false },
);
export const KnowledgePlacementMoveSchema = t.Object(
  {
    expectedStructureRevisionId: UUID,
    destinationParentPlacementId: t.Union([UUID, t.Null()]),
    beforePlacementId: t.Union([UUID, t.Null()]),
  },
  { additionalProperties: false },
);

export const KnowledgeDocumentRestorePreviewInputSchema = t.Object(
  { document: t.Unknown() },
  { additionalProperties: false },
);
export const KnowledgeDocumentRestoreInputSchema = t.Object(
  {
    ...KnowledgeDocumentRestorePreviewInputSchema.properties,
    sha256,
    expectedStructureRevisionId: UUID,
    parentPlacementId: t.Union([UUID, t.Null()]),
  },
  { additionalProperties: false },
);
export const KnowledgeDocumentRestorePreviewSchema = t.Object(
  {
    sha256,
    title: t.String({ minLength: 1, maxLength: 512 }),
    language: t.Union([t.String({ minLength: 1, maxLength: 64 }), t.Null()]),
    licence: t.String({ minLength: 1, maxLength: 128 }),
    structureRevisionId: UUID,
    snapshot: t.Unknown(),
    referenceCount: t.Integer({ minimum: 0, maximum: 64 }),
  },
  { additionalProperties: false },
);
export const KnowledgeDocumentRestoreReceiptSchema = t.Object(
  { notebookId: UUID, documentId: UUID, placementId: UUID, revisionId: UUID, structureRevisionId: UUID },
  { additionalProperties: false },
);
export const KnowledgeNotebookRestorePreviewInputSchema = t.Object(
  { backup: t.Unknown() },
  { additionalProperties: false },
);
export const KnowledgeNotebookRestoreInputSchema = t.Object(
  { ...KnowledgeNotebookRestorePreviewInputSchema.properties, sha256 },
  { additionalProperties: false },
);
export function KnowledgeNotebookRestorePreviewSchema() {
  return memoizedValue(KnowledgeNotebookRestorePreviewSchema, () =>
    t.Object(
      {
        sha256,
        title: notebookTitle,
        subjectId: UUID,
        documentCount: t.Integer({ minimum: 0, maximum: KNOWLEDGE_BACKUP_DOCUMENT_LIMIT }),
      },
      { additionalProperties: false },
    ),
  );
}
export function KnowledgeNotebookRestoreReceiptSchema() {
  return memoizedValue(KnowledgeNotebookRestoreReceiptSchema, () =>
    t.Object(
      {
        notebookId: UUID,
        structureRevisionId: UUID,
        documentCount: t.Integer({ minimum: 0, maximum: KNOWLEDGE_BACKUP_DOCUMENT_LIMIT }),
      },
      { additionalProperties: false },
    ),
  );
}

export const KnowledgeCommandResponseSchema = t.Object(
  {
    notebookId: t.Optional(UUID),
    documentId: t.Optional(UUID),
    placementId: t.Optional(UUID),
    structureRevisionId: t.Optional(UUID),
    revisionId: t.Optional(UUID),
    publicationId: t.Optional(t.Union([UUID, t.Null()])),
  },
  { additionalProperties: false },
);
function byteDocument() {
  return memoizedValue(byteDocument, () => ({
    documentId: UUID,
    revisionId: UUID,
    title: t.String({ minLength: 1, maxLength: 512 }),
    language: t.Union([t.String({ minLength: 1, maxLength: 64 }), t.Null()]),
    references: KnowledgeReferencesSchema,
    provenance: t.Union([KnowledgeProvenanceSchema, t.Null()]),
    canonicalBytes: t.String(),
    sha256: t.String({ pattern: '^[0-9a-f]{64}$' }),
    licence: t.String({ minLength: 1, maxLength: 128 }),
    subjectIds: t.Array(UUID, { maxItems: 64 }),
  }));
}
export function KnowledgePrivateDocumentSchema() {
  return memoizedValue(KnowledgePrivateDocumentSchema, () =>
    t.Object(
      {
        document: t.Object(
          {
            ...byteDocument(),
            notebookId: UUID,
            publicationId: t.Union([UUID, t.Null()]),
            placement: t.Object(
              {
                placementId: UUID,
                structureRevisionId: UUID,
                notebookSubjectId: UUID,
                notebookTitle: t.String({ minLength: 1, maxLength: 256 }),
              },
              { additionalProperties: false },
            ),
          },
          { additionalProperties: false },
        ),
      },
      { additionalProperties: false },
    ),
  );
}
export function KnowledgePublicDocumentSchema() {
  return memoizedValue(KnowledgePublicDocumentSchema, () =>
    t.Object(
      {
        document: t.Object(
          {
            ...byteDocument(),
            sourceSha256: sha256,
            projectionSha256: sha256,
            publicationId: UUID,
            subjectId: UUID,
            publishedAt: t.String({ format: 'date-time' }),
            authorId: t.Union([UUID, t.Null()]),
          },
          { additionalProperties: false },
        ),
      },
      { additionalProperties: false },
    ),
  );
}
export function KnowledgePublicationPreviewSchema() {
  return memoizedValue(KnowledgePublicationPreviewSchema, () =>
    t.Object(
      {
        document: t.Object(
          { ...byteDocument(), sourceSha256: sha256, subjectId: UUID },
          { additionalProperties: false },
        ),
        expectedHeadRevisionId: UUID,
        expectedPublicationId: t.Union([UUID, t.Null()]),
        previewSha256: sha256,
      },
      { additionalProperties: false },
    ),
  );
}

const nextSchema = t.Union([t.String({ minLength: 1, maxLength: 4096 }), t.Null()]);
const knowledgePosition = t.String({ pattern: '^(?:0|[1-9][0-9]{0,37})$' });
export const KnowledgeOwnedNotebooksSchema = t.Object(
  {
    documents: t.Optional(
      t.Array(
        t.Object(
          {
            documentId: UUID,
            revisionId: UUID,
            placementId: UUID,
            notebookId: UUID,
            title: t.String({ minLength: 1, maxLength: 512 }),
            notebookTitle: t.String({ minLength: 1, maxLength: 256 }),
          },
          { additionalProperties: false },
        ),
        { maxItems: 50 },
      ),
    ),
    notebooks: t.Array(
      t.Object(
        {
          notebookId: UUID,
          subjectId: UUID,
          title: t.String({ minLength: 1, maxLength: 256 }),
          structureRevisionId: UUID,
          createdAt: t.String({ format: 'date-time' }),
        },
        { additionalProperties: false },
      ),
      { maxItems: 50 },
    ),
    next: nextSchema,
  },
  { additionalProperties: false },
);
export const KnowledgeOutlineSchema = t.Object(
  {
    titlePrefix: t.Optional(KnowledgeTitlePrefix),
    titleRevisionId: t.Optional(UUID),
    notebookId: UUID,
    structureRevisionId: UUID,
    parentPlacementId: t.Union([UUID, t.Null()]),
    placements: t.Array(
      t.Object(
        {
          placementId: UUID,
          documentId: UUID,
          parentPlacementId: t.Union([UUID, t.Null()]),
          position: knowledgePosition,
          ancestors: t.Optional(t.Array(t.String({ minLength: 1, maxLength: 512 }), { maxItems: 31 })),
          title: t.String({ minLength: 1, maxLength: 512 }),
        },
        { additionalProperties: false },
      ),
      { maxItems: 50 },
    ),
    next: nextSchema,
  },
  { additionalProperties: false },
);

export const KnowledgePublicExportQuerySchema = t.Object(
  {
    revisionId: t.Optional(UUID),
    expectedPublicationId: t.Optional(UUID),
    expectedProjectionSha256: t.Optional(sha256),
  },
  { additionalProperties: false },
);
export const KnowledgeOwnerExportQuerySchema = t.Object({ revisionId: UUID }, { additionalProperties: false });
export const KnowledgeSourceSelectionSchema = t.Union([
  t.Object(
    {
      representation: t.Literal('public'),
      documentId: UUID,
      revisionId: UUID,
      expectedPublicationId: UUID,
      expectedProjectionSha256: sha256,
    },
    { additionalProperties: false },
  ),
  t.Object(
    { representation: t.Literal('public'), documentId: UUID, revisionId: UUID },
    { additionalProperties: false },
  ),
  t.Object(
    { representation: t.Literal('authoring'), accountId: UUID, notebookId: UUID, documentId: UUID, revisionId: UUID },
    { additionalProperties: false },
  ),
]);
export const KnowledgeCopySchema = t.Object(
  {
    source: KnowledgeSourceSelectionSchema,
    expectedStructureRevisionId: UUID,
    parentPlacementId: t.Union([UUID, t.Null()]),
  },
  { additionalProperties: false },
);

const knowledgeHistoryChange = t.Object(
  {
    placementId: UUID,
    action: t.Union([
      t.Literal('placement_added'),
      t.Literal('placement_moved'),
      t.Literal('placement_reordered'),
      t.Literal('order_rebalanced'),
    ]),
    previousParentPlacementId: t.Union([UUID, t.Null()]),
    previousPosition: t.Union([knowledgePosition, t.Null()]),
    parentPlacementId: t.Union([UUID, t.Null()]),
    position: knowledgePosition,
  },
  { additionalProperties: false },
);
export const KnowledgeStructureHistorySchema = t.Object(
  {
    notebookId: UUID,
    revisions: t.Array(
      t.Object(
        {
          structureRevisionId: UUID,
          revisionNumber: t.String({ pattern: '^[1-9][0-9]{0,18}$' }),
          historyAvailable: t.Boolean(),
          changeKind: t.Union([
            t.Literal('legacy'),
            t.Literal('baseline'),
            t.Literal('notebook_created'),
            t.Literal('placement_added'),
            t.Literal('placement_moved'),
            t.Literal('placement_reordered'),
          ]),
          createdAt: t.String({ format: 'date-time' }),
          changes: t.Array(knowledgeHistoryChange, { maxItems: 129 }),
        },
        { additionalProperties: false },
      ),
      { maxItems: 50 },
    ),
    next: nextSchema,
  },
  { additionalProperties: false },
);
export const KnowledgeHistoricalOutlineSchema = t.Object(
  {
    notebookId: UUID,
    structureRevisionId: UUID,
    revisionNumber: t.String({ pattern: '^[1-9][0-9]{0,18}$' }),
    parentPlacementId: t.Union([UUID, t.Null()]),
    placements: t.Array(
      t.Object(
        {
          placementId: UUID,
          documentId: UUID,
          parentPlacementId: t.Union([UUID, t.Null()]),
          position: knowledgePosition,
          title: t.String({ minLength: 1, maxLength: 512 }),
        },
        { additionalProperties: false },
      ),
      { maxItems: 50 },
    ),
    next: nextSchema,
  },
  { additionalProperties: false },
);
export const KnowledgeDocumentHistorySchema = t.Object(
  {
    documentId: UUID,
    headRevisionId: UUID,
    revisions: t.Array(
      t.Object(
        {
          revisionId: UUID,
          savedBy: t.Union([t.Literal('owner'), t.Literal('collaborator'), t.Literal('unavailable')]),
          title: t.String({ minLength: 1, maxLength: 512 }),
          language: t.Union([t.String({ minLength: 1, maxLength: 64 }), t.Null()]),
          sha256: t.String({ pattern: '^[0-9a-f]{64}$' }),
          licence: t.String({ minLength: 1, maxLength: 128 }),
          createdAt: t.String({ format: 'date-time' }),
        },
        { additionalProperties: false },
      ),
      { maxItems: 50 },
    ),
    next: nextSchema,
  },
  { additionalProperties: false },
);
export function KnowledgeDocumentCompareSchema() {
  return memoizedValue(KnowledgeDocumentCompareSchema, () =>
    t.Object(
      {
        documentId: UUID,
        left: t.Object(byteDocument(), { additionalProperties: false }),
        right: t.Object(byteDocument(), { additionalProperties: false }),
      },
      { additionalProperties: false },
    ),
  );
}

const knowledgeGeneration = t.String({ pattern: '^(?:0|[1-9][0-9]{0,18})$' });
const knowledgeRestoreProgress = t.Object(
  { processedDocuments: knowledgeGeneration, pendingPlacements: knowledgeGeneration },
  { additionalProperties: false },
);
export const KnowledgeNotebookTrashQuerySchema = t.Object(
  { ...KnowledgePageQuerySchema.properties, q: t.Optional(t.String({ minLength: 1, maxLength: 128 })) },
  { additionalProperties: false },
);
export const KnowledgeNotebookTrashSchema = t.Object(
  {
    documents: t.Array(
      t.Object(
        {
          documentId: UUID,
          title: t.String({ minLength: 1, maxLength: 512 }),
          trashedAt: t.String({ format: 'date-time' }),
          restoreUntil: t.String({ format: 'date-time' }),
        },
        { additionalProperties: false },
      ),
      { maxItems: 50 },
    ),
    next: t.Union([t.String(), t.Null()]),
  },
  { additionalProperties: false },
);
export const KnowledgeLifecycleCommandSchema = t.Object(
  { expectedStructureRevisionId: UUID, expectedGeneration: knowledgeGeneration },
  { additionalProperties: false },
);
const lifecycleFields = {
  documentId: UUID,
  notebookId: UUID,
  structureRevisionId: UUID,
  generation: knowledgeGeneration,
  state: t.Union([t.Literal('active'), t.Literal('trashed')]),
  restoreUntil: t.Union([t.String({ format: 'date-time' }), t.Null()]),
  restoreProgress: t.Union([knowledgeRestoreProgress, t.Null()]),
};
export const KnowledgeLifecycleSchema = t.Object(lifecycleFields, { additionalProperties: false });
export const KnowledgeLifecycleResultSchema = t.Object(
  { ...lifecycleFields, complete: t.Boolean(), reason: t.Union([t.Literal('restoring'), t.Null()]) },
  { additionalProperties: false },
);
