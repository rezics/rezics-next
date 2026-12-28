import { t } from 'elysia';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { problemSchema } from '../http/problem.ts';
import { idempotencyKeyOf, IDEMPOTENCY_HEADER } from '../http/request.ts';
import { writePath } from './commands.ts';
import { pathSchemas } from './contract.ts';
import type { DestinationConfig } from './destinations.ts';
import { listBindings, listNamespaces } from './lists.ts';
import { account, forbidden, route } from './policy.ts';
import { getNamespace, resolve } from './reads.ts';

function detail(operation: string) {
  return {
    operationId: 'path.' + operation,
    'x-action': 'path:read',
    'x-exposure': 'public',
    'x-private-response': true,
    security: [{ bearerAuth: [] }, {}],
  };
}
export function pathRoutes(app: ReturnType<typeof createApp>, config: DestinationConfig) {
  const {
    binding,
    bindingPage,
    bindingQuery,
    command,
    inventoryQuery,
    namespace,
    namespacePage,
    namespaceQuery,
    outcome,
    resolveQuery,
  } = pathSchemas();
  const failures = {
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed'),
    404: problemSchema('not_found'),
    503: problemSchema(
      'dependency_unavailable',
      'semantic_not_ready',
      'overloaded',
      'deadline_exceeded',
      'partition_unavailable',
    ),
  };
  return app
    .get(
      '/v1/paths/resolve',
      {
        query: resolveQuery,
        response: { 200: binding, ...failures },
        detail: detail('resolve'),
      },
      ({ actor, query, set, admission, job }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => resolve(config, actor, query, job.deadline));
      },
    )
    .get(
      '/v1/paths/namespace',
      {
        query: namespaceQuery,
        response: { 200: namespace, ...failures },
        detail: detail('namespace'),
      },
      ({ actor, query, set, admission, job }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => getNamespace(config, actor, query.id, job.deadline));
      },
    )
    .get(
      '/v1/paths/namespaces',
      {
        query: inventoryQuery,
        response: { 200: namespacePage, ...failures },
        detail: detail('namespaces'),
      },
      ({ actor, query, set, admission, job }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => listNamespaces(config, actor, query, job.deadline));
      },
    )
    .get(
      '/v1/paths/bindings',
      {
        query: bindingQuery,
        response: { 200: bindingPage, ...failures },
        detail: detail('bindings'),
      },
      ({ actor, query, set, admission, job }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => listBindings(config, actor, query, job.deadline));
      },
    )
    .post(
      '/v1/paths/commands',
      {
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: command,
        response: {
          200: outcome,
          ...failures,
          409: problemSchema('conflict'),
          410: problemSchema('command_result_erased'),
          413: problemSchema('content_too_large'),
          422: problemSchema('idempotency_conflict'),
        },
        detail: {
          ...detail('change'),
          'x-action': 'path:write',
          'x-required-actions': ['path:write', 'path:read'],
          'x-authority-anchor': 'own-account',
          'x-authority-resource-types': ['access.account'],
          'x-body-limit': 8192,
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ actor, body, headers, set, admission, job, authorizeCommand, session }) => {
        set.headers['cache-control'] = 'private, no-store';
        const viewer = account(actor);
        const authorization = await authorizeCommand(
          { route: route(viewer.accountId), id: viewer.accountId },
          forbidden,
        );
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          writePath(config, viewer, authorization, job.deadline, key, body),
        );
        session.record(result);
        return result.value;
      },
    );
}
