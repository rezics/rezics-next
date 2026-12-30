import { fileLimit } from '@rezics/definitions/research-table';
import { t } from 'elysia';
import { memoizedValue } from '../../memoized.ts';
import { customMethod, type createApp } from '../../http/route-metadata.ts';
import { KNOWLEDGE_PAGE_LIMIT, type KnowledgeDependencies } from '../knowledge-model.ts';
import {
  commandContext,
  knowledgeHeaders,
  knowledgeResponse as response,
  knowledgePageInput,
  operation,
  requireAccount,
  sessionComponent,
  writeRate,
  writeSecurity,
} from '../knowledge-routes.ts';
import { KnowledgeIdSchema as uuid, KnowledgePageQuerySchema } from '../knowledge-schemas.ts';
import { strictContentSchema } from '../schema-validation.ts';
import { changeResearchTable } from './commands.ts';
import { listResearchTables, readResearchTable } from './reads.ts';
import { tableSchemas } from './schemas.ts';

const base = '/v1/accounts/:accountId/knowledge/tables';
const entry = `${base}/:tableId` as const;
const closed = { additionalProperties: false };

function tableRouteSchemas() {
  return memoizedValue(tableRouteSchemas, () => {
    const { summary, receipt, tableName, tableSchema } = tableSchemas();
    const owner = t.Object({ accountId: uuid }, closed);
    const address = t.Object({ accountId: uuid, tableId: uuid }, closed);
    const page = t.Object(
      { items: t.Array(summary, { maxItems: KNOWLEDGE_PAGE_LIMIT }), next: t.Union([t.String(), t.Null()]) },
      closed,
    );
    const detail = t.Object({ ...summary.properties, table: tableSchema }, closed);

    return { owner, address, page, detail, receipt, tableName, tableSchema };
  });
}

function metadata(name: string, write = false) {
  return {
    operationId: 'knowledge_table.' + name,
    'x-exposure': 'public',
    'x-private-response': true,
    'x-action': write ? 'account:update' : 'account:read',
    'x-account-authority': 'self',
    'x-authority-resource-types': ['access.account'],
    security: writeSecurity,
    ...(write
      ? {
          'x-rate-limit': writeRate(),
          'x-body-limit': name === 'create' || name === 'revise' ? fileLimit + 4096 : 4096,
        }
      : {}),
  };
}

export function tableRoutes(app: ReturnType<typeof createApp>, deps: KnowledgeDependencies) {
  const { headers } = knowledgeHeaders();
  const { owner, address, page, detail, receipt, tableName, tableSchema } = tableRouteSchemas();
  return app
    .get(
      base,
      {
        params: owner,
        query: strictContentSchema(KnowledgePageQuerySchema),
        response: response(page),
        detail: metadata('list'),
      },
      async ({ params, query, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            listResearchTables(deps, params.accountId, knowledgePageInput(query), { actor, deadline: job.deadline }),
          ),
        );
        session.record(sessionComponent(result.anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .get(
      entry,
      { params: address, response: response(detail), detail: metadata('read') },
      async ({ params, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readResearchTable(deps, params.accountId, params.tableId, { actor, deadline: job.deadline }),
          ),
        );
        session.record(sessionComponent(result.anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      base,
      {
        params: owner,
        headers,
        body: strictContentSchema(t.Object({ name: tableName, table: tableSchema }, closed)),
        response: response(receipt),
        detail: metadata('create', true),
      },
      async ({ params, body, request, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeResearchTable(
              deps,
              actor,
              params.accountId,
              { ...body, kind: 'create' },
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .put(
      entry,
      {
        params: address,
        headers,
        body: strictContentSchema(t.Object({ expectedVersionId: uuid, table: tableSchema }, closed)),
        response: response(receipt),
        detail: metadata('revise', true),
      },
      async ({ params, body, request, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeResearchTable(
              deps,
              actor,
              params.accountId,
              { ...body, kind: 'revise', tableId: params.tableId },
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod(entry, 'rename'),
      {
        params: address,
        headers,
        body: strictContentSchema(t.Object({ expectedVersionId: uuid, name: tableName }, closed)),
        response: response(receipt),
        detail: metadata('rename', true),
      },
      async ({ params, body, request, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeResearchTable(
              deps,
              actor,
              params.accountId,
              { ...body, kind: 'rename', tableId: params.tableId },
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod(entry, 'trash'),
      {
        params: address,
        headers,
        body: strictContentSchema(t.Object({ expectedVersionId: uuid }, closed)),
        response: response(receipt),
        detail: metadata('delete', true),
      },
      async ({ params, body, request, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeResearchTable(
              deps,
              actor,
              params.accountId,
              { ...body, kind: 'delete', tableId: params.tableId },
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    );
}
