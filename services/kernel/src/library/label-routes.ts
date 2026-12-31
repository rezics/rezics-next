import { ENTRY_REVIEW_ACTIONS } from './entry-review-admission.ts';
import { isDeepStrictEqual } from 'node:util';
import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import { PERSONAL_AGENT_CLIENT_ID } from '@rezics/auth-contract';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { Pool } from 'pg';
import { GrantDeniedError } from '../access/contract/errors.ts';
import type { KernelClock } from '../clock.ts';
import { customMethod, defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import type { Access } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { languageRanges } from '@rezics/definitions';
import { readLabelListFacts } from './collection-list-facts.ts';
import { LibraryNotFoundError } from './collection-command-work.ts';
import { LibraryConflictError } from './entry-errors.ts';
import { createPersonalLabelCommands } from './label-commands.ts';
import { createLabelAssignmentCommands } from './label-assignment-commands.ts';
import { enrichAndReAdmitLabelRead, selectedLabelReadHomeEpoch } from './label-read-admission.ts';
import { createLabelConsolidationReview, LABEL_CONSOLIDATION_REVIEW_LIMITS } from './label-consolidation-review.ts';
import { createLabelConsolidationCommands } from './label-consolidation.ts';
import { LABEL_CONSOLIDATION_SUBJECT_BINDING } from './label-consolidation-subject.ts';
import { libraryEntryTileSchema } from './library-entry-tiles.ts';
import { fullView, listFactsSchema, subjectFields, viewQuery } from './views.ts';
import { normalizePersonalLabelName, normalizePersonalLabelPrefix } from './label-store.ts';

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
const revision = t.Integer({ minimum: 1, maximum: 2147483646 });
const identity = t.Object({ id, revision: t.Integer({ minimum: 1, maximum: 2147483647 }) }, closed);
const labelResult = t.Object({ label: identity }, closed);
const assignmentResult = t.Object({ assignment: identity }, closed);
const deleted = t.Object({ deleted: t.Literal(true) }, closed);
const params = t.Object({ id }, closed);
function headers() {
  return memoizedValue(headers, () => t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }));
}
const page = {
  cursor: t.Optional(t.String({ maxLength: 4096 })),
  limit: t.Optional(t.Integer({ minimum: 1, maximum: 100, default: 20 })),
};
const assignmentFields = { id, labelId: id, subjectId: id, revision: identity.properties.revision };
const next = t.Union([t.String(), t.Null()]);
function assignmentPage() {
  return memoizedValue(assignmentPage, () =>
    t.Union([
      t.Object({ assignments: t.Array(t.Object(assignmentFields, closed)), next }, closed),
      t.Object(
        {
          assignments: t.Array(
            t.Object({ ...assignmentFields, label: t.Object({ name: t.String() }, closed) }, closed),
          ),
          next,
        },
        closed,
      ),
      t.Object(
        {
          assignments: t.Array(
            t.Object(
              {
                ...assignmentFields,
                ...t.Required(t.Object(subjectFields())).properties,
                facts: t.Optional(listFactsSchema()),
                libraryEntry: t.Union([libraryEntryTileSchema(), t.Null()]),
              },
              closed,
            ),
          ),
          next,
          label: t.Object({ id, name: t.String(), revision: identity.properties.revision }, closed),
        },
        closed,
      ),
    ]),
  );
}
const expected = t.Object({ subjectId: id, assignmentId: id, revision }, closed);
const consolidationStep = t.Object({ confirmationId: id, item: t.Integer({ minimum: 0, maximum: 15 }) }, closed);
const reviewAssignment = t.Union([t.Object({ ...identity.properties, effective: t.Boolean() }, closed), t.Null()]);
const reviewLabel = t.Object({ ...identity.properties, name: t.String() }, closed);
const consolidationResult = t.Object(
  {
    confirmationId: id,
    sourceLabelId: id,
    targetLabelId: id,
    status: t.Union([t.Literal('active'), t.Literal('completed'), t.Literal('cancelled')]),
    expiresAt: t.String({ format: 'date-time' }),
    items: t.Array(
      t.Object(
        {
          item: t.Integer({ minimum: 0, maximum: 15 }),
          selected: t.Optional(expected),
          status: t.Union([
            t.Literal('pending'),
            t.Literal('processing'),
            t.Literal('moved'),
            t.Literal('target_applied_source_retained'),
            t.Literal('capacity_limited'),
            t.Literal('changed'),
            t.Literal('inaccessible'),
          ]),
          targetAssignment: t.Optional(identity),
          targetUnchanged: t.Optional(t.Boolean()),
          sourceUnassignRevision: t.Optional(identity.properties.revision),
        },
        closed,
      ),
      { maxItems: 16 },
    ),
  },
  closed,
);
function failures() {
  return memoizedValue(failures, () => ({
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed'),
    404: problemSchema('not_found'),
    409: problemSchema(
      'conflict',
      'stale_cursor',
      'library_label_capacity',
      'library_label_restore_stale',
      'library_label_restore_expired',
      'library_label_restore_occupied',
      'library_label_restore_capacity',
    ),
    422: problemSchema('idempotency_conflict'),
    503: problemSchema(
      'index_not_ready',
      'dependency_unavailable',
      'overloaded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'deadline_exceeded',
      'semantic_not_ready',
    ),
  }));
}
function detail(operation: string, action = 'library_entry:update', write = true) {
  return {
    operationId: `library_label.${operation}`,
    'x-action': action,
    'x-exposure': 'gate:personal_library',
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': Object.keys(bundledRelease.types),
    security: [{ bearerAuth: [] }],
    ...(write ? { 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) } : {}),
  };
}
function consolidationDetail(operation: string, review = false) {
  return {
    ...detail(operation, review ? 'library_entry:read' : 'library_entry:update', !review),
    'x-required-actions': ENTRY_REVIEW_ACTIONS,
  };
}
function undoHeader(name: string) {
  return {
    200: {
      description: 'Deleted',
      headers: { [name]: { schema: { type: 'string' as const, pattern: '^[1-9][0-9]*$' } } },
    },
  };
}
function queryFields(request: Request, allowed: string[]) {
  for (const key of new URL(request.url).searchParams.keys())
    if (!allowed.includes(key)) throw new ProblemError('invalid_request');
}
// Only the input normalizer's documented errors are client errors, never a command/programming TypeError.
function name(value: unknown, prefix = false) {
  try {
    (prefix ? normalizePersonalLabelPrefix : normalizePersonalLabelName)(value);
  } catch (error) {
    if (error instanceof TypeError || error instanceof RangeError) throw new ProblemError('invalid_request');
    throw error;
  }
}
async function command<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
    if (error instanceof LibraryNotFoundError) throw new ProblemError('not_found');
    if (error instanceof LibraryConflictError) throw new ProblemError('conflict');
    throw error;
  }
}

/** Transport maps native outcomes directly; no private point reads precede receipts. */
export function personalLabelRoutes(
  app: ReturnType<typeof createApp>,
  deps: { routeKey: Uint8Array; pool: Pool; access: () => Access; tokens: KeyRing; clock: KernelClock },
) {
  const subjectBinding = t.String({ pattern: LABEL_CONSOLIDATION_SUBJECT_BINDING.source });
  const confirmationEvidence = t.Object(
    {
      selection: t.String({ pattern: '^[0-9a-f]{64}$' }),
      sourceLabel: reviewLabel,
      targetLabel: reviewLabel,
      items: t.Array(
        t.Object(
          {
            selected: expected,
            subjectBinding: t.Optional(subjectBinding),
            source: t.Object({ ...identity.properties, effective: t.Boolean() }, closed),
            target: reviewAssignment,
            outcome: t.Union([t.Literal('movable'), t.Literal('already_on_target')]),
          },
          closed,
        ),
        { minItems: 1, maxItems: 16 },
      ),
    },
    closed,
  );
  const labels = () => createPersonalLabelCommands({ ...deps, access: deps.access() });
  const assignments = () => createLabelAssignmentCommands({ ...deps, access: deps.access() });
  const consolidations = () => createLabelConsolidationCommands({ ...deps, access: deps.access() });
  return app
    .get(
      '/v1/libraryLabels',
      {
        query: t.Object({ ...page, q: t.Optional(t.String()), purpose: t.Optional(t.Literal('wishlist')) }, closed),
        transform: ({ request }) => queryFields(request, ['cursor', 'limit', 'q', 'purpose']),
        response: {
          200: t.Object(
            {
              labels: t.Array(t.Object({ id, name: t.String(), revision: identity.properties.revision }, closed)),
              next: t.Union([t.String(), t.Null()]),
            },
            closed,
          ),
          ...failures(),
        },
        detail: detail('list', 'library_entry:list', false),
      },
      async ({ actor, query, admission, job }) => {
        if (query.q !== undefined) name(query.q, true);
        return admission.run('normal', job, () => command(() => labels().listLabels(actor, query)));
      },
    )
    .post(
      '/v1/libraryLabels',
      {
        headers: headers(),
        body: t.Object({ name: t.String(), purpose: t.Optional(t.Literal('wishlist')) }, closed),
        transform: ({ request }) => queryFields(request, []),
        response: { 201: labelResult, ...failures() },
        detail: detail('create'),
      },
      async ({ actor, body, headers, admission, job, session, set }) => {
        name(body.name);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () => command(() => labels().createLabel(actor, body, key)));
        session.record(result);
        set.status = 201;
        return result.value;
      },
    )
    .patch(
      '/v1/libraryLabels/:id',
      {
        params,
        headers: headers(),
        body: t.Object({ name: t.String(), revision }, closed),
        transform: ({ request }) => queryFields(request, []),
        response: { 200: labelResult, ...failures() },
        detail: detail('rename'),
      },
      async ({ actor, params, body, headers, admission, job, session }) => {
        name(body.name);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          command(() => labels().renameLabel(actor, params.id, body, key)),
        );
        session.record(result);
        return result.value;
      },
    )
    .delete(
      '/v1/libraryLabels/:id',
      {
        params,
        headers: headers(),
        query: t.Object({ revision }, closed),
        transform: ({ request }) => queryFields(request, ['revision']),
        response: { 200: deleted, ...failures() },
        detail: { ...detail('delete'), responses: undoHeader('Library-Label-Revision') },
      },
      async ({ actor, params, query, headers, admission, job, session, set }) => {
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          command(() => labels().deleteLabel(actor, params.id, query.revision, key)),
        );
        session.record(result);
        set.headers['Library-Label-Revision'] = String(result.value.revision);
        return { deleted: true as const };
      },
    )
    .post(
      customMethod('/v1/libraryLabels/:id', 'restore'),
      {
        params,
        headers: headers(),
        body: t.Object({ revision }, closed),
        transform: ({ request }) => queryFields(request, []),
        response: { 200: labelResult, ...failures() },
        detail: detail('restore'),
      },
      async ({ actor, params, body, headers, admission, job, session }) => {
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          command(() => labels().restoreLabel(actor, params.id, body.revision, key)),
        );
        session.record(result);
        return result.value;
      },
    )
    .post(
      customMethod('/v1/libraryLabels/:id', 'assign'),
      {
        params,
        headers: headers(),
        body: t.Object({ subjectId: id, expectedLabelRevision: t.Optional(identity.properties.revision) }, closed),
        transform: ({ request }) => queryFields(request, []),
        response: { 200: assignmentResult, ...failures() },
        detail: detail('assign'),
      },
      async ({ actor, params, body, headers, admission, job, session }) => {
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const { subjectId, expectedLabelRevision } = body;
        if (expectedLabelRevision === undefined && actor.kind === 'account' && actor.clientId === PERSONAL_AGENT_CLIENT_ID)
          throw new ProblemError('invalid_request');
        const result = await admission.run('normal', job, () =>
          command(() =>
            expectedLabelRevision === undefined
              ? assignments().assignLabel(actor, params.id, { subjectId }, key)
              : assignments().assignLabelAtRevision(actor, params.id, { subjectId }, expectedLabelRevision, key),
          ),
        );
        session.record(result);
        return { assignment: result.value.assignment };
      },
    )
    .post(
      customMethod('/v1/libraryLabels/:id', 'unassign'),
      {
        params,
        headers: headers(),
        body: expected,
        transform: ({ request }) => queryFields(request, []),
        response: { 200: deleted, ...failures() },
        detail: { ...detail('unassign'), responses: undoHeader('Library-Label-Assignment-Revision') },
      },
      async ({ actor, params, body, headers, admission, job, session, set }) => {
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          command(() => assignments().unassignLabel(actor, params.id, body, key)),
        );
        session.record(result);
        set.headers['Library-Label-Assignment-Revision'] = String(result.value.revision);
        return { deleted: true as const };
      },
    )
    .post(
      customMethod('/v1/libraryLabels/:id', 'restoreAssignment'),
      {
        params,
        headers: headers(),
        body: expected,
        transform: ({ request }) => queryFields(request, []),
        response: { 200: assignmentResult, ...failures() },
        detail: detail('assignment_restore'),
      },
      async ({ actor, params, body, headers, admission, job, session }) => {
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          command(() => assignments().restoreAssignment(actor, params.id, body, key)),
        );
        session.record(result);
        return result.value;
      },
    )
    .get(
      '/v1/libraryLabelAssignments',
      {
        query: t.Object({ ...page, ...viewQuery, labelId: t.Optional(id), subjectId: t.Optional(id) }, closed),
        transform: ({ request }) => queryFields(request, ['labelId', 'subjectId', 'cursor', 'limit', 'view']),
        response: {
          200: assignmentPage(),
          ...failures(),
        },
        detail: {
          ...detail('assignment_list', 'library_entry:read', false),
          description:
            'FULL by label additionally requires library_entry:list, progress_session:list and reading_progress admission. FULL by subject adds current label names only.',
        },
      },
      async ({ actor, query, admission, job, request, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          command(async () => {
            const readPage = () => assignments().listAssignments(actor, query);
            const body = await readPage();
            const expectedHomeEpoch = selectedLabelReadHomeEpoch(body);
            return enrichAndReAdmitLabelRead({
              pool: deps.pool,
              actor,
              expectedHomeEpoch,
              deadline: job.deadline,
              enrich: async () => {
                if (!query.labelId || query.view !== 'FULL' || !body.assignments.length) return body;
                set.headers['vary'] = 'Authorization, Accept-Language';
                const context = { ...deps, access: deps.access(), actor, deadline: job.deadline };
                // No owner checkout spans the fact batch or the final source/cover observation.
                const facts = await readLabelListFacts(
                  context,
                  body.assignments,
                  languageRanges(request.headers.get('accept-language')),
                );
                const page = await fullView(context, actor, 'FULL', body, {
                  deadline: job.deadline,
                  withholdChangedSource: true,
                });
                const current = await readPage();
                // Cursor seals may differ. Revalidate the ordered assignments, Entry tiles and lookahead.
                if (
                  selectedLabelReadHomeEpoch(current) !== expectedHomeEpoch ||
                  !isDeepStrictEqual(body.label, current.label) ||
                  !isDeepStrictEqual(body.assignments, current.assignments) ||
                  Boolean(body.next) !== Boolean(current.next)
                )
                  throw new ProblemError('semantic_not_ready');
                return {
                  ...page,
                  assignments: page.assignments.map((row) => {
                    const value = facts.get(row.subjectId);
                    return value && row.subject?.id === value.id
                      ? { ...row, facts: value.facts }
                      : { ...row, subject: null };
                  }),
                };
              },
            });
          }),
        );
      },
    )
    .post(
      customMethod('/v1/libraryLabels/:id', 'reviewConsolidation'),
      {
        params,
        body: t.Object(
          {
            targetLabelId: id,
            items: t.Array(expected, { minItems: 1, maxItems: LABEL_CONSOLIDATION_REVIEW_LIMITS.selection }),
            limit: t.Optional(t.Integer({ minimum: 1, maximum: LABEL_CONSOLIDATION_REVIEW_LIMITS.page })),
            cursor: t.Optional(t.String({ maxLength: 4096 })),
          },
          closed,
        ),
        transform: ({ request }) => queryFields(request, []),
        response: {
          200: t.Object(
            {
              selection: t.String(),
              sourceLabel: reviewLabel,
              targetLabel: reviewLabel,
              items: t.Array(
                t.Object(
                  {
                    selected: expected,
                    subjectBinding: t.Union([subjectBinding, t.Null()]),
                    source: reviewAssignment,
                    target: reviewAssignment,
                    outcome: t.Union([
                      t.Literal('movable'),
                      t.Literal('already_on_target'),
                      t.Literal('missing'),
                      t.Literal('changed'),
                      t.Literal('inaccessible'),
                      t.Literal('capacity_limited'),
                    ]),
                  },
                  closed,
                ),
                { maxItems: LABEL_CONSOLIDATION_REVIEW_LIMITS.page },
              ),
              next,
            },
            closed,
          ),
          ...failures(),
        },
        detail: {
          ...consolidationDetail('consolidation_review', true),
          'x-read-only': true,
          description:
            'Pure review of at most 16 explicit assignments, four per page. Also requires library_entry:update. No confirmation or movement is performed.',
        },
      },
      async ({ actor, params, body, admission, job, set }) => {
        const result = await admission.run('normal', job, () =>
          command(() => createLabelConsolidationReview({ ...deps, access: deps.access() })(actor, params.id, body)),
        );
        set.headers['Cache-Control'] = 'private, no-store';
        return result;
      },
    )
    .post(
      customMethod('/v1/libraryLabels/:id', 'confirmConsolidation'),
      {
        params,
        headers: headers(),
        body: confirmationEvidence,
        transform: ({ request }) => queryFields(request, []),
        response: {
          201: t.Object(
            {
              confirmationId: id,
              expiresAt: t.String({ format: 'date-time' }),
              status: t.Literal('active'),
              itemCount: t.Integer({ minimum: 1, maximum: 16 }),
            },
            closed,
          ),
          ...failures(),
        },
        detail: consolidationDetail('consolidation_confirm'),
      },
      async ({ actor, params, body, headers, admission, job, session, set }) => {
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const confirmed = await admission.run('normal', job, () =>
          command(() => consolidations().confirm(actor, params.id, body, key)),
        );
        session.record(confirmed);
        set.headers['Cache-Control'] = 'private, no-store';
        set.status = 201;
        return confirmed.value;
      },
    )
    .post(
      customMethod('/v1/libraryLabels/:id', 'applyConsolidation'),
      {
        params,
        headers: headers(),
        body: consolidationStep,
        transform: ({ request }) => queryFields(request, []),
        response: { 200: consolidationResult, ...failures() },
        detail: consolidationDetail('consolidation_apply'),
      },
      async ({ actor, params, body, headers, admission, job, session, set }) => {
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const applied = await admission.run('normal', job, () =>
          command(() => consolidations().apply(actor, params.id, body.confirmationId, body.item, key)),
        );
        session.record(applied.operation);
        set.headers['Cache-Control'] = 'private, no-store';
        return applied.result;
      },
    )
    .post(
      customMethod('/v1/libraryLabels/:id', 'retryConsolidation'),
      {
        params,
        headers: headers(),
        body: consolidationStep,
        transform: ({ request }) => queryFields(request, []),
        response: { 200: consolidationResult, ...failures() },
        detail: consolidationDetail('consolidation_retry'),
      },
      async ({ actor, params, body, headers, admission, job, session, set }) => {
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const retried = await admission.run('normal', job, () =>
          command(() => consolidations().retry(actor, params.id, body.confirmationId, body.item, key)),
        );
        session.record(retried.operation);
        set.headers['Cache-Control'] = 'private, no-store';
        return retried.result;
      },
    )
    .post(
      customMethod('/v1/libraryLabels/:id', 'cancelConsolidation'),
      {
        params,
        headers: headers(),
        body: t.Object({ confirmationId: id }, closed),
        transform: ({ request }) => queryFields(request, []),
        response: { 200: consolidationResult, ...failures() },
        detail: consolidationDetail('consolidation_cancel'),
      },
      async ({ actor, params, body, headers, admission, job, session, set }) => {
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const cancelled = await admission.run('normal', job, () =>
          command(() => consolidations().cancel(actor, params.id, body.confirmationId, key)),
        );
        session.record(cancelled.operation);
        set.headers['Cache-Control'] = 'private, no-store';
        return cancelled.result;
      },
    )
    .get(
      '/v1/libraryLabels/:id/consolidations/:confirmationId',
      {
        params: t.Object({ id, confirmationId: id }, closed),
        transform: ({ request }) => queryFields(request, []),
        response: { 200: consolidationResult, ...failures() },
        detail: detail('consolidation_result', 'library_entry:read', false),
      },
      async ({ actor, params, admission, job, set }) => {
        const result = await admission.run('normal', job, () =>
          command(() => consolidations().result(actor, params.id, params.confirmationId)),
        );
        set.headers['Cache-Control'] = 'private, no-store';
        return result;
      },
    );
}
