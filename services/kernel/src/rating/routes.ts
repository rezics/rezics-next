import type { RatingCapabilities } from './contract/capabilities.ts';
import { ratingCapabilities } from './adapters/ambient.ts';
import { memoizedValue } from '../memoized.ts';
import { sourceClassificationRoutes, sourceClassificationRouteDeclarations } from './source-classification-routes.ts';
import { createHash } from 'node:crypto';
import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import type { Pool } from 'pg';
import {
  deadlineClient,
  GrantDeniedError,
  readRealm,
  readRealmLabels,
  problemSchema,
  IDEMPOTENCY_HEADER,
  idempotencyKeyOf,
  SESSION_HEADER,
  accessCheck,
  AuthenticationError,
  type Access,
  type Actor,
  subjectReadEligibility,
  LibraryNotFoundError,
} from './dependencies.ts';

import { GLOBAL_CONTEXT_RESOURCE as GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import type { KernelClock } from '../clock.ts';
import { withConnection } from '../database/pool.ts';

import { ProblemError } from '../http/problem-error.ts';

import { customMethod, defineRateLimit, type createApp } from '../http/route-metadata.ts';

import { routeOf } from '../route/route.ts';

import { readSubjectMarker } from '../semantic/subject-marker.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';

import { createRealmRatingQuestion, QuestionDefinitionInvalidError } from './question-authoring.ts';
import {
  questionDirectoryAuthority,
  readVisibleRatingQuestion,
  readSelectedQuestionDirectory,
} from './question-directory.ts';
import { ratingQuestionView } from './question-view.ts';
import { readWorkQuestionDirectory } from './work-question-directory.ts';
import { updateQuestionLabel, readQuestionLabel, readQuestionLabelHistory } from './question-label.ts';
import { readQuestionManagementPage } from './question-management.ts';
import {
  QuestionLifecycleConflictError,
  QuestionLifecycleNotFoundError,
  retireRealmRatingQuestion,
  restoreRealmRatingQuestion,
} from './question-lifecycle.ts';
import { readSubjectPublicFigure } from './public-figure-http.ts';
import { PublicFigureSchema } from './public-figure-schema.ts';
import { IdentityRatingAdmissionPendingError } from './vote-admission.ts';
import { createVoteCommands, type Vote } from './votes.ts';
import {
  RatingQuestionNotFoundError,
  RatingQuestionRetiredError,
  VoteInvalidError,
  VOTE_SCOPE,
  VoteReviewStaleError,
  VoteReviewUnavailableError,
} from './own-votes-review.ts';
import {
  CLASSIFICATION_BALLOT_READ_AGGREGATE,
  CLASSIFICATION_BALLOT_READ_OWN,
  CLASSIFICATION_BALLOT_SET,
  ClassificationBallotConflictError,
  ClassificationBallotInvalidError,
  ClassificationBallotNotFoundError,
  createClassificationBallotCommands,
} from './classification-ballot.ts';
import { createClassificationBallotOwnPageReader } from './classification-ballot-own-page.ts';
import {
  ClassificationBallotOwnPageQuerySchema,
  ClassificationBallotOwnPageSchema,
} from './classification-ballot-own-page-schemas.ts';
import { readAggregateFigure, readRatingPopulationPage } from './aggregate-read.ts';
import { personalInventory } from './personal-inventory.ts';
import { personalQuestions } from './personal-questions.ts';
import {
  PersonalDirectoryInput,
  personalQuestionPages,
  PersonalAnswersInput,
  PersonalQuestionTransition,
  PersonalQuestionInput,
  PersonalQuestionCreated,
  PersonalQuestionQuery,
  PersonalAnswerInput,
  PersonalAnswerSaved,
} from './personal-question-schemas.ts';
import { createOwnVotesReader } from './own-votes-page.ts';
import {
  OwnVotesPageQuerySchema,
  OwnVotesPageSchema,
  PublicVotesPageQuerySchema,
  PublicVotesPageSchema,
} from './own-votes-schemas.ts';
import {
  RatingAggregateResponseSchema,
  RatingPopulationPageResponseSchema,
  ClassificationBallotAggregateResponseSchema,
  ClassificationBallotInputSchema,
  ClassificationBallotMutationQuerySchema,
  ClassificationBallotOwnResponseSchema,
  ClassificationBallotSetResponseSchema,
  RatingQuestionCreateInputSchema,
  RatingQuestionLabelInputSchema,
  RatingQuestionLabelResultSchema,
  RatingQuestionLabelSchema,
  RatingQuestionLabelHistoryQuerySchema,
  RatingQuestionLabelHistorySchema,
  RatingQuestionLifecycleInputSchema,
  RatingQuestionLifecycleResultSchema,
  RatingQuestionDirectoryQuerySchema,
  RatingQuestionDirectoryResponseSchema,
  WorkQuestionDirectoryQuerySchema,
  WorkQuestionDirectoryResponseSchema,
  RatingQuestionResponseSchema,
  QuestionManagementQuerySchema,
  QuestionManagementResponseSchema,
  RatingVoteInputSchema,
  RatingVoteResponseSchema,
} from './schemas.ts';

type Dependencies = {
  pool: Pool;
  access: () => Access;
  tokens: KeyRing;
  routeKey: Uint8Array;
  capabilities?: RatingCapabilities;
  clock?: KernelClock;
  deadlineNow?: () => number;
};
type ReadDependencies = Pick<Dependencies, 'pool' | 'deadlineNow'> & { access: Access };
const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
import { parseVoteObservation } from './vote-observation.ts';

function headers() {
  return memoizedValue(headers, () => t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }));
}
function voteHeaders() {
  return memoizedValue(voteHeaders, () =>
    t.Object({
      ...headers().properties,
      'x-rating-observation': t.Optional(t.String({ maxLength: 2048 })),
    }),
  );
}
function voteObservation(value: string | undefined) {
  try {
    const observation = parseVoteObservation(value);
    return observation ? { observation } : {};
  } catch {
    throw new ProblemError('invalid_request');
  }
}
const bearer = [{ bearerAuth: [] }];
function writeRate() {
  return memoizedValue(writeRate, () => defineRateLimit({ family: 'write', units: 1 }));
}
function failures() {
  return memoizedValue(failures, () => ({
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict'),
    422: problemSchema('idempotency_conflict', 'too_many_events'),
    503: problemSchema(
      'overloaded',
      'atomic_guard_unavailable',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'deadline_exceeded',
    ),
  }));
}
function aggregateFailures() {
  return memoizedValue(aggregateFailures, () => ({
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden'),
    404: problemSchema('not_found'),
    503: problemSchema('overloaded', 'partition_unavailable', 'transaction_retry_exhausted', 'deadline_exceeded'),
  }));
}
function ownClassificationPageFailures() {
  return memoizedValue(ownClassificationPageFailures, () => ({
    ...aggregateFailures(),
    409: problemSchema('stale_cursor'),
  }));
}

function detail(operationId: string, write = false) {
  return {
    operationId,
    'x-action': VOTE_SCOPE,
    'x-exposure': 'gate:personal_library',
    security: bearer,
    ...(write ? { 'x-rate-limit': writeRate() } : {}),
  };
}

function requirePersonalScope(actor: Actor, ...ids: string[]): void {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  if (!actor.scopes.includes(VOTE_SCOPE)) throw new ProblemError('forbidden');
  if (ids.some((value) => routeOf(value) === null)) throw new ProblemError('not_found');
}

function requireRoutableIds(...ids: string[]): void {
  if (ids.some((value) => routeOf(value) === null)) throw new ProblemError('not_found');
}

function publicReadDetail(operationId: string, action: string) {
  return {
    operationId,
    'x-action': action,
    'x-exposure': 'public',
    security: [{ bearerAuth: [] }, {}],
  };
}

function classificationDetail(
  operationId: string,
  action: string,
  options: { publicRead?: boolean; write?: boolean; personal?: boolean } = {},
) {
  return {
    operationId,
    'x-action': action,
    'x-exposure': options.personal ? 'gate:personal_library' : 'public',
    'x-resource-types': ['semantic.subject'],
    security: options.publicRead ? [{ bearerAuth: [] }, {}] : bearer,
    ...(options.write ? { 'x-rate-limit': writeRate() } : {}),
  };
}

function requireClassificationAccount(actor: Actor, action: string, ...ids: string[]): void {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  if (!actor.scopes.includes(action)) throw new ProblemError('forbidden');
  requireRoutableIds(...ids);
}

async function readableSubject(dependencies: ReadDependencies, actor: Actor, subjectId: string, deadline: number) {
  const route = routeOf(subjectId);
  if (route === null) return false;
  const resource = { route, id: subjectId, eligibility: subjectReadEligibility({ route, id: subjectId }) };
  const check = await accessCheck(dependencies.access, actor, 'subject:read', resource, {
    pool: dependencies.pool,
    deadline,
  });
  return withConnection(dependencies.pool, async (client) => {
    const bounded = deadlineClient(client, deadline);
    if (!(await readSubjectMarker(bounded, { route, subject_id: subjectId }))) return false;
    return check(bounded);
  });
}

async function readableRealm(dependencies: ReadDependencies, actor: Actor, realmId: string, deadline: number) {
  return (await readRealm(dependencies, actor, realmId, { deadline })) !== null;
}

async function command<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof VoteReviewStaleError) throw new ProblemError('conflict');
    if (error instanceof IdentityRatingAdmissionPendingError)
      throw new ProblemError('overloaded', { headers: { 'retry-after': '1' } });
    if (error instanceof VoteReviewUnavailableError) {
      if (error.reason === 'atomic_guard_unavailable') throw new ProblemError('atomic_guard_unavailable');
      throw new ProblemError('overloaded', { detail: error.reason });
    }
    if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
    if (
      error instanceof LibraryNotFoundError ||
      error instanceof RatingQuestionNotFoundError ||
      error instanceof QuestionLifecycleNotFoundError
    )
      throw new ProblemError('not_found');
    if (error instanceof RatingQuestionRetiredError || error instanceof QuestionLifecycleConflictError)
      throw new ProblemError('conflict');
    if (error instanceof ClassificationBallotNotFoundError) throw new ProblemError('not_found');
    if (error instanceof ClassificationBallotConflictError) throw new ProblemError('conflict');
    if (error instanceof ClassificationBallotInvalidError)
      throw new ProblemError('invalid_request', {
        errors: [{ pointer: `/${error.field}`, code: 'out_of_range' }],
      });
    if (error instanceof VoteInvalidError || error instanceof QuestionDefinitionInvalidError)
      throw new ProblemError('invalid_request', {
        errors: [{ pointer: `/${error.field}`, code: 'out_of_range' }],
      });
    throw error;
  }
}

function voteView(vote: Vote) {
  if (vote.units === null) throw new ProblemError('not_found');
  return { audience: vote.audience, units: vote.units, revision: vote.revision, at: vote.changedAt };
}

/** Private account-owned vote transport. Commands remain responsible for partition ownership and current account state. */
/** HTTP registrations are data; composition inspects these before mounting handlers. */
export function ratingRouteDeclarations() {
  const { PersonalDirectoryPage, PersonalAnswersPage, PersonalQuestionPage } = personalQuestionPages();
  return {
    personalDirectory: {
      method: 'POST' as const,
      path: customMethod('/v1/me/rating-questions', 'directory'),
      options: {
        body: PersonalDirectoryInput,
        response: { 200: PersonalDirectoryPage, ...aggregateFailures() },
        detail: { ...detail('rating.personal_directory'), 'x-read-only': true, 'x-private-response': true },
      },
    },
    personalAnswers: {
      method: 'POST' as const,
      path: customMethod('/v1/me/rating-questions', 'answers'),
      options: {
        body: PersonalAnswersInput,
        response: { 200: PersonalAnswersPage, ...aggregateFailures() },
        detail: { ...detail('rating.personal_answers'), 'x-read-only': true, 'x-private-response': true },
      },
    },
    personalQuestions: {
      method: 'GET' as const,
      path: '/v1/me/rating-questions' as const,
      options: {
        query: PersonalQuestionQuery,
        response: { 200: PersonalQuestionPage, ...aggregateFailures() },
        detail: detail('rating.personal_questions'),
      },
    },
    createPersonalQuestion: {
      method: 'POST' as const,
      path: '/v1/me/rating-questions' as const,
      options: {
        headers: headers(),
        body: PersonalQuestionInput,
        response: {
          201: withHeaders(PersonalQuestionCreated, { [SESSION_HEADER]: t.Optional(t.String()) }),
          ...failures(),
        },
        detail: detail('rating.personal_question_create', true),
      },
    },
    personalLifecycle: {
      method: 'PUT' as const,
      path: '/v1/me/rating-questions/:questionId/lifecycle' as const,
      options: {
        params: t.Object({ questionId: id }, closed),
        headers: headers(),
        body: PersonalQuestionTransition,
        response: {
          200: withHeaders(RatingQuestionLifecycleResultSchema(), { [SESSION_HEADER]: t.Optional(t.String()) }),
          ...failures(),
        },
        detail: detail('rating.personal_question_lifecycle', true),
      },
    },
    personalAnswer: {
      method: 'PUT' as const,
      path: '/v1/me/rating-questions/:questionId/answers/:targetId' as const,
      options: {
        params: t.Object({ questionId: id, targetId: id }, closed),
        headers: headers(),
        body: PersonalAnswerInput,
        response: {
          200: withHeaders(PersonalAnswerSaved, { [SESSION_HEADER]: t.Optional(t.String()) }),
          ...failures(),
        },
        detail: detail('rating.personal_answer_set', true),
      },
    },
    route1: {
      method: 'GET' as const,
      path: '/v1/me/rating-votes' as const,
      options: {
        query: OwnVotesPageQuerySchema(),
        response: { 200: OwnVotesPageSchema(), ...aggregateFailures() },
        detail: detail('rating.own_votes_page'),
      },
    },
    publicVotes: {
      method: 'GET' as const,
      path: '/v1/accounts/:accountId/rating-votes' as const,
      options: {
        params: t.Object({ accountId: id }, closed),
        query: PublicVotesPageQuerySchema,
        response: { 200: PublicVotesPageSchema(), ...aggregateFailures() },
        detail: {
          ...publicReadDetail('rating.public_votes_page', 'subject:read'),
          'x-resource-types': ['semantic.subject', 'community.realm', 'semantic.context'],
        },
      },
    },
    route2: {
      method: 'GET' as const,
      path: '/v1/me/classification-assessments' as const,
      options: {
        query: ClassificationBallotOwnPageQuerySchema,
        response: { 200: ClassificationBallotOwnPageSchema(), ...ownClassificationPageFailures() },
        detail: classificationDetail('classification_ballot.own_page', CLASSIFICATION_BALLOT_READ_OWN, {
          personal: true,
        }),
      },
    },
    route3: {
      method: 'GET' as const,
      path: '/v1/subjects/:id/figure' as const,
      options: {
        params: t.Object({ id }, closed),
        response: {
          200: withHeaders(t.Object({ figure: t.Ref('PublicFigure') }, closed), {
            etag: t.String(),
            'cache-control': t.Literal('no-cache'),
          }),
          ...aggregateFailures(),
        },
        detail: publicReadDetail('rating.figure_get', 'subject:read'),
      },
    },
    route4: {
      method: 'GET' as const,
      path: '/v1/subjects/:id/ratings' as const,
      options: {
        params: t.Object({ id }, closed),
        query: t.Object(
          {
            question: id,
            population: t.Union([id, t.Array(id, { minItems: 1, maxItems: 20 })]),
          },
          closed,
        ),
        response: { 200: RatingAggregateResponseSchema, ...aggregateFailures() },
        detail: {
          ...publicReadDetail('rating.aggregate_get', 'subject:read'),
          'x-resource-types': ['semantic.subject', 'community.realm', 'semantic.context'],
        },
      },
    },
    route5: {
      method: 'GET' as const,
      path: '/v1/subjects/:id/ratings/populations' as const,
      options: {
        params: t.Object({ id }, closed),
        query: t.Object({ question: id, cursor: t.Optional(t.String({ maxLength: 4096 })) }, closed),
        response: { 200: RatingPopulationPageResponseSchema, ...aggregateFailures() },
        detail: {
          ...publicReadDetail('rating.populations_get', 'subject:read'),
          'x-resource-types': ['semantic.subject', 'community.realm', 'semantic.context'],
        },
      },
    },
    route6: {
      method: 'PUT' as const,
      path: '/v1/subjects/:id/ratings/:questionId/vote' as const,
      options: {
        params: t.Object({ id, questionId: id }, closed),
        headers: voteHeaders(),
        body: RatingVoteInputSchema(),
        response: {
          200: withHeaders(RatingVoteResponseSchema, { [SESSION_HEADER]: t.Optional(t.String()) }),
          ...failures(),
        },
        detail: detail('rating.vote_put', true),
      },
    },
    route7: {
      method: 'DELETE' as const,
      path: '/v1/subjects/:id/ratings/:questionId/vote' as const,
      options: {
        params: t.Object({ id, questionId: id }, closed),
        headers: voteHeaders(),
        query: t.Object(
          { expectedRevision: t.Optional(t.Numeric({ minimum: 1, maximum: 2_147_483_647, multipleOf: 1 })) },
          closed,
        ),
        response: {
          204: withHeaders(t.Void(), { [SESSION_HEADER]: t.Optional(t.String()) }),
          ...failures(),
        },
        detail: detail('rating.vote_delete', true),
      },
    },
    route8: {
      method: 'GET' as const,
      path: '/v1/subjects/:id/ratings/:questionId/vote' as const,
      options: {
        params: t.Object({ id, questionId: id }, closed),
        response: { 200: RatingVoteResponseSchema, ...failures() },
        detail: detail('rating.vote_get'),
      },
    },
    route9: {
      method: 'PUT' as const,
      path: '/v1/subjects/:id/classification-associations/:associationId/assessment' as const,
      options: {
        params: t.Object({ id, associationId: id }, closed),
        query: ClassificationBallotMutationQuerySchema,
        headers: headers(),
        body: ClassificationBallotInputSchema(),
        response: { 200: ClassificationBallotSetResponseSchema, ...failures() },
        detail: classificationDetail('classification_ballot.set', CLASSIFICATION_BALLOT_SET, { write: true }),
      },
    },
    route10: {
      method: 'DELETE' as const,
      path: '/v1/subjects/:id/classification-associations/:associationId/assessment' as const,
      options: {
        params: t.Object({ id, associationId: id }, closed),
        query: ClassificationBallotMutationQuerySchema,
        headers: headers(),
        response: { 204: t.Void(), ...failures() },
        detail: classificationDetail('classification_ballot.clear', CLASSIFICATION_BALLOT_SET, { write: true }),
      },
    },
    route11: {
      method: 'GET' as const,
      path: '/v1/subjects/:id/classification-associations/:associationId/assessment' as const,
      options: {
        params: t.Object({ id, associationId: id }, closed),
        response: { 200: ClassificationBallotOwnResponseSchema, ...failures() },
        detail: classificationDetail('classification_ballot.read_own', CLASSIFICATION_BALLOT_READ_OWN),
      },
    },
    route12: {
      method: 'GET' as const,
      path: '/v1/subjects/:id/classification-associations/:associationId/aggregate' as const,
      options: {
        params: t.Object({ id, associationId: id }, closed),
        response: { 200: ClassificationBallotAggregateResponseSchema, ...aggregateFailures() },
        detail: classificationDetail('classification_ballot.read_aggregate', CLASSIFICATION_BALLOT_READ_AGGREGATE, {
          publicRead: true,
        }),
      },
    },
    route13: {
      method: 'GET' as const,
      path: '/v1/realms/:realmId/rating-questions/management' as const,
      options: {
        params: t.Object({ realmId: id }, closed),
        query: QuestionManagementQuerySchema,
        transform: ({ request }: { request: Request }) => {
          const parameters = new URL(request.url).searchParams;
          for (const name of parameters.keys())
            if (!['selectedQuestionId', 'cursor'].includes(name) || parameters.getAll(name).length !== 1)
              throw new ProblemError('invalid_request');
        },
        response: { 200: QuestionManagementResponseSchema(), ...aggregateFailures(), 409: problemSchema('conflict') },
        detail: {
          ...publicReadDetail('rating.question_management', 'realm:read'),
          'x-resource-types': ['community.realm'],
        },
      },
    },
    route14: {
      method: 'POST' as const,
      path: '/v1/realms/:realmId/rating-questions' as const,
      options: {
        params: t.Object({ realmId: id }, closed),
        headers: headers(),
        body: RatingQuestionCreateInputSchema(),
        response: {
          201: withHeaders(RatingQuestionResponseSchema, { [SESSION_HEADER]: t.Optional(t.String()) }),
          ...failures(),
        },
        detail: {
          operationId: 'rating.question_create',
          'x-action': 'realm:manage',
          'x-exposure': 'public',
          'x-resource-types': ['community.realm'],
          'x-rate-limit': writeRate(),
          security: bearer,
        },
      },
    },
    route15: {
      method: 'PUT' as const,
      path: '/v1/rating-questions/:questionId/label' as const,
      options: {
        params: t.Object({ questionId: id }, closed),
        headers: headers(),
        body: RatingQuestionLabelInputSchema(),
        response: {
          200: withHeaders(RatingQuestionLabelResultSchema, { [SESSION_HEADER]: t.Optional(t.String()) }),
          ...failures(),
        },
        detail: {
          operationId: 'rating.question_label_put',
          'x-action': 'realm:manage',
          'x-exposure': 'public',
          'x-resource-types': ['community.realm'],
          'x-rate-limit': writeRate(),
          security: bearer,
        },
      },
    },
    route16: {
      method: 'POST' as const,
      path: '/v1/rating-questions/:questionId/$retire' as const,
      options: {
        params: t.Object({ questionId: id }, closed),
        headers: headers(),
        body: RatingQuestionLifecycleInputSchema(),
        response: {
          200: withHeaders(RatingQuestionLifecycleResultSchema(), { [SESSION_HEADER]: t.Optional(t.String()) }),
          ...failures(),
        },
        detail: {
          operationId: 'rating.question_retire',
          'x-action': 'realm:manage',
          'x-exposure': 'public',
          'x-resource-types': ['community.realm'],
          'x-rate-limit': writeRate(),
          security: bearer,
        },
      },
    },
    route17: {
      method: 'POST' as const,
      path: '/v1/rating-questions/:questionId/$restore' as const,
      options: {
        params: t.Object({ questionId: id }, closed),
        headers: headers(),
        body: RatingQuestionLifecycleInputSchema(),
        response: {
          200: withHeaders(RatingQuestionLifecycleResultSchema(), { [SESSION_HEADER]: t.Optional(t.String()) }),
          ...failures(),
        },
        detail: {
          operationId: 'rating.question_restore',
          'x-action': 'realm:manage',
          'x-exposure': 'public',
          'x-resource-types': ['community.realm'],
          'x-rate-limit': writeRate(),
          security: bearer,
        },
      },
    },
    route18: {
      method: 'GET' as const,
      path: '/v1/rating-questions/:questionId/labels' as const,
      options: {
        params: t.Object({ questionId: id }, closed),
        query: RatingQuestionLabelHistoryQuerySchema,
        transform: ({ request }: { request: Request }) => {
          const parameters = new URL(request.url).searchParams;
          for (const name of parameters.keys())
            if (!['limit', 'cursor'].includes(name) || parameters.getAll(name).length !== 1)
              throw new ProblemError('invalid_request');
        },
        response: { 200: RatingQuestionLabelHistorySchema, ...aggregateFailures(), 409: problemSchema('stale_cursor') },
        detail: {
          ...publicReadDetail('rating.question_label_history', 'realm:read'),
          'x-resource-types': ['community.realm'],
        },
      },
    },
    route19: {
      method: 'GET' as const,
      path: '/v1/rating-questions/:questionId/labels/:labelRevision' as const,
      options: {
        params: t.Object(
          { questionId: id, labelRevision: t.Numeric({ minimum: 1, maximum: 2_147_483_647, multipleOf: 1 }) },
          closed,
        ),
        response: { 200: RatingQuestionLabelSchema, ...aggregateFailures() },
        detail: {
          ...publicReadDetail('rating.question_label_get', 'realm:read'),
          'x-resource-types': ['community.realm'],
        },
      },
    },
    route20: {
      method: 'GET' as const,
      path: '/v1/rating-questions' as const,
      options: {
        query: RatingQuestionDirectoryQuerySchema,
        transform: ({ request }: { request: Request }) => {
          const parameters = new URL(request.url).searchParams;
          for (const name of parameters.keys())
            if (!['limit', 'cursor', 'realm', 'grain', 'prefix'].includes(name) || parameters.getAll(name).length !== 1)
              throw new ProblemError('invalid_request');
        },
        response: { 200: RatingQuestionDirectoryResponseSchema(), ...aggregateFailures() },
        detail: {
          ...publicReadDetail('rating.question_list', 'definitions:read'),
          'x-resource-types': ['community.realm', 'semantic.context'],
        },
      },
    },
    workQuestions: {
      method: 'GET' as const,
      path: '/v1/rating-questions/work' as const,
      options: {
        query: WorkQuestionDirectoryQuerySchema,
        transform: ({ request }: { request: Request }) => {
          const parameters = new URL(request.url).searchParams;
          for (const name of parameters.keys())
            if (!['limit', 'cursor', 'prefix'].includes(name) || parameters.getAll(name).length !== 1)
              throw new ProblemError('invalid_request');
        },
        response: {
          200: WorkQuestionDirectoryResponseSchema(),
          ...aggregateFailures(),
          503: problemSchema('overloaded', 'partition_unavailable', 'deadline_exceeded', 'dependency_unavailable'),
        },
        detail: {
          ...publicReadDetail('rating.work_questions', 'realm:read'),
          'x-private-response': true,
          description:
            'Find active Work questions by current caption prefix across readable Realms. Empty pages can have a continuation.',
        },
      },
    },
    route21: {
      method: 'GET' as const,
      path: '/v1/rating-questions/:questionId' as const,
      options: {
        params: t.Object({ questionId: id }, closed),
        response: { 200: RatingQuestionResponseSchema, ...failures() },
        detail: {
          ...publicReadDetail('rating.question_get', 'definitions:read'),
          'x-resource-types': ['community.realm', 'semantic.context'],
        },
      },
    },
  };
}

export function ratingRoutes(
  app: ReturnType<typeof createApp>,
  dependencies: Dependencies,
  declarations = ratingRouteDeclarations(),
  sourceDeclarations = sourceClassificationRouteDeclarations(),
) {
  const config = () => ({ ...dependencies, access: dependencies.access() });
  const votes = () => createVoteCommands(config());
  const classificationBallots = () => createClassificationBallotCommands(config());
  return sourceClassificationRoutes(app, dependencies, sourceDeclarations)
    .model('PublicFigure', PublicFigureSchema)
    .post(
      declarations.personalDirectory.path,
      declarations.personalDirectory.options,
      async ({ actor, body, admission, job, set }) => {
        requirePersonalScope(actor);
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          command(() => personalInventory(config()).directory(actor, body, job.deadline)),
        );
      },
    )
    .post(
      declarations.personalAnswers.path,
      declarations.personalAnswers.options,
      async ({ actor, body, admission, job, set }) => {
        requirePersonalScope(actor, body.questionId);
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          command(() => personalInventory(config()).answers(actor, body, job.deadline)),
        );
      },
    )
    .get(
      declarations.personalQuestions.path,
      declarations.personalQuestions.options,
      async ({ actor, query, admission, job, set }) => {
        requirePersonalScope(actor, query.targetId);
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          command(() => personalQuestions(config()).page(actor, query, job.deadline)),
        );
      },
    )
    .post(
      declarations.createPersonalQuestion.path,
      declarations.createPersonalQuestion.options,
      async ({ actor, body, headers, admission, job, session, set }) => {
        requirePersonalScope(actor);
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          command(() => personalQuestions(config()).create(actor, body, { key, deadline: job.deadline })),
        );
        session.record({ partition: result.partition, epoch: result.epoch, position: result.position });
        set.status = 201;
        return result.value;
      },
    )
    .put(
      declarations.personalLifecycle.path,
      declarations.personalLifecycle.options,
      async ({ actor, params, body, headers, admission, job, session, set }) => {
        requirePersonalScope(actor, params.questionId);
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          command(() =>
            personalQuestions(config()).lifecycle(actor, { ...params, ...body }, { key, deadline: job.deadline }),
          ),
        );
        session.record({ partition: result.partition, epoch: result.epoch, position: result.position });
        return result.value;
      },
    )
    .put(
      declarations.personalAnswer.path,
      declarations.personalAnswer.options,
      async ({ actor, params, body, headers, admission, job, session, set }) => {
        requirePersonalScope(actor, params.targetId, params.questionId);
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          command(() =>
            personalQuestions(config()).answer(actor, { ...params, ...body }, { key, deadline: job.deadline }),
          ),
        );
        session.record({ partition: result.partition, epoch: result.epoch, position: result.position });
        return result.value;
      },
    )
    .get(declarations.route1.path, declarations.route1.options, async ({ actor, query, admission, job, set }) => {
      requirePersonalScope(actor);
      set.headers['cache-control'] = 'no-store';
      return admission.run('normal', job, () =>
        command(() => createOwnVotesReader(config()).page(actor, query, job.deadline)),
      );
    })
    .get(
      declarations.publicVotes.path,
      declarations.publicVotes.options,
      async ({ actor, params, query, admission, job, set }) => {
        requireRoutableIds(params.accountId);
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          command(() => createOwnVotesReader(config()).publicPage(actor, params.accountId, query, job.deadline)),
        );
      },
    )
    .get(declarations.route2.path, declarations.route2.options, async ({ actor, query, admission, job, set }) => {
      requireClassificationAccount(actor, CLASSIFICATION_BALLOT_READ_OWN);
      if ((query.selectedSubjectId === undefined) !== (query.selectedAssociationId === undefined))
        throw new ProblemError('invalid_request');
      set.headers['cache-control'] = 'no-store';
      const selected =
        query.selectedSubjectId && query.selectedAssociationId
          ? { subjectId: query.selectedSubjectId, associationId: query.selectedAssociationId }
          : undefined;
      return admission.run('normal', job, () =>
        command(() =>
          createClassificationBallotOwnPageReader(config()).page(
            actor,
            { ...(query.cursor === undefined ? {} : { cursor: query.cursor }), ...(selected ? { selected } : {}) },
            job.deadline,
          ),
        ),
      );
    })
    .get(declarations.route3.path, declarations.route3.options, async ({ actor, params, admission, job, set }) => {
      requireRoutableIds(params.id);
      return admission.run('normal', job, async () => {
        if (!(await readableSubject(config(), actor, params.id, job.deadline))) throw new ProblemError('not_found');
        const result = await readSubjectPublicFigure(dependencies.pool, params.id, job.deadline);
        if (!result) throw new ProblemError('not_found');
        const representation = { figure: result.figure };
        set.headers.etag = `"${createHash('sha256').update(JSON.stringify(representation)).digest('hex')}"`;
        set.headers['cache-control'] = 'no-cache';
        return representation;
      });
    })
    .get(declarations.route4.path, declarations.route4.options, async ({ actor, params, query, admission, job }) => {
      const populations = Array.isArray(query.population) ? query.population : [query.population];
      if (populations.length < 1 || populations.length > 20) throw new ProblemError('invalid_request');
      requireRoutableIds(params.id, query.question, ...populations);
      return admission.run('normal', job, async () => {
        if (!(await readableSubject(config(), actor, params.id, job.deadline))) throw new ProblemError('not_found');
        const question = await readVisibleRatingQuestion(config(), actor, query.question, job.deadline);
        if (!question) throw new ProblemError('not_found');
        const figures = await Promise.all(
          populations.map(async (population) => {
            if (population !== GLOBAL_CONTEXT.id && !(await readableRealm(config(), actor, population, job.deadline)))
              return {
                population,
                count: 0,
                freshness: { asOf: null, updating: false },
              };
            const figure = await readAggregateFigure(dependencies.pool, {
              questionId: question.id,
              populationId: population,
              targetId: params.id,
              grain: question.grain,
            });
            if (!figure) throw new ProblemError('not_found');
            return figure;
          }),
        );
        return { question: question.id, subject: params.id, figures };
      });
    })
    .get(
      declarations.route5.path,
      declarations.route5.options,
      async ({ actor, params, query, admission, job, set }) => {
        requireRoutableIds(params.id, query.question);
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, async () => {
          if (!(await readableSubject(config(), actor, params.id, job.deadline))) throw new ProblemError('not_found');
          const question = await readVisibleRatingQuestion(config(), actor, query.question, job.deadline);
          if (!question) throw new ProblemError('not_found');
          const binding: ListCursorBinding = {
            route: 'rating.population-page',
            viewer: actor.kind === 'account' ? actor.accountId : null,
            query: { subjectId: params.id, questionId: question.id, authority: questionDirectoryAuthority(actor) },
          };
          const { clock } = ratingCapabilities(dependencies);
          let after: string | null = null;
          if (query.cursor !== undefined) {
            const decoded = await decodeListCursor(dependencies.tokens, binding, query.cursor, clock(), {
              profile: 'search',
            });
            if (
              !decoded.ok ||
              decoded.epoch !== 1 ||
              decoded.after.length !== 1 ||
              typeof decoded.after[0] !== 'string' ||
              routeOf(decoded.after[0]) === null
            )
              throw new ProblemError('invalid_cursor');
            after = decoded.after[0];
          }
          const page = await readRatingPopulationPage(dependencies.pool, {
            questionId: question.id,
            targetId: params.id,
            after,
            limit: 20,
          });
          const ids = page.populations.map(({ population }) => population).filter((id) => id !== GLOBAL_CONTEXT.id);
          const labels = await readRealmLabels(config(), actor, ids, job.deadline);
          const visible = page.populations.filter(
            ({ population }) => population === GLOBAL_CONTEXT.id || labels.has(population),
          );
          const last = page.after;
          const next =
            page.hasMore && last !== null
              ? await encodeListCursor(dependencies.tokens, binding, { epoch: 1, after: [last] }, clock(), {
                  profile: 'search',
                })
              : null;
          return { populations: visible, next };
        });
      },
    )
    .put(
      declarations.route6.path,
      declarations.route6.options,
      async ({ actor, params, body, headers, admission, job, session }) => {
        requirePersonalScope(actor, params.id, params.questionId);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          command(() =>
            votes().putVoteOutcome(
              actor,
              {
                questionId: params.questionId,
                targetId: params.id,
                units: body.units,
                ...(body.audience === undefined ? {} : { audience: body.audience }),
                ...(body.expectedRevision === undefined ? {} : { expectedRevision: body.expectedRevision }),
                ...voteObservation(headers['x-rating-observation']),
              },
              key,
            ),
          ),
        );
        if (!result.vote) throw new ProblemError('not_found');
        if (result.component) session.record(result.component);
        return voteView(result.vote);
      },
    )
    .delete(
      declarations.route7.path,
      declarations.route7.options,
      async ({ actor, params, query, headers, admission, job, set, session }) => {
        requirePersonalScope(actor, params.id, params.questionId);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          command(() =>
            votes().putVoteOutcome(
              actor,
              {
                questionId: params.questionId,
                targetId: params.id,
                units: null,
                ...(query.expectedRevision === undefined ? {} : { expectedRevision: query.expectedRevision }),
                ...voteObservation(headers['x-rating-observation']),
              },
              key,
            ),
          ),
        );
        if (result.component) session.record(result.component);
        set.status = 204;
      },
    )
    .get(declarations.route8.path, declarations.route8.options, async ({ actor, params, admission, job }) => {
      requirePersonalScope(actor, params.id, params.questionId);
      const result = await admission.run('normal', job, () =>
        command(() => votes().readOwnVote(actor, params.questionId, params.id)),
      );
      if (!result || result.units === null) throw new ProblemError('not_found');
      return voteView(result);
    })
    .put(
      declarations.route9.path,
      declarations.route9.options,
      async ({ actor, params, body, query, headers, admission, job }) => {
        requireClassificationAccount(actor, CLASSIFICATION_BALLOT_SET, params.id, params.associationId);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          command(() =>
            classificationBallots().set(
              actor,
              {
                subjectId: params.id,
                associationId: params.associationId,
                assessment: body.assessment,
                falsePositive: body.falsePositive,
                ...(query.expectedRevision === undefined ? {} : { expectedRevision: query.expectedRevision }),
              },
              key,
            ),
          ),
        );
        return result as { associationId: string; revision: string; delivery: 'unchanged' | 'enqueued' };
      },
    )
    .delete(
      declarations.route10.path,
      declarations.route10.options,
      async ({ actor, params, query, headers, admission, job, set }) => {
        requireClassificationAccount(actor, CLASSIFICATION_BALLOT_SET, params.id, params.associationId);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        await admission.run('normal', job, () =>
          command(() =>
            classificationBallots().clear(actor, params.id, params.associationId, key, query.expectedRevision),
          ),
        );
        set.status = 204;
      },
    )
    .get(declarations.route11.path, declarations.route11.options, async ({ actor, params, admission, job }) => {
      requireClassificationAccount(actor, CLASSIFICATION_BALLOT_READ_OWN, params.id, params.associationId);
      return admission.run('normal', job, () =>
        command(() => classificationBallots().readOwn(actor, params.id, params.associationId, job.deadline)),
      );
    })
    .get(declarations.route12.path, declarations.route12.options, async ({ actor, params, admission, job }) => {
      requireRoutableIds(params.id, params.associationId);
      return admission.run('normal', job, () =>
        command(() => classificationBallots().readAggregate(actor, params.id, params.associationId, job.deadline)),
      );
    })
    .get(
      declarations.route13.path,
      declarations.route13.options,
      async ({ actor, params, query, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          readQuestionManagementPage(
            { ...config(), tokens: dependencies.tokens },
            actor,
            { ...query, realmId: params.realmId },
            job.deadline,
          ),
        );
      },
    )
    .post(
      declarations.route14.path,
      declarations.route14.options,
      async ({ actor, params, body, headers, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        requireRoutableIds(params.realmId);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const outcome = await admission.run('normal', job, () =>
          command(() =>
            createRealmRatingQuestion(
              config(),
              actor,
              { ...body, realmId: params.realmId },
              { idempotencyKey: key, deadline: job.deadline },
            ),
          ),
        );
        session.record({ partition: outcome.partition, epoch: outcome.epoch, position: outcome.position });
        set.status = 201;
        return outcome.value;
      },
    )
    .put(
      declarations.route15.path,
      declarations.route15.options,
      async ({ actor, params, body, headers, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        requireRoutableIds(params.questionId);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const outcome = await admission.run('normal', job, () =>
          command(() =>
            updateQuestionLabel(
              config(),
              actor,
              { ...body, questionId: params.questionId },
              { idempotencyKey: key, deadline: job.deadline },
            ),
          ),
        );
        session.record({ partition: outcome.partition, epoch: outcome.epoch, position: outcome.position });
        return outcome.value;
      },
    )
    .post(
      declarations.route16.path,
      declarations.route16.options,
      async ({ actor, params, body, headers, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        requireRoutableIds(params.questionId);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const outcome = await admission.run('normal', job, () =>
          command(() =>
            retireRealmRatingQuestion(
              config(),
              actor,
              { questionId: params.questionId, expectedRevision: body.expectedLifecycleRevision },
              { idempotencyKey: key, deadline: job.deadline },
            ),
          ),
        );
        session.record({ partition: outcome.partition, epoch: outcome.epoch, position: outcome.position });
        return outcome.value;
      },
    )
    .post(
      declarations.route17.path,
      declarations.route17.options,
      async ({ actor, params, body, headers, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        requireRoutableIds(params.questionId);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const outcome = await admission.run('normal', job, () =>
          command(() =>
            restoreRealmRatingQuestion(
              config(),
              actor,
              { questionId: params.questionId, expectedRevision: body.expectedLifecycleRevision },
              { idempotencyKey: key, deadline: job.deadline },
            ),
          ),
        );
        session.record({ partition: outcome.partition, epoch: outcome.epoch, position: outcome.position });
        return outcome.value;
      },
    )
    .get(declarations.route18.path, declarations.route18.options, async ({ actor, params, query, admission, job }) => {
      requireRoutableIds(params.questionId);
      return admission.run('normal', job, () =>
        readQuestionLabelHistory(
          config(),
          actor,
          {
            questionId: params.questionId,
            limit: query.limit ?? 20,
            ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
          },
          job.deadline,
        ),
      );
    })
    .get(declarations.route19.path, declarations.route19.options, async ({ actor, params, admission, job }) => {
      requireRoutableIds(params.questionId);
      const label = await admission.run('normal', job, () =>
        readQuestionLabel(config(), actor, params.questionId, params.labelRevision, job.deadline),
      );
      if (!label) throw new ProblemError('not_found');
      return label;
    })
    .get(declarations.route20.path, declarations.route20.options, async ({ actor, query, admission, job }) => {
      return admission.run('normal', job, async () => {
        const limit = query.limit ?? 20;
        const names =
          query.grain === undefined && query.prefix === undefined
            ? undefined
            : { grain: query.grain ?? null, prefix: query.prefix ?? '' };
        if (
          names &&
          (query.realm === undefined || names.prefix.includes('\0') || [...names.prefix.normalize('NFKC')].length > 64)
        )
          throw new ProblemError('invalid_request');
        const binding: CursorBinding = {
          operation: 'rating.question-directory',
          parameters: {
            limit,
            authority: questionDirectoryAuthority(actor),
            ...(query.realm === undefined ? {} : { realm: query.realm }),
            ...names,
          },
        };
        let after: string | null = null;
        let afterName: string | null = null;
        let lifecycleGeneration: string | undefined;
        let labelGeneration: string | undefined;
        const epoch = names ? 3 : 2;
        if (query.cursor !== undefined) {
          const decoded = decodeCursor(
            dependencies.tokens,
            binding,
            query.cursor,
            ratingCapabilities(dependencies).clock().getTime(),
          );
          if (
            !decoded.ok ||
            decoded.epoch !== epoch ||
            decoded.after.length !== (names ? 4 : 2) ||
            typeof decoded.after[0] !== 'string' ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(decoded.after[0]) ||
            typeof decoded.after[1] !== 'string' ||
            !/^(0|[1-9][0-9]{0,18})$/.test(decoded.after[1])
          )
            throw new ProblemError('invalid_cursor');
          after = decoded.after[0];
          lifecycleGeneration = decoded.after[1];
          if (names) {
            const [, , key, generation] = decoded.after;
            if (typeof key !== 'string' || typeof generation !== 'string' || !/^(0|[1-9][0-9]{0,18})$/.test(generation))
              throw new ProblemError('invalid_cursor');
            afterName = key;
            labelGeneration = generation;
          }
        }
        const page = await readSelectedQuestionDirectory(
          config(),
          actor,
          {
            after,
            limit,
            ...(query.realm === undefined ? {} : { realmId: query.realm }),
            ...(names === undefined ? {} : { names: { ...names, afterName } }),
            ...(lifecycleGeneration === undefined ? {} : { lifecycleGeneration }),
            ...(labelGeneration === undefined ? {} : { labelGeneration }),
          },
          job.deadline,
        );
        return {
          ratingQuestions: page.ratingQuestions,
          next:
            page.hasMore && page.after !== null
              ? encodeCursor(
                  dependencies.tokens,
                  binding,
                  {
                    epoch,
                    after: names
                      ? [page.after, page.lifecycleGeneration, page.afterName!, page.labelGeneration]
                      : [page.after, page.lifecycleGeneration],
                  },
                  ratingCapabilities(dependencies).clock().getTime(),
                )
              : null,
        };
      });
    })
    .get(
      declarations.workQuestions.path,
      declarations.workQuestions.options,
      async ({ actor, query, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => readWorkQuestionDirectory(config(), actor, query, job.deadline));
      },
    )
    .get(declarations.route21.path, declarations.route21.options, async ({ actor, params, admission, job }) => {
      requireRoutableIds(params.questionId);
      const question = await admission.run('normal', job, () =>
        readVisibleRatingQuestion(config(), actor, params.questionId, job.deadline),
      );
      if (!question) throw new ProblemError('not_found');
      return ratingQuestionView(question);
    });
}
