import { t } from 'elysia';
import { problemSchema } from '../http/problem.ts';
import { idempotencyKeyOf, IDEMPOTENCY_HEADER } from '../http/request.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { writeAtlas } from './commands.ts';
import { atlasList, commandResult, createAtlasSchemas, detailQuery, listQuery, params } from './contract.ts';
import { forbidden, requireAccount, requireRoute, type Config } from './policy.ts';
import { listAtlases, readAtlas } from './reads.ts';

const path = '/v1/atlases';
function routeSchemas() {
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
  return { ...createAtlasSchemas(), failures };
}
let schemas: ReturnType<typeof routeSchemas> | undefined;
const detail = {
  'x-action': 'atlas:read',
  'x-exposure': 'public',
  'x-private-response': true,
  security: [{ bearerAuth: [] }, {}],
};
export function atlasRoutes(app: ReturnType<typeof createApp>, config: Config) {
  const { atlasDetail, command, failures } = (schemas ??= routeSchemas());
  return app
    .get(
      path,
      {
        query: listQuery,
        response: { 200: atlasList, ...failures },
        detail: { ...detail, operationId: 'atlas.list' },
      },
      ({ actor, query, set, admission, job }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => listAtlases(config, actor, query, job.deadline));
      },
    )
    .get(
      '/v1/atlases/:id',
      {
        params,
        query: detailQuery,
        response: { 200: atlasDetail, ...failures },
        detail: { ...detail, operationId: 'atlas.get' },
      },
      ({ actor, params, query, set, admission, job }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => readAtlas(config, actor, { id: params.id, ...query }, job.deadline));
      },
    )
    .post(
      path,
      {
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: command,
        response: {
          200: commandResult,
          ...failures,
          409: problemSchema('conflict'),
          410: problemSchema('command_result_erased'),
          413: problemSchema('content_too_large'),
          422: problemSchema('idempotency_conflict'),
        },
        detail: {
          ...detail,
          operationId: 'atlas.change',
          'x-body-limit': 320 * 1024,
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          'x-action': 'atlas:write',
          'x-required-actions': ['atlas:write', 'atlas:read'],
          'x-authority-anchor': 'own-account',
          'x-authority-resource-types': ['access.account'],
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ actor, body, headers, set, admission, job, authorizeCommand, session }) => {
        set.headers['cache-control'] = 'private, no-store';
        const account = requireAccount(actor);
        const authorization = await authorizeCommand(
          { route: requireRoute(account.accountId), id: account.accountId },
          forbidden,
        );
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const outcome = await admission.run('normal', job, () =>
          writeAtlas(config, account, authorization, job.deadline, key, body),
        );
        session.record(outcome);
        return outcome.value;
      },
    );
}
