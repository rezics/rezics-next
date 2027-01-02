import { createContributionAuthorization } from '../contribution-authorization.ts';
import { COLLECTION_CAPABILITIES, relationHasTargetSlot } from '@rezics/definitions/contract';
import { collectionTargetSchema, resourceSummarySchema } from '../../resource/schemas.ts';
import type { ManagedCollectionReader } from '../contract/collection-subject.ts';
import {
  managedOccurrence,
  editorialOccurrences,
  managedSubjectResponse,
  membershipProfile,
} from '../collection-members.ts';
import { isPostPlacement, aboutPostStatement } from '@rezics/definitions/about-post';
import { requireLiveJob, type AdmissionYield, type JobContext } from '../../http/job.ts';
import { runSubjectCreation } from './create-admission.ts';
import { memoizedValue } from '../../memoized.ts';
import { parseSelectedSynopsis } from '../selected-synopsis.ts';
import {
  ReviewedPersonEndpointSchema,
  ReviewedPersonExpectationSchema,
  ReviewedPersonGuardUnavailableError,
  validReviewedPersonExpectation,
  isReviewedPersonSource,
} from '../reviewed-person-identity.ts';
import { correctTerms, termRevision, StaleTermsRevisionError, TermChangeLimitError } from '../terms.ts';
import { claimPublicInverseSet, closePublicInverseVisit } from '../public-inverse.ts';
import {
  changeStatementDisclosure,
  readStatementConsentActions,
  readStatementAs,
  readsPrivateStatements,
  StatementDisclosureConflictError,
  StatementDisclosureDeniedError,
  StatementDisclosureNotFoundError,
} from '../statement-disclosure.ts';
import type { SubjectReadingApplication, SubjectSummaryBatchAuthorizer } from '../subject-reading-application.ts';
import { isInstalledSubjectReadingApplication, nativeSubjectReadingApplication } from '../adapters/subject-reading.ts';
import { PublicBookDetails } from '../book-detail-publication.ts';
import { subjectCountRoute } from './subject-counts.ts';
import { PendingSubjectDetails } from './pending-subject-details.ts';
import { canBatchSummaryDecisions, prepareSummaryDecisions, summaryAuthorization } from '../summaries.ts';
import { languageRanges } from '../language.ts';
import { readCurrentSubjectSummaries } from '../current-subject-summaries.ts';
import {
  artworkLimit,
  artworkRoles,
  isArtworkProperty,
  previewSubjectsLimit,
  type SubjectPreviewDetails,
} from '../subject-artwork.ts';
import {
  CoverSummarySchema,
  RelatedSubjectSummarySchema,
  SubjectSummarySchema,
} from '../adapters/public-summary-schema.ts';
import { SourceSchema, BatchReferenceSchema } from '@rezics/definitions/bulk';
import { admitMergeSubjects, observeSubjectIdentityOperation } from '../merges.ts';
import { SubjectRedirectError } from '../contract/subject-errors.ts';
import { IdentityEpochStoreError } from '../contract/identity-errors.ts';
import { withHeaders } from '@elysia/openapi';
import canonicalize from 'canonicalize';
import { t } from 'elysia';
import type { Static } from 'typebox';
import type { KeyRing } from '../../tokens/seal.ts';
import { adoptCandidates } from '../candidate-adoption.ts';
import { decideCandidate } from '../candidate-decision.ts';
import { listCandidates, listRevisions } from '../candidate-read.ts';
import { proposeStatement } from '../candidate-proposal.ts';
import { EditorialConflictError, SubjectNotFoundError } from '../contract/subject-errors.ts';
import { PageCursorError } from '../page.ts';
import type { Pool } from 'pg';
import { httpWriteSessions, withBoundedReadConnection, withBoundedReadOnlyTransaction } from '../../database/pool.ts';
import { isRelationProperty, relationSlotForApi, SubjectInputError } from '../item.ts';
import { createSubject, SubjectAccessDeniedError, subjectRoute, subjectTarget } from '../subject.ts';
import { DATA_TYPES, isCastCreditProperty, MAX_SLOT_SELECTION, type DataType, type Release } from '@rezics/definitions';
import { admitGroup } from '../../access/gates/admission.ts';
import { GrantDeniedError } from '../../access/grant-commands.ts';
import { resourceAuthorization, type AuthorizationAnchor } from '../../access/resource-authorization.ts';
import { createResourceCreationManifest } from '../../access/creation-manifest.ts';
import { offerSubjectPreparation, parentCreationAuthorization } from '../../access/parent-creation.ts';
import { activeRelease } from '../definition-release-read.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from '../contract/subject-values.ts';
import { StaleEditorialHeadError } from '../contract/definition-values.ts';
import { effectiveRelease } from '../definition-release-read.ts';
import { termContext } from '@rezics/definitions/extension';
import { partitionOf, routeOf } from '../../route/route.ts';
import type { Access, AccessCheck, AccountActor, Actor, Resource } from '../../request/access.ts';
import { accessCheck, AuthenticationError, prepareReadDecisions } from '../../request/access.ts';
import { anonymousSubjectRead } from '../../access/subject-read-observation.ts';
import {
  createSubjectDetailPermissionClock,
  withSubjectDetailPermissionClock,
} from '../../access/subject-detail-read.ts';
import { readRevisionDetail } from '../revision-detail.ts';
import { createApp } from '../../http/app.ts';
import { customMethod, defineRateLimit } from '../../http/route-metadata.ts';
import { HistoryReceiptTooLargeError } from '../../history/contract/errors.ts';
import { ProblemError, problemSchema } from '../../http/problem.ts';
import { isImportCatalogueWalk } from '../../imports/catalogue-walk.ts';
import {
  BOOK_DETAIL_ADMISSION_HEADER,
  IDEMPOTENCY_HEADER,
  actionCatalogue,
  idempotencyKeyOf,
  requestDigest,
  nativeWritePreflight,
  requiresNativeAdmission,
  SESSION_HEADER,
  type Admission,
} from '../../http/request.ts';
import {
  relatedReadDecisionEligibility,
  relatedReadEligibility,
  prepareSubjectDetailCheck,
  subjectReadEligibility,
  readAuthorizedSubjectIdentity,
} from '../eligibility.ts';
import { listSubjectLinks, listSubjectRelations, waitForSubjectLinks } from '../links.ts';
import { waitForRelatedSubjectLinks } from '../link-freshness.ts';
import { listSubjectGraph } from '../graph.ts';
import { readSubjectRelationCounts, type SubjectRelationCountResponse } from '../counts.ts';
import { isNormalizedEditionIsbn, MAX_ISBN_EDITIONS, readIsbnEditions } from '../isbn-editions.ts';
import {
  moderateStatement,
  moderateSubject,
  ModerationConflictError,
  ModerationSubjectNotFoundError,
  readStatementCandidate,
  readSubjectVisibility,
} from '../moderation.ts';
import {
  ContextNotFoundError,
  editorialContextAnchor,
  globalContextAnchor,
  publicContextEligibility,
} from '../context.ts';
import { currentCommand, type CommandAuthorization, type CommandTransaction } from '../../command/command.ts';
import { REACTION_KINDS } from '../../content/events.ts';
import { readReactionCounts, type ReactionKind } from '../../content/reaction-projection.ts';
import readVisibility from '../read-visibility.sql';
import { AccountAgentLabelEditError, AccountAgentWriteDeniedError } from '../agents.ts';
import readRedirect from '../read-redirect.sql';
import { SourceRecordSchema } from '../source-records.ts';
import { matchesEnrolledSubjectBirth, revisionResource, StaleRevisionAuthorshipError } from '../authorship.ts';
import { workReleaseCardFieldLimit, workReleaseCardLimit } from '../work-release-cards.ts';
import type { ViewerActionBindings } from '../../access/index.ts';
import { requireAccessDeadline } from '../../access/unavailable.ts';
import { PublicDocumentViewSchema } from '../../content/document-public.ts';
import { withReadTransaction } from '../read.ts';
import { readPartition } from '../../partition/partition.ts';
import { readContributionLifecycle } from '../contribution-lifecycle-read.ts';
import { compileViewerActionBindings } from '../../access/viewer-actions.ts';
import readContributionLifecycleLocator from '../contribution-lifecycle-read-locator.sql';
import {
  contributionAuthorResource,
  deleteContribution,
  restoreContribution,
  ContributionLifecycleConflictError,
  ContributionLifecycleNotFoundError,
  SubjectPagePublicationUnavailableError,
} from '../contribution-lifecycle.ts';

function DataTypeSchema() {
  return memoizedValue(DataTypeSchema, () =>
    t.Unsafe<DataType>(t.Union(DATA_TYPES.map((dataType) => t.Literal(dataType)))),
  );
}
const AgentSelfSourceSchema = t.Object(
  { kind: t.Literal('agent'), subject: t.String({ format: 'uuid' }) },
  { additionalProperties: false },
);
function SemanticSourceSchema() {
  return memoizedValue(SemanticSourceSchema, () => t.Union([SourceSchema, AgentSelfSourceSchema]));
}
const ValueSchema = t.Union([
  t.Object({ type: t.Literal('value'), content: t.Any() }, { additionalProperties: false }),
  t.Object({ type: t.Literal('somevalue') }, { additionalProperties: false }),
  t.Object({ type: t.Literal('novalue') }, { additionalProperties: false }),
]);
function SnakSchema() {
  return memoizedValue(SnakSchema, () =>
    t.Object(
      {
        property: t.Object({ id: t.String(), data_type: DataTypeSchema() }, { additionalProperties: false }),
        value: ValueSchema,
      },
      { additionalProperties: false },
    ),
  );
}
function ReferenceSchema() {
  return memoizedValue(ReferenceSchema, () =>
    t.Object({ parts: t.Array(SnakSchema()), hash: t.String() }, { additionalProperties: false }),
  );
}
function StatementSchema() {
  return memoizedValue(StatementSchema, () =>
    t.Object(
      {
        id: t.String({ format: 'uuid' }),
        rank: t.Union([t.Literal('normal'), t.Literal('preferred'), t.Literal('deprecated')]),
        property: t.Object({ id: t.String(), data_type: DataTypeSchema() }, { additionalProperties: false }),
        value: ValueSchema,
        qualifiers: t.Array(SnakSchema()),
        references: t.Array(ReferenceSchema()),
        rezics: t.Object({ release: t.String(), revision: t.Integer({ minimum: 1 }) }, { additionalProperties: false }),
      },
      { additionalProperties: false },
    ),
  );
}

export function ItemSchema() {
  return memoizedValue(ItemSchema, () =>
    t.Object(
      {
        id: t.String({ format: 'uuid' }),
        type: t.String(),
        revision: t.Integer({ minimum: 1 }),
        release: t.String(),
        context: t.String({ format: 'uuid' }),
        resolution: t.Record(t.String(), t.Any()),
        statementSelections: t.Optional(t.Record(t.String(), t.Union([t.Literal('inherit'), t.Literal('replace')]))),
        relationCounts: t.Record(t.String(), t.Integer({ minimum: 0 })),
        labels: t.Record(t.String(), t.String()),
        descriptions: t.Record(t.String(), t.String()),
        aliases: t.Record(t.String(), t.Array(t.String())),
        statements: t.Record(t.String(), t.Array(StatementSchema())),
        sourceRecords: t.Array(SourceRecordSchema),
      },
      { additionalProperties: false },
    ),
  );
}

export const ItemInputSchema = t.Object(
  {
    type: t.String(),
    labels: t.Record(t.String(), t.Any()),
    descriptions: t.Optional(t.Record(t.String(), t.Any())),
    aliases: t.Optional(t.Record(t.String(), t.Any())),
    statements: t.Optional(t.Record(t.String(), t.Any())),
  },
  { additionalProperties: false },
);

export const TermsPatchSchema = t.Object(
  {
    labels: t.Optional(t.Record(t.String(), t.Union([t.String(), t.Null()]))),
    descriptions: t.Optional(t.Record(t.String(), t.Union([t.String(), t.Null()]))),
    aliases: t.Optional(t.Record(t.String(), t.Union([t.Array(t.String()), t.Null()]))),
  },
  { additionalProperties: false },
);
export const TermsResultSchema = t.Object(
  { subject: t.String({ format: 'uuid' }), revision: t.Integer({ minimum: 1 }) },
  { additionalProperties: false },
);

const revisionSelection = t.Object(
  {
    candidate: t.String({ format: 'uuid' }),
    rank: t.Union([t.Literal('normal'), t.Literal('preferred'), t.Literal('deprecated')]),
  },
  { additionalProperties: false },
);
const revisionReading = t.Object(
  {
    decision: t.Union([
      t.Null(),
      t.Object(
        {
          head: t.Integer({ minimum: 1 }),
          verdict: t.Union([t.Literal('accept'), t.Literal('reject'), t.Literal('abstain')]),
          revision: t.Integer({ minimum: 1 }),
        },
        { additionalProperties: false },
      ),
    ]),
    selected: t.Boolean(),
    rank: t.Union([t.Null(), t.Literal('normal'), t.Literal('preferred'), t.Literal('deprecated')]),
  },
  { additionalProperties: false },
);
const revisionCandidateFields = {
  candidate: t.String({ format: 'uuid' }),
  property: t.String(),
  context: t.String({ format: 'uuid' }),
  reading: revisionReading,
};
const revisionTermFields = t.Array(
  t.Object(
    {
      field: t.Union([t.Literal('labels'), t.Literal('descriptions'), t.Literal('aliases')]),
      languages: t.Array(t.String()),
    },
    { additionalProperties: false },
  ),
  { maxItems: 3 },
);
export function RevisionDetailSchema() {
  return memoizedValue(RevisionDetailSchema, () =>
    t.Object(
      {
        subject: t.String({ format: 'uuid' }),
        revision: t.Object(
          { revision: t.Integer({ minimum: 1 }), kind: t.String(), release: t.String() },
          { additionalProperties: false },
        ),
        change: t.Union([
          t.Object({ kind: t.Literal('record') }, { additionalProperties: false }),
          t.Object(
            {
              kind: t.Literal('terms'),
              fields: revisionTermFields,
            },
            { additionalProperties: false },
          ),
          t.Object({ kind: t.Literal('candidate'), ...revisionCandidateFields }, { additionalProperties: false }),
          t.Object(
            {
              kind: t.Literal('decision'),
              ...revisionCandidateFields,
              head: t.Integer({ minimum: 1 }),
              verdict: t.Union([t.Literal('accept'), t.Literal('reject'), t.Literal('abstain')]),
            },
            { additionalProperties: false },
          ),
          t.Object(
            {
              kind: t.Literal('adoption'),
              property: t.String(),
              context: t.String({ format: 'uuid' }),
              head: t.Integer({ minimum: 1 }),
              mode: t.Union([t.Literal('inherit'), t.Literal('replace'), t.Literal('suppress')]),
              selection: t.Array(revisionSelection, { maxItems: MAX_SLOT_SELECTION }),
            },
            { additionalProperties: false },
          ),
        ]),
      },
      { additionalProperties: false },
    ),
  );
}

const pageQuery = {
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1, default: 20 })),
  cursor: t.Optional(t.String()),
};
const relationPosition = {
  position: t.Optional(t.String({ maxLength: 1500, pattern: '^(?:[+-]?[0-9]+(?:[.][0-9]+)?|~)$' })),
  positionSubject: t.Optional(t.String({ format: 'uuid' })),
  positionStatement: t.Optional(t.String({ format: 'uuid' })),
};

function relationStart(
  query: {
    position?: string;
    positionSubject?: string;
    positionStatement?: string;
    cursor?: string;
    direction?: string;
  },
  ordered: boolean,
) {
  const { position, positionSubject, positionStatement, cursor, direction } = query;
  if (position === undefined) {
    if (positionSubject || positionStatement || (direction && (!cursor || !ordered)))
      throw new ProblemError('invalid_request');
    return {};
  }
  if (
    !ordered ||
    cursor !== undefined ||
    !!positionSubject !== !!positionStatement ||
    (positionSubject && (routeOf(positionSubject) === null || routeOf(positionStatement!) === null))
  )
    throw new ProblemError('invalid_request');
  return {
    start: { position, ...(positionSubject ? { subject: positionSubject, statement: positionStatement! } : {}) },
  };
}

function candidateError(error: unknown): never {
  if (error instanceof StatementDisclosureConflictError) throw new ProblemError('conflict');
  if (error instanceof StatementDisclosureDeniedError) throw new ProblemError('forbidden');
  if (error instanceof StatementDisclosureNotFoundError) throw new ProblemError('not_found');
  if (error instanceof SubjectInputError) throw invalidSubjectInput(error);
  if (error instanceof SubjectRedirectError) throw new ProblemError('conflict');
  if (error instanceof IdentityEpochStoreError) {
    if (error.code === 'identity_group_overflow') throw new ProblemError('identity_group_overflow');
    if (error.code === 'identity_epoch_busy') throw new ProblemError('overloaded');
    throw new ProblemError('partition_unavailable');
  }
  if (error instanceof ReviewedPersonGuardUnavailableError()) throw new ProblemError('atomic_guard_unavailable');
  if (error instanceof SubjectNotFoundError) throw new ProblemError('not_found');
  if (error instanceof ContextNotFoundError) throw new ProblemError('not_found');
  if (error instanceof EditorialConflictError) throw new ProblemError('conflict');
  if (error instanceof StaleEditorialHeadError) throw new ProblemError('stale_editorial_head');
  if (error instanceof PageCursorError) throw new ProblemError('invalid_request');
  if (error instanceof SubjectAccessDeniedError || error instanceof GrantDeniedError)
    throw new ProblemError('forbidden');
  if (error instanceof AccountAgentLabelEditError)
    throw new ProblemError('forbidden', {
      detail: 'Account agent labels are controlled by the account display name.',
      errors: [{ pointer: '/labels', code: 'unsupported' }],
    });
  if (error instanceof AccountAgentWriteDeniedError)
    throw new ProblemError('forbidden', {
      detail: `Only the account may state facts about this unverified account agent (${error.subject}).`,
    });
  throw error;
}
function listingErrors() {
  return memoizedValue(listingErrors, () => ({
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    404: problemSchema('not_found'),
    503: problemSchema('semantic_not_ready', 'overloaded', 'deadline_exceeded'),
  }));
}
function LabelsSchema() {
  return memoizedValue(LabelsSchema, () =>
    t.Object(
      {
        labels: t.Record(t.String(), t.String()),
        redirect: t.Optional(t.String({ format: 'uuid' })),
        type: t.Optional(t.String()),
        types: t.Optional(t.Array(t.String())),
        cover: t.Optional(CoverSummarySchema),
      },
      { additionalProperties: false },
    ),
  );
}
const redirectResponse = t.Object(
  {
    redirect: t.Object(
      { from: t.String({ format: 'uuid' }), to: t.String({ format: 'uuid' }) },
      { additionalProperties: false },
    ),
  },
  { additionalProperties: false },
);
function itemResponse() {
  return memoizedValue(itemResponse, () => t.Object({ subject: ItemSchema() }, { additionalProperties: false }));
}
const viewerActionEntry = t.Object(
  {
    action: t.String(),
    operations: t.Array(t.String(), { minItems: 1, maxItems: 256, uniqueItems: true }),
  },
  { additionalProperties: false },
);
const membershipDirection = t.Union([t.Literal('forward'), t.Literal('inverse')]);
function membershipProfileFields() {
  return memoizedValue(membershipProfileFields, () => ({
    property: t.String(),
    direction: membershipDirection,
    capabilities: t.Array(t.Enum(COLLECTION_CAPABILITIES)),
    subjectOwner: t.Optional(t.Literal('library')),
  }));
}
function readResponse() {
  return memoizedValue(readResponse, () =>
    t.Object(
      {
        subject: ItemSchema(),
        collection: t.Optional(t.Object(membershipProfileFields(), { additionalProperties: false })),
        maintainedWordCount: t.Optional(t.String({ format: 'uuid' })),
        selectedSynopsis: t.Optional(
          t.Union([
            t.Object(
              {
                kind: t.Literal('matched'),
                fact: t.Omit(StatementSchema(), ['rezics']),
                context: t.String(),
                release: t.String(),
              },
              { additionalProperties: false },
            ),
            t.Object({ kind: t.Literal('changed') }, { additionalProperties: false }),
            t.Object({ kind: t.Literal('missing') }, { additionalProperties: false }),
            t.Object({ kind: t.Literal('unsupported') }, { additionalProperties: false }),
            t.Object({ kind: t.Literal('unavailable') }, { additionalProperties: false }),
          ]),
        ),
        reviewedIdentity: t.Optional(t.Union([ReviewedPersonEndpointSchema, t.Null()])),
        account: t.Union([t.Object({ id: t.String({ format: 'uuid' }) }, { additionalProperties: false }), t.Null()]),
        summary: t.Union([SubjectSummarySchema, t.Null()]),
        related: t.Record(t.String(), LabelsSchema()),
        documents: t.Optional(t.Record(t.String({ format: 'uuid' }), PublicDocumentViewSchema())),
        viewerActions: t.Optional(
          t.Union([
            t.Object(
              { state: t.Literal('available'), actions: t.Array(viewerActionEntry, { maxItems: 64 }) },
              { additionalProperties: false },
            ),
            t.Object({ state: t.Literal('unavailable') }, { additionalProperties: false }),
          ]),
        ),
      },
      { additionalProperties: false },
    ),
  );
}
type SubjectReadResponse = Static<ReturnType<typeof readResponse>>;
function WorkReleaseCardFieldSchema() {
  return memoizedValue(WorkReleaseCardFieldSchema, () =>
    t.Union([
      t.Object({ state: t.Literal('unsupported') }, { additionalProperties: false }),
      t.Object({ state: t.Literal('withheld') }, { additionalProperties: false }),
      t.Object({ state: t.Literal('missing') }, { additionalProperties: false }),
      t.Object({ state: t.Literal('unavailable') }, { additionalProperties: false }),
      t.Object(
        {
          state: t.Literal('available'),
          statements: t.Array(StatementSchema(), { maxItems: workReleaseCardFieldLimit }),
          related: t.Record(t.String(), SubjectSummarySchema),
        },
        { additionalProperties: false },
      ),
    ]),
  );
}
function WorkReleaseCardSchema() {
  return memoizedValue(WorkReleaseCardSchema, () =>
    t.Object(
      {
        subject: t.String({ format: 'uuid' }),
        type: t.String(),
        summary: SubjectSummarySchema,
        membership: StatementSchema(),
        related: t.Record(t.String(), SubjectSummarySchema),
        fields: t.Object(
          {
            'schema:gamePlatform': WorkReleaseCardFieldSchema(),
            'wdt:P437': WorkReleaseCardFieldSchema(),
            'schema:inLanguage': WorkReleaseCardFieldSchema(),
            'schema:datePublished': WorkReleaseCardFieldSchema(),
            'schema:creativeWorkStatus': WorkReleaseCardFieldSchema(),
            'wdt:P5804': WorkReleaseCardFieldSchema(),
            'rezics:releaseStatus': WorkReleaseCardFieldSchema(),
            'schema:contentRating': WorkReleaseCardFieldSchema(),
            'schema:publisher': WorkReleaseCardFieldSchema(),
            'schema:producer': WorkReleaseCardFieldSchema(),
            'wdt:P178': WorkReleaseCardFieldSchema(),
            'wdt:P162': WorkReleaseCardFieldSchema(),
            'wdt:P2899': WorkReleaseCardFieldSchema(),
          },
          { additionalProperties: false },
        ),
      },
      { additionalProperties: false },
    ),
  );
}
function WorkReleaseCardsSchema() {
  return memoizedValue(WorkReleaseCardsSchema, () =>
    t.Union([
      t.Object({ state: t.Literal('unavailable') }, { additionalProperties: false }),
      t.Object(
        { state: t.Literal('available'), cards: t.Array(WorkReleaseCardSchema(), { maxItems: workReleaseCardLimit }) },
        { additionalProperties: false },
      ),
    ]),
  );
}
const SubjectCountsSchema = t.Unsafe<SubjectRelationCountResponse>(
  t.Object(
    {
      properties: t.Optional(
        t.Record(
          t.String(),
          t.Union([
            t.Object(
              { out: t.Integer({ minimum: 1 }), in: t.Optional(t.Integer({ minimum: 1 })) },
              { additionalProperties: false },
            ),
            t.Object(
              { out: t.Optional(t.Integer({ minimum: 1 })), in: t.Integer({ minimum: 1 }) },
              { additionalProperties: false },
            ),
          ]),
        ),
      ),
      groups: t.Optional(
        t.Record(
          t.String(),
          t.Union([
            t.Object(
              { out: t.Integer({ minimum: 1 }), in: t.Optional(t.Integer({ minimum: 0 })) },
              { additionalProperties: false },
            ),
            t.Object(
              { out: t.Optional(t.Integer({ minimum: 0 })), in: t.Integer({ minimum: 1 }) },
              { additionalProperties: false },
            ),
          ]),
        ),
      ),
      content: t.Null(),
    },
    { additionalProperties: false },
  ),
);
function graphResponse() {
  return memoizedValue(graphResponse, () =>
    t.Object(
      {
        nodes: t.Array(
          t.Object(
            { id: t.String({ format: 'uuid' }), type: t.String(), label: t.String(), summary: SubjectSummarySchema },
            { additionalProperties: false },
          ),
        ),
        edges: t.Array(
          t.Object(
            {
              from: t.String({ format: 'uuid' }),
              property: t.String(),
              to: t.String({ format: 'uuid' }),
              statement: t.String({ format: 'uuid' }),
            },
            { additionalProperties: false },
          ),
        ),
        truncated: t.Array(
          t.Object(
            {
              node: t.String({ format: 'uuid' }),
              property: t.String(),
              direction: t.Union([t.Literal('out'), t.Literal('in')]),
              count: t.Optional(t.Integer({ minimum: 0 })),
              cursor: t.String(),
            },
            { additionalProperties: false },
          ),
        ),
      },
      { additionalProperties: false },
    ),
  );
}
function unauthorized() {
  return memoizedValue(unauthorized, () => problemSchema('authentication_required', 'invalid_credentials'));
}
const EditorialBodyContext = t.String({ format: 'uuid' });
const ExpectedHead = t.Union([t.Integer({ minimum: 1 }), t.Null()]);
const DecisionBody = t.Object(
  { context: EditorialBodyContext, expected_head: ExpectedHead },
  { additionalProperties: false },
);
const AdoptionMode = t.Union([t.Literal('inherit'), t.Literal('replace'), t.Literal('suppress')]);
const SelectionRank = t.Union([t.Literal('normal'), t.Literal('preferred'), t.Literal('deprecated')]);
const acceptanceResponse = t.Object(
  {
    acceptance: t.Object(
      {
        context: EditorialBodyContext,
        candidate: t.String({ format: 'uuid' }),
        decision: t.Union([t.Literal('accept'), t.Literal('reject')]),
        head: t.Integer({ minimum: 1 }),
      },
      { additionalProperties: false },
    ),
    revision: t.Integer({ minimum: 1 }),
  },
  { additionalProperties: false },
);
function adoptionSchemas() {
  return memoizedValue(adoptionSchemas, () => {
    const Selection = t.Array(
      t.Object({ candidate: t.String({ format: 'uuid' }), rank: SelectionRank }, { additionalProperties: false }),
      { maxItems: MAX_SLOT_SELECTION },
    );
    const AdoptionBody = t.Object(
      {
        context: EditorialBodyContext,
        property: t.String({ minLength: 1 }),
        target: t.Optional(t.String({ format: 'uuid' })),
        sameAs: t.Optional(t.String({ minLength: 1 })),
        key: t.Optional(t.String({ format: 'uuid' })),
        mode: AdoptionMode,
        selection: Selection,
        expected_head: ExpectedHead,
      },
      { additionalProperties: false },
    );
    const adoptionResponse = t.Object(
      {
        adoption: t.Object(
          {
            context: EditorialBodyContext,
            property: t.String(),
            mode: AdoptionMode,
            selection: t.Array(
              t.Object(
                {
                  candidate: t.String({ format: 'uuid' }),
                  rank: t.Union([t.Literal('normal'), t.Literal('preferred'), t.Literal('deprecated')]),
                },
                { additionalProperties: false },
              ),
              { maxItems: MAX_SLOT_SELECTION },
            ),
            head: t.Integer({ minimum: 1 }),
          },
          { additionalProperties: false },
        ),
        revision: t.Integer({ minimum: 1 }),
      },
      { additionalProperties: false },
    );
    return { AdoptionBody, adoptionResponse };
  });
}

const ReasonModerationBody = t.Object(
  { reason: t.String({ minLength: 1, maxLength: 500 }) },
  { additionalProperties: false },
);
const Rfc3339 =
  '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$';
const TakedownModerationBody = t.Object(
  {
    notice: t.Object(
      {
        complaint: t.String({ minLength: 1, maxLength: 2000 }),
        received_at: t.String({ pattern: Rfc3339 }),
        scope: t.Optional(t.String({ maxLength: 500 })),
      },
      { additionalProperties: false },
    ),
  },
  { additionalProperties: false },
);
const visibilityResponse = t.Object(
  {
    subject: t.String({ format: 'uuid' }),
    visibility: t.Union([t.Literal('visible'), t.Literal('hidden'), t.Literal('taken_down')]),
    security_revision: t.Integer({ minimum: 1 }),
  },
  { additionalProperties: false },
);
const statementVisibilityResponse = t.Object(
  {
    subject: t.String({ format: 'uuid' }),
    candidate: t.String({ format: 'uuid' }),
    visibility: t.Union([t.Literal('visible'), t.Literal('hidden'), t.Literal('taken_down')]),
    security_revision: t.Integer({ minimum: 1 }),
  },
  { additionalProperties: false },
);
const cacheControl = { 'cache-control': t.Literal('no-cache') };
function reactionKind() {
  return memoizedValue(reactionKind, () =>
    t.Unsafe<ReactionKind>(t.Union(REACTION_KINDS.map((kind) => t.Literal(kind)))),
  );
}
function reactionCountResponse() {
  return memoizedValue(reactionCountResponse, () =>
    t.Object(
      {
        counts: t.Array(
          t.Object({ kind: reactionKind(), count: t.Integer({ minimum: 1 }) }, { additionalProperties: false }),
        ),
        watermark: t.Union([
          t.Object(
            { epoch: t.Integer({ minimum: 1 }), position: t.String({ pattern: '^[1-9][0-9]*$' }) },
            { additionalProperties: false },
          ),
          t.Null(),
        ]),
      },
      { additionalProperties: false },
    ),
  );
}
type SubjectRouteDependencies = {
  claimBookDetailAdmission: (admission: Admission, token: string | null, original: string) => boolean;
  collectionSubjects?: () => ManagedCollectionReader<Actor> | undefined;
  pool: Pool;
  routeKey: Uint8Array;
  tokens: KeyRing;
  access: () => Access;
  clock: () => Date;
  viewerActionBindings?: () => ViewerActionBindings;
  reading?: SubjectReadingApplication;
  checkIntroduction: (
    subject: string,
    target: { postId: string; revisionId: string },
    context: { actor: Actor; deadline: number },
  ) => Promise<boolean>;
};
function invalidSubjectInput(error: SubjectInputError): ProblemError {
  return new ProblemError('invalid_request', { errors: error.violations });
}

function relationSlotAddress(
  subject: string,
  property: string,
  release: Release,
  input: { target?: string; sameAs?: string; key?: string },
): string {
  const fail = (pointers: string[]) =>
    new SubjectInputError(pointers.map((pointer) => ({ pointer: `/${pointer}`, code: 'invalid_format' as const })));
  const relation = release.properties[property]?.relation;
  const targetSlot = isRelationProperty(release, property) && relationHasTargetSlot(property, relation);
  if (input.target !== undefined && input.sameAs !== undefined) throw fail(['target', 'sameAs']);
  if (!targetSlot && (input.target !== undefined || input.sameAs !== undefined || input.key !== undefined))
    throw fail([input.target !== undefined ? 'target' : input.sameAs !== undefined ? 'sameAs' : 'key']);
  if (input.target !== undefined && routeOf(input.target) === null) throw fail(['target']);
  if (input.sameAs !== undefined && !/^[A-Za-z][A-Za-z0-9+.-]*:[^\s]+$/.test(input.sameAs)) throw fail(['sameAs']);
  if (input.key !== undefined && (input.target === undefined || !relation?.slotKey || routeOf(input.key) === null))
    throw fail(['key']);
  return relationSlotForApi(subject, property, relation, input);
}

type CommandAuthorizer = (resource: Resource, denied: () => Error) => Promise<CommandAuthorization>;

async function authorizeSemanticWrite(input: {
  access: Access;
  actor: AccountActor;
  action: string;
  anchor: AuthorizationAnchor;
  pool: Pool;
  deadline: number;
  targetPartition: number;
  authorizeCommand: CommandAuthorizer;
  denied: () => Error;
}): Promise<CommandAuthorization> {
  if (partitionOf(input.anchor.resource.route) === input.targetPartition)
    return input.authorizeCommand(input.anchor.resource, input.denied);
  return resourceAuthorization({
    access: input.access,
    actor: input.actor,
    action: input.action,
    anchor: input.anchor,
    context: { pool: input.pool, deadline: input.deadline, partition: input.targetPartition },
  });
}

function moderationError(error: unknown): never {
  if (error instanceof SubjectInputError) throw invalidSubjectInput(error);
  if (error instanceof ModerationSubjectNotFoundError) throw new ProblemError('not_found');
  if (error instanceof ModerationConflictError) throw new ProblemError('conflict');
  if (error instanceof SubjectAccessDeniedError || error instanceof GrantDeniedError)
    throw new ProblemError('forbidden');
  throw error;
}

function subjectRoutes(
  app: ReturnType<typeof createApp>,
  {
    pool,
    routeKey,
    tokens,
    access,
    clock,
    viewerActionBindings,
    reading,
    checkIntroduction,
    claimBookDetailAdmission,
    collectionSubjects,
  }: SubjectRouteDependencies,
) {
  const { AdoptionBody, adoptionResponse } = adoptionSchemas();
  async function managedReader(actor: Actor, deadline: number) {
    await admitGroup({ pool, access, actor, deadline, clock, group: 'collections', clientAction: 'collection:read' });
    const reader = collectionSubjects?.();
    if (!reader) throw new ProblemError('not_found');
    return reader;
  }
  const subjectReading = reading ?? nativeSubjectReadingApplication();
  const writeSlots = httpWriteSessions(pool);
  // Only a queue hint. Leave preflight and invalid-key errors in the
  // original order and derive the actual target in the admitted command.
  function queuedHome(actor: Actor, type: string, header: string) {
    if (actor.kind !== 'account' || type !== 'schema:Book') return;
    try {
      return partitionOf(subjectRoute(routeKey, actor.accountId, idempotencyKeyOf(header)));
    } catch (error) {
      if (!(error instanceof ProblemError && error.code === 'invalid_request')) throw error;
    }
  }
  const pendingDetails = isInstalledSubjectReadingApplication(subjectReading) ? new PendingSubjectDetails() : undefined;

  const bookPages = new WeakMap<Access, PublicBookDetails>();

  // Prepare the same Subject read policy once for the visible candidate set.
  // Each native summary snapshot still verifies its own IDs and current grants.
  function relatedAuthorization(
    actor: Actor,
    authorize: (resource: Resource, permit?: AdmissionYield) => Promise<AccessCheck>,
    admission: Admission,
    job: JobContext,
    permit: AdmissionYield,
  ) {
    const installed = access();
    return summaryAuthorization(
      async (id, batch) => {
        const route = routeOf(id)!;
        return authorize({ route, id, eligibility: relatedReadEligibility({ route, id }, batch) }, permit);
      },
      canBatchSummaryDecisions({ access: installed })
        ? () =>
            admission.prepare(
              job,
              () => prepareSummaryDecisions({ pool, access: installed, actor, deadline: job.deadline }),
              permit,
            )
        : undefined,
    );
  }

  const contributionAuthorization = createContributionAuthorization(pool, access);
  const nativeCreationEntry = (
    resource: Resource,
    type: string,
    accountId: string,
    subject: string,
    revision: number,
  ) => ({
    resource,
    type,
    creator: accountId,
    creation: {
      async validate(client: CommandTransaction, candidate: Readonly<Resource>): Promise<boolean> {
        const command = currentCommand(client);
        if (
          candidate.route !== resource.route ||
          candidate.id !== resource.id ||
          command.basis?.actorAccountId !== accountId ||
          command.authorization?.mode !== 'execute'
        )
          return false;
        if (matchesEnrolledSubjectBirth(client, subject, revision, type, candidate)) return true;
        if (type === 'semantic.subject') {
          const result = await client.query(
            `SELECT 1 FROM semantic.subject s
             JOIN semantic.revision r ON r.route=s.route AND r.subject_id=s.subject_id AND r.revision=1
               AND r.recorded_transaction_id=s.recorded_transaction_id AND r.kind='create'
             WHERE s.route=$1 AND s.subject_id=$2 AND s.recorded_transaction_id=$3::uuid`,
            [resource.route, subject, command.transactionId],
          );
          return result.rows.length === 1;
        }
        const result = await client.query(
          `SELECT 1 FROM semantic.revision r
           WHERE r.route=$1 AND r.subject_id=$2 AND r.revision=$3
             AND r.kind IN ('create','propose','terms') AND r.recorded_transaction_id=$4::uuid`,
          [resource.route, subject, revision, command.transactionId],
        );
        return result.rows.length === 1;
      },
    },
  });
  // Match the missing-anchor error before the dynamic Subject route. This is not a callable operation.
  app.get('/v1/subjects/graph', { detail: { hide: true, ...{ 'x-exposure': 'public' } } }, () => {
    throw new ProblemError('invalid_request', { errors: [{ pointer: '/id', code: 'required' }] });
  });
  return subjectCountRoute(app, { pool, access, routeKey, clock, nativeCreationEntry, candidateError })
    .post(
      '/v1/subjects',
      {
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: ItemInputSchema,
        response: {
          201: withHeaders(itemResponse(), { [SESSION_HEADER]: t.String(), location: t.String(), etag: t.String() }),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          422: problemSchema('idempotency_conflict'),
          500: problemSchema('internal_error'),
          503: problemSchema(
            'semantic_not_ready',
            'overloaded',
            'partition_unavailable',
            'transaction_retry_exhausted',
            'deadline_exceeded',
          ),
        },
        detail: {
          operationId: 'subject.create',
          [nativeWritePreflight]: true,
          'x-exposure': 'public',
          'x-action': 'subject:create',
          'x-resource-types': ['semantic.subject', 'semantic.revision'],
          'x-authority-resource-types': ['semantic.context'],
          'x-authority-resource-id': GLOBAL_CONTEXT,
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ body, headers, actor, request, runWritePreflight, admission, job, session, set }) => {
        try {
          const home = queuedHome(actor, body.type, headers[IDEMPOTENCY_HEADER]);
          const result = await runSubjectCreation(
            admission,
            job,
            body.type,
            writeSlots,
            async (permit, conflict) => {
              await runWritePreflight(request);
              if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
              const account: AccountActor = actor;
              const active = await effectiveRelease(pool, GLOBAL_CONTEXT, true, job.deadline);
              if (!active) throw new ProblemError('semantic_not_ready');
              const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
              const target = subjectTarget(routeKey, account.accountId, key);
              const firstRevision = revisionResource(target.id, 1);
              const creation = nativeCreationEntry(target, 'semantic.subject', account.accountId, target.id, 1);
              const manifest = createResourceCreationManifest([
                creation,
                nativeCreationEntry(firstRevision, 'semantic.revision', account.accountId, target.id, 1),
              ]);
              const installed = access();
              const authorization = parentCreationAuthorization({
                access: installed,
                actor: account,
                action: 'subject:create',
                parent: globalContextAnchor,
                context: { pool, deadline: job.deadline, resource: target, creation: creation.creation, manifest },
              });
              if (body.type === 'schema:Book') offerSubjectPreparation(authorization, installed, account, pool);
              return createSubject(pool, {
                routeKey,
                actor: account,
                target,
                idempotencyKey: key,
                digest: requestDigest('subject.create', account, body),
                item: body,
                release: active,
                authorization,
                deadline: job.deadline,
                clock,
                ...(body.type === 'schema:Book' && {
                  async waitForContentionRetry(wait: () => Promise<void>) {
                    conflict();
                    try {
                      await permit(wait, { reserveReturn: true });
                    } catch (error) {
                      // The executor already classifies an expired retry using its original attempt.
                      if (
                        job.signal.aborted ||
                        Date.now() < job.deadline ||
                        !(error instanceof ProblemError && error.code === 'overloaded')
                      )
                        throw error;
                    }
                  },
                }),
              });
            },
            home,
          );
          session.record(result.component);
          set.status = 201;
          set.headers.location = `/v1/subjects/${result.subject.id}`;
          set.headers.etag = `"${result.subject.revision}"`;
          // A receipt stored as JSONB can reorder keys inside otherwise identical item values.
          const subject = JSON.parse(canonicalize(result.subject)!) as typeof result.subject;
          return { subject };
        } catch (error) {
          if (error instanceof HistoryReceiptTooLargeError)
            throw new ProblemError('invalid_request', {
              detail: 'The complete Subject creation response exceeds the 64 KiB receipt limit.',
              errors: [{ pointer: '', code: 'out_of_range' }],
            });
          if (error instanceof SubjectInputError) throw invalidSubjectInput(error);
          if (error instanceof SubjectAccessDeniedError || error instanceof GrantDeniedError)
            throw new ProblemError('forbidden');
          if (error instanceof AccountAgentLabelEditError)
            throw new ProblemError('forbidden', {
              detail: 'Account agent labels are controlled by the account display name.',
              errors: [{ pointer: '/labels', code: 'unsupported' }],
            });
          if (error instanceof AccountAgentWriteDeniedError)
            throw new ProblemError('forbidden', {
              detail: `Only the account may state facts about this unverified account agent (${error.subject}).`,
            });
          throw error;
        }
      },
    )
    .patch(
      '/v1/subjects/:id/terms',
      {
        params: t.Object({ id: t.String() }),
        headers: t.Object({
          [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }),
          'if-match': t.String(),
        }),
        body: TermsPatchSchema,
        response: {
          200: withHeaders(TermsResultSchema, { [SESSION_HEADER]: t.String(), etag: t.String() }),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          412: problemSchema('precondition_failed'),
          422: problemSchema('idempotency_conflict'),
          503: problemSchema('overloaded', 'partition_unavailable', 'transaction_retry_exhausted', 'deadline_exceeded'),
        },
        detail: {
          operationId: 'subject.terms',
          'x-exposure': 'public',
          'x-action': 'statement:propose',
          'x-resource-types': ['semantic.revision', 'semantic.context'],
          'x-authority-resource-types': ['semantic.context'],
          'x-authority-resource-id': GLOBAL_CONTEXT,
          security: [{ bearerAuth: [] }],
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
        },
      },
      async ({ params, body, headers, actor, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const route = routeOf(params.id);
        if (route === null) throw new ProblemError('not_found');
        try {
          const expectedRevision = termRevision(headers['if-match']);
          const anchor = revisionResource(params.id, expectedRevision + 1);
          const entry = nativeCreationEntry(
            anchor,
            'semantic.revision',
            actor.accountId,
            params.id,
            expectedRevision + 1,
          );
          const authorization = parentCreationAuthorization({
            access: access(),
            actor,
            action: 'statement:propose',
            parent: globalContextAnchor,
            context: {
              pool,
              deadline: job.deadline,
              resource: anchor,
              creation: entry.creation,
              manifest: createResourceCreationManifest([entry]),
            },
          });
          const noEffectAuthorization = resourceAuthorization({
            access: access(),
            actor,
            action: 'statement:propose',
            anchor: globalContextAnchor,
            context: { pool, deadline: job.deadline, partition: partitionOf(route) },
          });
          const result = await admission.run('normal', job, () =>
            correctTerms(pool, {
              subject: params.id,
              expectedRevision,
              patch: body,
              actor,
              authorization,
              noEffectAuthorization,
              prepareSubject: () =>
                accessCheck(
                  access(),
                  actor,
                  'subject:read',
                  { route, id: params.id, eligibility: subjectReadEligibility({ route, id: params.id }) },
                  { pool, deadline: job.deadline },
                ),
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              digest: requestDigest('subject.terms', actor, { subject: params.id, expectedRevision, body }),
              routeKey,
              deadline: job.deadline,
              clock,
            }),
          );
          session.record(result.component);
          set.headers.etag = `"${result.revision}"`;
          return { subject: result.subject, revision: result.revision };
        } catch (error) {
          if (error instanceof StaleTermsRevisionError) throw new ProblemError('precondition_failed');
          if (error instanceof TermChangeLimitError)
            throw new ProblemError('invalid_request', { errors: error.violations, detail: error.message });
          return candidateError(error);
        }
      },
    )
    .post(
      customMethod('/v1/subjects', 'merge'),
      {
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: t.Object(
          {
            subjects: t.Array(t.String({ format: 'uuid' }), { minItems: 2, maxItems: 2 }),
            expectedIdentity: t.Optional(ReviewedPersonExpectationSchema),
          },
          { additionalProperties: false },
        ),
        response: {
          202: withHeaders(
            t.Object(
              {
                operation: t.Object({ id: t.String({ format: 'uuid' }) }, { additionalProperties: false }),
              },
              { additionalProperties: false },
            ),
            { [SESSION_HEADER]: t.String(), location: t.String() },
          ),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          409: problemSchema('conflict', 'identity_group_overflow'),
          422: problemSchema('idempotency_conflict'),
          503: problemSchema(
            'semantic_not_ready',
            'overloaded',
            'partition_unavailable',
            'atomic_guard_unavailable',
            'transaction_retry_exhausted',
            'deadline_exceeded',
          ),
        },
        detail: {
          operationId: 'subject.merge',
          'x-exposure': 'gate:subject_identity',
          'x-action': 'subject:merge',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ body, headers, actor, authorizeCommand, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        if (body.expectedIdentity && !validReviewedPersonExpectation(body.subjects, body.expectedIdentity))
          throw new ProblemError('invalid_request');
        const active = await activeRelease(pool);
        if (!active) throw new ProblemError('semantic_not_ready');
        const [, redirected] = [...body.subjects].sort();
        const commandRoute = routeOf(redirected!);
        // The admission and the redirect run on different native partitions; each needs its own authorization.
        const authorizationAt = (targetPartition: number) =>
          authorizeSemanticWrite({
            access: access(),
            actor,
            action: 'subject:merge',
            anchor: globalContextAnchor,
            pool,
            deadline: job.deadline,
            targetPartition,
            authorizeCommand,
            denied: () => new SubjectAccessDeniedError(),
          });
        const authorization = await authorizationAt(commandRoute === null ? 0 : partitionOf(commandRoute));
        try {
          const { component, ...result } = await admission.run('normal', job, () =>
            admitMergeSubjects(pool, {
              subjects: body.subjects,
              ...(body.expectedIdentity
                ? { expectedIdentity: body.expectedIdentity, routeKey }
                : { expectedIdentity: undefined }),
              actor,
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              digest: requestDigest('subject.merge', actor, body),
              release: active,
              authorization,
              authorizationFor: authorizationAt,
              deadline: job.deadline,
              clock,
            }),
          );
          session.record(component);
          set.status = 202;
          set.headers.location = `/v1/subjectIdentityOperations/${result.operation.id}`;
          return result;
        } catch (error) {
          return candidateError(error);
        }
      },
    )
    .get(
      '/v1/subjectIdentityOperations/:id',
      {
        params: t.Object({ id: t.String({ format: 'uuid' }) }),
        response: {
          200: t.Object(
            {
              operation: t.Union([
                t.Object({ id: t.String({ format: 'uuid' }), done: t.Literal(false) }, { additionalProperties: false }),
                t.Object(
                  {
                    id: t.String({ format: 'uuid' }),
                    done: t.Literal(true),
                    result: t.Object(
                      {
                        survivor: t.String({ format: 'uuid' }),
                        redirected: t.String({ format: 'uuid' }),
                        revision: t.Integer({ minimum: 2 }),
                      },
                      { additionalProperties: false },
                    ),
                  },
                  { additionalProperties: false },
                ),
              ]),
            },
            { additionalProperties: false },
          ),
          401: unauthorized(),
          404: problemSchema('not_found'),
          503: problemSchema('overloaded', 'partition_unavailable', 'deadline_exceeded'),
        },
        detail: {
          operationId: 'subject_identity_operation.get',
          'x-exposure': 'gate:subject_identity',
          'x-action': 'subject:merge',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params, actor, admission, job }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const mergeGrant = await accessCheck(
          access(),
          actor,
          'subject:merge',
          { route: 0, id: GLOBAL_CONTEXT },
          { pool, deadline: job.deadline },
        );
        const conceal = () => {
          throw new ProblemError('not_found');
        };
        try {
          // Discover the immutable tuple without disclosing it; accessCheck prepares through the pool, so every
          // preparation runs outside the transaction that consumes it.
          const discovered = await admission.run('normal', job, () =>
            withReadTransaction(pool, (tx) => observeSubjectIdentityOperation(tx, params.id), job.deadline),
          );
          if (!discovered) return conceal();
          const reads: { subject: string; route: number; readable: AccessCheck }[] = [];
          for (const subject of [discovered.original, discovered.terminal]) {
            const route = routeOf(subject);
            if (route === null) return conceal();
            const readable = await accessCheck(
              access(),
              actor,
              'subject:read',
              { route, id: subject, eligibility: subjectReadEligibility({ route, id: subject }) },
              { pool, deadline: job.deadline },
            );
            reads.push({ subject, route, readable });
          }
          // One final read transaction consumes merge authority, both reads, visibility and the current observation.
          const observed = await admission.run('normal', job, () =>
            withReadTransaction(
              pool,
              async (tx) => {
                if (!(await mergeGrant(tx))) return null;
                const current = await observeSubjectIdentityOperation(tx, params.id);
                if (!current || current.original !== discovered.original || current.terminal !== discovered.terminal)
                  return null;
                for (const { subject, route, readable } of reads) {
                  if (!(await readable(tx))) return null;
                  const visible = await readVisibility.run(tx, { route, subject_id: subject });
                  if (visible?.visibility !== 'visible') return null;
                }
                return current;
              },
              job.deadline,
            ),
          );
          if (!observed) return conceal();
          return { operation: observed.operation };
        } catch (error) {
          if (error instanceof GrantDeniedError) return conceal();
          return candidateError(error);
        }
      },
    )
    .get(
      '/v1/subjects/previews',
      {
        query: t.Object(
          {
            ids: t.String({ minLength: 36, maxLength: 37 * previewSubjectsLimit - 1 }),
            artworkStatement: t.Optional(t.String({ format: 'uuid' })),
          },
          { additionalProperties: false },
        ),
        response: {
          200: t.Object(
            {
              previews: t.Array(
                t.Object(
                  {
                    original: t.String({ format: 'uuid' }),
                    summary: SubjectSummarySchema,
                    typeLabel: t.String(),
                    artwork: t.Array(
                      t.Object(
                        {
                          role: t.Unsafe<(typeof artworkRoles)[number]>(
                            t.Union(artworkRoles.map((role) => t.Literal(role))),
                          ),
                          cover: t.Object(
                            { ...CoverSummarySchema.anyOf[0].properties, statement: t.String({ format: 'uuid' }) },
                            { additionalProperties: false },
                          ),
                        },
                        { additionalProperties: false },
                      ),
                      { maxItems: artworkLimit },
                    ),
                  },
                  { additionalProperties: false },
                ),
                { maxItems: previewSubjectsLimit },
              ),
            },
            { additionalProperties: false },
          ),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          503: problemSchema('dependency_unavailable', 'overloaded', 'partition_unavailable', 'deadline_exceeded'),
        },
        detail: {
          operationId: 'subject.previews',
          [requiresNativeAdmission]: true,
          'x-exposure': 'public',
          'x-action': 'subject:read',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ query, admission, job, actor, set, request }) => {
        set.headers['cache-control'] = 'private, no-store';
        const ids = query.ids.split(',');
        if (query.artworkStatement && ids.length !== 1)
          throw new ProblemError('invalid_request', { errors: [{ pointer: '/ids', code: 'invalid_format' }] });
        if (
          ids.length > previewSubjectsLimit ||
          ids.some((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))
        )
          throw new ProblemError('invalid_request', { errors: [{ pointer: '/ids', code: 'invalid_format' }] });
        const languages = languageRanges(request.headers.get('accept-language'));
        return admission.run('normal', job, async () => {
          const artwork = new Map<string, SubjectPreviewDetails>();
          const read = await readCurrentSubjectSummaries(
            { pool, access: access(), actor, routeKey, deadline: job.deadline },
            ids.filter((id) => routeOf(id) !== null),
            {
              languages,
              artwork,
              ...(query.artworkStatement ? { artworkTarget: { statement: query.artworkStatement } } : {}),
            },
          );
          await read.verify();
          requireLiveJob(job);
          const previews = [...read.summaries].flatMap(([original, summary]) => {
            const details = summary && artwork.get(summary.id);
            return summary && details ? [{ original, summary, ...details }] : [];
          });
          return { previews };
        });
      },
    )
    .get(
      '/v1/subjects/isbn',
      {
        query: t.Object({ isbn: t.String({ pattern: '^97[89][0-9]{10}$' }) }, { additionalProperties: false }),
        response: {
          200: t.Object({
            complete: t.Boolean(),
            editions: t.Array(t.Object({ id: t.String({ format: 'uuid' }), label: t.String() }), {
              maxItems: MAX_ISBN_EDITIONS,
            }),
          }),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          503: problemSchema(
            'semantic_not_ready',
            'overloaded',
            'partition_unavailable',
            'transaction_retry_exhausted',
            'deadline_exceeded',
          ),
        },
        detail: {
          operationId: 'subject.lookup_isbn',
          [requiresNativeAdmission]: true,
          'x-exposure': 'public',
          'x-action': 'subject:read',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ query, admission, job, set, request }) => {
        set.headers['cache-control'] = 'no-store';
        if (!isNormalizedEditionIsbn(query.isbn))
          throw new ProblemError('invalid_request', { errors: [{ pointer: '/isbn', code: 'invalid_format' }] });
        const languages = languageRanges(request.headers.get('accept-language'));
        const result = await admission.run('normal', job, () =>
          readIsbnEditions(
            { pool, access: access(), routeKey },
            { isbn: query.isbn, languages, deadline: job.deadline },
          ),
        );
        requireLiveJob(job);
        return result;
      },
    )
    .get(
      '/v1/subjects/:id',
      {
        params: t.Object({ id: t.String() }),
        query: t.Object({
          context: t.Optional(EditorialBodyContext),
          language: t.Optional(t.String()),
          subjectOwner: t.Optional(t.Literal('library')),
          includeViewerActions: t.Optional(t.Boolean()),
          includeCountMaintenance: t.Optional(t.Boolean()),
          includeDocuments: t.Optional(t.Boolean()),
          selectedSynopsis: t.Optional(t.String({ maxLength: 2048 })),
          reviewIdentitySource: t.Optional(
            t.Union([
              t.Literal('bangumi'),
              t.Literal('vndb'),
              t.Literal('bangumi_cross_media'),
              t.Literal('vndb_cross_media'),
            ]),
          ),
          reviewIdentityExternalId: t.Optional(t.String({ maxLength: 255 })),
        }),
        response: {
          200: withHeaders(readResponse(), { [SESSION_HEADER]: t.String(), etag: t.String(), ...cacheControl }),
          308: withHeaders(redirectResponse, { location: t.String() }),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden', 'platform_closed'),
          404: problemSchema('not_found'),
          409: problemSchema('conflict'),
          503: problemSchema(
            'semantic_not_ready',
            'dependency_unavailable',
            'partition_unavailable',
            'overloaded',
            'deadline_exceeded',
          ),
        },
        detail: {
          operationId: 'subject.get',
          [requiresNativeAdmission]: true,
          'x-exposure': 'public',
          'x-action': 'subject:read',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ params, query, actor, authorize, admission, job, session, set, request }) => {
        if (query.selectedSynopsis !== undefined) set.headers['cache-control'] = 'private, no-store';
        const selectedSynopsis =
          query.selectedSynopsis === undefined ? undefined : parseSelectedSynopsis(query.selectedSynopsis);
        if (query.selectedSynopsis !== undefined && !selectedSynopsis) throw new ProblemError('invalid_request');
        if (
          selectedSynopsis &&
          (routeOf(selectedSynopsis.statement) !== routeOf(params.id) ||
            routeOf(selectedSynopsis.document) !== routeOf(params.id))
        )
          throw new ProblemError('invalid_request');
        if (
          selectedSynopsis &&
          (selectedSynopsis.context !== GLOBAL_CONTEXT ||
            selectedSynopsis.realm ||
            (query.context !== undefined && query.context !== GLOBAL_CONTEXT))
        )
          throw new ProblemError('conflict');
        const reviewIdentity =
          query.reviewIdentitySource !== undefined && query.reviewIdentityExternalId !== undefined
            ? { source: query.reviewIdentitySource, externalId: query.reviewIdentityExternalId }
            : undefined;
        if (
          (query.reviewIdentitySource !== undefined || query.reviewIdentityExternalId !== undefined) &&
          (!reviewIdentity || !isReviewedPersonSource(reviewIdentity))
        )
          throw new ProblemError('invalid_request');
        if (routeOf(params.id) === null) throw new ProblemError('not_found');
        const languages = languageRanges(request.headers.get('accept-language'), query.language);
        if (query.subjectOwner === 'library') {
          set.headers['cache-control'] = 'private, no-store';
          if (
            (query.context ?? GLOBAL_CONTEXT) !== GLOBAL_CONTEXT ||
            reviewIdentity ||
            selectedSynopsis ||
            query.includeViewerActions ||
            query.includeCountMaintenance ||
            query.includeDocuments
          )
            throw new ProblemError('invalid_request');
          const { active, row } = await admission.run('normal', job, async () => {
            const reader = await managedReader(actor, job.deadline);
            const active = await effectiveRelease(pool, GLOBAL_CONTEXT, false, job.deadline);
            if (!active) throw new ProblemError('semantic_not_ready');
            return { active, row: await reader.readCollectionSubject(actor, params.id, job.deadline) };
          });
          if (!row) throw new ProblemError('not_found');
          set.headers.etag = `"${row.revision}"`;
          try {
            return managedSubjectResponse(row, active.release, active.digest);
          } catch (error) {
            return candidateError(error);
          }
        }
        let bindings: ViewerActionBindings | undefined;
        if (query.includeViewerActions) {
          try {
            bindings = viewerActionBindings?.();
          } catch {
            bindings = undefined;
          }
        }
        const requestAccess = access();
        const observeMissingCheckpoint =
          request.headers.get('x-rezics-walk-subject-read') === 'source-scheme' && isImportCatalogueWalk();
        const ordinary =
          actor.kind === 'anonymous' &&
          (query.context === undefined || query.context === GLOBAL_CONTEXT) &&
          !request.headers.has(SESSION_HEADER) &&
          !query.includeViewerActions &&
          !query.includeCountMaintenance &&
          !query.includeDocuments &&
          !selectedSynopsis &&
          !reviewIdentity &&
          !observeMissingCheckpoint &&
          !readsPrivateStatements();
        let followUp =
          ordinary && claimBookDetailAdmission(admission, request.headers.get(BOOK_DETAIL_ADMISSION_HEADER), params.id);
        const key = JSON.stringify([params.id, languages]);
        let publicPage: PublicBookDetails | undefined;
        if (pendingDetails && ordinary && !session.components.length && key.length <= 1024) {
          const pages = bookPages.get(requestAccess) ?? new PublicBookDetails(pool);
          if (pages.available()) {
            bookPages.set(requestAccess, pages);
            publicPage = pages;
          }
        }
        const open = publicPage?.lookup(key, params.id, requestAccess, actor, job);
        const readDetail = async (onNativeStart?: () => void) => {
          const startedAt = Date.now();
          const permissionClock =
            actor.kind === 'anonymous' && (query.context ?? GLOBAL_CONTEXT) === GLOBAL_CONTEXT
              ? createSubjectDetailPermissionClock(pool, actor, params.id, job.deadline)
              : undefined;
          let preparedSummaryBatch: Promise<SubjectSummaryBatchAuthorizer> | undefined;
          const page = await subjectReading.readPage({
            runtime: {
              pool,
              access: requestAccess,
              actor,
              routeKey,
              deadline: job.deadline,
              clock,
            },
            subject: params.id,
            context: query.context ?? GLOBAL_CONTEXT,
            languages,
            authorization: {
              prepareDetail: (id, permit) =>
                prepareSubjectDetailCheck(
                  { route: routeOf(id)!, id },
                  actor.kind === 'account' && (query.context ?? GLOBAL_CONTEXT) === GLOBAL_CONTEXT,
                  (resource) => authorize(resource, permit),
                  permissionClock,
                ),
              prepareSummary: (id, related, permit) => {
                const route = routeOf(id)!;
                const resource = { route, id };
                return authorize({ ...resource, eligibility: relatedReadEligibility(resource, related) }, permit);
              },
              prepareSummaryBatch: () => {
                preparedSummaryBatch ??= (async () => {
                  const decisions = await withSubjectDetailPermissionClock(permissionClock, () =>
                    prepareReadDecisions(requestAccess, {
                      actor,
                      actions: new Set(['subject:read']),
                      context: { pool, deadline: job.deadline },
                    }),
                  );
                  const decide: SubjectSummaryBatchAuthorizer = async (
                    client,
                    ids,
                    eligibility = relatedReadDecisionEligibility(),
                  ) => {
                    const allowed = new Map<string, boolean>();
                    const routable = [...new Set(ids)].filter((id) => routeOf(id) !== null);
                    for (let offset = 0; offset < routable.length; offset += 200) {
                      const batch = routable.slice(offset, offset + 200);
                      const read = await decisions.decide(client, {
                        action: 'subject:read',
                        resourceType: 'semantic.subject',
                        ids: batch,
                        eligibility,
                      });
                      for (const id of batch) allowed.set(id, read[id]?.allowed === true);
                    }
                    return allowed;
                  };
                  const native = anonymousSubjectRead(decisions);
                  return native ? Object.assign(decide, { anonymousSubjectRead: native }) : decide;
                })();
                return preparedSummaryBatch;
              },
            },
            runNative: (read) => {
              const stage = followUp ? 'continuation' : 'entry';
              followUp = false;
              return admission.run(
                'normal',
                job,
                (permit) => {
                  onNativeStart?.();
                  return read(permit);
                },
                stage,
              );
            },
            readAs: (read) => readStatementAs(pool, access(), actor, job.deadline, read),
            seen: [...session.components],
            observeMissingCheckpoint,
            ...(selectedSynopsis ? { selectedSynopsis } : {}),
            ...(reviewIdentity ? { reviewIdentity } : {}),
            ...(query.includeViewerActions ? { includeViewerActions: true } : {}),
            ...(query.includeCountMaintenance ? { includeCountMaintenance: true } : {}),
            ...(query.includeDocuments ? { includeDocuments: true } : {}),
            ...(bindings ? { viewerActionBindings: bindings } : {}),
          });
          publicPage?.retain(key, startedAt, page, request);
          return page;
        };
        const observed = open && (await open(admission, followUp ? 'continuation' : 'entry'));
        // The sealed observation spent its permit and any continuation. A
        // changed input must fund a new read with this caller's own job.
        if (open) followUp = false;
        const result =
          observed ??
          (pendingDetails && ordinary && !followUp
            ? await pendingDetails.read(requestAccess, key, admission, job, readDetail)
            : await readDetail());
        if (result.kind === 'published') {
          requireLiveJob(job);
          session.record(result.anchor);
          set.headers.etag = `"${result.revision}"`;
          set.headers['cache-control'] = 'no-cache';
          // The complete encoded body passed readResponse before retention.
          return new Response(result.encoded, {
            headers: { 'content-type': 'application/json' },
          }) as unknown as SubjectReadResponse;
        }
        if (result.kind === 'not-found') throw new ProblemError('not_found');
        if (result.kind === 'redirect') {
          set.status = 308;
          set.headers.location = `/v1/subjects/${result.to}${new URL(request.url).search}`;
          return { redirect: { from: result.from, to: result.to } };
        }
        requireLiveJob(job);
        for (const anchor of result.anchors) session.record(anchor);
        set.headers.etag = `"${result.revision}"`;
        set.headers['cache-control'] = result.private ? 'private, no-store' : 'no-cache';
        if (pendingDetails && !ordinary) closePublicInverseVisit(request, actor, params.id, query.context);
        return result.answer as SubjectReadResponse;
      },
    )
    .post(
      customMethod('/v1/subjects/:id', 'hide'),
      {
        params: t.Object({ id: t.String() }),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: ReasonModerationBody,
        response: {
          200: withHeaders(visibilityResponse, { [SESSION_HEADER]: t.String() }),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          409: problemSchema('conflict'),
          422: problemSchema('idempotency_conflict'),
          503: problemSchema('overloaded', 'partition_unavailable', 'transaction_retry_exhausted', 'deadline_exceeded'),
        },
        detail: {
          operationId: 'subject.hide',
          'x-exposure': 'public',
          'x-action': 'moderation:hide',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params, body, headers, actor, authorizeCommand, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const route = routeOf(params.id);
        if (route === null) throw new ProblemError('not_found');
        const target = await admission.run('normal', job, () => readSubjectVisibility(pool, params.id));
        if (!target) throw new ProblemError('not_found');
        const authorization = await authorizeSemanticWrite({
          access: access(),
          actor,
          action: 'moderation:hide',
          anchor: globalContextAnchor,
          pool,
          deadline: job.deadline,
          targetPartition: partitionOf(route),
          authorizeCommand,
          denied: () => new SubjectAccessDeniedError(),
        });
        try {
          const result = await admission.run('normal', job, () =>
            moderateSubject(pool, {
              actor,
              subject: params.id,
              action: 'hide',
              body,
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              digest: requestDigest('subject.hide', actor, { subject: params.id, body }),
              authorization,
              deadline: job.deadline,
              clock,
            }),
          );
          session.record(result.component);
          return {
            subject: result.subject,
            visibility: result.visibility,
            security_revision: result.security_revision,
          };
        } catch (error) {
          return moderationError(error);
        }
      },
    )
    .post(
      customMethod('/v1/subjects/:id', 'takedown'),
      {
        params: t.Object({ id: t.String() }),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: TakedownModerationBody,
        response: {
          200: withHeaders(visibilityResponse, { [SESSION_HEADER]: t.String() }),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          409: problemSchema('conflict'),
          422: problemSchema('idempotency_conflict'),
          503: problemSchema('overloaded', 'partition_unavailable', 'transaction_retry_exhausted', 'deadline_exceeded'),
        },
        detail: {
          operationId: 'subject.take_down',
          'x-exposure': 'public',
          'x-action': 'moderation:takedown',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params, body, headers, actor, authorizeCommand, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const route = routeOf(params.id);
        if (route === null) throw new ProblemError('not_found');
        const target = await admission.run('normal', job, () => readSubjectVisibility(pool, params.id));
        if (!target) throw new ProblemError('not_found');
        const authorization = await authorizeSemanticWrite({
          access: access(),
          actor,
          action: 'moderation:takedown',
          anchor: globalContextAnchor,
          pool,
          deadline: job.deadline,
          targetPartition: partitionOf(route),
          authorizeCommand,
          denied: () => new SubjectAccessDeniedError(),
        });
        try {
          const result = await admission.run('normal', job, () =>
            moderateSubject(pool, {
              actor,
              subject: params.id,
              action: 'take_down',
              body,
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              digest: requestDigest('subject.take_down', actor, { subject: params.id, body }),
              authorization,
              deadline: job.deadline,
              clock,
            }),
          );
          session.record(result.component);
          return {
            subject: result.subject,
            visibility: result.visibility,
            security_revision: result.security_revision,
          };
        } catch (error) {
          return moderationError(error);
        }
      },
    )
    .post(
      customMethod('/v1/subjects/:id', 'restore'),
      {
        params: t.Object({ id: t.String() }),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: ReasonModerationBody,
        response: {
          200: withHeaders(visibilityResponse, { [SESSION_HEADER]: t.String() }),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          409: problemSchema('conflict'),
          422: problemSchema('idempotency_conflict'),
          503: problemSchema('overloaded', 'partition_unavailable', 'transaction_retry_exhausted', 'deadline_exceeded'),
        },
        detail: {
          operationId: 'subject.restore',
          'x-exposure': 'public',
          'x-action': 'moderation:takedown',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params, body, headers, actor, authorizeCommand, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        if (routeOf(params.id) === null) throw new ProblemError('not_found');
        const target = await admission.run('normal', job, () => readSubjectVisibility(pool, params.id));
        if (!target) throw new ProblemError('not_found');
        const authorization = await authorizeSemanticWrite({
          access: access(),
          actor,
          action: 'moderation:takedown',
          anchor: globalContextAnchor,
          pool,
          deadline: job.deadline,
          targetPartition: partitionOf(routeOf(params.id)!),
          authorizeCommand,
          denied: () => new SubjectAccessDeniedError(),
        });
        try {
          const result = await admission.run('normal', job, () =>
            moderateSubject(pool, {
              actor,
              subject: params.id,
              action: 'restore',
              body,
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              digest: requestDigest('subject.restore', actor, { subject: params.id, body }),
              authorization,
              deadline: job.deadline,
              clock,
            }),
          );
          session.record(result.component);
          return {
            subject: result.subject,
            visibility: result.visibility,
            security_revision: result.security_revision,
          };
        } catch (error) {
          return moderationError(error);
        }
      },
    )
    .post(
      '/v1/subjects/:id/candidates',
      {
        params: t.Object({ id: t.String() }),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: t.Object({ statement: t.Any() }, { additionalProperties: false }),
        response: {
          201: withHeaders(t.Object({ candidate: t.String({ format: 'uuid' }), revision: t.Integer({ minimum: 1 }) }), {
            [SESSION_HEADER]: t.String(),
          }),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          422: problemSchema('idempotency_conflict'),
          503: problemSchema(
            'semantic_not_ready',
            'overloaded',
            'partition_unavailable',
            'transaction_retry_exhausted',
            'deadline_exceeded',
          ),
        },
        detail: {
          operationId: 'subject.propose',
          'x-exposure': 'public',
          'x-action': 'statement:propose',
          'x-resource-types': ['semantic.revision', 'semantic.context'],
          'x-authority-resource-types': ['semantic.context'],
          'x-authority-resource-id': GLOBAL_CONTEXT,
          security: [{ bearerAuth: [] }],
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
        },
      },
      async ({ params, body, headers, actor, authorizeCommand, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const subjectRoute = routeOf(params.id);
        if (subjectRoute === null) throw new ProblemError('not_found');
        const property = (body.statement as { property?: { id?: unknown } }).property?.id;
        const owner = typeof property === 'string' ? termContext(property) : null;
        let active = await effectiveRelease(pool, GLOBAL_CONTEXT, true);
        // A Context's relation type is proposed with the release that Context sees.
        if (active && owner && !Object.hasOwn(active.release.properties, property as string))
          active = await effectiveRelease(pool, owner, true);
        if (!active) throw new ProblemError('semantic_not_ready');
        // Rebuild the entire declaration and authorization after a native revision collision.
        // A serialization retry inside runCommand also reaches the same body check.
        for (;;) {
          requireAccessDeadline(job.deadline);
          const current = await withReadTransaction(pool, async (client) => {
            await readPartition(client, partitionOf(subjectRoute));
            const result = await client.query<{ revision: number }>(
              `SELECT revision FROM semantic.revision WHERE route=$1 AND subject_id=$2
             ORDER BY revision DESC LIMIT 1`,
              [subjectRoute, params.id],
            );
            return result.rows[0]?.revision;
          });
          if (current === undefined) throw new ProblemError('not_found');
          const nextRevision = current + 1;
          const anchor = revisionResource(params.id, nextRevision);
          const manifest = createResourceCreationManifest([
            nativeCreationEntry(anchor, 'semantic.revision', actor.accountId, params.id, nextRevision),
          ]);
          const authorization = parentCreationAuthorization({
            access: access(),
            actor,
            action: 'statement:propose',
            parent: globalContextAnchor,
            context: {
              pool,
              deadline: job.deadline,
              resource: anchor,
              creation: nativeCreationEntry(anchor, 'semantic.revision', actor.accountId, params.id, nextRevision)
                .creation,
              manifest,
            },
          });
          try {
            const result = await admission.run('normal', job, async () => {
              const selectedArtwork = new Set<string>();
              if (isArtworkProperty(property)) {
                const artwork = new Map<string, SubjectPreviewDetails>();
                const media = (body.statement as { value?: { content?: unknown } }).value?.content;
                const read = await readCurrentSubjectSummaries(
                  { pool, access: access(), actor, routeKey, deadline: job.deadline },
                  [params.id],
                  { artwork, ...(typeof media === 'string' ? { artworkTarget: { media } } : {}) },
                );
                await read.verify();
                for (const choice of artwork.get(params.id)?.artwork ?? []) selectedArtwork.add(choice.cover.media);
              }
              // Do this before opening the Subject transaction. Only the command body consumes the
              // observation so an uncertain retry can still resolve its receipt after withdrawal.
              const introduction = isPostPlacement(property) ? aboutPostStatement(body.statement) : undefined;
              const cited =
                introduction && (await checkIntroduction(params.id, introduction, { actor, deadline: job.deadline }));
              return proposeStatement(pool, {
                routeKey,
                ...(introduction && cited ? { introduction: { subject: params.id, ...introduction } } : {}),
                subject: params.id,
                statement: body.statement,
                actor,
                idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
                digest: requestDigest('subject.propose', actor, { subject: params.id, body }),
                release: active,
                authorization,
                expectedRevision: nextRevision,
                selectedArtwork,
                deadline: job.deadline,
                clock,
              });
            });
            session.record(result.component);
            set.status = 201;
            return { candidate: result.candidate, revision: result.revision };
          } catch (error) {
            if (error instanceof StaleRevisionAuthorshipError) continue;
            return candidateError(error);
          }
        }
      },
    )
    .get(
      '/v1/subjects/:id/candidates/:candidate/lifecycle',
      {
        params: t.Object({ id: t.String(), candidate: t.String({ format: 'uuid' }) }),
        query: t.Object({ property: t.String({ minLength: 1, maxLength: 256 }) }, { additionalProperties: false }),
        response: {
          200: withHeaders(
            t.Object({
              subject: t.String({ format: 'uuid' }),
              candidate: t.String({ format: 'uuid' }),
              property: t.String(),
              viewer: t.Union([t.Literal('account'), t.Literal('anonymous')]),
              state: t.Union([t.Literal('available'), t.Literal('deleted')]),
              selected: t.Boolean(),
              actions: t.Union([
                t.Object({
                  state: t.Literal('available'),
                  operations: t.Array(t.Union([t.Literal('delete'), t.Literal('restore')]), { maxItems: 2 }),
                }),
                t.Object({ state: t.Literal('unavailable') }),
              ]),
            }),
            cacheControl,
          ),
          ...listingErrors(),
        },
        detail: {
          operationId: 'statement.read_lifecycle',
          'x-action': 'subject:read',
          'x-exposure': 'public',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ params, query, actor, authorize, admission, job, session, set }) => {
        const route = routeOf(params.id);
        if (route === null) throw new ProblemError('not_found');
        const resource = { route, id: params.id };
        const check = await authorize({ ...resource, eligibility: subjectReadEligibility(resource) });
        const propose = () =>
          accessCheck(access(), actor, 'statement:propose', globalContextAnchor.resource, {
            pool,
            deadline: job.deadline,
          });
        set.headers['cache-control'] = 'private, no-store';
        try {
          const { component, ...result } = await admission.run('normal', job, () =>
            readStatementAs(pool, access(), actor, job.deadline, () =>
              readContributionLifecycle(
                {
                  pool,
                  access: access(),
                  bindings: viewerActionBindings?.() ?? compileViewerActionBindings(app.routes, actionCatalogue(app)),
                  clock,
                  routeKey,
                },
                {
                  subject: params.id,
                  candidate: params.candidate,
                  property: query.property,
                  actor,
                  deadline: job.deadline,
                  authorize: check,
                  propose,
                },
              ),
            ),
          );
          session.record(component);
          return result;
        } catch (error) {
          if (error instanceof ContributionLifecycleNotFoundError) throw new ProblemError('not_found');
          return candidateError(error);
        }
      },
    )
    .delete(
      '/v1/subjects/:id/candidates/:candidate',
      {
        params: t.Object({ id: t.String(), candidate: t.String({ format: 'uuid' }) }),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: t.Optional(t.Object({}, { additionalProperties: false })),
        response: {
          200: withHeaders(
            t.Object({
              subject: t.String({ format: 'uuid' }),
              candidate: t.String({ format: 'uuid' }),
              deleted: t.Boolean(),
            }),
            {
              [SESSION_HEADER]: t.String(),
            },
          ),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          409: problemSchema('conflict'),
          422: problemSchema('idempotency_conflict'),
          503: problemSchema(
            'semantic_not_ready',
            'overloaded',
            'partition_unavailable',
            'transaction_retry_exhausted',
            'deadline_exceeded',
          ),
        },
        detail: {
          operationId: 'statement.delete',
          'x-exposure': 'public',
          'x-action': 'statement:delete',
          'x-resource-types': ['semantic.revision'],
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params, headers, body: _body, actor, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const route = routeOf(params.id);
        if (route === null || routeOf(params.candidate) !== route) throw new ProblemError('not_found');
        const located = await admission.run('normal', job, () =>
          withBoundedReadConnection(pool, job.deadline, (client) =>
            readContributionLifecycleLocator.run(client, {
              route,
              subject_id: params.id,
              candidate_id: params.candidate,
            }),
          ),
        );
        if (!located) throw new ProblemError('not_found');
        const resource = contributionAuthorResource(params.id, located.revision);
        try {
          const result = await admission.run('normal', job, () =>
            deleteContribution(pool, {
              subject: params.id,
              candidate: params.candidate,
              actor,
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              authorization: contributionAuthorization(actor, 'statement:delete', resource, job.deadline, false),
              routeKey,
              deadline: job.deadline,
              clock,
            }),
          );
          session.record(result.component);
          return { subject: result.subject, candidate: result.candidate, deleted: result.deleted };
        } catch (error) {
          if (error instanceof ContributionLifecycleNotFoundError) throw new ProblemError('not_found');
          if (error instanceof ContributionLifecycleConflictError) throw new ProblemError('conflict');
          if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
          if (error instanceof SubjectPagePublicationUnavailableError) throw new ProblemError('semantic_not_ready');
          throw error;
        }
      },
    )
    .post(
      customMethod('/v1/subjects/:id/candidates/:candidate', 'restoreDeleted'),
      {
        params: t.Object({ id: t.String(), candidate: t.String({ format: 'uuid' }) }),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: t.Object({}, { additionalProperties: false }),
        response: {
          200: withHeaders(
            t.Object({
              subject: t.String({ format: 'uuid' }),
              candidate: t.String({ format: 'uuid' }),
              deleted: t.Boolean(),
            }),
            {
              [SESSION_HEADER]: t.String(),
            },
          ),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          409: problemSchema('conflict'),
          413: problemSchema('content_too_large'),
          422: problemSchema('idempotency_conflict'),
          503: problemSchema(
            'semantic_not_ready',
            'overloaded',
            'partition_unavailable',
            'transaction_retry_exhausted',
            'deadline_exceeded',
          ),
        },
        detail: {
          operationId: 'statement.restore_deleted',
          'x-exposure': 'public',
          'x-action': 'statement:restore',
          'x-resource-types': ['semantic.revision'],
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params, headers, body: _body, actor, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const route = routeOf(params.id);
        if (route === null || routeOf(params.candidate) !== route) throw new ProblemError('not_found');
        const located = await admission.run('normal', job, () =>
          withBoundedReadConnection(pool, job.deadline, (client) =>
            readContributionLifecycleLocator.run(client, {
              route,
              subject_id: params.id,
              candidate_id: params.candidate,
            }),
          ),
        );
        if (!located) throw new ProblemError('not_found');
        const resource = contributionAuthorResource(params.id, located.revision);
        try {
          const result = await admission.run('normal', job, () =>
            restoreContribution(pool, {
              subject: params.id,
              candidate: params.candidate,
              actor,
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              authorization: contributionAuthorization(actor, 'statement:restore', resource, job.deadline, true),
              routeKey,
              deadline: job.deadline,
              clock,
            }),
          );
          session.record(result.component);
          return { subject: result.subject, candidate: result.candidate, deleted: result.deleted };
        } catch (error) {
          if (error instanceof ContributionLifecycleNotFoundError) throw new ProblemError('not_found');
          if (error instanceof ContributionLifecycleConflictError) throw new ProblemError('conflict');
          if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
          if (error instanceof SubjectPagePublicationUnavailableError) throw new ProblemError('semantic_not_ready');
          throw error;
        }
      },
    )
    .post(
      customMethod('/v1/subjects/:id/candidates/:candidate', 'accept'),
      {
        params: t.Object({ id: t.String(), candidate: t.String({ format: 'uuid' }) }),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: DecisionBody,
        response: {
          200: withHeaders(acceptanceResponse, { [SESSION_HEADER]: t.String() }),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          409: problemSchema('conflict', 'stale_editorial_head'),
          422: problemSchema('idempotency_conflict'),
          503: problemSchema(
            'semantic_not_ready',
            'overloaded',
            'partition_unavailable',
            'transaction_retry_exhausted',
            'deadline_exceeded',
          ),
        },
        detail: {
          operationId: 'subject.accept_candidate',
          'x-authority-resource-types': ['semantic.context'],
          'x-exposure': 'public',
          'x-action': 'context:accept',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params, body, headers, actor, authorizeCommand, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const subjectRoute = routeOf(params.id);
        if (subjectRoute === null) throw new ProblemError('not_found');
        const contextRoute = routeOf(body.context);
        if (contextRoute === null) throw new ProblemError('invalid_request');
        const authorization = await authorizeSemanticWrite({
          access: access(),
          actor,
          action: 'context:accept',
          anchor: editorialContextAnchor(body.context),
          pool,
          deadline: job.deadline,
          targetPartition: partitionOf(subjectRoute),
          authorizeCommand,
          denied: () => new SubjectAccessDeniedError(),
        });
        try {
          const { component, acceptance, revision } = await admission.run('normal', job, () =>
            decideCandidate(pool, {
              routeKey,
              subject: params.id,
              candidate: params.candidate,
              decision: 'accept',
              context: body.context,
              expectedHead: body.expected_head,
              actor,
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              digest: requestDigest('subject.decide', actor, {
                subject: params.id,
                candidate: params.candidate,
                decision: 'accept',
                body,
              }),
              authorization,
              deadline: job.deadline,
              clock,
            }),
          );
          session.record(component);
          return { acceptance, revision };
        } catch (error) {
          return candidateError(error);
        }
      },
    )
    .post(
      customMethod('/v1/subjects/:id/candidates/:candidate', 'reject'),
      {
        params: t.Object({ id: t.String(), candidate: t.String({ format: 'uuid' }) }),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: DecisionBody,
        response: {
          200: withHeaders(acceptanceResponse, { [SESSION_HEADER]: t.String() }),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          409: problemSchema('conflict', 'stale_editorial_head'),
          422: problemSchema('idempotency_conflict'),
          503: problemSchema(
            'semantic_not_ready',
            'overloaded',
            'partition_unavailable',
            'transaction_retry_exhausted',
            'deadline_exceeded',
          ),
        },
        detail: {
          operationId: 'subject.reject_candidate',
          'x-authority-resource-types': ['semantic.context'],
          'x-exposure': 'public',
          'x-action': 'context:accept',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params, body, headers, actor, authorizeCommand, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const subjectRoute = routeOf(params.id);
        if (subjectRoute === null) throw new ProblemError('not_found');
        const contextRoute = routeOf(body.context);
        if (contextRoute === null) throw new ProblemError('invalid_request');
        const authorization = await authorizeSemanticWrite({
          access: access(),
          actor,
          action: 'context:accept',
          anchor: editorialContextAnchor(body.context),
          pool,
          deadline: job.deadline,
          targetPartition: partitionOf(subjectRoute),
          authorizeCommand,
          denied: () => new SubjectAccessDeniedError(),
        });
        try {
          const { component, acceptance, revision } = await admission.run('normal', job, () =>
            decideCandidate(pool, {
              routeKey,
              subject: params.id,
              candidate: params.candidate,
              decision: 'reject',
              context: body.context,
              expectedHead: body.expected_head,
              actor,
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              digest: requestDigest('subject.decide', actor, {
                subject: params.id,
                candidate: params.candidate,
                decision: 'reject',
                body,
              }),
              authorization,
              deadline: job.deadline,
              clock,
            }),
          );
          session.record(component);
          return { acceptance, revision };
        } catch (error) {
          return candidateError(error);
        }
      },
    )
    .post(
      customMethod('/v1/subjects/:id/candidates/:candidate', 'hide'),
      {
        params: t.Object({ id: t.String(), candidate: t.String() }),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: ReasonModerationBody,
        response: {
          200: withHeaders(statementVisibilityResponse, { [SESSION_HEADER]: t.String() }),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          409: problemSchema('conflict'),
          422: problemSchema('idempotency_conflict'),
          503: problemSchema('overloaded', 'partition_unavailable', 'transaction_retry_exhausted', 'deadline_exceeded'),
        },
        detail: {
          operationId: 'statement.hide',
          'x-exposure': 'public',
          'x-action': 'moderation:hide',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params, body, headers, actor, authorizeCommand, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        if (routeOf(params.id) === null || routeOf(params.candidate) !== routeOf(params.id))
          throw new ProblemError('not_found');
        const target = await admission.run('normal', job, () =>
          readStatementCandidate(pool, params.id, params.candidate),
        );
        if (!target) throw new ProblemError('not_found');
        const authorization = await authorizeSemanticWrite({
          access: access(),
          actor,
          action: 'moderation:hide',
          anchor: globalContextAnchor,
          pool,
          deadline: job.deadline,
          targetPartition: partitionOf(routeOf(params.id)!),
          authorizeCommand,
          denied: () => new SubjectAccessDeniedError(),
        });
        try {
          const result = await admission.run('normal', job, () =>
            moderateStatement(pool, {
              routeKey,
              actor,
              subject: params.id,
              candidate: params.candidate,
              action: 'hide',
              body,
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              digest: requestDigest('statement.hide', actor, {
                subject: params.id,
                candidate: params.candidate,
                body,
              }),
              authorization,
              deadline: job.deadline,
              clock,
            }),
          );
          session.record(result.component);
          return {
            subject: result.subject,
            candidate: result.candidate,
            visibility: result.visibility,
            security_revision: result.security_revision,
          };
        } catch (error) {
          return moderationError(error);
        }
      },
    )
    .post(
      customMethod('/v1/subjects/:id/candidates/:candidate', 'takedown'),
      {
        params: t.Object({ id: t.String(), candidate: t.String() }),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: TakedownModerationBody,
        response: {
          200: withHeaders(statementVisibilityResponse, { [SESSION_HEADER]: t.String() }),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          409: problemSchema('conflict'),
          422: problemSchema('idempotency_conflict'),
          503: problemSchema('overloaded', 'partition_unavailable', 'transaction_retry_exhausted', 'deadline_exceeded'),
        },
        detail: {
          operationId: 'statement.take_down',
          'x-exposure': 'public',
          'x-action': 'moderation:takedown',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params, body, headers, actor, authorizeCommand, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        if (routeOf(params.id) === null || routeOf(params.candidate) !== routeOf(params.id))
          throw new ProblemError('not_found');
        const target = await admission.run('normal', job, () =>
          readStatementCandidate(pool, params.id, params.candidate),
        );
        if (!target) throw new ProblemError('not_found');
        const authorization = await authorizeSemanticWrite({
          access: access(),
          actor,
          action: 'moderation:takedown',
          anchor: globalContextAnchor,
          pool,
          deadline: job.deadline,
          targetPartition: partitionOf(routeOf(params.id)!),
          authorizeCommand,
          denied: () => new SubjectAccessDeniedError(),
        });
        try {
          const result = await admission.run('normal', job, () =>
            moderateStatement(pool, {
              routeKey,
              actor,
              subject: params.id,
              candidate: params.candidate,
              action: 'take_down',
              body,
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              digest: requestDigest('statement.take_down', actor, {
                subject: params.id,
                candidate: params.candidate,
                body,
              }),
              authorization,
              deadline: job.deadline,
              clock,
            }),
          );
          session.record(result.component);
          return {
            subject: result.subject,
            candidate: result.candidate,
            visibility: result.visibility,
            security_revision: result.security_revision,
          };
        } catch (error) {
          return moderationError(error);
        }
      },
    )
    .post(
      customMethod('/v1/subjects/:id/candidates/:candidate', 'restore'),
      {
        params: t.Object({ id: t.String(), candidate: t.String() }),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: ReasonModerationBody,
        response: {
          200: withHeaders(statementVisibilityResponse, { [SESSION_HEADER]: t.String() }),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          409: problemSchema('conflict'),
          413: problemSchema('content_too_large'),
          422: problemSchema('idempotency_conflict'),
          503: problemSchema('overloaded', 'partition_unavailable', 'transaction_retry_exhausted', 'deadline_exceeded'),
        },
        detail: {
          operationId: 'statement.restore',
          'x-exposure': 'public',
          'x-action': 'moderation:takedown',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params, body, headers, actor, authorizeCommand, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        if (routeOf(params.id) === null || routeOf(params.candidate) !== routeOf(params.id))
          throw new ProblemError('not_found');
        const target = await admission.run('normal', job, () =>
          readStatementCandidate(pool, params.id, params.candidate),
        );
        if (!target) throw new ProblemError('not_found');
        const authorization = await authorizeSemanticWrite({
          access: access(),
          actor,
          action: 'moderation:takedown',
          anchor: globalContextAnchor,
          pool,
          deadline: job.deadline,
          targetPartition: partitionOf(routeOf(params.id)!),
          authorizeCommand,
          denied: () => new SubjectAccessDeniedError(),
        });
        try {
          const result = await admission.run('normal', job, () =>
            moderateStatement(pool, {
              routeKey,
              actor,
              subject: params.id,
              candidate: params.candidate,
              action: 'restore',
              body,
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              digest: requestDigest('statement.restore', actor, {
                subject: params.id,
                candidate: params.candidate,
                body,
              }),
              authorization,
              deadline: job.deadline,
              clock,
            }),
          );
          session.record(result.component);
          return {
            subject: result.subject,
            candidate: result.candidate,
            visibility: result.visibility,
            security_revision: result.security_revision,
          };
        } catch (error) {
          return moderationError(error);
        }
      },
    )
    .post(
      customMethod('/v1/subjects/:id', 'adopt'),
      {
        params: t.Object({ id: t.String() }),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: AdoptionBody,
        response: {
          200: withHeaders(adoptionResponse, { [SESSION_HEADER]: t.String() }),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          409: problemSchema('conflict', 'stale_editorial_head'),
          413: problemSchema('content_too_large'),
          422: problemSchema('idempotency_conflict'),
          503: problemSchema(
            'semantic_not_ready',
            'overloaded',
            'partition_unavailable',
            'transaction_retry_exhausted',
            'deadline_exceeded',
          ),
        },
        detail: {
          operationId: 'subject.adopt',
          'x-authority-resource-types': ['semantic.context'],
          'x-exposure': 'public',
          'x-action': 'context:adopt',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params, body, headers, actor, authorizeCommand, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        if (routeOf(params.id) === null) throw new ProblemError('not_found');
        const contextRoute = routeOf(body.context);
        if (contextRoute === null) throw new ProblemError('invalid_request');
        const active = await effectiveRelease(pool, body.context, true);
        if (!active) throw new ProblemError('semantic_not_ready');
        const slot = relationSlotAddress(params.id, body.property, active.release, body);
        const authorization = await authorizeSemanticWrite({
          access: access(),
          actor,
          action: 'context:adopt',
          anchor: editorialContextAnchor(body.context),
          pool,
          deadline: job.deadline,
          targetPartition: partitionOf(routeOf(params.id)!),
          authorizeCommand,
          denied: () => new SubjectAccessDeniedError(),
        });
        try {
          const { component, adoption, revision } = await admission.run('normal', job, () =>
            adoptCandidates(pool, {
              routeKey,
              subject: params.id,
              context: body.context,
              property: body.property,
              slot,
              mode: body.mode,
              selection: body.selection as { candidate: string; rank: 'normal' | 'preferred' | 'deprecated' }[],
              expectedHead: body.expected_head,
              actor,
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              digest: requestDigest('subject.adopt', actor, { subject: params.id, body }),
              authorization,
              deadline: job.deadline,
              release: active,
              clock,
            }),
          );
          session.record(component);
          return { adoption, revision };
        } catch (error) {
          return candidateError(error);
        }
      },
    )
    .get(
      '/v1/subjects/:id/candidates',
      {
        params: t.Object({ id: t.String() }),
        query: t.Object({
          ...pageQuery,
          property: t.String({ minLength: 1 }),
          context: t.Optional(EditorialBodyContext),
          target: t.Optional(t.String({ format: 'uuid' })),
          sameAs: t.Optional(t.String({ minLength: 1 })),
          key: t.Optional(t.String({ format: 'uuid' })),
        }),
        response: {
          200: withHeaders(
            t.Object({
              candidates: t.Array(
                t.Union([
                  t.Object(
                    { id: t.String({ format: 'uuid' }), deleted: t.Literal(true) },
                    { additionalProperties: false },
                  ),
                  t.Object(
                    {
                      id: t.String({ format: 'uuid' }),
                      source: t.Union([SemanticSourceSchema(), t.Null()]),
                      retracted: t.Union([t.Integer(), t.Null()]),
                      retraction: t.Union([
                        t.Object({ source: SemanticSourceSchema(), references: t.Array(BatchReferenceSchema) }),
                        t.Null(),
                      ]),
                      consentIdentity: t.Optional(
                        t.Object({
                          subject: t.Union([
                            t.Object({ id: t.String(), labels: t.Record(t.String(), t.String()) }),
                            t.Null(),
                          ]),
                          target: t.Union([
                            t.Object({
                              id: t.String(),
                              labels: t.Record(t.String(), t.String()),
                              redirect: t.Optional(t.String()),
                            }),
                            t.Null(),
                          ]),
                        }),
                      ),
                      statement: StatementSchema(),
                      release: t.String(),
                      revision: t.Integer(),
                      decision: t.Union([
                        t.Literal('accepted'),
                        t.Literal('rejected'),
                        t.Literal('abstained'),
                        t.Null(),
                      ]),
                      head: t.Union([t.Integer(), t.Null()]),
                      rank: t.Union([t.Literal('normal'), t.Literal('preferred'), t.Literal('deprecated'), t.Null()]),
                    },
                    { additionalProperties: false },
                  ),
                ]),
              ),
              adoption: t.Union([
                t.Object({
                  mode: t.Union([t.Literal('inherit'), t.Literal('replace'), t.Literal('suppress')]),
                  head: t.Integer(),
                }),
                t.Null(),
              ]),
              next: t.Union([t.String(), t.Null()]),
            }),
            { 'cache-control': t.Union([t.Literal('no-cache'), t.Literal('private, no-store')]) },
          ),
          ...listingErrors(),
        },
        detail: {
          operationId: 'subject.list_candidates',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          'x-resource-types': ['semantic.subject'],
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ params, query, actor, authorize, admission, job, session, set }) => {
        const route = routeOf(params.id);
        if (route === null) throw new ProblemError('not_found');
        const active = await effectiveRelease(pool, query.context ?? GLOBAL_CONTEXT);
        if (!active) throw new ProblemError('semantic_not_ready');
        if (!Object.hasOwn(active.release.properties, query.property)) throw new ProblemError('invalid_request');
        const slot = relationSlotAddress(params.id, query.property, active.release, query);
        const resource = { route, id: params.id };
        const check = await authorize({ ...resource, eligibility: subjectReadEligibility(resource) });
        try {
          const { component, ...result } = await admission.run('normal', job, (permit) =>
            readStatementAs(pool, access(), actor, job.deadline, (refreshAudience) =>
              listCandidates(pool, tokens, {
                subject: params.id,
                property: query.property,
                slot,
                context: query.context ?? GLOBAL_CONTEXT,
                limit: query.limit ?? 20,
                ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
                authorize: check,
                routeKey,
                identity: {
                  access: access(),
                  actor,
                  deadline: job.deadline,
                  refreshAudience,
                  prepareSource: () =>
                    authorize({ ...resource, eligibility: subjectReadEligibility(resource) }, permit),
                },
              }),
            ),
          );
          session.record(component);
          set.headers['cache-control'] = actor.kind === 'account' ? 'private, no-store' : 'no-cache';
          return result;
        } catch (error) {
          return candidateError(error);
        }
      },
    )
    .get(
      '/v1/subjects/:id/revisions/:revision',
      {
        params: t.Object({ id: t.String(), revision: t.Numeric({ minimum: 1, maximum: 2147483647, multipleOf: 1 }) }),
        response: { 200: withHeaders(RevisionDetailSchema(), cacheControl), ...listingErrors() },
        detail: {
          operationId: 'subject.read_revision',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ params, actor, authorize, admission, job, session, set }) => {
        const route = routeOf(params.id);
        if (route === null) throw new ProblemError('not_found');
        const resource = { route, id: params.id };
        const check = await authorize({ ...resource, eligibility: subjectReadEligibility(resource) });
        try {
          const { component, ...result } = await admission.run('normal', job, (permit) =>
            readStatementAs(pool, access(), actor, job.deadline, () =>
              readRevisionDetail(pool, {
                subject: params.id,
                revision: params.revision,
                routeKey,
                authorize: check,
                authorizeContext: async (context) => {
                  const target = { route: routeOf(context)!, id: context };
                  return accessCheck(
                    access(),
                    actor,
                    'context:read',
                    { ...target, eligibility: publicContextEligibility(target) },
                    { pool, deadline: job.deadline },
                  );
                },
                authorizeRelated: async (id) => {
                  const target = { route: routeOf(id)!, id };
                  return authorize({ ...target, eligibility: subjectReadEligibility(target) }, permit);
                },
              }),
            ),
          );
          session.record(component);
          set.headers['cache-control'] = 'no-cache';
          return result;
        } catch (error) {
          return candidateError(error);
        }
      },
    )
    .get(
      '/v1/subjects/:id/revisions',
      {
        params: t.Object({ id: t.String() }),
        query: t.Object({
          ...pageQuery,
          beforeRevision: t.Optional(
            t.Numeric({
              minimum: 1,
              maximum: 2147483647,
              multipleOf: 1,
              description: 'Start strictly below this revision under current access. Omit cursor when setting it.',
            }),
          ),
        }),
        response: {
          200: withHeaders(
            t.Object({
              revisions: t.Array(
                t.Object({
                  revision: t.Integer(),
                  kind: t.String(),
                  release: t.String(),
                  terms: t.Optional(revisionTermFields),
                  source: t.Union([SemanticSourceSchema(), t.Null()]),
                }),
              ),
              next: t.Union([t.String(), t.Null()]),
            }),
            cacheControl,
          ),
          ...listingErrors(),
        },
        detail: {
          operationId: 'subject.list_revisions',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ params, query, authorize, admission, job, session, set }) => {
        const route = routeOf(params.id);
        if (route === null) throw new ProblemError('not_found');
        const resource = { route, id: params.id };
        const check = await authorize({ ...resource, eligibility: subjectReadEligibility(resource) });
        try {
          const { component, ...result } = await admission.run('normal', job, () =>
            listRevisions(pool, tokens, {
              routeKey,
              subject: params.id,
              limit: query.limit ?? 20,
              ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
              ...(query.beforeRevision === undefined ? {} : { beforeRevision: query.beforeRevision }),
              authorize: check,
            }),
          );
          session.record(component);
          set.headers['cache-control'] = 'no-cache';
          return result;
        } catch (error) {
          return candidateError(error);
        }
      },
    )
    .get(
      '/v1/subjects/:id/graph',
      {
        params: t.Object({ id: t.String() }),
        query: t.Object({
          property: t.Array(t.String({ minLength: 1 }), { minItems: 1, maxItems: 8 }),
          direction: t.Union([t.Literal('out'), t.Literal('in'), t.Literal('both')]),
          depth: t.Numeric({ minimum: 1, maximum: 2, multipleOf: 1 }),
          limit: t.Optional(t.Numeric({ minimum: 1, maximum: 25, multipleOf: 1, default: 12 })),
        }),
        response: {
          200: withHeaders(graphResponse(), cacheControl),
          308: withHeaders(redirectResponse, { location: t.String() }),
          ...listingErrors(),
        },
        detail: {
          operationId: 'subject.graph',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ params, query, actor, authorize, admission, job, session, set, request }) => {
        const route = routeOf(params.id);
        if (route === null)
          throw new ProblemError('invalid_request', { errors: [{ pointer: '/id', code: 'invalid_format' }] });
        const properties = [...new Set(query.property)];
        if (properties.length !== query.property.length)
          throw new ProblemError('invalid_request', { errors: [{ pointer: '/property', code: 'invalid_format' }] });
        const active = await activeRelease(pool);
        if (!active) throw new ProblemError('semantic_not_ready');
        for (const property of properties) {
          if (!Object.hasOwn(active.release.properties, property) || !isRelationProperty(active.release, property))
            throw new ProblemError('invalid_request', {
              errors: [{ pointer: '/property', code: 'unsupported' }],
            });
        }
        const resource = { route, id: params.id };
        const seen = [...session.components];
        await admission.run('normal', job, () => waitForSubjectLinks(pool, seen, params.id, job.deadline));
        const check = await authorize({ ...resource, eligibility: subjectReadEligibility(resource) });
        try {
          const { component, ...result } = await admission.run('normal', job, (permit) =>
            readStatementAs(pool, access(), actor, job.deadline, () =>
              listSubjectGraph(pool, tokens, {
                routeKey,
                subject: params.id,
                properties,
                direction: query.direction,
                depth: query.depth as 1 | 2,
                limit: query.limit ?? 12,
                languages: languageRanges(request.headers.get('accept-language')),
                release: active.release,
                releasePin: active.digest,
                authorizeSummary: relatedAuthorization(actor, authorize, admission, job, permit),
                authorize: check,
              }),
            ),
          );
          session.record(component);
          set.headers['cache-control'] = 'no-cache';
          return result;
        } catch (error) {
          if (error instanceof SubjectRedirectError) {
            set.status = 308;
            set.headers.location = `/v1/subjects/${error.to}/graph${new URL(request.url).search}`;
            return { redirect: { from: error.from, to: error.to } };
          }
          return candidateError(error);
        }
      },
    )
    .get(
      '/v1/subjects/:id/counts',
      {
        params: t.Object({ id: t.String() }),
        response: {
          200: withHeaders(SubjectCountsSchema, cacheControl),
          308: withHeaders(redirectResponse, { location: t.String() }),
          ...listingErrors(),
        },
        detail: {
          operationId: 'subject.counts',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ params, authorize, admission, job, session, set, request }) => {
        const route = routeOf(params.id);
        if (route === null) throw new ProblemError('not_found');
        const active = await activeRelease(pool);
        if (!active) throw new ProblemError('semantic_not_ready');
        const resource = { route, id: params.id };
        const seen = [...session.components];
        await admission.run('normal', job, () => waitForSubjectLinks(pool, seen, params.id, job.deadline));
        const check = await authorize({ ...resource, eligibility: subjectReadEligibility(resource) });
        try {
          const { component } = await admission.run('normal', job, () =>
            readSubjectRelationCounts(pool, { subject: params.id, release: active.release, authorize: check }),
          );
          session.record(component);
          set.headers['cache-control'] = 'no-cache';
          // Stored counters have no current source and target disclosure proof, so they remain internal.
          return { content: null };
        } catch (error) {
          if (error instanceof SubjectRedirectError) {
            set.status = 308;
            set.headers.location = `/v1/subjects/${error.to}/counts${new URL(request.url).search}`;
            return { redirect: { from: error.from, to: error.to } };
          }
          return candidateError(error);
        }
      },
    )
    .get(
      '/v1/subjects/:id/links',
      {
        params: t.Object({ id: t.String() }),
        query: t.Object({
          context: t.Optional(EditorialBodyContext),
          ...pageQuery,
          arrivals: t.Optional(t.String({ pattern: '^(?:start|[ap]_[A-Za-z0-9_-]+)$', maxLength: 4866 })),
          ...relationPosition,
          property: t.Optional(t.String({ minLength: 1 })),
          filter: t.Optional(t.String({ format: 'uuid' })),
          qualifier: t.Optional(t.String({ minLength: 1 })),
          type: t.Optional(t.String({ minLength: 1 })),
          language: t.Optional(t.String({ pattern: '^[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*$' })),
        }),
        response: {
          200: withHeaders(
            t.Object(
              {
                links: t.Array(
                  t.Object(
                    {
                      subject: t.String(),
                      property: t.String(),
                      statement: t.String(),
                      assertion: t.Optional(StatementSchema()),
                      creditSlot: t.Optional(
                        t.Object(
                          {
                            property: t.String(),
                            target: t.String(),
                            key: t.Optional(t.String()),
                          },
                          { additionalProperties: false },
                        ),
                      ),
                      related: t.Optional(t.Record(t.String(), RelatedSubjectSummarySchema)),
                      type: t.String(),
                      label: t.String(),
                      date: t.Optional(t.String()),
                      softwareRelease: t.Optional(
                        t.Object(
                          { definitions: t.String(), version: t.Optional(t.String()), date: t.Optional(t.String()) },
                          { additionalProperties: false },
                        ),
                      ),
                      summary: SubjectSummarySchema,
                    },
                    { additionalProperties: false },
                  ),
                ),
                workReleaseCards: t.Optional(WorkReleaseCardsSchema()),
                arrivalCheckpoint: t.Optional(t.String()),
                arrivalReplay: t.Optional(t.String()),
                count: t.Optional(t.Object({ value: t.Integer({ minimum: 0 }), exact: t.Boolean() })),
                freshness: t.Object(
                  {
                    consistency: t.Literal('eventual'),
                    target_seconds: t.Literal(10),
                    caught_up: t.Boolean(),
                  },
                  { additionalProperties: false },
                ),
                partial: t.Optional(t.Boolean()),
                next: t.Union([t.String(), t.Null()]),
              },
              { additionalProperties: false },
            ),
            { 'cache-control': t.Union([t.Literal('no-cache'), t.Literal('private, no-store')]) },
          ),
          308: withHeaders(redirectResponse, { location: t.String() }),
          ...listingErrors(),
          400: problemSchema('invalid_request', 'invalid_cursor'),
          409: problemSchema('stale_cursor'),
        },
        detail: {
          operationId: 'subject.links',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ params, query, actor, authorize, admission, job, session, set, request }) => {
        const route = routeOf(params.id);
        if (route === null) throw new ProblemError('not_found');
        const active = await effectiveRelease(pool, query.context ?? GLOBAL_CONTEXT, false, job.deadline);
        if (!active) throw new ProblemError('semantic_not_ready');
        if (query.property !== undefined && !Object.hasOwn(active.release.properties, query.property))
          throw new ProblemError('invalid_request');
        if ((query.filter !== undefined || query.type !== undefined) && query.property === undefined)
          throw new ProblemError('invalid_request');
        const property = query.property === undefined ? undefined : active.release.properties[query.property];
        const relation = property?.relation;
        if (query.arrivals !== undefined) {
          if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
          if (
            (query.property !== 'schema:author' && query.property !== 'schema:exampleOfWork') ||
            !relation ||
            (query.context ?? GLOBAL_CONTEXT) !== GLOBAL_CONTEXT ||
            query.cursor !== undefined ||
            query.position !== undefined ||
            query.filter !== undefined ||
            query.qualifier !== undefined ||
            query.type !== undefined ||
            (query.limit ?? 20) > 20
          )
            throw new ProblemError('invalid_request');
        }
        const slotQualifier =
          query.qualifier === 'wdt:P453' &&
          isCastCreditProperty(query.property) &&
          query.filter !== undefined &&
          relation?.group === 'credit' &&
          relation.slotKey === 'wdt:P453' &&
          property?.qualifiers?.includes('wdt:P453') === true &&
          active.release.properties['wdt:P453']?.targets?.includes('wd:Q95074') === true;
        if (query.qualifier !== undefined && !slotQualifier) throw new ProblemError('invalid_request');
        if (slotQualifier && (query.limit ?? 20) > 20) throw new ProblemError('invalid_request');
        if (query.filter !== undefined && !relation?.filter && !slotQualifier)
          throw new ProblemError('invalid_request');
        if (query.filter !== undefined && routeOf(query.filter) === null) throw new ProblemError('invalid_request');
        if (query.type !== undefined && !Object.hasOwn(active.release.types, query.type))
          throw new ProblemError('invalid_request');
        if (query.context !== undefined && routeOf(query.context) === null) throw new ProblemError('invalid_request');
        const start = relationStart(query, relation?.order === 'position' && !slotQualifier);
        const inverse =
          pendingDetails &&
          query.arrivals === undefined &&
          query.property !== undefined &&
          query.cursor === undefined &&
          query.position === undefined &&
          query.language === undefined &&
          query.filter === undefined &&
          query.qualifier === undefined &&
          query.type === undefined
            ? claimPublicInverseSet(
                request,
                actor,
                access,
                params.id,
                query.property,
                query.limit ?? 20,
                active.release.properties,
                query.context,
              )
            : undefined;
        const resource = { route, id: params.id };
        const seen = [...session.components];
        const caughtUp = await admission.run('normal', job, () =>
          waitForRelatedSubjectLinks(pool, seen, params.id, job.deadline),
        );
        const prepare = (permit?: AdmissionYield) =>
          authorize({ ...resource, eligibility: subjectReadEligibility(resource) }, permit);
        const check = await prepare();
        try {
          const { component, ...result } = await admission.run('normal', job, (permit) =>
            readStatementAs(pool, access(), actor, job.deadline, () =>
              listSubjectLinks(pool, tokens, {
                ...(inverse ? { inverse } : {}),
                ...(query.arrivals === undefined ? {} : { arrivals: query.arrivals }),
                ...start,
                routeKey,
                context: query.context ?? GLOBAL_CONTEXT,
                subject: params.id,
                property: query.property ?? null,
                limit: query.limit ?? 20,
                ...(query.filter === undefined ? {} : { filter: query.filter }),
                ...(slotQualifier ? { qualifier: { property: 'wdt:P453', value: query.filter! } } : {}),
                ...(query.type === undefined ? {} : { type: query.type }),
                languages: languageRanges(request.headers.get('accept-language'), query.language),
                release: active.release,
                releasePin: active.digest,
                deadline: job.deadline,
                includeLabels: true,
                authorizeSummary: relatedAuthorization(actor, authorize, admission, job, permit),
                ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
                authorize: check,
                // A pending holder can outlive the first evidence. The retry
                // runs under this admission and must use the original deadline.
                prepareAuthorization: () => prepare(permit),
                seen,
                caughtUp,
              }),
            ),
          );
          session.record(component);
          set.headers['cache-control'] = query.arrivals === undefined ? 'no-cache' : 'private, no-store';
          const links = result.links.flatMap(({ summary, ...link }) =>
            summary ? [{ ...link, type: summary.type, label: summary.label?.value ?? '', summary }] : [],
          );
          return { ...result, links };
        } catch (error) {
          if (query.arrivals !== undefined) {
            if (error instanceof SubjectRedirectError) throw new ProblemError('stale_cursor');
            if (error instanceof PageCursorError)
              throw new ProblemError(error.reason === 'invalid' ? 'invalid_cursor' : 'stale_cursor');
          }
          if (error instanceof SubjectRedirectError) {
            set.status = 308;
            set.headers.location = `/v1/subjects/${error.to}/links${new URL(request.url).search}`;
            return { redirect: { from: error.from, to: error.to } };
          }
          return candidateError(error);
        }
      },
    )
    .get(
      '/v1/subjects/:id/members',
      {
        params: t.Object({ id: t.String() }),
        query: t.Object(
          {
            ...pageQuery,
            subjectOwner: t.Optional(t.Literal('library')),
            property: t.Optional(t.String({ minLength: 1, maxLength: 255 })),
            direction: t.Optional(membershipDirection),
            context: t.Optional(EditorialBodyContext),
            language: t.Optional(t.String({ pattern: '^[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*$' })),
          },
          { additionalProperties: false },
        ),
        response: {
          200: withHeaders(
            t.Object(
              {
                collection: t.Object(
                  {
                    ...membershipProfileFields(),
                    id: t.String({ format: 'uuid' }),
                    type: t.String(),
                    revision: t.Integer({ minimum: 1 }),
                    release: t.String(),
                    context: t.String({ format: 'uuid' }),
                  },
                  { additionalProperties: false },
                ),
                members: t.Array(
                  t.Object(
                    {
                      id: t.String({ format: 'uuid' }),
                      holder: t.String({ format: 'uuid' }),
                      target: t.Union([collectionTargetSchema(), t.Null()]),
                      summary: t.Union([SubjectSummarySchema, t.Null()]),
                      statement: t.Optional(StatementSchema()),
                      related: t.Optional(t.Record(t.String(), RelatedSubjectSummarySchema)),
                      external: t.Optional(t.Union([t.String(), t.Null()])),
                      resource: t.Optional(t.Union([resourceSummarySchema(), t.Null()])),
                      note: t.Optional(t.Union([t.String(), t.Null()])),
                      addedAt: t.Optional(t.String({ format: 'date-time' })),
                    },
                    { additionalProperties: false },
                  ),
                  { maxItems: 100 },
                ),
                next: t.Union([t.String(), t.Null()]),
                count: t.Optional(t.Object({ value: t.Integer({ minimum: 0 }), exact: t.Boolean() })),
                partial: t.Optional(t.Boolean()),
                freshness: t.Optional(
                  t.Object(
                    {
                      consistency: t.Literal('eventual'),
                      target_seconds: t.Literal(10),
                      caught_up: t.Boolean(),
                    },
                    { additionalProperties: false },
                  ),
                ),
              },
              { additionalProperties: false },
            ),
            cacheControl,
          ),
          308: withHeaders(redirectResponse, { location: t.String() }),
          ...listingErrors(),
          400: problemSchema('invalid_request', 'invalid_cursor'),
          403: problemSchema('forbidden', 'platform_closed'),
          409: problemSchema('stale_cursor'),
          503: problemSchema(
            'semantic_not_ready',
            'dependency_unavailable',
            'partition_unavailable',
            'overloaded',
            'deadline_exceeded',
          ),
        },
        detail: {
          operationId: 'subject.members',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ params, query, actor, authorize, admission, job, session, set, request }) => {
        set.headers['cache-control'] = 'private, no-store';
        const id = params.id;
        const route = routeOf(id);
        if (route === null) throw new ProblemError('not_found');
        const context = query.context ?? GLOBAL_CONTEXT;
        if (routeOf(context) === null || (query.subjectOwner && context !== GLOBAL_CONTEXT))
          throw new ProblemError('invalid_request');
        const active = await effectiveRelease(pool, context, false, job.deadline);
        if (!active) throw new ProblemError('semantic_not_ready');
        const selection = { id, context, release: active.digest };
        const page = { limit: query.limit ?? 20, ...(query.cursor === undefined ? {} : { cursor: query.cursor }) };
        const languages = languageRanges(request.headers.get('accept-language'), query.language);
        try {
          if (query.subjectOwner === 'library') {
            return await admission.run('normal', job, async () => {
              const reader = await managedReader(actor, job.deadline);
              const row = await reader.readCollectionSubject(actor, id, job.deadline);
              if (!row) throw new ProblemError('not_found');
              const profile = membershipProfile(active.release, row.type, query);
              const { members, next } = await reader.listMembers(
                actor,
                id,
                page,
                job.deadline,
                'disclosed',
                languages,
                { release: active.digest, revision: row.revision },
              );
              return {
                collection: {
                  ...selection,
                  ...profile,
                  type: row.type,
                  revision: row.revision,
                  subjectOwner: 'library' as const,
                  capabilities: row.capabilities,
                },
                members: members.map((member) => managedOccurrence(id, member)),
                next,
              };
            });
          }
          const resource = { route, id };
          const prepare = (permit?: AdmissionYield) =>
            authorize({ ...resource, eligibility: subjectReadEligibility(resource) }, permit);
          const check = await prepare();
          const identity = await admission.run('normal', job, () =>
            withReadTransaction(
              pool,
              (client) => readAuthorizedSubjectIdentity(pool, client, route, id, check),
              job.deadline,
            ),
          );
          if (!identity) throw new SubjectNotFoundError();
          if (identity.redirect) throw new SubjectRedirectError(id, identity.redirect);
          if (!identity.revision) throw new SubjectNotFoundError();
          const collection = { type: identity.type, revision: identity.revision };
          const profile = membershipProfile(active.release, collection.type, query);
          const seen = [...session.components];
          const caughtUp = await admission.run('normal', job, () =>
            waitForRelatedSubjectLinks(pool, seen, id, job.deadline),
          );
          const current = await prepare();
          const result = await admission.run('normal', job, (permit) =>
            readStatementAs(pool, access(), actor, job.deadline, async () => {
              const options = {
                ...page,
                subject: id,
                context,
                collection,
                property: profile.property,
                routeKey,
                languages,
                release: active.release,
                releasePin: active.digest,
                deadline: job.deadline,
                authorizeSummary: relatedAuthorization(actor, authorize, admission, job, permit),
                authorize: current,
                prepareAuthorization: () => prepare(permit),
                seen,
                caughtUp,
              };
              return profile.direction === 'forward'
                ? listSubjectRelations(pool, tokens, options)
                : listSubjectLinks(pool, tokens, { ...options, includeLabels: true });
            }),
          );
          session.record(result.component);
          return {
            collection: { ...selection, ...collection, ...profile },
            members: editorialOccurrences(id, result),
            next: result.next,
            freshness: result.freshness,
            ...(result.count ? { count: result.count } : {}),
            ...('partial' in result && result.partial ? { partial: true } : {}),
          };
        } catch (error) {
          if (error instanceof SubjectRedirectError) {
            set.status = 308;
            set.headers.location = `/v1/subjects/${error.to}/members${new URL(request.url).search}`;
            return { redirect: { from: error.from, to: error.to } };
          }
          if (error instanceof PageCursorError)
            throw new ProblemError(error.reason === 'stale' ? 'stale_cursor' : 'invalid_cursor');
          return candidateError(error);
        }
      },
    )
    .get(
      '/v1/subjects/:id/relations',
      {
        params: t.Object({ id: t.String() }),
        query: t.Object({
          ...pageQuery,
          ...relationPosition,
          direction: t.Optional(t.Literal('before')),
          limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1, default: 25 })),
          property: t.String({ minLength: 1 }),
          target: t.Optional(t.String({ format: 'uuid' })),
          key: t.Optional(t.String({ format: 'uuid' })),
          filter: t.Optional(t.String({ format: 'uuid' })),
          type: t.Optional(t.String({ minLength: 1 })),
          context: t.Optional(EditorialBodyContext),
          language: t.Optional(t.String({ pattern: '^[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*$' })),
        }),
        response: {
          200: withHeaders(
            t.Object(
              {
                relations: t.Array(
                  t.Object(
                    {
                      statement: StatementSchema(),
                      related: t.Optional(t.Record(t.String(), RelatedSubjectSummarySchema)),
                      target: t.Union([t.String({ format: 'uuid' }), t.Null()]),
                      external: t.Union([t.String(), t.Null()]),
                      type: t.Optional(t.String()),
                      label: t.Optional(t.String()),
                      date: t.Optional(t.String()),
                      summary: t.Union([SubjectSummarySchema, t.Null()]),
                    },
                    { additionalProperties: false },
                  ),
                ),
                count: t.Optional(t.Object({ value: t.Integer({ minimum: 0 }), exact: t.Boolean() })),
                freshness: t.Object(
                  {
                    consistency: t.Literal('eventual'),
                    target_seconds: t.Literal(10),
                    caught_up: t.Boolean(),
                  },
                  { additionalProperties: false },
                ),
                next: t.Union([t.String(), t.Null()]),
              },
              { additionalProperties: false },
            ),
            cacheControl,
          ),
          308: withHeaders(redirectResponse, { location: t.String() }),
          ...listingErrors(),
        },
        detail: {
          operationId: 'subject.relations',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ params, query, actor, authorize, admission, job, session, set, request }) => {
        const route = routeOf(params.id);
        if (route === null) throw new ProblemError('not_found');
        const active = await effectiveRelease(pool, query.context ?? GLOBAL_CONTEXT, false, job.deadline);
        if (!active) throw new ProblemError('semantic_not_ready');
        if (
          !Object.hasOwn(active.release.properties, query.property) ||
          !isRelationProperty(active.release, query.property)
        )
          throw new ProblemError('invalid_request');
        if (query.filter !== undefined && !active.release.properties[query.property]?.relation?.filter)
          throw new ProblemError('invalid_request');
        if (query.filter !== undefined && routeOf(query.filter) === null) throw new ProblemError('invalid_request');
        if (query.type !== undefined && !Object.hasOwn(active.release.types, query.type))
          throw new ProblemError('invalid_request');
        if (query.context !== undefined && routeOf(query.context) === null) throw new ProblemError('invalid_request');
        const start = relationStart(query, active.release.properties[query.property]?.relation?.order === 'position');
        let creditSlot: string | undefined;
        if (query.target !== undefined || query.key !== undefined) {
          if (
            !query.target ||
            active.release.properties[query.property]?.relation?.group !== 'credit' ||
            query.type !== undefined ||
            query.filter !== undefined ||
            query.position !== undefined ||
            query.cursor !== undefined ||
            (query.limit ?? 25) < MAX_SLOT_SELECTION
          )
            throw new ProblemError('invalid_request');
          try {
            creditSlot = relationSlotAddress(params.id, query.property, active.release, query);
          } catch (error) {
            return candidateError(error);
          }
        }
        const resource = { route, id: params.id };
        const seen = [...session.components];
        const caughtUp = await admission.run('normal', job, () =>
          waitForRelatedSubjectLinks(pool, seen, params.id, job.deadline),
        );
        const check = await authorize({ ...resource, eligibility: subjectReadEligibility(resource) });
        try {
          const { component, ...result } = await admission.run('normal', job, (permit) =>
            readStatementAs(pool, access(), actor, job.deadline, () =>
              listSubjectRelations(pool, tokens, {
                ...start,
                ...(creditSlot ? { creditSlot } : {}),
                descending: query.direction === 'before',
                routeKey,
                subject: params.id,
                property: query.property,
                ...(query.context === undefined ? {} : { context: query.context }),
                limit: query.limit ?? 25,
                ...(query.filter === undefined ? {} : { filter: query.filter }),
                ...(query.type === undefined ? {} : { type: query.type }),
                languages: languageRanges(request.headers.get('accept-language'), query.language),
                ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
                release: active.release,
                releasePin: active.digest,
                deadline: job.deadline,
                authorizeSummary: relatedAuthorization(actor, authorize, admission, job, permit),
                authorize: check,
                seen,
                caughtUp,
              }),
            ),
          );
          session.record(component);
          set.headers['cache-control'] = 'no-cache';
          const relations = result.relations.map((relation) => ({
            ...relation,
            summary: relation.summary ?? null,
          }));
          return { ...result, relations };
        } catch (error) {
          if (error instanceof SubjectRedirectError) {
            set.status = 308;
            set.headers.location = `/v1/subjects/${error.to}/relations${new URL(request.url).search}`;
            return { redirect: { from: error.from, to: error.to } };
          }
          return candidateError(error);
        }
      },
    )
    .get(
      '/v1/statements/:id/consent',
      {
        params: t.Object({ id: t.String({ format: 'uuid' }) }),
        query: t.Object(
          {
            subject: t.String({ format: 'uuid' }),
            property: t.String({ minLength: 1, maxLength: 256 }),
            target: t.Optional(t.String({ format: 'uuid' })),
            sameAs: t.Optional(t.String({ minLength: 1, maxLength: 2048 })),
            key: t.Optional(t.String({ format: 'uuid' })),
          },
          { additionalProperties: false },
        ),
        response: {
          200: withHeaders(
            t.Object(
              {
                state: t.Union([
                  t.Literal('available'),
                  t.Literal('refused'),
                  t.Literal('terminal'),
                  t.Literal('unavailable'),
                ]),
                disclosed: t.Optional(t.Boolean()),
                operations: t.Optional(
                  t.Array(t.Union([t.Literal('statement.disclose'), t.Literal('statement.retract')]), {
                    minItems: 1,
                    uniqueItems: true,
                  }),
                ),
              },
              { additionalProperties: false },
            ),
            { 'cache-control': t.Literal('private, no-store') },
          ),
          ...listingErrors(),
        },
        detail: {
          operationId: 'statement.consent_actions',
          'x-action': 'subject:read',
          'x-exposure': 'public',
          'x-private-response': true,
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ params, query, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') return { state: 'refused' as const };
        return admission.run('normal', job, () =>
          readStatementConsentActions(pool, access(), actor, params.id, query, job.deadline, clock),
        );
      },
    )
    .post(
      '/v1/statements/:id/disclose',
      {
        params: t.Object({ id: t.String({ format: 'uuid' }) }),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        response: {
          200: withHeaders(t.Object({ candidate: t.String({ format: 'uuid' }), disclosed: t.Literal(true) }), {
            [SESSION_HEADER]: t.String(),
          }),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          409: problemSchema('conflict'),
          422: problemSchema('idempotency_conflict'),
          503: problemSchema('overloaded', 'partition_unavailable', 'transaction_retry_exhausted', 'deadline_exceeded'),
        },
        detail: {
          operationId: 'statement.disclose',
          'x-exposure': 'public',
          'x-action': 'statement:propose',
          security: [{ bearerAuth: [] }],
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
        },
      },
      async ({ params, headers, actor, authorizeCommand, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const route = routeOf(params.id);
        if (route === null) throw new ProblemError('not_found');
        const authorization = await authorizeSemanticWrite({
          access: access(),
          actor,
          action: 'statement:propose',
          anchor: globalContextAnchor,
          pool,
          deadline: job.deadline,
          targetPartition: partitionOf(route),
          authorizeCommand,
          denied: () => new SubjectAccessDeniedError(),
        });
        try {
          const result = await admission.run('normal', job, () =>
            changeStatementDisclosure(pool, {
              routeKey,
              candidate: params.id,
              actor,
              authorization,
              deadline: job.deadline,
              clock,
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              digest: requestDigest('statement.disclose', actor, { candidate: params.id }),
            }),
          );
          session.record(result.component);
          return { candidate: result.candidate, disclosed: true as const };
        } catch (error) {
          return candidateError(error);
        }
      },
    )
    .post(
      '/v1/statements/:id/retract',
      {
        params: t.Object({ id: t.String({ format: 'uuid' }) }),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        response: {
          200: withHeaders(t.Object({ candidate: t.String({ format: 'uuid' }), retracted: t.Literal(true) }), {
            [SESSION_HEADER]: t.String(),
          }),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          409: problemSchema('conflict'),
          422: problemSchema('idempotency_conflict'),
          503: problemSchema('overloaded', 'partition_unavailable', 'transaction_retry_exhausted', 'deadline_exceeded'),
        },
        detail: {
          operationId: 'statement.retract',
          'x-exposure': 'public',
          'x-action': 'statement:propose',
          security: [{ bearerAuth: [] }],
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
        },
      },
      async ({ params, headers, actor, authorizeCommand, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const route = routeOf(params.id);
        if (route === null) throw new ProblemError('not_found');
        const authorization = await authorizeSemanticWrite({
          access: access(),
          actor,
          action: 'statement:propose',
          anchor: globalContextAnchor,
          pool,
          deadline: job.deadline,
          targetPartition: partitionOf(route),
          authorizeCommand,
          denied: () => new SubjectAccessDeniedError(),
        });
        try {
          const result = await admission.run('normal', job, () =>
            changeStatementDisclosure(pool, {
              routeKey,
              candidate: params.id,
              retract: true,
              actor,
              authorization,
              deadline: job.deadline,
              clock,
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              digest: requestDigest('statement.retract', actor, { candidate: params.id }),
            }),
          );
          session.record(result.component);
          return { candidate: result.candidate, retracted: true as const };
        } catch (error) {
          return candidateError(error);
        }
      },
    )
    .get(
      '/v1/subjects/:id/reactions',
      {
        params: t.Object({ id: t.String() }),
        response: {
          200: withHeaders(reactionCountResponse(), cacheControl),
          308: withHeaders(redirectResponse, { location: t.String() }),
          ...listingErrors(),
        },
        detail: {
          operationId: 'subject.reactions',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ params, authorize, admission, job, set, request }) => {
        const route = routeOf(params.id);
        if (route === null) throw new ProblemError('not_found');
        const resource = { route, id: params.id };
        const check = await authorize({ ...resource, eligibility: subjectReadEligibility(resource) });
        const result = await admission.run('normal', job, () =>
          withBoundedReadOnlyTransaction(pool, job.deadline, async (client) => {
            const subject = await readVisibility.run(client, { route, subject_id: params.id });
            if (!subject || subject.visibility !== 'visible' || !(await check(client)))
              throw new ProblemError('not_found');
            const redirect = await readRedirect.run(client, { route, subject_id: params.id });
            if (redirect?.target) return { redirect: redirect.target } as const;
            const result = await readReactionCounts(client, { targetId: params.id });
            return {
              counts: result.counts.map(({ kind, count }) => ({ kind, count })),
              watermark: result.watermark
                ? { epoch: result.watermark.epoch, position: result.watermark.position.toString() }
                : null,
            };
          }),
        );
        if ('redirect' in result) {
          set.status = 308;
          set.headers.location = `/v1/subjects/${result.redirect}/reactions${new URL(request.url).search}`;
          return { redirect: { from: params.id, to: result.redirect } };
        }
        set.headers['cache-control'] = 'no-cache';
        return result;
      },
    );
}

export type SubjectRoutes = ReturnType<typeof subjectRoutes>['~Routes']['v1']['subjects'];
export { subjectRoutes };
