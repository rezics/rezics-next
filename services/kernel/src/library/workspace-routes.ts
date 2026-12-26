import { t } from 'elysia';
import type { Pool } from 'pg';
import { throwAccessUnavailable } from '../access/unavailable.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { createApp } from '../http/route-metadata.ts';
import { ProblemError, problemSchema } from '../http/problem.ts';
import { IDEMPOTENCY_HEADER, idempotencyKeyOf, type Admission, type JobContext } from '../http/request.ts';
import { defineRateLimit } from '../http/route-metadata.ts';
import { AuthenticationError, type AccessCheck, type Actor, type Resource } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import type { WorkspacePort } from './workspace.ts';
import type { WorkspaceActor } from './workspace-access.ts';
import {
  workspaceFilter,
  workspacePage,
  workspaceCommand,
  workspaceReceipt,
  workspaceRead,
  workspaceWrite,
  workspaceProgress,
  workspaceBytes,
} from './workspace-contract.ts';

type Scope = {
  actor: Actor;
  authorize(resource: Resource): Promise<AccessCheck>;
  admission: Admission;
  job: JobContext;
  set: { headers: Record<string, unknown> };
};
const errors = () => ({
  400: problemSchema('invalid_request'),
  401: problemSchema('authentication_required', 'invalid_credentials'),
  403: problemSchema('platform_closed', 'account_suspended', 'forbidden'),
  404: problemSchema('not_found'),
  409: problemSchema('conflict'),
  413: problemSchema('content_too_large'),
  422: problemSchema('idempotency_conflict'),
  503: problemSchema('dependency_unavailable', 'deadline_exceeded', 'overloaded', 'partition_unavailable'),
});
function detail(operation: string, scope: string, write = false) {
  return {
    operationId: 'asset_workspace.' + operation,
    'x-requires-mount': 'asset-workspace',
    'x-exposure': 'gate:personal_library',
    'x-action': 'asset_workspace:' + scope,
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': ['access.account'],
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
    ...(write ? { 'x-body-limit': 600000, 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) } : {}),
  };
}
export function workspaceRoutes(app: ReturnType<typeof createApp>, deps: { pool: Pool; workspace?: WorkspacePort }) {
  async function visit<T>(ctx: Scope, work: (workspace: WorkspacePort, actor: WorkspaceActor) => Promise<T>) {
    ctx.set.headers['cache-control'] = 'private, no-store';
    const { actor, authorize, admission, job } = ctx;
    if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
    const route = routeOf(actor.accountId);
    if (route === null) throw new ProblemError('forbidden');
    try {
      const check = await authorize({ id: actor.accountId, route });
      return await admission.run('normal', job, async () => {
        if (!(await withBoundedReadConnection(deps.pool, job.deadline, check))) throw new ProblemError('forbidden');
        if (!deps.workspace) throw new ProblemError('dependency_unavailable');
        return work(deps.workspace, {
          accountId: actor.accountId,
          deadline: job.deadline,
          delegated: actor.requestedBy !== null,
          readPurchases: actor.scopes.includes('asset_shop:read'),
        });
      });
    } catch (error) {
      throwAccessUnavailable(error, job.deadline);
      throw error;
    }
  }
  return app
    .get(
      '/v1/assetWorkspace',
      { query: workspaceFilter, response: { 200: workspacePage, ...errors() }, detail: detail('page', 'read') },
      (ctx) => visit(ctx, (service, actor) => service.page(actor, ctx.query)),
    )
    .post(
      '/v1/assetWorkspace',
      {
        body: workspaceCommand,
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String() }),
        response: { 200: workspaceReceipt, ...errors() },
        detail: detail('change', 'write', true),
      },
      (ctx) =>
        visit(ctx, (service, actor) =>
          service.commit(actor, idempotencyKeyOf(ctx.headers[IDEMPOTENCY_HEADER]), ctx.body),
        ),
    )
    .post(
      '/v1/assetWorkspace/upload',
      {
        body: workspaceWrite,
        response: { 200: workspaceProgress, ...errors() },
        detail: detail('upload', 'upload', true),
      },
      (ctx) => visit(ctx, (service, actor) => service.upload(actor, ctx.body)),
    )
    .post(
      '/v1/assetWorkspace/file',
      { body: workspaceRead, response: { 200: workspaceBytes, ...errors() }, detail: detail('file', 'download') },
      (ctx) => visit(ctx, (service, actor) => service.file(actor, ctx.body)),
    );
}
