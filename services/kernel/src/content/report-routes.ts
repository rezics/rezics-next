import { readModerationTasks } from './moderation-tasks.ts';
import { triageReport } from './report-triage.ts';
import { TaskPageSchema, TaskQuerySchema, TriageCommandSchema } from './report-triage-schemas.ts';
import { readPublicationPolicy } from './publication-policy.ts';
import { memoizedValue } from '../memoized.ts';
import { withHeaders } from '@elysia/openapi';
import { status, t } from 'elysia';
import { GrantDeniedError } from '../access/contract/index.ts';
import { customMethod, defineRateLimit } from '../http/route-metadata.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { IDEMPOTENCY_HEADER, SESSION_HEADER } from '@rezics/operations/protocol';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import { routeOf } from '../route/route.ts';
import type { documentRoutes } from './document-routes.ts';
import { ContentForbiddenError, ContentNotFoundError as CommandNotFoundError } from './commands.ts';
import type { AnchoredPosition } from './model.ts';
import { ContentNotFoundError as ReadNotFoundError } from './reads.ts';
import { dismissReport, ReportResolvedError, withdrawReport } from './report-outcomes.ts';
import { createReporterHistory, ReporterHistoryChangedError, ReporterHistoryCursorError } from './reporter-history.ts';
import { ReporterHistoryPageSchema, ReporterHistoryQuerySchema } from './reporter-history-schemas.ts';
import { parseReportBody, reportRequestContext, requireReportInspection } from './report-admission.ts';
import { inspectOriginal } from './report-restricted-original.ts';
import { readReportInspection } from './report-inspection.ts';
import {
  createReport,
  listSelectedTargetReports,
  listCatalogueReports,
  readReport,
  reportReadView,
  ReportProofRequiredError,
  ReportProofUnavailableError,
  ReportUnavailableError,
  type ReportDependencies,
  type ReportTarget,
} from './reports.ts';
import {
  ReportPageQuerySchema,
  CatalogueReportPageQuerySchema,
  CatalogueReportPageResponseSchema,
  ReportReceiptSchema,
  ReportInputSchema,
  ReportPageResponseSchema,
  ReportResponseSchema,
  strictContentSchema,
} from './schemas.ts';

export type ReportRouteDependencies = ReportDependencies;
const params = t.Object({ id: t.String() }, { additionalProperties: false });
function privateHeaders() {
  return memoizedValue(privateHeaders, () => ({ [SESSION_HEADER]: t.String(), 'cache-control': t.String() }));
}
function readFailures() {
  return memoizedValue(readFailures, () => ({
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    404: problemSchema('not_found'),
    409: problemSchema('stale_cursor'),
    500: problemSchema('internal_error'),
    503: problemSchema(
      'overloaded',
      'deadline_exceeded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'dependency_unavailable',
    ),
  }));
}
function writeFailures() {
  return memoizedValue(writeFailures, () => ({
    ...readFailures(),
    403: problemSchema('forbidden'),
    413: problemSchema('content_too_large'),
    422: problemSchema('idempotency_conflict', 'too_many_events'),
  }));
}

function existingId(id: string): void {
  if (routeOf(id) === null) throw new ProblemError('not_found');
}

function component(anchor: AnchoredPosition) {
  return { partition: anchor.partition.partitionNo, epoch: anchor.epoch, position: anchor.position };
}

async function reportOperation<T>(operation: () => Promise<T>, inspection = false): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof ReportProofRequiredError) throw new ProblemError('forbidden');
    if (error instanceof ReportProofUnavailableError)
      throw new ProblemError('dependency_unavailable', { headers: { 'retry-after': '1' } });
    if (error instanceof ReportResolvedError) throw new ProblemError('conflict');
    if (error instanceof ReportUnavailableError) throw new ProblemError('not_found');
    if (error instanceof GrantDeniedError) throw new ProblemError(inspection ? 'not_found' : 'forbidden');
    if (error instanceof CommandNotFoundError || error instanceof ReadNotFoundError)
      throw new ProblemError('not_found');
    if (error instanceof ContentForbiddenError) throw new ProblemError(inspection ? 'not_found' : 'forbidden');
    if (error instanceof Error && error.name === 'UnfinishedPortError')
      throw new ProblemError('dependency_unavailable');
    throw error;
  }
}

/** HTTP delegates disclosure, the one authorization formula and receipts to the
 * real report adapter. The shared request stage alone owns network attribution
 * and budget charging. No handler may spend again or verify a one-use proof.
 */
export function reportRoutes(app: ReturnType<typeof documentRoutes>, dependencies: ReportRouteDependencies) {
  const reportQueryKeys = Object.freeze(Object.keys(ReportPageQuerySchema.properties));
  function rejectRepeatedReportQueryKeys(request: Request): void {
    const search = new URL(request.url).searchParams;
    if (reportQueryKeys.some((key) => search.getAll(key).length > 1)) throw new ProblemError('invalid_request');
  }

  const history = createReporterHistory(dependencies);
  const oversized = new WeakSet<Request>();
  const created = app
    .get(
      '/v1/me/moderation-tasks',
      {
        query: TaskQuerySchema,
        response: { 200: withHeaders(strictContentSchema(TaskPageSchema), privateHeaders()), ...readFailures() },
        detail: {
          operationId: 'moderation.tasks',
          'x-exposure': 'public',
          'x-action': 'moderation:read_reports',
          description:
            'My pending assignments and transfer offers, or one exact report by ID. Every result requires current report inspection.',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ query, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new ProblemError('authentication_required');
        return reportOperation(
          () =>
            admission.run('normal', job, async () => {
              const { anchor, ...page } = await readModerationTasks(
                dependencies,
                { actor, deadline: job.deadline },
                query,
              );
              session.record(anchor);
              return page;
            }),
          true,
        );
      },
    )
    .post(
      customMethod('/v1/reports/:id', 'inspectRestricted'),
      {
        params,
        body: strictContentSchema(t.Object({}, { additionalProperties: false })),
        response: {
          200: withHeaders(
            t.Object(
              { reportId: t.String(), revisionId: t.String(), text: t.String() },
              { additionalProperties: false },
            ),
            privateHeaders(),
          ),
          ...writeFailures(),
        },
        detail: {
          operationId: 'report.inspect_restricted',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          'x-exposure': 'public',
          'x-action': 'moderation:inspect_restricted',
          'x-authority-resource-types': ['semantic.context'],
          'x-authority-resource-id': GLOBAL_CONTEXT,
          'x-private-response': true,
          description: 'Audit one staff inspection of the retained revision named by this moderation case.',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { id }, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        existingId(id);
        return reportOperation(
          () =>
            admission.run('normal', job, async () => {
              const outcome = await inspectOriginal(dependencies, id, { actor, deadline: job.deadline });
              session.record(outcome);
              return outcome.value;
            }),
          true,
        );
      },
    )
    .post(
      customMethod('/v1/reports/:id', 'triage'),
      {
        params,
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String() }, { additionalProperties: true }),
        body: strictContentSchema(TriageCommandSchema),
        response: {
          200: withHeaders(
            t.Object({ reportId: t.String(), revision: t.Integer() }, { additionalProperties: false }),
            privateHeaders(),
          ),
          ...writeFailures(),
          409: problemSchema('conflict'),
        },
        detail: {
          operationId: 'report.triage',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          'x-exposure': 'public',
          'x-action': 'moderation:takedown',
          description:
            'Change a pending report at its observed triage revision. An offered transfer completes when the recipient claims the case.',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { id }, body, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        existingId(id);
        return reportOperation(
          () =>
            admission.run('normal', job, async () => {
              const result = await triageReport(
                dependencies,
                actor,
                id,
                body,
                reportRequestContext(actor, request, job.deadline, undefined),
              );
              session.record(result);
              return result.value;
            }),
          true,
        );
      },
    )
    .post(
      customMethod('/v1/reports/:id', 'dismiss'),
      {
        params,
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String() }, { additionalProperties: true }),
        response: {
          200: withHeaders(
            t.Object({ reportId: t.String(), outcome: t.Literal('dismissed') }, { additionalProperties: false }),
            privateHeaders(),
          ),
          ...writeFailures(),
          409: problemSchema('conflict'),
        },
        detail: {
          operationId: 'report.dismiss',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          'x-exposure': 'public',
          'x-action': 'moderation:takedown',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { id }, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        existingId(id);
        return reportOperation(
          () =>
            admission.run('normal', job, async () => {
              const result = await dismissReport(
                dependencies,
                actor,
                id,
                reportRequestContext(actor, request, job.deadline, undefined),
              );
              session.record(result);
              return result.value;
            }),
          true,
        );
      },
    )
    .post(
      customMethod('/v1/reports/:id', 'withdraw'),
      {
        params,
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String() }, { additionalProperties: true }),
        response: {
          200: withHeaders(
            t.Object({ reportId: t.String(), outcome: t.Literal('withdrawn') }, { additionalProperties: false }),
            privateHeaders(),
          ),
          ...writeFailures(),
          409: problemSchema('conflict'),
        },
        detail: {
          operationId: 'report.withdraw',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          'x-exposure': 'public',
          'x-action': 'account:update',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { id }, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        existingId(id);
        return reportOperation(
          () =>
            admission.run('normal', job, async () => {
              const result = await withdrawReport(
                dependencies,
                actor,
                id,
                reportRequestContext(actor, request, job.deadline, undefined),
              );
              session.record(result);
              return result.value;
            }),
          true,
        );
      },
    )
    .post(
      '/v1/reports',
      {
        parse: [(context) => parseReportBody(context, oversized), 'json'],
        transform: ({ request }) => {
          if (oversized.delete(request)) throw new ProblemError('content_too_large');
        },
        headers: t.Object(
          { [IDEMPOTENCY_HEADER]: t.String({ description: 'Anonymous reports require a client-generated UUIDv4.' }) },
          { additionalProperties: true },
        ),
        body: strictContentSchema(ReportInputSchema),
        response: {
          201: withHeaders(strictContentSchema(ReportReceiptSchema), { ...privateHeaders(), location: t.String() }),
          ...writeFailures(),
        },
        detail: {
          operationId: 'report.create',
          'x-resource-types': [
            'content.thread',
            'content.post',
            'content.manuscript',
            'semantic.subject',

            'community.realm',
          ],
          'x-exposure': 'public',
          'x-action': 'report:create',
          'x-rate-limit': defineRateLimit({ family: 'report', units: 1 }),
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ actor, body, request, admission, job, session, set }) => {
        // Keep this credential separate from semantic input. createReport verifies
        // it once, before runCommand and before receipt disclosure.
        set.headers['cache-control'] = 'private, no-store';
        const { botToken, ...input } = body;
        if (input.target.kind === 'account' && actor.kind !== 'account')
          throw new ProblemError('authentication_required');
        const context = reportRequestContext(actor, request, job.deadline, botToken);
        return reportOperation(
          () =>
            admission.run('normal', job, async () => {
              const result = await createReport(dependencies, actor, input, context);
              session.record(result);
              set.headers.location = `/v1/reports/${result.value.reportId}`;
              return status(201, { reportId: result.value.reportId });
            }),
          actor.kind === 'anonymous',
        );
      },
    )
    .get(
      '/v1/reports/me',
      {
        query: ReporterHistoryQuerySchema,
        response: {
          200: withHeaders(strictContentSchema(ReporterHistoryPageSchema()), privateHeaders()),
          ...readFailures(),
        },
        detail: {
          operationId: 'report.own_history',
          'x-exposure': 'public',
          'x-action': 'account:read',
          description:
            'The current reporter inventory and optional exact own case, with current native outcomes and readable target actions.',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ query, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new ProblemError('authentication_required');
        if (query.reportId !== undefined) existingId(query.reportId);
        return reportOperation(
          () =>
            admission.run('normal', job, async () => {
              try {
                const { anchor, ...page } = await history.read({ actor, deadline: job.deadline }, query);
                session.record(component(anchor));
                return {
                  ...page,
                  entries: page.entries.flatMap((entry) => {
                    const { kind, id } = entry.target;
                    return kind === 'board' ? [] : [{ ...entry, target: { kind, id } }];
                  }),
                };
              } catch (error) {
                if (error instanceof ReporterHistoryCursorError) throw new ProblemError('invalid_cursor');
                if (error instanceof ReporterHistoryChangedError)
                  throw new ProblemError('dependency_unavailable', { headers: { 'retry-after': '1' } });
                throw error;
              }
            }),
          true,
        );
      },
    )
    .get(
      '/v1/reports/:id',
      {
        params,
        query: t.Object(
          { includeRelatedCases: t.Optional(t.Literal('true')), view: t.Optional(t.Literal('reporter')) },
          { additionalProperties: true },
        ),
        response: {
          200: withHeaders(strictContentSchema(ReportResponseSchema()), privateHeaders()),
          ...readFailures(),
        },
        detail: {
          operationId: 'report.get',
          'x-exposure': 'public',
          'x-action': 'account:read',
          description:
            'Use view=reporter for the submitting account’s private receipt through account:read. A moderator receives the exact report, separately observed reported revision and current target, and current command advice through moderation:read_reports. Moderators may request bounded related case summaries for supported current readable targets. Advice is not command authority.',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { id }, query, request, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        existingId(id);
        const search = new URL(request.url).searchParams;
        const ownOnly = query.view === 'reporter';
        if (
          search.getAll('includeRelatedCases').length > 1 ||
          search.getAll('view').length > 1 ||
          (ownOnly && query.includeRelatedCases !== undefined)
        )
          throw new ProblemError('invalid_request');
        if (ownOnly && actor.kind !== 'account') throw new ProblemError('authentication_required');
        return reportOperation(
          () =>
            admission.run('normal', job, async () => {
              const context = { actor, deadline: job.deadline };
              if (!ownOnly) {
                const inspection = await readReportInspection(
                  dependencies,
                  id,
                  context,
                  query.includeRelatedCases === 'true',
                );
                if (inspection.value) {
                  session.record(component(inspection.anchor));
                  return {
                    report: reportReadView(inspection.value.report),
                    inspection: inspection.value.inspection,
                  };
                }
              }
              const result = await readReport(dependencies, id, context, ownOnly);
              if (!result.value) throw new ProblemError('not_found');
              session.record(component(result.anchor));
              return { report: reportReadView(result.value) };
            }),
          true,
        );
      },
    );

  // Literal mounts preserve every target-specific Eden path. Each adapter call
  // owns its independent target anchor and per-report partition fills.
  const listOptions = {
    params,
    query: ReportPageQuerySchema,
    response: {
      200: withHeaders(strictContentSchema(ReportPageResponseSchema()), privateHeaders()),
      ...readFailures(),
    },
  };
  const board = created.get(
    '/v1/publication-places/:placeId/reports',
    {
      ...listOptions,
      params: t.Object({ placeId: t.String({ format: 'uuid' }) }, { additionalProperties: false }),
      query: t.Object(
        { ...ReportPageQuerySchema.properties, kind: t.Union([t.Literal('discussion'), t.Literal('review')]) },
        { additionalProperties: false },
      ),
      detail: {
        operationId: 'publication_place.reports',
        'x-resource-types': ['community.realm', 'semantic.context'],
        'x-exposure': 'public',
        'x-action': 'moderation:read_reports',
        security: [{ bearerAuth: [] }],
      },
    },
    async ({ params: { placeId }, query, request, actor, admission, job, session, set }) => {
      set.headers['cache-control'] = 'private, no-store';
      const { kind, ...page } = query;
      return reportOperation(
        () =>
          admission.run('normal', job, async () => {
            const id = await readPublicationPolicy(dependencies.pool, { placeId, kind }, job.deadline);
            if (!id) throw new ProblemError('not_found');
            return list(
              { kind: 'board', id },
              { actor, deadline: job.deadline, publicationPlaceId: placeId },
              page,
              request,
              (operation) => operation(),
              session,
            );
          }),
        true,
      );
    },
  );
  const thread = board.get(
    '/v1/threads/:id/reports',
    {
      ...listOptions,
      detail: {
        operationId: 'thread.reports',
        'x-resource-types': ['content.thread'],
        'x-exposure': 'public',
        'x-action': 'moderation:read_reports',
        security: [{ bearerAuth: [] }],
      },
    },
    ({ params: { id }, query, request, actor, admission, job, session, set }) => {
      set.headers['cache-control'] = 'private, no-store';
      return list(
        { kind: 'thread', id },
        { actor, deadline: job.deadline },
        query,
        request,
        (operation) => admission.run('normal', job, operation),
        session,
      );
    },
  );
  const post = thread.get(
    '/v1/posts/:id/reports',
    {
      ...listOptions,
      detail: {
        operationId: 'post.reports',
        'x-resource-types': ['content.post'],
        'x-exposure': 'public',
        'x-action': 'moderation:read_reports',
        security: [{ bearerAuth: [] }],
      },
    },
    ({ params: { id }, query, request, actor, admission, job, session, set }) => {
      set.headers['cache-control'] = 'private, no-store';
      return list(
        { kind: 'post', id },
        { actor, deadline: job.deadline },
        query,
        request,
        (operation) => admission.run('normal', job, operation),
        session,
      );
    },
  );

  const subject = post.get(
    '/v1/subjects/:id/reports',
    {
      ...listOptions,
      query: CatalogueReportPageQuerySchema,
      response: {
        200: withHeaders(strictContentSchema(CatalogueReportPageResponseSchema()), privateHeaders()),
        ...readFailures(),
      },
      detail: {
        operationId: 'subject_report.list',
        'x-resource-types': ['semantic.subject'],
        'x-exposure': 'public',
        'x-action': 'moderation:read_reports',
        security: [{ bearerAuth: [] }],
      },
    },
    ({ params: { id }, query, request, actor, admission, job, session, set }) => {
      set.headers['cache-control'] = 'private, no-store';
      return list(
        { kind: 'subject', id },
        { actor, deadline: job.deadline },
        query,
        request,
        (operation) => admission.run('normal', job, operation),
        session,
      );
    },
  );
  const realm = subject.get(
    '/v1/realms/:realmId/reports',
    {
      ...listOptions,
      params: t.Object({ realmId: t.String() }, { additionalProperties: false }),
      detail: {
        operationId: 'realm.reports',
        'x-resource-types': ['community.realm'],
        'x-exposure': 'public',
        'x-action': 'moderation:read_reports',
        security: [{ bearerAuth: [] }],
      },
    },
    ({ params: { realmId }, query, request, actor, admission, job, session, set }) => {
      set.headers['cache-control'] = 'private, no-store';
      return list(
        { kind: 'realm', id: realmId },
        { actor, deadline: job.deadline },
        query,
        request,
        (operation) => admission.run('normal', job, operation),
        session,
      );
    },
  );
  return realm.get(
    '/v1/catalogue/reports',
    {
      query: CatalogueReportPageQuerySchema,
      response: {
        200: withHeaders(strictContentSchema(CatalogueReportPageResponseSchema()), privateHeaders()),
        ...readFailures(),
      },
      detail: {
        operationId: 'catalogue_report.list',
        'x-exposure': 'public',
        'x-action': 'moderation:read_reports',
        security: [{ bearerAuth: [] }],
      },
    },
    ({ query, request, actor, admission, job, session, set }) => {
      set.headers['cache-control'] = 'private, no-store';
      return list(
        { kind: 'catalogue', id: GLOBAL_CONTEXT },
        { actor, deadline: job.deadline },
        query,
        request,
        (operation) => admission.run('normal', job, operation),
        session,
      );
    },
  );

  function list(
    target: ReportTarget | { kind: 'catalogue'; id: string },
    context: Parameters<typeof listSelectedTargetReports>[2],
    query: { cursor?: string; limit?: number } & import('./reports.ts').ReportSelection,
    request: Request,
    admit: <T>(operation: () => Promise<T>) => Promise<T>,
    session: { record: (value: ReturnType<typeof component>) => void },
  ) {
    rejectRepeatedReportQueryKeys(request);
    existingId(target.id);
    const authorityId =
      context.publicationPlaceId ??
      (target.kind === 'subject' || target.kind === 'catalogue' ? GLOBAL_CONTEXT : target.id);
    const nativeKind =
      context.publicationPlaceId && context.publicationPlaceId !== GLOBAL_CONTEXT
        ? 'realm'
        : target.kind === 'realm'
          ? target.kind
          : target.kind === 'catalogue' && query.targetKind === 'account'
            ? 'account'
            : undefined;
    return reportOperation(
      () =>
        admit(async () => {
          await requireReportInspection(dependencies, authorityId, context, nativeKind);
          let page;
          try {
            page =
              target.kind === 'catalogue'
                ? await listCatalogueReports(dependencies, context, query.cursor, query.limit ?? 20, query)
                : await listSelectedTargetReports(
                    dependencies,
                    target,
                    context,
                    query.cursor,
                    query.limit ?? 20,
                    query,
                  );
          } catch (error) {
            if (query.cursor !== undefined && error instanceof TypeError) throw new ProblemError('invalid_cursor');
            throw error;
          }
          await requireReportInspection(dependencies, authorityId, context, nativeKind);
          session.record(component(page.anchor));
          return { reports: [...page.entries], next: page.nextCursor };
        }),
      true,
    );
  }
}
