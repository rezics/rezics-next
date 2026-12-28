import { t } from 'elysia';
import type { TemplateCommand } from '@rezics/document/template-library';
import { templateKind, templateSchema, templateInputSchema } from '@rezics/document/templates';
import { customMethod, defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { idempotencyKeyOf, IDEMPOTENCY_HEADER } from '../http/request.ts';
import { problemSchema } from '../http/problem.ts';
import { activeTemplateKinds, templateMode } from './availability.ts';
import { writeTemplate } from './commands.ts';
import {
  archive,
  archiveQuery,
  capabilities,
  command,
  commandResult,
  detailQuery,
  listQuery,
  previewRequest,
  previewResult,
  templateDetail,
  templatePage,
  templateParams,
} from './contract.ts';
import {
  forbidden,
  instantiate,
  requireActor,
  requireMode,
  requireRoute,
  validateDefinition,
  type Config,
} from './policy.ts';
import { archiveTemplate, listTemplates, readTemplate } from './reads.ts';

const path = '/v1/templates';
function detail(operation: string) {
  return {
    operationId: 'template.' + operation,
    'x-action': 'template:read',
    'x-exposure': 'public',
    'x-private-response': true,
    security: [{ bearerAuth: [] }, {}],
  };
}
export function templateRoutes(app: ReturnType<typeof createApp>, config: Config) {
  const bounded = {
    'x-body-limit': 600 * 1024,
    'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
  };

  const readFailures = {
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed'),
    404: problemSchema('not_found'),
    410: problemSchema('template_unavailable'),
    503: problemSchema(
      'dependency_unavailable',
      'semantic_not_ready',
      'overloaded',
      'deadline_exceeded',
      'partition_unavailable',
    ),
  };
  const validationFailures = {
    ...readFailures,
    409: problemSchema('template_read_only'),
    413: problemSchema('content_too_large'),
  };
  const writeFailures = {
    ...validationFailures,
    409: problemSchema('conflict', 'template_read_only'),
    410: problemSchema('template_unavailable', 'command_result_erased'),
    422: problemSchema('idempotency_conflict'),
  };

  return app
    .get(
      '/v1/templates/capabilities',
      {
        query: t.Object({ brief: t.Optional(t.Literal('1')) }, { additionalProperties: false }),
        response: { 200: capabilities, ...readFailures },
        detail: detail('capabilities'),
      },
      ({ set, query }) => {
        set.headers['cache-control'] = 'private, no-store';
        const mode = templateMode();
        return { mode, kinds: activeTemplateKinds(), schema: mode === 'off' || query.brief ? null : templateSchema };
      },
    )
    .get(
      path,
      {
        query: listQuery,
        response: { 200: templatePage, ...readFailures },
        detail: detail('list'),
      },
      ({ actor, query, set, admission, job }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => listTemplates(config, actor, query, job.deadline));
      },
    )
    .get(
      '/v1/templates/:id',
      {
        params: templateParams,
        query: detailQuery,
        response: { 200: templateDetail, ...readFailures },
        detail: detail('get'),
      },
      ({ actor, params, query, set, admission, job }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          readTemplate(config, actor, { id: params.id, ...query }, job.deadline),
        );
      },
    )
    .get(
      '/v1/templates/:id/archive',
      {
        params: templateParams,
        query: archiveQuery,
        response: { 200: archive, ...readFailures },
        detail: detail('archive'),
      },
      ({ actor, params, query, set, admission, job }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          archiveTemplate(config, actor, { id: params.id, ...query }, job.deadline),
        );
      },
    )
    .post(
      customMethod(path, 'preview'),
      {
        body: previewRequest,
        response: { 200: previewResult, ...validationFailures },
        detail: { ...detail('preview'), ...bounded },
      },
      ({ set, body }) => {
        set.headers['cache-control'] = 'private, no-store';
        requireMode();
        const definition = body.definition;
        validateDefinition(definition);
        return {
          kind: templateKind(definition),
          inputSchema: templateInputSchema(definition),
          ...(body.inputs ? { body: instantiate(definition, body.inputs) } : {}),
        };
      },
    )
    .post(
      path,
      {
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: command,
        response: { 200: commandResult, ...writeFailures },
        detail: {
          ...detail('change'),
          ...bounded,
          'x-action': 'template:write',
          'x-required-actions': ['template:write', 'template:read'],
          'x-authority-anchor': 'own-account',
          'x-authority-resource-types': ['access.account'],
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ actor, body, headers, set, admission, job, authorizeCommand, session }) => {
        set.headers['cache-control'] = 'private, no-store';
        const account = requireActor(actor);
        const authorization = await authorizeCommand(
          { route: requireRoute(account.accountId), id: account.accountId },
          forbidden,
        );
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const outcome = await admission.run('normal', job, () =>
          writeTemplate(config, account, authorization, job.deadline, key, body as TemplateCommand),
        );
        session.record(outcome);
        return outcome.value;
      },
    );
}
