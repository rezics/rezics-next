import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import type { createApp } from '../http/route-metadata.ts';
import type { AccountActor } from '../request/access.ts';
import { strictContentSchema } from './schema-validation.ts';
import {
  commandContext,
  failures,
  knowledgeHeaders,
  knowledgePageInput,
  operation,
  requireAccount,
  sessionComponent,
  writeRate,
  writeSecurity,
} from './knowledge-routes.ts';
import {
  knowledgeCollaborationCheck,
  knowledgeCollaborationWriteAuthorization,
  readKnowledgeCollaborators,
  setKnowledgeCollaborator,
} from './knowledge-collaboration-access.ts';
import { KnowledgeNotFoundError, type KnowledgeDependencies } from './knowledge-model.ts';
import {
  readKnowledgeDocumentCompare,
  readKnowledgeNotebookMetadata,
  readKnowledgeOutline,
  readKnowledgePrivateDocument,
  type KnowledgeNotebookReadCheck,
} from './knowledge-reads.ts';
import { reviseKnowledgeDocument } from './knowledge-commands.ts';
import { snapshot } from './reads.ts';
import {
  KnowledgeCommandResponseSchema,
  KnowledgeDocumentCompareQuerySchema,
  KnowledgeDocumentCompareSchema,
  KnowledgeDocumentReviseSchema,
  KnowledgeIdSchema,
  KnowledgeNotebookMetadataSchema,
  KnowledgeOutlineSchema,
  KnowledgeTitlePrefix,
  KnowledgePageQuerySchema,
  KnowledgePrivateDocumentSchema,
} from './knowledge-schemas.ts';
import { knowledgeNotebookOwner } from './knowledge-store.ts';

const exposure = 'gate:knowledge_collaboration';
const resourceTypes = ['content.knowledge_notebook'];
const base = '/v1/knowledge/notebooks/:id/collaboration';
const documentPath = '/v1/knowledge/notebooks/:id/collaboration/documents/:documentId';
const management = '/v1/accounts/:accountId/knowledge/notebooks/:notebookId/collaborators';

function collaborationSchemas() {
  return memoizedValue(collaborationSchemas, () => {
    const role = t.Union([t.Literal('reader'), t.Literal('editor')]);
    const notebook = { id: KnowledgeIdSchema };
    const managementParams = { accountId: KnowledgeIdSchema, notebookId: KnowledgeIdSchema };
    const collaborator = t.Object({ accountId: KnowledgeIdSchema, role });
    const realm = t.Object({ realmId: KnowledgeIdSchema, role });
    return {
      notebook: t.Object(notebook, { additionalProperties: false }),
      document: t.Object({ ...notebook, documentId: KnowledgeIdSchema }, { additionalProperties: false }),
      management: t.Object(managementParams, { additionalProperties: false }),
      collaborator: t.Object(
        { ...managementParams, collaboratorId: KnowledgeIdSchema },
        { additionalProperties: false },
      ),
      realm: t.Object({ ...managementParams, realmId: KnowledgeIdSchema }, { additionalProperties: false }),
      outlineQuery: t.Object(
        {
          ...KnowledgePageQuerySchema.properties,
          parentPlacementId: t.Optional(KnowledgeIdSchema),
          titlePrefix: t.Optional(KnowledgeTitlePrefix),
        },
        { additionalProperties: false },
      ),
      metadata: t.Object(
        {
          ...KnowledgeNotebookMetadataSchema.properties,
          role: t.Union([t.Literal('owner'), role]),
        },
        { additionalProperties: false },
      ),
      list: t.Object(
        {
          collaborators: t.Array(collaborator),
          realms: t.Array(realm),
          next: t.Union([t.String(), t.Null()]),
        },
        { additionalProperties: false },
      ),
      setRole: t.Object({ role }, { additionalProperties: false }),
      setResult: t.Object(
        { accountId: KnowledgeIdSchema, role: t.Union([role, t.Null()]) },
        { additionalProperties: false },
      ),
      realmResult: t.Object(
        { realmId: KnowledgeIdSchema, role: t.Union([role, t.Null()]) },
        { additionalProperties: false },
      ),
    };
  });
}

async function collaborationRead(
  deps: KnowledgeDependencies,
  context: { actor: AccountActor; deadline: number },
  notebookId: string,
  requireEditor = false,
): Promise<{ accountId: string; check?: KnowledgeNotebookReadCheck }> {
  const address = await knowledgeNotebookOwner(deps.pool, notebookId, context.deadline);
  if (!address) throw new KnowledgeNotFoundError();
  const accountId = address.owner_account_id;
  if (accountId === context.actor.accountId) return { accountId };
  const { actor, deadline } = context;
  const read = await knowledgeCollaborationCheck(deps, actor, notebookId, 'knowledge_notebook:read', deadline);
  if (!requireEditor) return { accountId, check: read };
  const revise = await knowledgeCollaborationCheck(deps, actor, notebookId, 'knowledge_notebook:revise', deadline);
  return { accountId, check: async (client) => (await read(client)) && revise(client) };
}

function readDetail(operationId: string, action = 'knowledge_notebook:read') {
  return {
    operationId,
    'x-exposure': exposure,
    'x-action': action,
    ...(action === 'knowledge_notebook:revise' && {
      'x-required-actions': [action, 'knowledge_notebook:read'],
    }),
    'x-resource-types': resourceTypes,
    security: writeSecurity,
  };
}

function managementDetail(operationId: string, write = false) {
  return {
    operationId,
    'x-exposure': exposure,
    'x-action': write ? 'account:update' : 'account:read',
    ...(write ? { 'x-rate-limit': writeRate() } : {}),
    security: writeSecurity,
  };
}

export function knowledgeCollaborationRoutes(app: ReturnType<typeof createApp>, deps: KnowledgeDependencies) {
  const { headers, responseHeaders } = knowledgeHeaders();
  const schema = collaborationSchemas();
  return app
    .get(
      base,
      {
        params: schema.notebook,
        response: { 200: withHeaders(strictContentSchema(schema.metadata), responseHeaders), ...failures() },
        detail: readDetail('knowledge_notebook.collaboration'),
      },
      async ({ params: { id: notebookId }, actor, admission, job, session }) => {
        const context = { actor: requireAccount(actor), deadline: job.deadline };
        const result = await operation(() =>
          admission.run('normal', job, async () => {
            const { accountId, check } = await collaborationRead(deps, context, notebookId);
            if (!check) {
              const metadata = await readKnowledgeNotebookMetadata(deps, accountId, notebookId, context);
              return { value: { ...metadata.value, role: 'owner' as const }, anchors: metadata.anchors };
            }
            const canRevise = await knowledgeCollaborationCheck(
              deps,
              context.actor,
              notebookId,
              'knowledge_notebook:revise',
              job.deadline,
            );
            let role: 'reader' | 'editor' = 'reader';
            const metadata = await readKnowledgeNotebookMetadata(
              deps,
              accountId,
              notebookId,
              context,
              async (client) => {
                if (!(await check(client))) return false;
                if (await canRevise(client)) role = 'editor';
                return true;
              },
            );
            return { value: { ...metadata.value, role }, anchors: metadata.anchors };
          }),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        return result.value;
      },
    )
    .get(
      `${base}/outline`,
      {
        params: schema.notebook,
        query: strictContentSchema(schema.outlineQuery),
        response: { 200: withHeaders(strictContentSchema(KnowledgeOutlineSchema), responseHeaders), ...failures() },
        detail: readDetail('knowledge_notebook.collaboration_outline'),
      },
      async ({ params: { id: notebookId }, query, actor, admission, job, session }) => {
        const context = { actor: requireAccount(actor), deadline: job.deadline };
        const result = await operation(() =>
          admission.run('normal', job, async () => {
            const { accountId, check } = await collaborationRead(deps, context, notebookId);
            return readKnowledgeOutline(
              deps,
              accountId,
              notebookId,
              {
                ...knowledgePageInput(query),
                ...(query.titlePrefix === undefined ? {} : { titlePrefix: query.titlePrefix }),
                ...(query.parentPlacementId ? { parentPlacementId: query.parentPlacementId } : {}),
              },
              context,
              check,
            );
          }),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        return result.value;
      },
    )
    .get(
      documentPath,
      {
        params: schema.document,
        response: {
          200: withHeaders(strictContentSchema(KnowledgePrivateDocumentSchema()), responseHeaders),
          ...failures(),
        },
        detail: readDetail('knowledge_document.collaboration_read'),
      },
      async ({ params: { id: notebookId, documentId }, actor, admission, job, session }) => {
        const context = { actor: requireAccount(actor), deadline: job.deadline };
        const result = await operation(() =>
          admission.run('normal', job, async () => {
            const { accountId, check } = await collaborationRead(deps, context, notebookId);
            return readKnowledgePrivateDocument(deps, accountId, notebookId, documentId, context, undefined, check);
          }),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        return result.value;
      },
    )
    .get(
      `${documentPath}/compare`,
      {
        params: schema.document,
        query: strictContentSchema(KnowledgeDocumentCompareQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeDocumentCompareSchema()), responseHeaders),
          ...failures(),
        },
        detail: readDetail('knowledge_document.collaboration_compare', 'knowledge_notebook:revise'),
      },
      async ({ params: { id: notebookId, documentId }, query, actor, admission, job, session }) => {
        const context = { actor: requireAccount(actor), deadline: job.deadline };
        const result = await operation(() =>
          admission.run('normal', job, async () => {
            const { accountId, check } = await collaborationRead(deps, context, notebookId, true);
            return readKnowledgeDocumentCompare(
              deps,
              accountId,
              notebookId,
              documentId,
              [query.leftRevisionId, query.rightRevisionId],
              context,
              check,
            );
          }),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        return result.value;
      },
    )
    .patch(
      documentPath,
      {
        params: schema.document,
        headers,
        body: strictContentSchema(KnowledgeDocumentReviseSchema()),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeCommandResponseSchema), responseHeaders),
          ...failures(),
        },
        detail: {
          ...readDetail('knowledge_document.collaboration_revise', 'knowledge_notebook:revise'),
          'x-rate-limit': writeRate(),
        },
      },
      async ({ params: { id: notebookId, documentId }, body, request, actor, admission, job, session }) => {
        const viewer = requireAccount(actor);
        const context = commandContext(request, job.deadline);
        const result = await operation(() =>
          admission.run('normal', job, async () => {
            const { check } = await collaborationRead(deps, { actor: viewer, deadline: job.deadline }, notebookId);
            if (check) {
              const visible = await snapshot(deps, notebookId, context, check);
              if (!visible.value) throw new KnowledgeNotFoundError();
            }
            const authorization = check
              ? await knowledgeCollaborationWriteAuthorization(deps, viewer, notebookId, context)
              : undefined;
            return reviseKnowledgeDocument(deps, viewer, documentId, body, context, {
              notebookId,
              ...(authorization ? { authorization } : {}),
            });
          }),
        );
        session.record(result);
        return result.value;
      },
    )
    .get(
      management,
      {
        params: schema.management,
        query: strictContentSchema(KnowledgePageQuerySchema),
        response: { 200: withHeaders(strictContentSchema(schema.list), responseHeaders), ...failures() },
        detail: managementDetail('knowledge_notebook.collaborators'),
      },
      async ({ params: { accountId, notebookId }, query, actor, admission, job, session }) => {
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readKnowledgeCollaborators(
              deps,
              requireAccount(actor),
              accountId,
              notebookId,
              job.deadline,
              knowledgePageInput(query),
            ),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        return {
          next: result.value.next,
          collaborators: result.value.collaborators.flatMap(({ subject, role }) =>
            subject.kind === 'account' ? [{ accountId: subject.id, role }] : [],
          ),
          realms: result.value.collaborators.flatMap(({ subject, role }) =>
            subject.kind === 'realm' ? [{ realmId: subject.id, role }] : [],
          ),
        };
      },
    )
    .put(
      `${management}/:collaboratorId`,
      {
        params: schema.collaborator,
        headers,
        body: strictContentSchema(schema.setRole),
        response: { 200: withHeaders(strictContentSchema(schema.setResult), responseHeaders), ...failures() },
        detail: managementDetail('knowledge_notebook.set_collaborator', true),
      },
      async ({ params: { accountId, notebookId, collaboratorId }, body, request, actor, admission, job, session }) => {
        const result = await operation(() =>
          admission.run('normal', job, () =>
            setKnowledgeCollaborator(
              deps,
              requireAccount(actor),
              accountId,
              notebookId,
              { kind: 'account', id: collaboratorId },
              body.role,
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        return { accountId: collaboratorId, role: result.value.role };
      },
    )
    .delete(
      `${management}/:collaboratorId`,
      {
        params: schema.collaborator,
        headers,
        response: { 200: withHeaders(strictContentSchema(schema.setResult), responseHeaders), ...failures() },
        detail: managementDetail('knowledge_notebook.remove_collaborator', true),
      },
      async ({ params: { accountId, notebookId, collaboratorId }, request, actor, admission, job, session }) => {
        const result = await operation(() =>
          admission.run('normal', job, () =>
            setKnowledgeCollaborator(
              deps,
              requireAccount(actor),
              accountId,
              notebookId,
              { kind: 'account', id: collaboratorId },
              null,
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        return { accountId: collaboratorId, role: result.value.role };
      },
    )
    .put(
      `${management}/realms/:realmId`,
      {
        params: schema.realm,
        headers,
        body: strictContentSchema(schema.setRole),
        response: { 200: withHeaders(strictContentSchema(schema.realmResult), responseHeaders), ...failures() },
        detail: managementDetail('knowledge_notebook.set_realm_collaborator', true),
      },
      async ({ params: { accountId, notebookId, realmId }, body, request, actor, admission, job, session }) => {
        const result = await operation(() =>
          admission.run('normal', job, () =>
            setKnowledgeCollaborator(
              deps,
              requireAccount(actor),
              accountId,
              notebookId,
              { kind: 'realm', id: realmId, role: 'member' },
              body.role,
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        return { realmId, role: result.value.role };
      },
    )
    .delete(
      `${management}/realms/:realmId`,
      {
        params: schema.realm,
        headers,
        response: { 200: withHeaders(strictContentSchema(schema.realmResult), responseHeaders), ...failures() },
        detail: managementDetail('knowledge_notebook.remove_realm_collaborator', true),
      },
      async ({ params: { accountId, notebookId, realmId }, request, actor, admission, job, session }) => {
        const result = await operation(() =>
          admission.run('normal', job, () =>
            setKnowledgeCollaborator(
              deps,
              requireAccount(actor),
              accountId,
              notebookId,
              { kind: 'realm', id: realmId, role: 'member' },
              null,
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        return { realmId, role: result.value.role };
      },
    );
}
