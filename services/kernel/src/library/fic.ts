import { FIC_PAGE_LIMIT, isFicDraft, type FicDraft, type FicItem, type FicPage } from '@rezics/operations/fic';
import type { Pool } from 'pg';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { systemClock, type KernelClock } from '../clock.ts';
import { authoritativeTimeValue } from '../command/command.ts';
import { jsonObjectParameter } from '../database/json.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, AccountActor, Actor } from '../request/access.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import { newId, routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { createLibraryCommandRunner } from './command-support.ts';
import { hostedReadingListBinding, withHostedReadingOwnerHome } from './hosted-reading.ts';
import remove from './fic-delete.sql';
import get from './fic-get.sql';
import insert from './fic-insert.sql';
import link from './fic-link.sql';
import page from './fic-page.sql';
import postPage from './fic-post-page.sql';
import unlink from './fic-unlink.sql';
import update from './fic-update.sql';

type Dependencies = { pool: Pool; access: Access; clock?: KernelClock; tokens: KeyRing };
type Query = { limit?: number; postId?: string; cursor?: string };
type Edit =
  | { kind: 'create'; draft: FicDraft }
  | { kind: 'update'; id: string; revision: number; draft: FicDraft }
  | { kind: 'delete'; id: string; revision: number };

function owner(actor: Actor, action: string): AccountActor {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  if (
    routeOf(actor.accountId) === null ||
    !actor.scopes.includes(action) ||
    (actor.requestedBy !== null && actor.requestedBy !== actor.accountId)
  )
    throw new ProblemError('forbidden');
  return actor;
}

export function presentFic(row: Awaited<ReturnType<typeof page.run>>[number]): FicItem {
  if (!isFicDraft(row.draft)) throw new ProblemError('dependency_unavailable');
  return {
    ...row.draft,
    id: row.id,
    revision: row.revision,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

/** Stored IDs are owner annotations only. Resolving a Post or a Subject always requires its native reader. */
export function createFicShelf(deps: Dependencies) {
  const commands = createLibraryCommandRunner(deps);
  return {
    read(actor: Actor, id: string, deadline: number, signal?: AbortSignal) {
      const viewer = owner(actor, 'progress_session:list');
      return withHostedReadingOwnerHome(
        deps,
        viewer,
        deadline,
        async (client, { route }) => {
          const row = await nativeSourceQuery(client, get, { route, account_id: viewer.accountId, id });
          if (!row) throw new ProblemError('not_found');
          return { item: presentFic(row) };
        },
        signal,
      );
    },
    list(actor: Actor, query: Query, deadline: number, signal?: AbortSignal): Promise<FicPage> {
      const viewer = owner(actor, 'progress_session:list');
      const limit = query.limit ?? FIC_PAGE_LIMIT;
      if (!Number.isInteger(limit) || limit < 1 || limit > FIC_PAGE_LIMIT) throw new ProblemError('invalid_request');
      return withHostedReadingOwnerHome(
        deps,
        viewer,
        deadline,
        async (client, { route, epoch }) => {
          const base = hostedReadingListBinding(viewer, route, limit, 'library.fic.list');
          const binding = { ...base, parameters: { ...base.parameters, postId: query.postId ?? null } };
          const now = (deps.clock ?? systemClock)().getTime();
          let after = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
          if (query.cursor !== undefined) {
            const cursor = decodeCursor(deps.tokens, binding, query.cursor, now);
            if (!cursor.ok) throw new ProblemError(cursor.reason === 'expired' ? 'stale_cursor' : 'invalid_cursor');
            if (cursor.epoch !== epoch) throw new ProblemError('stale_cursor');
            const [id] = cursor.after;
            if (cursor.after.length !== 1 || typeof id !== 'string' || routeOf(id) !== route)
              throw new ProblemError('invalid_cursor');
            after = id;
          }
          const input = { route, account_id: viewer.accountId, after_id: after, limit: limit + 1 };
          const rows =
            query.postId === undefined
              ? await nativeSourceQuery(client, page, input)
              : await nativeSourceQuery(client, postPage, { ...input, post_id: query.postId });
          return {
            items: rows.slice(0, limit).map(presentFic),
            next:
              rows.length > limit
                ? encodeCursor(deps.tokens, binding, { epoch, after: [rows[limit - 1]!.id] }, now)
                : null,
          };
        },
        signal,
      );
    },
    change(actor: Actor, edit: Edit, requestKey: string, deadline: number) {
      const action = 'progress_session:update';
      const viewer = owner(actor, action);
      if (edit.kind !== 'delete' && !isFicDraft(edit.draft)) throw new ProblemError('invalid_request');
      const route = routeOf(viewer.accountId)!;
      const id = edit.kind === 'create' ? newId(route) : edit.id;
      const key = { route, account_id: viewer.accountId, id };
      return commands.ownAccount(
        viewer,
        {
          action,
          kind: 'library.fic.' + edit.kind,
          requestKey,
          input: edit,
          deadline,
        },
        async (tx, command) => {
          // The intent contains the reader's fields. The recoverable result and event omit them.
          const value =
            edit.kind === 'delete'
              ? await nativeSourceQuery(tx, remove, {
                  ...key,
                  revision: edit.revision,
                  at: authoritativeTimeValue(command.time),
                })
              : edit.kind === 'create'
                ? await nativeSourceQuery(tx, insert, {
                    ...key,
                    draft: jsonObjectParameter(edit.draft),
                    at: authoritativeTimeValue(command.time),
                  })
                : await nativeSourceQuery(tx, update, {
                    ...key,
                    draft: jsonObjectParameter(edit.draft),
                    at: authoritativeTimeValue(command.time),
                    revision: edit.revision,
                  });
          if (!value) throw new ProblemError('conflict');
          if (edit.kind === 'update') await nativeSourceQuery(tx, unlink, key);
          if (edit.kind !== 'delete' && edit.draft.postIds?.length)
            await nativeSourceQuery(tx, link, { ...key, post_ids: edit.draft.postIds });
          return {
            value: { id: value.id, revision: value.revision },
            events: [{ type: 'com.rezics.library.fic.changed.v1', subject: viewer.accountId, data: {} }],
          };
        },
      );
    },
  };
}
