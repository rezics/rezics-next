import { routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';
import { accessCheck } from './access-port.ts';
import { KNOWLEDGE_RESTORE_WINDOW_MS } from './knowledge-lifecycle.ts';
import {
  KNOWLEDGE_PAGE_LIMIT,
  KnowledgeInvalidCursorError,
  KnowledgeInvalidInputError,
  KnowledgeNotFoundError,
  KnowledgeStaleCursorError,
  type KnowledgeDependencies,
  type KnowledgePageInput,
  type KnowledgeReadContext,
} from './knowledge-model.ts';
import { knowledgeNotebookSelection } from './knowledge-store.ts';
import { snapshot } from './reads.ts';
import trashPage from './knowledge-trash-page.sql';

const CANDIDATE_LIMIT = 128;

export async function readKnowledgeNotebookTrash(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  query: KnowledgePageInput & Readonly<{ q?: string }>,
  context: KnowledgeReadContext,
) {
  const route = routeOf(accountId);
  if (
    route === null ||
    routeOf(notebookId) !== route ||
    context.actor.kind !== 'account' ||
    context.actor.accountId !== accountId
  )
    throw new KnowledgeNotFoundError();

  const titleQuery = query.q?.trim() ?? '';
  const limit = query.limit ?? 20;
  if (
    (query.q !== undefined && (titleQuery.length === 0 || titleQuery.length > 128 || titleQuery.includes('\0'))) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > KNOWLEDGE_PAGE_LIMIT
  )
    throw new KnowledgeInvalidInputError();

  const binding: CursorBinding = {
    operation: 'GET /v1/accounts/:accountId/knowledge/notebooks/:notebookId/trash',
    parameters: { accountId, notebookId, limit, q: titleQuery },
  };
  const now = deps.clock().getTime();
  const cursor = query.cursor === undefined ? null : decodeCursor(deps.tokens, binding, query.cursor, now);
  let afterAt: string | null = null;
  let afterId: string | null = null;
  if (cursor !== null) {
    if (!cursor.ok || cursor.after.length !== 2) throw new KnowledgeInvalidCursorError();
    const [at, id] = cursor.after;
    if (
      typeof at !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(at) ||
      !Number.isFinite(Date.parse(at)) ||
      typeof id !== 'string' ||
      routeOf(id) !== route
    )
      throw new KnowledgeInvalidCursorError();
    afterAt = at;
    afterId = id;
  }

  const check = await accessCheck(
    deps.access,
    context.actor,
    'account:read',
    { route, id: accountId },
    { pool: deps.pool, deadline: context.deadline },
  );
  const cutoff = now - KNOWLEDGE_RESTORE_WINDOW_MS;
  const result = await snapshot(deps, accountId, context, async (client) => {
    if (!(await check(client))) return null;
    const notebook = await knowledgeNotebookSelection(client, route, notebookId);
    if (notebook?.owner_account_id !== accountId) return null;
    return trashPage.run(client, {
      route,
      notebook_id: notebookId,
      cutoff: new Date(cutoff).toISOString(),
      after_at: afterAt,
      after_id: afterId,
      title_query: titleQuery,
      limit: CANDIDATE_LIMIT + 1,
    });
  });
  if (result.value === null) throw new KnowledgeNotFoundError();
  if (cursor?.ok && cursor.epoch !== result.anchor.epoch) throw new KnowledgeStaleCursorError();

  // Resume beyond examined rows after a sparse search or concealed ancestors, without returning their metadata.
  const examined = result.value.slice(0, CANDIDATE_LIMIT);
  const matched = examined.filter((row) => row.title !== null && new Date(row.deleted_at!).getTime() > cutoff);
  const page = matched.slice(0, limit);
  const last = matched.length > limit
    ? page.at(-1)
    : result.value.length > examined.length
      ? examined.at(-1)
      : undefined;
  return {
    value: {
      documents: page.map((row) => {
        const deletedAt = new Date(row.deleted_at!);
        return {
          documentId: row.document_id,
          title: row.title!,
          trashedAt: deletedAt.toISOString(),
          restoreUntil: new Date(deletedAt.getTime() + KNOWLEDGE_RESTORE_WINDOW_MS).toISOString(),
        };
      }),
      next: last
        ? encodeCursor(
            deps.tokens,
            binding,
            { epoch: result.anchor.epoch, after: [last.deleted_at_key!, last.document_id] },
            now,
          )
        : null,
    },
    anchors: [result.anchor],
  };
}
