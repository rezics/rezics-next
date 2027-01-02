import { collectionIntroductionSchemas, type CollectionPostCheck } from './collection-introduction.ts';
import { canManageUnavailable } from './member-presentation.ts';
import { readableMemberTargets } from './member-target.ts';
import { destinationSchema, planSchema, presentedDestinationSchema, previewPlan } from './collection-destinations.ts';
import { COLLECTION_PLAN_LIMIT, type CollectionMembership } from '@rezics/operations/resource';
import { isFavoriteCollection, readFavoriteCollection, type FavoriteCollectionReader } from './favorite-collection.ts';
import { collectionTargetSchema, resourceSummarySchema } from '../resource/schemas.ts';
import { strict } from './collection-schema-validation.ts';
export { strict } from './collection-schema-validation.ts';
import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import type { Pool } from 'pg';
import type { Static, TSchema } from 'typebox';

import { ContributionAttributionSchema } from '../access/contract/contribution-attribution.ts';
import { GrantDeniedError } from '../access/contract/errors.ts';
import { SitemapQuerySchema, SitemapBoardPageSchema } from '../content/schemas.ts';
import type { KernelClock } from '../clock.ts';
import { customMethod, defineRateLimit, previewRead, type createApp } from '../http/route-metadata.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import type { Access, Actor } from '../request/access.ts';
import type { ResourceReader } from '../resource/reader.ts';
import { COLLECTION_CAPABILITIES, COLLECTION_TYPE, languageRanges } from '@rezics/definitions';
import { CoverSummarySchema, SubjectSummarySchema } from '../semantic/contract/index.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { WorkClient } from '../work/client.ts';
import type { SearchService } from '../search/service-scope.ts';
import type { Collection, CollectionMember } from './collection-model.ts';
import { COLLECTION_COPY_LIMIT } from './collection-private-copy-input.ts';
import { collectionReadView, createCollectionReads, SHARED_MEMBER_CONTEXT_LIMIT } from './collection-reads.ts';
import { viewerPersonalActionsResponseSchema } from './viewer-personal-actions-schema.ts';
import type { ViewerPersonalActionsPage, ViewerPersonalActionsReader } from './viewer-personal-actions.ts';
import { createCollectionPublicationEpisodes } from './collection-publication-episodes.ts';
import { createCollectionCommands } from './collections.ts';
import { createCollectionStructureHistory } from './collection-structure-history.ts';
import { createCollectionPublications } from './collection-publication.ts';
import { createCollectionPublicationService } from './collection-publication-service.ts';
import {
  collectionPublicationStatusSchema,
  collectionPublishQueryRequestSchema,
} from './collection-publication-http.ts';
import { collectionPresentation } from './collection-presentation.ts';
import { collectionBulkRoutes } from './collection-bulk-routes.ts';
import { listSitemapCollections } from './sitemap.ts';
import { builtinCollectionId } from './builtin-identity.ts';
import {
  basicQuery,
  curatorFields,
  embedded,
  fullMembers,
  fullView,
  listFactsSchema,
  subjectFields,
  viewQuery,
} from './views.ts';
import { assertMemberPageCurrent } from './member-viewer-currentness.ts';
import { withCollectionRetentionDeclaration } from './collection-retention-bounds.ts';

type Dependencies = {
  exposeSubjects?: (reader: () => ReturnType<typeof createCollectionReads>) => void;
  readFavorites?: FavoriteCollectionReader;
  checkCollectionPost?: CollectionPostCheck;
  readResources?: ResourceReader;
  pool: Pool;
  access: () => Access;
  tokens: KeyRing;
  clock: KernelClock;
  routeKey: Uint8Array;
  search?: SearchService;
  workClient?: () => Promise<WorkClient>;
  viewerPersonalActions?: ViewerPersonalActionsReader;
};
const closed = { additionalProperties: false } as const;
// Domain commands and reads distinguish malformed resource IDs from malformed JSON.
const id = t.String();
const nullableString = t.Union([t.String(), t.Null()]);
const visibility = t.Union([t.Literal('private'), t.Literal('unlisted'), t.Literal('public')]);
const revision = t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
function capabilitySchema() {
  return memoizedValue(capabilitySchema, () =>
    t.Array(t.Enum(COLLECTION_CAPABILITIES), {
      maxItems: COLLECTION_CAPABILITIES.length,
      uniqueItems: true,
    }),
  );
}
export function collectionSchema() {
  return memoizedValue(collectionSchema, () =>
    t.Object(
      {
        id,
        type: t.Literal(COLLECTION_TYPE),
        subjectOwner: t.Literal('library'),
        capabilities: capabilitySchema(),
        membershipKind: t.Literal('curated'),
        curatorAccountId: t.Union([id, t.Null()]),
        title: t.String(),
        description: nullableString,
        visibility,
        allowedVisibilityActions: t.Optional(t.Array(visibility, { uniqueItems: true })),
        presentationKind: nullableString,
        presentationKindSource: t.Union([t.Literal('owner'), t.Literal('mixed')]),
        cover: t.Optional(t.Union([CoverSummarySchema, t.Null()])),
        coverSource: t.Union([t.Literal('owner'), t.Literal('member'), t.Literal('none'), t.Literal('pending')]),
        coverMediaId: t.Optional(t.Union([t.String({ format: 'uuid' }), t.Null()])),
        attribution: t.Optional(ContributionAttributionSchema()),
        generation: t.Optional(t.String({ format: 'uuid' })),
        subjectIds: t.Optional(t.Array(t.String({ format: 'uuid' }))),
        revision,
        memberCount: t.Union([t.Integer(), t.Null()]),
        orderEpoch: t.Integer({ minimum: 0 }),
        createdAt: t.String(),
        updatedAt: t.String(),
      },
      closed,
    ),
  );
}
function dynamicCollectionSchema() {
  return memoizedValue(dynamicCollectionSchema, () =>
    t.Object(
      {
        id,
        curatorAccountId: id,
        membershipKind: t.Literal('dynamic'),
        builtinKind: t.Union([t.Literal('everything'), t.Literal('state'), t.Literal('liked')]),
        builtin: t.Union([
          t.Object({ kind: t.Literal('everything') }, closed),
          t.Object({ kind: t.Literal('liked') }, closed),
          t.Object(
            {
              kind: t.Literal('state'),
              profileId: t.String(),
              stateSetId: t.String(),
              stateId: t.String(),
            },
            closed,
          ),
        ]),
        builtinLabels: t.Optional(t.Record(t.String(), t.String())),
        title: nullableString,
        description: nullableString,
        visibility,
        allowedVisibilityActions: t.Optional(t.Array(visibility, { uniqueItems: true })),
        revision: t.Integer({ minimum: 0 }),
        presentationKind: collectionSchema().properties.presentationKind,
        presentationKindSource: collectionSchema().properties.presentationKindSource,
        cover: t.Null(),
        coverSource: t.Union([t.Literal('none'), t.Literal('pending')]),
      },
      closed,
    ),
  );
}
export function collectionReadSchema() {
  return memoizedValue(collectionReadSchema, () =>
    t.Union([embedded(collectionSchema(), curatorFields), embedded(dynamicCollectionSchema(), curatorFields)]),
  );
}
const memberIds = t.Array(t.String(), {
  minItems: 1,
  maxItems: 100,
  uniqueItems: true,
});
const readingRevision = t.Integer({ minimum: 0, maximum: 2_147_483_647 });
const readingSchema = t.Object({ revision: readingRevision, currentMemberId: nullableString }, closed);
const readingChoice = t.Union([t.Literal('skip'), t.Literal('done')]);
const sharedCollectionSchema = t.Object({ id, title: t.String(), revision }, closed);
function memberTargetSchemas() {
  return memoizedValue(memberTargetSchemas, () => ({
    target: collectionTargetSchema(),
    resource: t.Optional(t.Union([resourceSummarySchema(), t.Null()])),
  }));
}
function previewFields() {
  return memoizedValue(previewFields, () => {
    const { target, resource } = memberTargetSchemas();
    return {
      previewMembers: t.Optional(
        t.Array(
          t.Object(
            { target, subjectId: t.Union([id, t.Null()]), subject: t.Optional(SubjectSummarySchema), resource },
            closed,
          ),
          { maxItems: 3 },
        ),
      ),
      previewStatus: t.Optional(t.Union([t.Literal('ready'), t.Literal('pending')])),
    };
  });
}
function dynamicMetadata() {
  return memoizedValue(dynamicMetadata, () =>
    (() => {
      const {
        type: _type,
        subjectOwner: _subjectOwner,
        capabilities: _capabilities,
        memberCount: _count,
        orderEpoch: _order,
        createdAt: _created,
        updatedAt: _updated,
        ...metadata
      } = collectionSchema().properties;
      return metadata;
    })(),
  );
}
export function savedDynamicCollectionSchema() {
  return memoizedValue(savedDynamicCollectionSchema, () =>
    t.Object(
      {
        ...dynamicMetadata(),
        membershipKind: t.Literal('dynamic'),
        builtinKind: t.Optional(t.Union([t.Literal('everything'), t.Literal('state'), t.Literal('liked')])),
      },
      closed,
    ),
  );
}
export const collectionPublicationSchema = t.Object(
  {
    generation: t.String({ format: 'uuid' }),
    state: t.Literal('complete'),
    itemCount: t.Integer({ minimum: 0, maximum: 100 }),
  },
  closed,
);
export const collectionPublicationRequestSchema = t.Object(
  { revision, subjectIds: t.Array(t.String({ format: 'uuid' }), { maxItems: 100, uniqueItems: true }) },
  closed,
);
export function collectionResourceSchema() {
  return memoizedValue(collectionResourceSchema, () =>
    t.Union([collectionSchema(), savedDynamicCollectionSchema(), dynamicCollectionSchema()]),
  );
}
function embeddedCollectionSchema() {
  return memoizedValue(embeddedCollectionSchema, () =>
    t.Union([
      embedded(collectionSchema(), curatorFields),
      embedded(savedDynamicCollectionSchema(), curatorFields),
      embedded(dynamicCollectionSchema(), curatorFields),
    ]),
  );
}
function favoritesSchema() {
  return t.Object(
    {
      id,
      curatorAccountId: id,
      membershipKind: t.Literal('curated'),
      builtinKind: t.Literal('favorites'),
      builtin: t.Object({ kind: t.Literal('favorites') }, closed),
      title: t.Null(),
      description: t.Null(),
      visibility: t.Literal('private'),
      revision: t.Literal(0),
      presentationKind: t.Null(),
      presentationKindSource: t.Literal('mixed'),
      cover: t.Null(),
      coverSource: t.Literal('none'),
      memberCount: t.Null(),
      orderEpoch: t.Literal(0),
    },
    closed,
  );
}
function occurrenceSchemas() {
  const { target, resource } = memberTargetSchemas();
  const memberSchema = t.Object(
    {
      id,
      target: t.Union([target, t.Null()]),
      subjectId: t.Union([id, t.Null()]),
      resource,
      destination: t.Optional(presentedDestinationSchema),
      readingChoice: t.Optional(readingChoice),
      note: nullableString,
      addedAt: t.String(),
    },
    closed,
  );
  const sharedMemberSchema = embedded(memberSchema, {
    subject: t.Optional(SubjectSummarySchema),
    facts: t.Optional(listFactsSchema()),
  });
  return { memberSchema, sharedMemberSchema };
}

function copyReviewSchema() {
  return t.Object(
    {
      copiedRevision: revision,
      currentRevision: revision,
      next: nullableString,
      others: t.Array(occurrenceSchemas().sharedMemberSchema, { maxItems: COLLECTION_COPY_LIMIT }),
      readings: t.Array(
        t.Object(
          {
            position: t.Integer({ minimum: 1, maximum: COLLECTION_COPY_LIMIT }),
            current: t.Union([occurrenceSchemas().sharedMemberSchema, t.Null()]),
            personalNote: nullableString,
            inPlan: t.Boolean(),
            noteChanged: t.Boolean(),
            destinationChanged: t.Boolean(),
          },
          closed,
        ),
        { minItems: 1, maxItems: COLLECTION_COPY_LIMIT },
      ),
    },
    closed,
  );
}

function collectionDetailSchema() {
  return memoizedValue(collectionDetailSchema, () =>
    t.Union([
      favoritesSchema(),
      embedded(collectionSchema(), {
        ...curatorFields,
        introduction: t.Optional(collectionIntroductionSchemas().detail),
        readNext: t.Optional(t.Literal(true)),
        reading: t.Optional(readingSchema),
        copiedFrom: t.Optional(
          t.Object(
            {
              id,
              title: t.String(),
              canReview: t.Optional(t.Boolean()),
              review: t.Optional(copyReviewSchema()),
            },
            closed,
          ),
        ),
      }),
      embedded(savedDynamicCollectionSchema(), curatorFields),
      embedded(dynamicCollectionSchema(), curatorFields),
    ]),
  );
}
function previewCollectionSchema() {
  return memoizedValue(previewCollectionSchema, () =>
    t.Union([
      embedded(collectionSchema(), { ...curatorFields, ...previewFields() }),
      embedded(savedDynamicCollectionSchema(), {
        ...curatorFields,
        ...previewFields(),
      }),
      embedded(dynamicCollectionSchema(), { ...curatorFields, ...previewFields() }),
    ]),
  );
}
function collectionResponse() {
  return memoizedValue(collectionResponse, () => t.Object({ collection: collectionResourceSchema() }, closed));
}
const metadataHistoryField = t.Union([
  t.Literal('title'),
  t.Literal('description'),
  t.Literal('introduction'),
  t.Literal('visibility'),
  t.Literal('presentationKind'),
  t.Literal('capabilities'),
  t.Literal('coverMediaId'),
]);
const metadataHistoryBasis = t.Object(
  {
    collectionRevision: revision,
    curatorAccountId: id,
    viewerAccountId: id,
    authnEpoch: t.Integer({ minimum: 1 }),
    minimumAuthnEpoch: t.String(),
  },
  closed,
);
const metadataHistoryCoverage = t.Object(
  {
    coverage: t.Union([t.Literal('complete'), t.Literal('partial'), t.Literal('unknown')]),
    knownFromRevision: t.Union([revision, t.Null()]),
    prunedBeforeRevision: t.Union([revision, t.Null()]),
  },
  closed,
);
const metadataHistoryActions = t.Object({ review: t.Literal(true), reapply: t.Literal(false) }, closed);
const metadataHistoryPageResponse = t.Object(
  {
    collectionId: id,
    basis: metadataHistoryBasis,
    coverage: metadataHistoryCoverage,
    items: t.Array(
      t.Object(
        {
          revision,
          recordedAt: t.String(),
          changedFields: t.Array(metadataHistoryField, { minItems: 1, maxItems: 7 }),
        },
        closed,
      ),
      { maxItems: 50 },
    ),
    next: nullableString,
    actions: metadataHistoryActions,
  },
  closed,
);
function historicalCover() {
  return memoizedValue(historicalCover, () =>
    t.Union([
      t.Object({ state: t.Literal('none') }, closed),
      t.Object({ state: t.Literal('unavailable') }, closed),
      t.Object({ state: t.Literal('available'), mediaId: id, summary: CoverSummarySchema }, closed),
    ]),
  );
}
function historicalSnapshot() {
  return memoizedValue(historicalSnapshot, () =>
    t.Object(
      {
        title: t.String(),
        description: nullableString,
        visibility,
        presentationKind: nullableString,
        capabilities: capabilitySchema(),
        cover: historicalCover(),
      },
      closed,
    ),
  );
}
function metadataHistoryChangeResponse() {
  return memoizedValue(metadataHistoryChangeResponse, () =>
    t.Object(
      {
        collectionId: id,
        revision,
        recordedAt: t.String(),
        changedFields: t.Array(metadataHistoryField, { minItems: 1, maxItems: 7 }),
        before: historicalSnapshot(),
        after: historicalSnapshot(),
        basis: metadataHistoryBasis,
        actions: metadataHistoryActions,
      },
      closed,
    ),
  );
}
const createMetadata = {
  title: t.String(),
  description: t.Optional(nullableString),
  visibility,
  presentationKind: t.Optional(nullableString),
  coverMediaId: t.Optional(t.Union([t.String({ format: 'uuid' }), t.Null()])),
};
const ruleSource = t.Union([
  t.Object({ kind: t.Literal('owner') }, closed),
  t.Object({ kind: t.Literal('catalogue') }, closed),
]);
const ruleBody = {
  filter: t.Optional(t.Unknown()),
  geo: t.Optional(t.Unknown()),
  sort: t.Optional(t.String()),
  source: t.Optional(ruleSource),
};
const structurePlacementSchema = t.Union([
  t.Object(
    {
      state: t.Literal('known'),
      beforeMemberId: nullableString,
      afterMemberId: nullableString,
    },
    closed,
  ),
  t.Object({ state: t.Literal('unavailable') }, closed),
]);
const structureStateSchema = t.Object(
  {
    presence: t.Union([t.Literal('live'), t.Literal('deleted'), t.Literal('not_in_collection')]),
    memberRevision: t.String(),
    note: nullableString,
    addedAt: nullableString,
    deletedAt: nullableString,
    placement: structurePlacementSchema,
  },
  closed,
);
const changeNumber = t.String({ pattern: '^[1-9][0-9]{0,18}$' });
const structureChangeSchema = t.Object(
  {
    address: t.String({ maxLength: 4096 }),
    changeNo: changeNumber,
    operation: t.Union([
      t.Literal('added'),
      t.Literal('note_changed'),
      t.Literal('moved'),
      t.Literal('deleted'),
      t.Literal('restored'),
      t.Literal('transferred_in'),
      t.Literal('transferred_out'),
    ]),
    recordedAt: t.String(),
    occurrenceId: id,
    memberRevision: t.String(),
    before: t.Union([structureStateSchema, t.Null()]),
    after: t.Union([structureStateSchema, t.Null()]),
    subjectContext: t.Object({ state: t.Literal('withheld') }, closed),
  },
  closed,
);
const structureCoverageSchema = t.Object(
  {
    retainedChanges: t.Integer({ minimum: 0, maximum: 1000 }),
    firstRetainedChangeNo: nullableString,
    latestRecordedChangeNo: nullableString,
    hasPrunedGaps: t.Boolean(),
    historyBeforeTracking: t.Union([
      t.Literal('unknown_before_installation'),
      t.Literal('collection_created_after_installation'),
    ]),
  },
  closed,
);
const structureBasisSchema = t.Object(
  {
    throughChangeNo: t.String(),
    hadUnknownPrehistory: t.Boolean(),
    hadPrunedGaps: t.Boolean(),
  },
  closed,
);
const structureHistoryPageSchema = t.Object(
  {
    collectionId: id,
    changes: t.Array(structureChangeSchema, { maxItems: 50 }),
    next: nullableString,
    coverage: structureCoverageSchema,
    basis: structureBasisSchema,
  },
  closed,
);
const structureHistoryComparisonSchema = t.Object(
  {
    status: t.Union([t.Literal('ready'), t.Literal('retired')]),
    changes: t.Array(structureChangeSchema, { maxItems: 2 }),
    coverage: structureCoverageSchema,
    basis: t.Union([structureBasisSchema, t.Null()]),
  },
  closed,
);
const subjectPage = t.Object(
  {
    collections: t.Array(
      t.Object(
        {
          id,
          curatorAccountId: t.Union([id, t.Null()]),
          title: t.String(),
          multiplicity: t.Integer({ minimum: 1 }),
        },
        closed,
      ),
    ),
    count: t.Object({ value: t.Integer({ minimum: 0 }), exact: t.Literal(true) }, closed),
    next: nullableString,
  },
  closed,
);
function fullSubjectPage() {
  return memoizedValue(fullSubjectPage, () =>
    t.Object(
      {
        ...subjectPage.properties,
        collections: t.Array(embedded(subjectPage.properties.collections.items, curatorFields)),
      },
      closed,
    ),
  );
}
const collectionParams = t.Object({ collectionId: id }, closed);
const collectionPublicationParams = t.Object({ id: t.String({ format: 'uuid' }) }, closed);
const memberParams = t.Object({ collectionId: id, memberId: id }, closed);
const applicationParams = t.Object({ collectionId: id, memberId: id, appliedSubjectId: id }, closed);
const applicationResponse = t.Object({ appliedSubjectId: id, present: t.Boolean() }, closed);
const collectionRevisionTag = /^"([1-9][0-9]{0,9})"$/;
// Keep each closed branch exclusive in Eden as well as in the JSON validator.
function strictMemberUpdate<S extends TSchema>(schema: S) {
  type Keys<T> = T extends unknown ? keyof T : never;
  type Fields = Keys<Static<S>>;
  type Exclusive<T> = T extends unknown ? T & { [K in Exclude<Fields, keyof T>]?: never } : never;
  return strict(t.Unsafe<Exclusive<Static<S>>>(schema));
}
/** Member commands can bind the parent Collection reviewed by the caller. */
function collectionMatch(request: Request) {
  const match = request.headers.get('if-match');
  if (match === null) return undefined;
  const revision = collectionRevisionTag.exec(match)?.[1];
  if (!revision || Number(revision) > 2_147_483_647) throw new ProblemError('invalid_request');
  return Number(revision);
}

function headers() {
  return memoizedValue(headers, () =>
    t.Object({
      [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }),
    }),
  );
}
function pageQuery() {
  return memoizedValue(pageQuery, () => ({
    ...viewQuery,
    cursor: t.Optional(t.String({ maxLength: 4096 })),
    limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1, default: 20 })),
  }));
}
function failures() {
  return memoizedValue(failures, () => ({
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden'),
    404: problemSchema('not_found'),
    409: problemSchema(
      'conflict',
      'collection_full',
      'stale_cursor',
      'dynamic_membership_immutable',
      'collection_move_unsupported',
    ),
    422: problemSchema('idempotency_conflict', 'unsupported_query'),
    503: problemSchema(
      'semantic_not_ready',
      'dependency_unavailable',
      'overloaded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'deadline_exceeded',
    ),
  }));
}
function batchFailures() {
  return memoizedValue(batchFailures, () => ({
    ...failures(),
    409: problemSchema(
      'conflict',
      'collection_full',
      'stale_cursor',
      'dynamic_membership_immutable',
      'collection_move_unsupported',
    ),
  }));
}
function memberRestoreFailures() {
  return memoizedValue(memberRestoreFailures, () => ({
    ...failures(),
    409: problemSchema(
      'conflict',
      'collection_full',
      'member_restore_stale',
      'member_restore_occupied',
      'member_restore_expired',
    ),
  }));
}
function writeRate() {
  return memoizedValue(writeRate, () => defineRateLimit({ family: 'write', units: 1 }));
}
function detail(operationId: string, action: string, anonymous = false) {
  return {
    operationId,
    'x-exposure': 'gate:collections',
    'x-action': action,
    ...(operationId.startsWith('collection_member.') || operationId === 'collection_publication.get'
      ? { 'x-authority-resource-types': ['library.collection'] }
      : { 'x-resource-types': ['library.collection'] }),
    security: anonymous ? [{ bearerAuth: [] }, {}] : [{ bearerAuth: [] }],
  };
}
function writeDetail(operationId: string, action: string) {
  return {
    ...detail(operationId, action),
    'x-rate-limit': writeRate(),
  };
}

/** Validate original JSON without Elysia's removal of undeclared body properties. */

function requireAccount(actor: Actor) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
}
async function mapped<T>(run: () => Promise<T>, denied: 'forbidden' | 'not_found' = 'not_found'): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof GrantDeniedError) throw new ProblemError(denied);
    throw error;
  }
}
function collectionView(value: Collection, actor: Actor) {
  const {
    id,
    curatorAccountId,
    title,
    description,
    visibility,
    revision,
    memberCount,
    orderEpoch,
    createdAt,
    updatedAt,
  } = value;
  if (value.membershipKind === 'dynamic')
    return {
      id,
      curatorAccountId,
      title,
      description,
      visibility,
      revision,
      membershipKind: 'dynamic' as const,
      ...(value.builtinKind === 'everything' || value.builtinKind === 'state' || value.builtinKind === 'liked'
        ? { builtinKind: value.builtinKind }
        : {}),
      ...collectionPresentation(value),
    };
  return {
    id,
    curatorAccountId,
    title,
    description,
    visibility,
    type: COLLECTION_TYPE as typeof COLLECTION_TYPE,
    subjectOwner: 'library' as const,
    capabilities: [...(value.capabilities ?? [])],
    membershipKind: 'curated' as const,
    revision,
    memberCount: canManageUnavailable(actor, curatorAccountId) ? memberCount : null,
    orderEpoch,
    createdAt,
    updatedAt,
    ...collectionPresentation(value),
  };
}
function memberView(value: CollectionMember) {
  const { id, target, subjectId, note, addedAt } = value;
  return { id, target, subjectId, note, addedAt };
}

type MembersHttpSubject = Static<typeof SubjectSummarySchema> | { id: string; type: string; label: string } | null;
type MembersHttpFacts = Static<ReturnType<typeof listFactsSchema>>;
type MembersHttpMember =
  | Readonly<{
      kind: 'dynamic';
      subjectId: string;
      subject?: MembersHttpSubject;
      facts?: MembersHttpFacts;
    }>
  | Readonly<
      CollectionMembership & {
        subject?: MembersHttpSubject;
        facts?: MembersHttpFacts;
      }
    >;

/** Copy Search/Library member pages into the mutable members HTTP body. Readonly saved-catalogue rows stay internal. */
function membersHttpResponse(
  result:
    | { preparing: true }
    | Readonly<{
        members: readonly MembersHttpMember[];
        next: string | null;
        viewerFacts?: ViewerPersonalActionsPage;
      }>,
) {
  if ('preparing' in result) return { preparing: true as const };
  return {
    members: result.members.map((member) => {
      const extras = {
        ...('subject' in member && member.subject !== undefined ? { subject: member.subject } : {}),
        ...('facts' in member && member.facts !== undefined ? { facts: member.facts } : {}),
      };
      if ('kind' in member) return { kind: 'dynamic' as const, subjectId: member.subjectId, ...extras };
      return {
        id: member.id,
        target: member.target,
        subjectId: member.subjectId,
        ...(member.resource === undefined ? {} : { resource: member.resource }),
        ...(member.destination ? { destination: member.destination } : {}),
        ...(member.readingChoice ? { readingChoice: member.readingChoice } : {}),
        note: member.note,
        addedAt: member.addedAt,
        ...extras,
      };
    }),
    next: result.next ?? null,
    ...('viewerFacts' in result && result.viewerFacts !== undefined ? { viewerFacts: result.viewerFacts } : {}),
  };
}

/** Transport only: the merged commands and reads own authorization, privacy and ordering. */
export function collectionRoutes(app: ReturnType<typeof createApp>, dependencies: Dependencies) {
  const { target, resource } = memberTargetSchemas();
  const { memberSchema, sharedMemberSchema } = occurrenceSchemas();
  const memberResponse = t.Object({ member: memberSchema }, closed);
  const copySelectionBody = {
    sourceRevision: t.Integer({ minimum: 1, maximum: 2_147_483_647 }),
    memberIds: t.Array(t.String({ format: 'uuid' }), {
      minItems: 1,
      maxItems: COLLECTION_COPY_LIMIT,
      uniqueItems: true,
    }),
  };
  const copyProof = t.String({ pattern: '^[0-9a-f]{64}$' });
  const copyPreviewSchema = t.Object(
    {
      source: t.Object({ id, revision, title: t.String() }, closed),
      members: t.Array(
        t.Object(
          {
            id,
            target,
            subjectId: t.Union([id, t.Null()]),
            resource,
            destination: t.Optional(presentedDestinationSchema),
          },
          closed,
        ),
        {
          minItems: 1,
          maxItems: COLLECTION_COPY_LIMIT,
        },
      ),
      previewSha256: copyProof,
    },
    closed,
  );

  const { pool, tokens, clock } = dependencies;
  let commands: ReturnType<typeof createCollectionCommands> | undefined;
  let reads: ReturnType<typeof createCollectionReads> | undefined;
  let structureHistory: ReturnType<typeof createCollectionStructureHistory> | undefined;
  let publications: ReturnType<typeof createCollectionPublications> | undefined;
  let wholeQueryPublications: ReturnType<typeof createCollectionPublicationService> | undefined;
  const wholeQuery = () =>
    (wholeQueryPublications ??= createCollectionPublicationService({
      pool,
      access: dependencies.access(),
      clock,
    }));
  const publish = () =>
    (publications ??= createCollectionPublications({
      pool,
      access: dependencies.access(),
      tokens,
      clock,
    }));
  const viewDependencies = () => ({
    ...dependencies,
    access: dependencies.access(),
  });
  // The command receipt can predate a withdrawal. Reauthorize the exact target before serializing it.
  async function writtenMembers(actor: Actor, members: readonly CollectionMember[], deadline: number) {
    const visible = await readableMemberTargets(
      viewDependencies(),
      actor,
      members.map((member) => member.target),
      deadline,
    );
    if (visible.some((value) => !value)) throw new ProblemError('not_found');
    return members.map(memberView);
  }
  const write = () =>
    (commands ??= createCollectionCommands({
      ...(dependencies.checkCollectionPost && { checkCollectionPost: dependencies.checkCollectionPost }),
      ...(dependencies.readResources ? { readResources: dependencies.readResources } : {}),
      pool,
      access: dependencies.access(),
      clock,
      routeKey: dependencies.routeKey,
      publication: createCollectionPublicationEpisodes({ pool, access: dependencies.access(), clock }),
      readPrivateCopySelection: (actor, sourceId, input, deadline) =>
        read().readPrivateCopySelection(actor, sourceId, input, deadline),
    }));
  const read = () =>
    (reads ??= createCollectionReads({
      ...(dependencies.checkCollectionPost && { checkCollectionPost: dependencies.checkCollectionPost }),
      ...(dependencies.readResources ? { readResources: dependencies.readResources } : {}),
      pool,
      access: dependencies.access(),
      tokens,
      clock,
      ...(dependencies.viewerPersonalActions ? { viewerPersonalActions: dependencies.viewerPersonalActions } : {}),
      routeKey: dependencies.routeKey,
      ...(dependencies.workClient ? { workClient: dependencies.workClient } : {}),
      ...(dependencies.search ? { search: dependencies.search } : {}),
    }));
  dependencies.exposeSubjects?.(read);
  const history = () =>
    (structureHistory ??= createCollectionStructureHistory({
      pool,
      tokens,
      requireAuthority: (actor, collectionId, deadline) =>
        read().requireCollectionStructureHistoryAuthority(actor, collectionId, deadline),
    }));
  async function written(value: Collection, actor: Actor, deadline: number, includeOwnerManagement = false) {
    // Receipt values retain their native revision. Only the current viewer's readable descriptor is added.
    const hasCover = value.coverMediaId != null;
    const ownerManagement =
      includeOwnerManagement &&
      actor.kind === 'account' &&
      actor.accountId === value.curatorAccountId &&
      actor.scopes.includes('collection:read');
    if (!hasCover && !ownerManagement) return collectionView(value, actor);
    // Native writes do not require collection:read. Preserve their receipt metadata;
    // descriptor enrichment requires the viewer's independent current read authority.
    if (includeOwnerManagement && !ownerManagement) throw new ProblemError('not_found');
    if (actor.kind !== 'account' || !actor.scopes.includes('collection:read'))
      return { ...collectionView(value, actor), coverMediaId: value.coverMediaId };
    const current = await read().readCollection(actor, value.id, deadline, undefined, ownerManagement);
    if (ownerManagement && (current.revision !== value.revision || current.visibility !== value.visibility))
      throw new ProblemError('dependency_unavailable');
    const cover =
      hasCover &&
      'coverMediaId' in current &&
      current.revision === value.revision &&
      current.coverMediaId === value.coverMediaId
        ? current.cover
        : null;
    return {
      ...collectionView(value, actor),
      ...(ownerManagement && 'allowedVisibilityActions' in current
        ? { allowedVisibilityActions: current.allowedVisibilityActions }
        : {}),
      ...(hasCover ? { ...collectionPresentation(value, cover), coverMediaId: value.coverMediaId } : {}),
    };
  }
  async function writtenCurated(value: Collection, actor: Actor, deadline: number) {
    const view = await written(value, actor, deadline);
    if (!('memberCount' in view)) throw new ProblemError('dynamic_membership_immutable');
    return view;
  }
  const sitemapQuery = strict(SitemapQuerySchema);
  return collectionBulkRoutes(app, {
    ...dependencies,
    reads: {
      readCollection: (actor, id, deadline) => read().readCollection(actor, id, deadline),
      readMembers: (actor, id, options, deadline) => read().readMembers(actor, id, options, deadline),
    },
  })
    .post(
      customMethod('/v1/collections/:collectionId', 'publish'),
      {
        params: collectionParams,
        headers: t.Object({
          [IDEMPOTENCY_HEADER]: t.String({
            minLength: 3,
            maxLength: 1024,
            description: 'The decoded key cannot contain spaces.',
          }),
        }),
        body: strict(collectionPublishQueryRequestSchema),
        response: {
          200: strict(collectionPublicationStatusSchema),
          202: strict(collectionPublicationStatusSchema),
          ...failures(),
        },
        detail: {
          ...writeDetail('collection.publish_query', 'collection:update'),
          'x-required-actions': ['collection:update', 'collection:read'],
        },
      },
      async ({ params, body, headers, actor, admission, job, session, set }) => {
        requireAccount(actor);
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          mapped(() =>
            wholeQuery().begin(
              actor,
              {
                collectionId: params.collectionId,
                revision: body.revision,
                visibility: body.visibility,
              },
              key,
            ),
          ),
        );
        session.record({ partition: result.partition, epoch: result.epoch, position: result.position });
        const status = await wholeQuery().status(actor, result.value.locator.publicationId);
        set.status = status.phase === 'staging' || status.phase === 'awaiting_activation' ? 202 : 200;
        return status;
      },
    )
    .get(
      '/v1/collectionPublications/:id',
      {
        params: collectionPublicationParams,
        response: { 200: strict(collectionPublicationStatusSchema), ...failures() },
        detail: detail('collection_publication.get', 'collection:update'),
      },
      async ({ params, actor, admission, job, set }) => {
        requireAccount(actor);
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => wholeQuery().status(actor, params.id));
      },
    )
    .post(
      customMethod('/v1/collections/:collectionId', 'publishSelected'),
      {
        params: collectionParams,
        headers: headers(),
        body: strict(collectionPublicationRequestSchema),
        response: {
          200: t.Object(
            { collection: savedDynamicCollectionSchema(), publication: collectionPublicationSchema },
            closed,
          ),
          ...failures(),
        },
        detail: writeDetail('collection.publish_selected', 'collection:update'),
      },
      async ({ params, body, headers, actor, admission, job, session, set }) => {
        requireAccount(actor);
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          mapped(() => publish().publishSelected(actor, params.collectionId, body, key)),
        );
        session.record({ partition: result.partition, epoch: result.epoch, position: result.position });
        const collection = await written(result.value.collection, actor, job.deadline);
        if (collection.membershipKind !== 'dynamic') throw new ProblemError('dependency_unavailable');
        return { collection, publication: result.value.publication };
      },
    )
    .get(
      '/v1/sitemap/collections',
      {
        query: SitemapQuerySchema,
        transform: ({ query }) => {
          if ('issues' in sitemapQuery['~standard'].validate(query)) throw new ProblemError('invalid_request');
        },
        response: { 200: strict(SitemapBoardPageSchema), ...failures() },
        detail: {
          operationId: 'sitemap_collections.list',
          description:
            'Anonymous Collection sitemap feed in immutable route/id order. Each page visits at most four partitions and fetches at most 4 × limit candidates. Follow next through short or empty pages until null. lastModified is the stored Collection updated_at; external subject rendering changes do not advance it.',
          'x-exposure': 'public',
          'x-action': 'collection:read',
          'x-resource-types': ['library.collection'],
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ query, admission, job }) =>
        admission.run('normal', job, () =>
          listSitemapCollections({ pool, tokens, clock, access: dependencies.access() }, job.deadline, query),
        ),
    )
    .post(
      '/v1/collections/plan-preview',
      {
        body: strict(
          t.Object(
            {
              plan: t.Array(
                t.Object({ subjectId: t.String({ format: 'uuid' }), destination: destinationSchema }, closed),
                { minItems: 1, maxItems: COLLECTION_PLAN_LIMIT },
              ),
            },
            closed,
          ),
        ),
        response: {
          200: t.Object(
            {
              members: t.Array(t.Object({ subjectId: id, destination: presentedDestinationSchema }, closed), {
                minItems: 1,
                maxItems: COLLECTION_PLAN_LIMIT,
              }),
            },
            closed,
          ),
          ...failures(),
        },
        detail: {
          ...detail('collection.plan_preview', 'collection:create'),
          'x-read-only': true,
          'x-private-response': true,
        },
      },
      async ({ actor, body, admission, job, request, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        if (!actor.scopes.includes('collection:create')) throw new ProblemError('forbidden');
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          previewPlan(
            viewDependencies(),
            actor,
            body.plan,
            job.deadline,
            languageRanges(request.headers.get('accept-language')),
          ),
        );
      },
    )
    .post(
      '/v1/collections/:collectionId/copy-preview',
      {
        params: collectionParams,
        body: strict(t.Object(copySelectionBody, closed)),
        response: { 200: copyPreviewSchema, ...failures() },
        detail: { ...detail('collection.copy_preview', 'collection:create'), ...previewRead() },
      },
      async ({ params, body, actor, admission, job, set, request }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        if (!actor.scopes.includes('collection:create')) throw new ProblemError('forbidden');
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          mapped(async () => {
            const { source, members, previewSha256 } = await read().readPrivateCopySelection(
              actor,
              params.collectionId,
              body,
              job.deadline,
              languageRanges(request.headers.get('accept-language')),
            );
            return { source, members, previewSha256 };
          }),
        );
      },
    )
    .post(
      '/v1/collections',
      {
        headers: headers(),
        body: strict(
          t.Union([
            t.Object({ ...createMetadata, capabilities: t.Optional(capabilitySchema()) }, closed),
            t.Object(
              {
                title: createMetadata.title,
                visibility: t.Literal('private'),
                readNextFor: t.String({ format: 'uuid' }),
              },
              closed,
            ),
            t.Object(
              {
                title: createMetadata.title,
                description: createMetadata.description,
                visibility: t.Literal('private'),
                capabilities: t.Optional(capabilitySchema()),
                plan: planSchema(),
              },
              closed,
            ),
            t.Object(
              {
                title: createMetadata.title,
                description: createMetadata.description,
                visibility: t.Literal('private'),
                capabilities: t.Optional(capabilitySchema()),
                copy: t.Object(
                  {
                    ...copySelectionBody,
                    sourceCollectionId: t.String({ format: 'uuid' }),
                    previewSha256: copyProof,
                    notes: t.Optional(
                      t.Array(t.Object({ memberId: t.String({ format: 'uuid' }), note: t.String() }, closed), {
                        minItems: 1,
                        maxItems: COLLECTION_COPY_LIMIT,
                      }),
                    ),
                  },
                  closed,
                ),
              },
              closed,
            ),
            t.Object(
              {
                ...createMetadata,
                membershipKind: t.Literal('dynamic'),
                rule: t.Object(ruleBody, closed),
              },
              closed,
            ),
          ]),
        ),
        response: { 201: collectionResponse(), ...failures() },
        detail: {
          ...writeDetail('collection.create', 'collection:create'),
          'x-resource-types': ['library.collection'],
        },
      },
      async ({ body, headers, actor, admission, job, session, set }) => {
        requireAccount(actor);
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          mapped(
            () =>
              write().createCollection(
                actor,
                'membershipKind' in body ? body : { ...body, membershipKind: 'curated' },
                key,
                undefined,
                job.deadline,
              ),
            'forbidden',
          ),
        );
        session.record({
          partition: result.partition,
          epoch: result.epoch,
          position: result.position,
        });
        set.status = 201;
        return { collection: await written(result.value, actor, job.deadline) };
      },
    )
    .get(
      '/v1/collections',
      {
        query: t.Object(
          {
            curatorAccountId: t.Union([id, t.Null()]),
            ...pageQuery(),
            ownerManagement: t.Optional(t.Boolean()),
            readNext: t.Optional(t.Boolean()),
            readNextSubjectId: t.Optional(
              t.String({
                format: 'uuid',
                description: 'With readNext only. Check this exact Subject for a live placement at the returned revision.',
              }),
            ),
            title: t.Optional(t.String({ minLength: 1, maxLength: 200 })),
            destinationType: t.Optional(t.String({ minLength: 1, maxLength: 128 })),
            preview: t.Optional(t.Numeric({ minimum: 3, maximum: 3, multipleOf: 1 })),
          },
          closed,
        ),
        response: {
          200: t.Object(
            {
              collections: t.Array(previewCollectionSchema()),
              next: nullableString,
              ownerManagement: t.Optional(t.Literal('owner')),
              ownerAccountId: t.Optional(id),
              readNext: t.Optional(t.Literal(true)),
              readNextMembership: t.Optional(t.Object({ subjectId: id, present: t.Boolean() }, closed)),
            },
            closed,
          ),
          ...failures(),
        },
        detail: detail('collection.list', 'collection:read', true),
        transform: ({ set }) => {
          set.headers['cache-control'] = 'private, no-store';
        },
      },
      async ({ query, actor, admission, job }) =>
        admission.run('normal', job, async () => {
          const { preview, ...options } = query;
          if (preview !== undefined && (query.view !== 'FULL' || (query.limit ?? 20) > 20))
            throw new ProblemError('invalid_request');
          return read().listCollections(
            actor,
            {
              ...basicQuery(options),
              ...(query.title === undefined ? {} : { title: query.title }),
              ...(query.destinationType === undefined ? {} : { destinationType: query.destinationType }),
              ...(query.ownerManagement === undefined ? {} : { ownerManagement: query.ownerManagement }),
            },
            preview === undefined ? undefined : { deadline: job.deadline },
            {
              deadline: job.deadline,
              present: (page) =>
                fullView(
                  viewDependencies(),
                  actor,
                  query.view,
                  {
                    ...page,
                    collections: page.collections.map(collectionReadView),
                  },
                  { deadline: job.deadline },
                ),
            },
          );
        }),
    )
    .get(
      '/v1/accounts/:accountId/collections',
      {
        params: t.Object({ accountId: id }, closed),
        query: t.Object(pageQuery(), closed),
        response: {
          200: t.Object(
            {
              collections: t.Array(embeddedCollectionSchema()),
              next: nullableString,
            },
            closed,
          ),
          ...failures(),
        },
        detail: detail('account.collections', 'collection:read', true),
      },
      async ({ params, query, actor, admission, job }) =>
        admission.run('normal', job, async () => {
          return read().listAccountCollections(
            actor,
            {
              curatorAccountId: params.accountId,
              ...basicQuery(query),
            },
            {
              deadline: job.deadline,
              present: (page) =>
                fullView(
                  viewDependencies(),
                  actor,
                  query.view,
                  {
                    ...page,
                    collections: page.collections.map(collectionReadView),
                  },
                  { deadline: job.deadline },
                ),
            },
          );
        }),
    )
    .get(
      '/v1/collections/:collectionId',
      {
        query: t.Object(
          {
            ...viewQuery,
            ownerManagement: t.Optional(t.Boolean()),
            reviewCopy: t.Optional(t.Boolean()),
            reviewCursor: t.Optional(t.String()),
          },
          closed,
        ),
        params: collectionParams,
        response: {
          200: t.Object({ collection: collectionDetailSchema() }, closed),
          ...failures(),
        },
        detail: detail('collection.get', 'collection:read', true),
        transform: ({ set }) => {
          set.headers['cache-control'] = 'private, no-store';
        },
      },
      async ({ params, query, actor, admission, job, request }) =>
        admission.run('normal', job, async () => {
          if (isFavoriteCollection(actor, params.collectionId)) {
            const { collection } = await readFavoriteCollection(
              dependencies.readFavorites,
              actor,
              params.collectionId,
              { limit: 1 },
              job.deadline,
            );
            return { collection };
          }
          return fullView(
            viewDependencies(),
            actor,
            query.view,
            {
              collection: collectionReadView(
                await read().readCollection(
                  actor,
                  params.collectionId,
                  job.deadline,
                  undefined,
                  query.ownerManagement === true,
                  true,
                  query.reviewCopy === true
                    ? { languages: languageRanges(request.headers.get('accept-language')), cursor: query.reviewCursor }
                    : undefined,
                ),
              ),
            },
            { deadline: job.deadline },
          );
        }),
    )
    .get(
      '/v1/collections/:collectionId/metadata-history',
      {
        params: collectionParams,
        query: t.Object(
          {
            cursor: t.Optional(t.String({ maxLength: 4096 })),
            limit: t.Optional(t.Numeric({ minimum: 1, maximum: 50, multipleOf: 1 })),
          },
          closed,
        ),
        response: { 200: metadataHistoryPageResponse, ...failures() },
        detail: detail('collection.metadata_history_list', 'collection:update'),
        transform: ({ set }) => {
          set.headers['cache-control'] = 'private, no-store';
        },
      },
      async ({ params, query, actor, admission, job }) => {
        requireAccount(actor);
        return admission.run('normal', job, () =>
          mapped(() => read().readCollectionMetadataHistory(actor, params.collectionId, query, job.deadline)),
        );
      },
    )
    .get(
      '/v1/collections/:collectionId/metadata-history/:revision',
      {
        params: t.Object(
          { collectionId: id, revision: t.Numeric({ minimum: 2, maximum: Number.MAX_SAFE_INTEGER, multipleOf: 1 }) },
          closed,
        ),
        response: { 200: metadataHistoryChangeResponse(), ...failures() },
        detail: detail('collection.metadata_history_change', 'collection:update'),
        transform: ({ set }) => {
          set.headers['cache-control'] = 'private, no-store';
        },
      },
      async ({ params, actor, admission, job }) => {
        requireAccount(actor);
        return admission.run('normal', job, () =>
          mapped(() =>
            read().readCollectionMetadataHistoryChange(actor, params.collectionId, params.revision, job.deadline),
          ),
        );
      },
    )
    .get(
      '/v1/collections/:collectionId/structure-history',
      {
        params: collectionParams,
        query: t.Object(
          {
            throughChangeNo: t.Optional(changeNumber),
            beforeChangeNo: t.Optional(changeNumber),
            limit: t.Optional(t.Numeric({ minimum: 1, maximum: 50, multipleOf: 1 })),
            cursor: t.Optional(t.String({ maxLength: 4096 })),
          },
          closed,
        ),
        response: { 200: strict(structureHistoryPageSchema), ...failures() },
        detail: detail('collection.structure_history_list', 'collection:update'),
        transform: ({ set }) => {
          set.headers['cache-control'] = 'private, no-store';
        },
      },
      async ({ params, query, actor, admission, job }) => {
        requireAccount(actor);
        return admission.run('normal', job, () => history().page(actor, params.collectionId, query, job.deadline));
      },
    )
    .get(
      '/v1/collections/:collectionId/structure-history/compare',
      {
        params: collectionParams,
        query: t.Object(
          { addresses: t.Array(t.String({ maxLength: 4096 }), { minItems: 1, maxItems: 2, uniqueItems: true }) },
          closed,
        ),
        response: { 200: strict(structureHistoryComparisonSchema), ...failures() },
        detail: detail('collection.structure_history_compare', 'collection:update'),
        transform: ({ set }) => {
          set.headers['cache-control'] = 'private, no-store';
        },
      },
      async ({ params, query, actor, admission, job }) => {
        requireAccount(actor);
        return admission.run('normal', job, () =>
          history().compare(actor, params.collectionId, query.addresses, job.deadline),
        );
      },
    )
    .get(
      '/v1/collections/:collectionId/rule',
      {
        params: collectionParams,
        response: {
          200: t.Object(
            {
              rule: t.Object(
                {
                  filter: t.Optional(t.Unknown()),
                  geo: t.Optional(t.Unknown()),
                  sort: t.Union([t.Literal('id'), t.Literal('distance')]),
                  source: ruleSource,
                  releaseDigest: t.String(),
                  revision: t.Integer({ minimum: 0 }),
                  collectionRevision: revision,
                  sourceGeneration: t.String(),
                },
                closed,
              ),
            },
            closed,
          ),
          ...failures(),
        },
        detail: { ...detail('collection_rule.get', 'collection:update'), 'x-private-response': true },
        transform: ({ set }) => {
          set.headers['cache-control'] = 'private, no-store';
        },
      },
      async ({ params, actor, admission, job }) => {
        requireAccount(actor);
        return admission.run('normal', job, async () => ({
          rule: await mapped(() => read().readRule(actor, params.collectionId, job.deadline)),
        }));
      },
    )
    .put(
      '/v1/collections/:collectionId/rule',
      {
        params: collectionParams,
        headers: headers(),
        body: strict(
          t.Object(
            {
              revision: t.Integer({
                minimum: 0,
                maximum: Number.MAX_SAFE_INTEGER,
              }),
              ...ruleBody,
            },
            closed,
          ),
        ),
        response: { 200: collectionResponse(), ...batchFailures() },
        detail: writeDetail('collection_rule.update', 'collection:update'),
      },
      async ({ params, body, headers, actor, admission, job, session, set }) => {
        requireAccount(actor);
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          mapped(() => write().updateCollectionRule(actor, params.collectionId, body, key)),
        );
        session.record({
          partition: result.partition,
          epoch: result.epoch,
          position: result.position,
        });
        return { collection: await written(result.value, actor, job.deadline) };
      },
    )
    .patch(
      '/v1/collections/:collectionId',
      {
        params: collectionParams,
        headers: headers(),
        body: strict(
          t.Object(
            {
              revision: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
              title: t.Optional(t.String()),
              description: t.Optional(nullableString),
              introduction: t.Optional(collectionIntroductionSchemas().patch),
              visibility: t.Optional(visibility),
              capabilities: t.Optional(capabilitySchema()),
              presentationKind: t.Optional(nullableString),
              coverMediaId: t.Optional(t.Union([t.String({ format: 'uuid' }), t.Null()])),
            },
            closed,
          ),
        ),
        query: t.Object({ ownerManagement: t.Optional(t.Boolean()) }, closed),
        response: { 200: collectionResponse(), ...failures() },
        detail: writeDetail('collection.update', 'collection:update'),
      },
      async ({ params, body, query, headers, actor, admission, job, session, set }) => {
        requireAccount(actor);
        if (query.ownerManagement === true) set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          mapped(() => write().updateCollection(actor, params.collectionId, body, key)),
        );
        session.record({
          partition: result.partition,
          epoch: result.epoch,
          position: result.position,
        });
        return { collection: await written(result.value, actor, job.deadline, query.ownerManagement === true) };
      },
    )
    .delete(
      '/v1/collections/:collectionId',
      {
        params: collectionParams,
        headers: headers(),
        query: t.Object(
          {
            revision: t.Numeric({
              minimum: 1,
              maximum: Number.MAX_SAFE_INTEGER,
              multipleOf: 1,
            }),
          },
          closed,
        ),
        response: { 204: t.Void(), ...failures() },
        detail: {
          ...writeDetail('collection.delete', 'collection:delete'),
          responses: {
            204: {
              description: 'Collection deleted',
              headers: {
                'Library-Collection-Deletion-Id': {
                  schema: { type: 'string', format: 'uuid' },
                },
                'Library-Collection-Deletion-Revision': {
                  schema: { type: 'string', pattern: '^[1-9][0-9]*$' },
                },
              },
            },
          },
        },
      },
      async ({ params, query, headers, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          mapped(() => write().deleteCollection(actor, params.collectionId, query.revision, key)),
        );
        session.record({
          partition: result.partition,
          epoch: result.epoch,
          position: result.position,
        });
        withCollectionRetentionDeclaration('deleteResponse', () => {
          set.headers['cache-control'] = 'private, no-store';
          set.headers['Library-Collection-Deletion-Id'] = result.value.deletionId;
          set.headers['Library-Collection-Deletion-Revision'] = String(result.value.revision);
          set.status = 204;
        });
      },
    )
    .post(
      customMethod('/v1/collections/:collectionId', 'restore'),
      {
        params: collectionParams,
        headers: headers(),
        body: strict(t.Object({ deletionId: t.String({ format: 'uuid' }), revision }, closed)),
        response: {
          200: collectionResponse(),
          ...failures(),
          409: problemSchema(
            'conflict',
            'collection_restore_occupied',
            'collection_restore_stale',
            'collection_restore_expired',
          ),
        },
        detail: writeDetail('collection.restore', 'collection:update'),
      },
      async ({ params, body, headers, actor, admission, job, session, set }) => {
        requireAccount(actor);
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          mapped(() => write().restoreCollection(actor, params.collectionId, body, key)),
        );
        session.record({
          partition: result.partition,
          epoch: result.epoch,
          position: result.position,
        });
        return withCollectionRetentionDeclaration('restoreResponse', async () => ({
          collection: await written(result.value, actor, job.deadline),
        }));
      },
    )
    .get(
      '/v1/collections/:collectionId/members',
      {
        params: collectionParams,
        query: t.Object(
          {
            ...pageQuery(),
            filter: t.Optional(t.String()),
            sort: t.Optional(t.String()),
            reviewRevision: t.Optional(
              t.Numeric({
                minimum: 1,
                maximum: 2_147_483_647,
                multipleOf: 1,
                description:
                  'Curator review of this saved revision in BASIC pages of 100. Requires reviewUntil. Continue with the same revision, deadline, filter and sort.',
              }),
            ),
            reviewUntil: t.Optional(
              t.Numeric({
                minimum: 1,
                maximum: 8_640_000_000_000_000,
                multipleOf: 1,
                description:
                  'Original review deadline in Unix milliseconds. Requires reviewRevision. Each position expires by this deadline or eight hours after starting, whichever comes first.',
              }),
            ),
            readingFrom: t.Optional(
              t.String({
                minLength: 10,
                maxLength: 10,
                pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$',
                description:
                  'Public curated readings on or after this Gregorian date, ordered by date then placement. Follow next even on an empty page. Excludes filter and sort.',
              }),
            ),
          },
          closed,
        ),
        response: {
          200: strict(
            t.Object(
              {
                members: t.Array(
                  t.Union([
                    embedded(memberSchema, {
                      ...subjectFields(),
                      facts: t.Optional(listFactsSchema()),
                    }),
                    t.Object(
                      {
                        kind: t.Literal('dynamic'),
                        subjectId: id,
                        ...subjectFields(),
                        facts: t.Optional(listFactsSchema()),
                      },
                      closed,
                    ),
                  ]),
                ),
                next: nullableString,
                viewerFacts: t.Optional(viewerPersonalActionsResponseSchema()),
              },
              closed,
            ),
          ),
          ...failures(),
          422: problemSchema('unsupported_query'),
          202: strict(t.Object({ preparing: t.Literal(true) }, closed)),
        },
        detail: { ...detail('collection_member.list', 'collection:read', true), 'x-private-response': true },
      },
      async ({ params, query, actor, admission, job, set, request }) => {
        set.headers['cache-control'] = 'private, no-store';
        const languages = languageRanges(request.headers.get('accept-language'));
        if ((query.reviewRevision === undefined) !== (query.reviewUntil === undefined))
          throw new ProblemError('invalid_request');
        if (
          query.reviewRevision !== undefined &&
          (query.readingFrom !== undefined ||
            query.view !== 'BASIC' ||
            query.limit !== 100 ||
            isFavoriteCollection(actor, params.collectionId))
        )
          throw new ProblemError('unsupported_query');
        if (query.readingFrom !== undefined) {
          if (query.filter !== undefined || query.sort !== undefined) throw new ProblemError('unsupported_query');
          const page = await admission.run('normal', job, () =>
            read().listReadings(
              actor,
              params.collectionId,
              query.readingFrom!,
              {
                ...(query.limit === undefined ? {} : { limit: query.limit }),
                ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
              },
              job.deadline,
              query.view === 'FULL' ? languages : undefined,
              languages,
            ),
          );
          return membersHttpResponse(page);
        }
        const memberQuery = {
          ...(query.reviewRevision !== undefined &&
            query.reviewUntil !== undefined && {
              reviewRevision: query.reviewRevision,
              reviewUntil: query.reviewUntil,
            }),
          ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
          ...(query.limit === undefined ? {} : { limit: query.limit }),
          ...(query.filter === undefined ? {} : { filter: query.filter }),
          ...(query.sort === undefined ? {} : { sort: query.sort }),
          ...(query.view === undefined ? {} : { view: query.view }),
          ...(query.view === 'FULL' ? { languages } : {}),
        };
        if (isFavoriteCollection(actor, params.collectionId)) {
          return admission.run('normal', job, async () => {
            const page = await readFavoriteCollection(
              dependencies.readFavorites,
              actor,
              params.collectionId,
              memberQuery,
              job.deadline,
            );
            return membersHttpResponse(page);
          });
        }
        const listFactsAttached = query.filter === undefined && query.sort === undefined && query.view === 'FULL';
        const sourcePage = () =>
          admission.run('normal', job, () =>
            read().readMembers(
              actor,
              params.collectionId,
              listFactsAttached ? { ...memberQuery, view: 'BASIC' } : memberQuery,
              job.deadline,
            ),
          );
        const fullAccount = query.view === 'FULL' && actor.kind === 'account';
        // The prepared reader compares the exact owner, reader and capture after the overlay.
        // Capture the general reader's original guard before its page if the prepared plan declines.
        const deferSource =
          fullAccount &&
          actor.kind === 'account' &&
          query.filter !== undefined &&
          params.collectionId === builtinCollectionId(actor.accountId, { kind: 'everything' });
        let finalSource: (() => Promise<void>) | undefined;
        const captureSource = async () => {
          finalSource = await read().observeMemberSource(actor, params.collectionId, job.deadline);
        };
        if (fullAccount && !deferSource) await captureSource();
        let ownerOverlay: { ids: string[]; facts?: ViewerPersonalActionsPage } | undefined;
        const readOwnerViewerFacts = async (members: readonly { subjectId: string }[]) => {
          const ids = members.map((member) => member.subjectId);
          const projected = await read().withViewerFacts(actor, { members }, job.deadline);
          ownerOverlay = { ids, ...('viewerFacts' in projected ? { facts: projected.viewerFacts } : {}) };
          return finalSource;
        };
        let result = await admission.run('normal', job, () =>
          query.filter !== undefined || query.sort !== undefined
            ? read().readMembers(
                actor,
                params.collectionId,
                memberQuery,
                job.deadline,
                fullAccount ? readOwnerViewerFacts : undefined,
                deferSource ? captureSource : undefined,
              )
            : query.view === 'FULL'
              ? fullMembers(
                  viewDependencies(),
                  actor,
                  params.collectionId,
                  {
                    ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
                    ...(query.limit === undefined ? {} : { limit: query.limit }),
                    languages,
                  },
                  job.deadline,
                )
              : read().readMembers(
                  actor,
                  params.collectionId,
                  { ...(query.reviewRevision === undefined ? basicQuery(query) : memberQuery), languages },
                  job.deadline,
                ),
        );
        if (ownerOverlay) {
          // The same reader just finalized FULL projection and the entire original Source after the overlay.
          const { ids, facts } = ownerOverlay;
          if (
            !('members' in result) ||
            result.members.length !== ids.length ||
            result.members.some((member, index) => member.subjectId !== ids[index])
          )
            throw new ProblemError('stale_cursor');
          return membersHttpResponse({ ...result, ...(facts === undefined ? {} : { viewerFacts: facts }) });
        }
        if ('members' in result && query.view === 'FULL') {
          const admitted = result;
          result = await read().withViewerFacts(actor, result, job.deadline, async () => {
            await assertMemberPageCurrent(admitted, await sourcePage(), { listFactsAttached });
            await finalSource?.();
          });
        }
        if ('preparing' in result) {
          set.status = 202;
          set.headers['retry-after'] = '1';
          return { preparing: true as const };
        }
        return membersHttpResponse(result);
      },
    )
    .post(
      '/v1/collections/:collectionId/members',
      {
        params: collectionParams,
        headers: headers(),
        body: strict(
          t.Object(
            {
              target,
              expectedVisibility: t.Optional(visibility),
              destination: t.Optional(destinationSchema),
              note: t.Optional(nullableString),
              after: t.Optional(nullableString),
            },
            closed,
          ),
        ),
        response: { 201: memberResponse, ...failures() },
        detail: writeDetail('collection_member.create', 'collection:update'),
      },
      async ({ params, body, headers, request, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const privateCollectionRevision = collectionMatch(request);
        const result = await admission.run('normal', job, () =>
          mapped(() =>
            write().addMember(
              actor,
              params.collectionId,
              privateCollectionRevision === undefined ? body : { ...body, privateCollectionRevision },
              key,
            ),
          ),
        );
        session.record({
          partition: result.partition,
          epoch: result.epoch,
          position: result.position,
        });
        if (result.value.collectionRevision !== undefined)
          set.headers['Library-Collection-Revision'] = String(result.value.collectionRevision);
        set.status = 201;
        return { member: (await writtenMembers(actor, [result.value], job.deadline))[0]! };
      },
    )
    .post(
      customMethod('/v1/collections/:collectionId/members', 'batchRemove'),
      {
        params: collectionParams,
        headers: headers(),
        body: strict(t.Object({ revision, memberIds }, closed)),
        response: {
          200: t.Object(
            {
              collection: collectionSchema(),
              removed: t.Array(t.Object({ memberId: id, deletionId: id, revision }, closed)),
            },
            closed,
          ),
          ...batchFailures(),
        },
        detail: writeDetail('collection_member.batch_remove', 'collection:update'),
      },
      async ({ params, body, headers, actor, admission, job, session }) => {
        requireAccount(actor);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          mapped(() => write().batchRemoveMembers(actor, params.collectionId, body, key)),
        );
        session.record({
          partition: result.partition,
          epoch: result.epoch,
          position: result.position,
        });
        return {
          collection: await writtenCurated(result.value.collection, actor, job.deadline),
          removed: result.value.removed,
        };
      },
    )
    .post(
      customMethod('/v1/collections/:collectionId/members', 'move'),
      {
        params: collectionParams,
        headers: headers(),
        body: strict(
          t.Object(
            {
              revision,
              memberIds,
              destinationCollectionId: id,
              destinationRevision: revision,
              after: nullableString,
            },
            closed,
          ),
        ),
        response: {
          200: t.Object(
            {
              source: collectionSchema(),
              destination: collectionSchema(),
              members: t.Array(memberSchema),
            },
            closed,
          ),
          ...batchFailures(),
        },
        detail: writeDetail('collection_member.transfer', 'collection:update'),
      },
      async ({ params, body, headers, actor, admission, job, session }) => {
        requireAccount(actor);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          mapped(() => write().transferMembers(actor, params.collectionId, body, key)),
        );
        session.record({
          partition: result.partition,
          epoch: result.epoch,
          position: result.position,
        });
        return {
          source: await writtenCurated(result.value.source, actor, job.deadline),
          destination: await writtenCurated(result.value.destination, actor, job.deadline),
          members: await writtenMembers(actor, result.value.members, job.deadline),
        };
      },
    )
    .get(
      '/v1/collections/:collectionId/members/:memberId',
      {
        params: memberParams,
        query: t.Object({ ownerManagement: t.Optional(t.Boolean()) }, closed),
        response: {
          200: t.Object(
            {
              collection: sharedCollectionSchema,
              member: sharedMemberSchema,
              readingWorkId: t.Optional(t.String({ format: 'uuid' })),
            },
            closed,
          ),
          ...failures(),
        },
        detail: { ...detail('collection_member.shared_get', 'collection:read', true), 'x-private-response': true },
      },
      async ({ params, query, actor, admission, job, request, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          read().readSharedMember(
            params.collectionId,
            params.memberId,
            languageRanges(request.headers.get('accept-language')),
            job.deadline,
            query.ownerManagement ? actor : undefined,
          ),
        );
      },
    )
    .get(
      '/v1/collections/:collectionId/members/:memberId/context',
      {
        params: memberParams,
        response: {
          200: t.Object(
            {
              collection: sharedCollectionSchema,
              anchorMemberId: id,
              members: t.Array(sharedMemberSchema, { minItems: 1, maxItems: SHARED_MEMBER_CONTEXT_LIMIT }),
            },
            closed,
          ),
          ...failures(),
        },
        detail: {
          ...detail('collection_member.shared_context_get', 'collection:read', true),
          'x-private-response': true,
        },
      },
      async ({ params, admission, job, request, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          read().readSharedMemberContext(
            params.collectionId,
            params.memberId,
            languageRanges(request.headers.get('accept-language')),
            job.deadline,
          ),
        );
      },
    )
    .get(
      '/v1/collections/:collectionId/members/:memberId/applications',
      {
        params: memberParams,
        response: {
          200: t.Object({ appliedSubjectIds: t.Array(id, { maxItems: 32 }) }, closed),
          ...failures(),
          422: problemSchema('unsupported_query'),
        },
        detail: detail('collection_member.application_list', 'collection:read', true),
      },
      async ({ params, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          read().listMemberApplications(actor, params.collectionId, params.memberId, job.deadline),
        );
      },
    )
    .get(
      '/v1/collections/:collectionId/applications/:appliedSubjectId/members',
      {
        params: t.Object({ collectionId: id, appliedSubjectId: id }, closed),
        query: t.Object(
          { cursor: t.Optional(t.String()), limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100 })) },
          closed,
        ),
        response: {
          200: t.Object({ members: t.Array(memberSchema), next: nullableString }, closed),
          ...failures(),
          422: problemSchema('unsupported_query'),
        },
        detail: detail('collection_member.application_members', 'collection:read', true),
      },
      async ({ params, query, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          read().listAppliedMembers(actor, params.collectionId, params.appliedSubjectId, query, job.deadline),
        );
      },
    )
    .put(
      '/v1/collections/:collectionId/members/:memberId/applications/:appliedSubjectId',
      {
        params: applicationParams,
        headers: headers(),
        response: { 200: applicationResponse, ...failures() },
        detail: writeDetail('collection_member.application_put', 'collection:update'),
      },
      async ({ params, headers, actor, admission, job, session, set }) => {
        requireAccount(actor);
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          mapped(() =>
            write().setMemberApplication(
              actor,
              params.collectionId,
              params.memberId,
              params.appliedSubjectId,
              true,
              key,
            ),
          ),
        );
        session.record({ partition: result.partition, epoch: result.epoch, position: result.position });
        return result.value;
      },
    )
    .delete(
      '/v1/collections/:collectionId/members/:memberId/applications/:appliedSubjectId',
      {
        params: applicationParams,
        headers: headers(),
        response: { 200: applicationResponse, ...failures() },
        detail: writeDetail('collection_member.application_delete', 'collection:update'),
      },
      async ({ params, headers, actor, admission, job, session, set }) => {
        requireAccount(actor);
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          mapped(() =>
            write().setMemberApplication(
              actor,
              params.collectionId,
              params.memberId,
              params.appliedSubjectId,
              false,
              key,
            ),
          ),
        );
        session.record({ partition: result.partition, epoch: result.epoch, position: result.position });
        return result.value;
      },
    )
    .patch(
      '/v1/collections/:collectionId/members/:memberId',
      {
        params: memberParams,
        headers: t.Object({
          ...headers().properties,
          'if-match': t.Optional(
            t.String({
              pattern: collectionRevisionTag.source,
              description:
                'Quoted parent Collection revision from 1 to 2147483647, for example "7". Required for destination and choice changes. Optional for note edits.',
            }),
          ),
        }),
        body: strictMemberUpdate(
          t.Union([
            t.Object({ note: nullableString }, closed),
            t.Object({ destination: t.Union([destinationSchema, t.Null()]) }, closed),
            t.Object(
              {
                readingRevision,
                choice: t.Union([readingChoice, t.Literal('current'), t.Literal('clear')]),
                continueAtMemberId: t.Optional(t.String({ format: 'uuid' })),
              },
              closed,
            ),
          ]),
        ),
        response: {
          200: t.Object({ member: memberSchema, reading: t.Optional(readingSchema) }, closed),
          ...failures(),
        },
        detail: {
          ...writeDetail('collection_member.update', 'collection:update'),
          responses: {
            200: {
              description: 'Collection member updated',
              headers: {
                'Library-Collection-Revision': {
                  description: 'The resulting parent revision, returned only when setting or clearing the destination.',
                  required: false,
                  schema: { type: 'string', pattern: '^[1-9][0-9]{0,9}$' },
                },
              },
            },
          },
        },
      },
      async ({ params, body, headers, request, actor, admission, job, session, set }) => {
        requireAccount(actor);
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const revision = collectionMatch(request);
        if (body.choice !== undefined) {
          if (revision === undefined) throw new ProblemError('invalid_request');
          const result = await admission.run('normal', job, () =>
            mapped(() => write().updateMemberReading(actor, params.collectionId, params.memberId, body, key, revision)),
          );
          session.record({ partition: result.partition, epoch: result.epoch, position: result.position });
          const { member } = await admission.run('normal', job, () =>
            read().readSharedMember(
              params.collectionId,
              params.memberId,
              languageRanges(request.headers.get('accept-language')),
              job.deadline,
              actor,
            ),
          );
          const { subject: _subject, facts: _facts, ...current } = member;
          return { member: current, reading: result.value };
        }
        const result = await admission.run('normal', job, () =>
          mapped(() => write().updateMemberNote(actor, params.collectionId, params.memberId, body, key, revision)),
        );
        session.record({
          partition: result.partition,
          epoch: result.epoch,
          position: result.position,
        });
        if (result.value.collectionRevision !== undefined)
          set.headers['Library-Collection-Revision'] = String(result.value.collectionRevision);
        return { member: (await writtenMembers(actor, [result.value], job.deadline))[0]! };
      },
    )
    .delete(
      '/v1/collections/:collectionId/members/:memberId',
      {
        params: memberParams,
        headers: headers(),
        query: t.Object({ revision }, closed),
        response: { 204: t.Void(), ...failures() },
        detail: writeDetail('collection_member.delete', 'collection:update'),
      },
      async ({ params, query, headers, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          mapped(() => write().removeMember(actor, params.collectionId, params.memberId, query.revision, key)),
        );
        session.record({
          partition: result.partition,
          epoch: result.epoch,
          position: result.position,
        });
        set.headers['Library-Collection-Member-Deletion-Id'] = result.value.deletionId;
        set.headers['Library-Collection-Member-Deletion-Revision'] = String(result.value.revision);
        set.status = 204;
      },
    )
    .post(
      customMethod('/v1/collections/:collectionId/members/:memberId', 'restore'),
      {
        params: memberParams,
        headers: headers(),
        body: strict(t.Object({ deletionId: id, revision }, closed)),
        response: { 200: memberResponse, ...memberRestoreFailures() },
        detail: writeDetail('collection_member.restore', 'collection:update'),
      },
      async ({ params, body, headers, actor, admission, job, session }) => {
        requireAccount(actor);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          mapped(() => write().restoreMember(actor, params.collectionId, params.memberId, body, key)),
        );
        session.record({
          partition: result.partition,
          epoch: result.epoch,
          position: result.position,
        });
        return { member: (await writtenMembers(actor, [result.value], job.deadline))[0]! };
      },
    )
    .post(
      customMethod('/v1/collections/:collectionId/members/:memberId', 'move'),
      {
        params: memberParams,
        headers: headers(),
        body: strict(t.Object({ after: t.Optional(nullableString) }, closed)),
        response: { 200: memberResponse, ...failures() },
        detail: writeDetail('collection_member.move', 'collection:update'),
      },
      async ({ params, body, headers, request, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const revision = collectionMatch(request);
        const result = await admission.run('normal', job, () =>
          mapped(() => write().moveMember(actor, params.collectionId, params.memberId, body, key, revision)),
        );
        if (result.value.collectionRevision !== undefined)
          set.headers['Library-Collection-Revision'] = String(result.value.collectionRevision);
        session.record({
          partition: result.partition,
          epoch: result.epoch,
          position: result.position,
        });
        return { member: (await writtenMembers(actor, [result.value], job.deadline))[0]! };
      },
    )
    .get(
      '/v1/subjects/:id/collections',
      {
        params: t.Object({ id }, closed),
        query: t.Object(pageQuery(), closed),
        response: { 200: fullSubjectPage(), ...failures() },
        detail: detail('subject_collection.list', 'collection:read', true),
      },
      async ({ params, query, actor, admission, job }) =>
        admission.run('normal', job, async () =>
          read().listSubjectCollections(actor, params.id, query, {
            deadline: job.deadline,
            present: (page) => fullView(viewDependencies(), actor, query.view, page, { deadline: job.deadline }),
          }),
        ),
    );
}
