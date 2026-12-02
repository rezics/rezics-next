import type { KnowledgeCollaboratorRole, KnowledgeCollaboratorSubject } from '../access/content-adapter.ts';
import {
  authoritativeTimeValue,
  mintReadTime,
  noEffect,
  principalCommandIdentity,
  releaseOperationalTime,
  runCommand,
  type CommandAuthorization,
} from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import type { AccessCheck, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor } from '../tokens/cursor.ts';
import {
  accessCheck,
  accessCommandAuthorization,
  commandAccessContext,
  isActiveKnowledgeAccount,
  lockKnowledgeCollaboratorAccount,
  prepareKnowledgeCollaboratorRecipient,
  readKnowledgeCollaborationRolePage,
  replaceKnowledgeCollaborationRole,
} from './access-port.ts';
import { ContentForbiddenError } from './commands.ts';
import { lockKnowledgeNotebook } from './knowledge-eligibility.ts';
import {
  KNOWLEDGE_PAGE_LIMIT,
  KnowledgeInvalidCursorError,
  KnowledgeInvalidInputError,
  KnowledgeNotFoundError,
  type KnowledgeCommandContext,
  type KnowledgeDependencies,
  type KnowledgePageInput,
} from './knowledge-model.ts';
import { knowledgeNotebookOwner, knowledgeNotebookSelection } from './knowledge-store.ts';
import { snapshot } from './reads.ts';

export type { KnowledgeCollaboratorRole, KnowledgeCollaboratorSubject };

type CollaborationAction = 'knowledge_notebook:read' | 'knowledge_notebook:revise';

export async function knowledgeCollaborationCheck(
  deps: KnowledgeDependencies,
  actor: Actor,
  notebookId: string,
  action: CollaborationAction,
  deadline: number,
): Promise<AccessCheck> {
  if (actor.kind !== 'account' || !actor.scopes.includes(action)) return async () => false;
  const notebook = await knowledgeNotebookOwner(deps.pool, notebookId, deadline);
  if (!notebook) return async () => false;
  const check = await accessCheck(
    deps.access,
    actor,
    action,
    { route: notebook.route, id: notebookId },
    { pool: deps.pool, deadline },
  );
  return async (client, time) =>
    (await isActiveKnowledgeAccount(client, notebook.route, notebook.owner_account_id)) && check(client, time);
}

export async function knowledgeCollaborationWriteAuthorization(
  deps: KnowledgeDependencies,
  actor: Actor,
  notebookId: string,
  context: KnowledgeCommandContext,
): Promise<CommandAuthorization> {
  if (actor.kind !== 'account') throw new KnowledgeNotFoundError();
  const notebook = await knowledgeNotebookOwner(deps.pool, notebookId, context.deadline);
  if (!notebook) throw new KnowledgeNotFoundError();
  const route = notebook.route;
  const ownerId = notebook.owner_account_id;
  if (actor.accountId === ownerId) return notebookOwnerAuthorization(deps, actor, ownerId, notebookId, context);
  const authorization = await accessCommandAuthorization(
    deps.access,
    actor,
    'knowledge_notebook:revise',
    { route, id: notebookId },
    { pool: deps.pool, deadline: context.deadline },
    () => new ContentForbiddenError(),
  );
  return {
    ...authorization,
    async authorize(tx, attempt, evidence) {
      if (!(await lockKnowledgeCollaboratorAccount(tx, actor.accountId, route))) throw authorization.denied();
      await lockKnowledgeNotebook(tx, route, notebookId, ownerId);
      if (!(await isActiveKnowledgeAccount(tx, route, ownerId))) throw new KnowledgeNotFoundError();
      return authorization.authorize(tx, attempt, evidence);
    },
  };
}

async function notebookOwnerAuthorization(
  deps: KnowledgeDependencies,
  actor: Actor,
  accountId: string,
  notebookId: string,
  { deadline }: KnowledgeCommandContext,
) {
  const route = routeOf(notebookId);
  if (actor.kind !== 'account' || actor.accountId !== accountId || route === null || routeOf(accountId) !== route)
    throw new KnowledgeNotFoundError();
  const base = await accessCommandAuthorization(
    deps.access,
    actor,
    'account:update',
    { route, id: accountId },
    { pool: deps.pool, deadline },
    () => new ContentForbiddenError(),
  );
  return {
    ...base,
    resource: { route, id: notebookId },
    async authorize(tx, attempt, evidence) {
      await lockKnowledgeNotebook(tx, route, notebookId, accountId);
      return base.authorize(tx, attempt, evidence);
    },
  } satisfies CommandAuthorization;
}

export async function readKnowledgeCollaborators(
  deps: KnowledgeDependencies,
  actor: Actor,
  accountId: string,
  notebookId: string,
  deadline: number,
  query: KnowledgePageInput = {},
) {
  const route = routeOf(notebookId);
  if (actor.kind !== 'account' || actor.accountId !== accountId || route === null || routeOf(accountId) !== route)
    throw new KnowledgeNotFoundError();
  const limit = query.limit ?? KNOWLEDGE_PAGE_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > KNOWLEDGE_PAGE_LIMIT) throw new KnowledgeInvalidInputError();
  const check = await accessCheck(
    deps.access,
    actor,
    'account:read',
    { route, id: accountId },
    { pool: deps.pool, deadline },
  );
  const binding = {
    operation: 'knowledge_notebook.collaborators',
    parameters: { accountId, notebookId, clientId: actor.clientId, requestedBy: actor.requestedBy, limit },
  };
  const result = await snapshot(deps, notebookId, { deadline }, async (client) => {
    const time = await mintReadTime(client, deps.clock);
    try {
      if (!(await check(client, time))) throw new KnowledgeNotFoundError();
      const notebook = await knowledgeNotebookSelection(client, route, notebookId);
      if (notebook?.owner_account_id !== accountId) throw new KnowledgeNotFoundError();
      const at = authoritativeTimeValue(time);
      const now = Date.parse(at);
      let after = '0';
      if (query.cursor !== undefined) {
        const cursor = decodeCursor(deps.tokens, binding, query.cursor, now);
        if (
          !cursor.ok ||
          cursor.epoch !== 1 ||
          cursor.after.length !== 1 ||
          typeof cursor.after[0] !== 'string' ||
          !/^[1-9][0-9]{0,18}$/.test(cursor.after[0]) ||
          BigInt(cursor.after[0]) > 9223372036854775807n
        )
          throw new KnowledgeInvalidCursorError();
        after = cursor.after[0];
      }
      const rows = await readKnowledgeCollaborationRolePage(client, { route, id: notebookId }, at, after, limit + 1);
      const page = rows.slice(0, limit);
      return {
        collaborators: page.map(({ subject, role }) => ({ subject, role })),
        next:
          rows.length > limit ? encodeCursor(deps.tokens, binding, { epoch: 1, after: [page.at(-1)!.key] }, now) : null,
      };
    } finally {
      releaseOperationalTime(time);
    }
  });
  return { value: result.value, anchors: [result.anchor] };
}

export async function setKnowledgeCollaborator(
  deps: KnowledgeDependencies,
  actor: Actor,
  accountId: string,
  notebookId: string,
  subject: KnowledgeCollaboratorSubject,
  role: KnowledgeCollaboratorRole | null,
  context: KnowledgeCommandContext,
) {
  const resourceRoute = routeOf(notebookId);
  if (resourceRoute === null) throw new KnowledgeNotFoundError();
  const recipient = { ...subject, id: subject.id.toLowerCase() };
  if (routeOf(recipient.id) === null || recipient.id === accountId) throw new KnowledgeInvalidInputError();
  if (role !== 'reader' && role !== 'editor' && role !== null) throw new KnowledgeInvalidInputError();
  const base = await notebookOwnerAuthorization(deps, actor, accountId, notebookId, context);
  // The target is part of request equality. The response needs only the resulting role.
  const value = { role };
  const kind = 'content.knowledge.collaborator.set';
  const resource = base.resource;
  return runCommand(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      clock: deps.clock,
      partition: partitionOf(resourceRoute),
      deadline: context.deadline,
      receipt: {
        kind,
        key: context.idempotencyKey,
        digest: requestDigest(kind, actor, { notebookId, subject: recipient, role }),
      },
      authorization: {
        ...base,
        async prepare(attempt) {
          const proof = await base.prepare?.(attempt);
          if (role !== null) {
            const read = await prepareKnowledgeCollaboratorRecipient(
              deps.access,
              actor,
              recipient,
              commandAccessContext({ pool: deps.pool, deadline: context.deadline }, attempt),
            );
            const target = await snapshot(deps, recipient.id, context, (client) => read(client, attempt.time));
            if (!target.value) throw new KnowledgeNotFoundError();
          }
          return proof;
        },
      },
    },
    async (tx) => {
      if (!(await replaceKnowledgeCollaborationRole(tx, resource, recipient, role))) return noEffect(value);
      // Replace the locked tuple so a serializable writer holding an older ACL snapshot retries.
      await tx.query(
        'UPDATE content.knowledge_notebook SET account_erased=account_erased WHERE route=$1 AND notebook_id=$2',
        [resourceRoute, notebookId],
      );
      return {
        value,
        events: [
          {
            type: 'com.rezics.content.knowledge.collaborator.changed.v1',
            subject: notebookId,
            data: { notebookId },
          },
        ],
      };
    },
  );
}
