import { t } from 'elysia';
import type { Access } from '../../request/access.ts';
import { problemSchema } from '../../http/problem.ts';
import type { definitionRoutes } from '../../semantic/http/definitions.ts';
import { auditAction, auditPath, readStaffAudit, type AuditDependencies } from './read.ts';

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
const date = t.String({ format: 'date-time', maxLength: 40 });
const target = t.String({ pattern: '^(?:[a-z0-9_-]{1,64}|sha256:[0-9a-f]{64})$' });
const action = t.String({ pattern: '^[a-z][a-z_.:-]{1,80}$' });
const cursor = t.String({ minLength: 1, maxLength: 4096 });
const nullable = (maxLength: number) => t.Union([t.String({ maxLength }), t.Null()]);
const item = t.Object(
  {
    actorId: id,
    actorHandle: nullable(64),
    action,
    targetId: target,
    targetHandle: nullable(64),
    at: date,
    result: t.Union([t.Literal('recorded'), t.Literal('unchanged'), t.Literal('accepted')]),
    reason: nullable(500),
    subjectRole: t.Union([t.Literal('member'), t.Literal('owner'), t.Null()]),
    role: nullable(128),
    permissions: t.Array(t.String({ maxLength: 128 }), { maxItems: 8 }),
    omitted: t.Integer({ minimum: 0, maximum: 1000 }),
    tier: nullable(16),
    revision: nullable(20),
  },
  closed,
);

export function staffAuditRoutes(
  app: ReturnType<typeof definitionRoutes>,
  deps: Omit<AuditDependencies, 'access'> & { access: () => Access },
) {
  return app.get(
    auditPath,
    {
      query: t.Object(
        {
          cursor: t.Optional(cursor),
          limit: t.Optional(t.Numeric({ minimum: 1, maximum: 20, multipleOf: 1, default: 20 })),
          actorId: t.Optional(id),
          targetId: t.Optional(target),
          action: t.Optional(action),
          from: t.Optional(date),
          until: t.Optional(date),
        },
        closed,
      ),
      response: {
        200: t.Object(
          {
            viewerId: id,
            items: t.Array(item, { maxItems: 20 }),
            next: t.Union([cursor, t.Null()]),
          },
          closed,
        ),
        400: problemSchema('invalid_request', 'invalid_cursor'),
        401: problemSchema('authentication_required', 'invalid_credentials'),
        403: problemSchema('forbidden', 'account_suspended'),
        503: problemSchema(
          'overloaded',
          'deadline_exceeded',
          'partition_unavailable',
          'transaction_retry_exhausted',
          'dependency_unavailable',
        ),
      },
      detail: {
        operationId: 'staff.audit',
        'x-action': auditAction,
        'x-exposure': 'public',
        security: [{ bearerAuth: [] }],
      },
    },
    async ({ actor, query, job, admission, set }) => {
      set.headers['cache-control'] = 'private, no-store';
      return admission.run('normal', job, () =>
        readStaffAudit({ ...deps, access: deps.access() }, actor, query, job.deadline),
      );
    },
  );
}
