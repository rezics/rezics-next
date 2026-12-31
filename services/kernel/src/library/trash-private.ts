import { isFicDraft } from '@rezics/operations/fic';
import { isReadingFeedback } from '@rezics/operations/reading-signals';
import { GrantDeniedError } from '../access/contract/errors.ts';
import {
  authoritativeTimeValue,
  commandAttemptDeadline,
  type CommandResult,
  type CommandTransaction,
} from '../command/command.ts';
import { consumeTrash, type TrashAdapter, type TrashContext, type TrashItem } from '../command/trash.ts';
import { jsonObjectParameter } from '../database/json.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { partitionReadClient, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { createLibraryCommandRunner } from './command-support.ts';
import { HOSTED_READING_CHANGED_EVENT, hostedChapterAddress, sameHostedChapter } from './contract/hosted-reading.ts';
import { READING_DAY_CHANGED_EVENT } from './events.ts';
import link from './fic-link.sql';
import { addressFromRow, checkpointWriteParams, type HostedReadingRow } from './hosted-reading.ts';
import { requireHostedReadingPort } from './hosted-reading-bind.ts';
import advanceFence from './hosted-reading-fence-advance.sql';
import lockFence from './hosted-reading-fence-lock.sql';
import insertCheckpoint from './hosted-reading-insert.sql';
import {
  checkStoredPassage,
  passageBookmarksChanged,
  requireReleasedBlock,
  restorePassageBookmark,
  type Bookmark,
} from './passage-bookmarks.ts';
import insertDay from './reading-day-insert.sql';
import insertFeedback from './reading-feedback-insert.sql';
import { readingSubject } from './reading-signals.ts';
import insertFic from './trash-fic-restore.sql';
import read from './trash-private-read.sql';
import release from './trash-private-release.sql';
import readWorkspace from './trash-workspace-read.sql';
import restoreWorkspace from './trash-workspace-restore.sql';
import { enterWorkspace, manage } from './workspace-access.ts';
import workspaceLock from './workspace-lock.sql';

function requireOwner(item: TrashItem, ctx: TrashContext, write: boolean) {
  const action =
    item.kind === 'library_workspace'
      ? write
        ? 'asset_workspace:write'
        : 'asset_workspace:read'
      : write
        ? 'progress_session:update'
        : 'progress_session:list';
  if (
    ctx.actor.accountId !== item.ownerId ||
    ctx.actor.requestedBy !== null ||
    routeOf(item.ownerId) !== item.route ||
    !ctx.actor.scopes.includes(action)
  )
    throw new ProblemError('forbidden');
  if (
    item.kind === 'library_workspace' &&
    (!item.parentId || !['development', 'test'].includes(process.env.NODE_ENV ?? ''))
  )
    throw new ProblemError('not_found');
  return action;
}

function locator(item: TrashItem) {
  return { route: item.route, account_id: item.ownerId, deletion_id: item.deletionId };
}

async function snapshot(tx: CommandTransaction, item: TrashItem) {
  const row = await nativeSourceQuery(tx, read, locator(item));
  if (!row) throw new ProblemError('not_found');
  const data = jsonObjectParameter(row.payload);
  switch (item.kind) {
    case 'library_fic':
      if (
        data.id === item.id &&
        isFicDraft(data.draft) &&
        typeof data.revision === 'number' &&
        typeof data.created_at === 'string'
      )
        return { kind: item.kind, draft: data.draft, revision: data.revision, createdAt: data.created_at } as const;
      break;
    case 'library_reading_day':
      if (data.day === item.id) return { kind: item.kind, day: data.day } as const;
      break;
    case 'library_reading_feedback':
      if (data.subject_id === item.id && isReadingFeedback(data.feedback))
        return { kind: item.kind, feedback: data.feedback } as const;
      break;
    case 'library_hosted_reading':
      if (data.subject_id === item.id)
        return { kind: item.kind, address: addressFromRow(data as HostedReadingRow) } as const;
      break;
    case 'library_passage_bookmark': {
      const bookmark = data as Bookmark;
      if (bookmark.id !== item.id || bookmark.address.catalogueId !== item.parentId) break;
      checkStoredPassage(bookmark.address, bookmark.address.catalogueId, bookmark.address.publicationRevisionId);
      return { kind: item.kind, bookmark } as const;
    }
  }
  throw new ProblemError('dependency_unavailable');
}

async function prepare(item: TrashItem, ctx: TrashContext, deadline: number) {
  if (item.kind === 'library_workspace') return { kind: item.kind } as const;
  const saved = await withBoundedReadOnlyTransaction(ctx.pool, deadline, async (db) =>
    snapshot(await partitionReadClient(db, partitionOf(item.route)), item),
  );
  if (saved.kind === 'library_passage_bookmark')
    await requireReleasedBlock(requireHostedReadingPort(), ctx.actor, saved.bookmark.address, deadline);
  if (saved.kind === 'library_hosted_reading') {
    const result = await requireHostedReadingPort().validateSelection(
      ctx.actor,
      { ...hostedChapterAddress(saved.address), subjectId: item.id },
      deadline,
    );
    if (!result.ok || !sameHostedChapter(saved.address, result.address)) throw new ProblemError('not_found');
  }
  if (saved.kind === 'library_reading_feedback') {
    const current = await readingSubject(ctx, ctx.actor, item.id, deadline);
    if (!current) throw new ProblemError('not_found');
    await current.verify();
  }
  return saved;
}

async function apply(
  tx: CommandTransaction,
  item: TrashItem,
  ctx: TrashContext,
  at: string,
  saved: Awaited<ReturnType<typeof prepare>>,
): Promise<CommandResult<{ restored: true }>> {
  const { route, ownerId: account_id, id } = item;
  const owner = { route, account_id };
  const value = { restored: true } as const;
  const changed = (type: string, data: object = {}) => ({ value, events: [{ type, subject: account_id, data }] });
  const conflict = () => new ProblemError('conflict');
  switch (saved.kind) {
    case 'library_workspace': {
      if (!ctx.node || !item.parentId) throw new ProblemError('dependency_unavailable');
      await workspaceLock.run(tx, { key: 'library-workspace/' + item.parentId });
      const visit = await enterWorkspace(tx, ctx.node, item.parentId, {
        accountId: account_id,
        delegated: false,
        readPurchases: false,
        deadline: ctx.deadline,
      });
      manage(visit);
      if (!(await restoreWorkspace.run(tx, { owner: item.parentId, id, deletion: item.deletionId, at })))
        throw conflict();
      return changed('com.rezics.library.workspace.restored.v1');
    }
    case 'library_fic': {
      const key = { ...owner, id };
      if (
        saved.revision >= 2147483647 ||
        !(await nativeSourceQuery(tx, insertFic, {
          ...key,
          draft: jsonObjectParameter(saved.draft),
          revision: saved.revision,
          created_at: saved.createdAt,
          at,
        }))
      )
        throw conflict();
      if (saved.draft.postIds?.length) await nativeSourceQuery(tx, link, { ...key, post_ids: saved.draft.postIds });
      return changed('com.rezics.library.fic.changed.v1');
    }
    case 'library_reading_day':
      if (!(await nativeSourceQuery(tx, insertDay, { ...owner, day: saved.day, revision: newId(route) })))
        throw conflict();
      return changed(READING_DAY_CHANGED_EVENT);
    case 'library_reading_feedback':
      // Sharing and creator declarations require a new explicit choice.
      if (
        !(await nativeSourceQuery(tx, insertFeedback, {
          ...owner,
          subject_id: id,
          revision: newId(route),
          feedback: jsonObjectParameter(saved.feedback),
          shared: false,
          creator_credit_id: null,
        }))
      )
        throw conflict();
      return changed('com.rezics.library.reading-feedback.changed.v1');
    case 'library_hosted_reading': {
      const key = { ...owner, subject_id: id };
      const fence = await lockFence.run(tx, key);
      if (!fence) throw conflict();
      const next = await advanceFence.run(tx, { ...key, expected_revision: fence.revision });
      if (!next) throw conflict();
      const params = checkpointWriteParams(route, account_id, { ...saved.address, subjectId: id });
      const restored = await insertCheckpoint.run(tx, { ...params, revision: next.revision });
      if (!restored) throw conflict();
      return changed(HOSTED_READING_CHANGED_EVENT, { subjectId: id, revision: restored.revision });
    }
    case 'library_passage_bookmark':
      await restorePassageBookmark(tx, ctx.actor, saved.bookmark);
      return passageBookmarksChanged(tx, ctx.actor, value);
  }
}

export const privateTrash: TrashAdapter = {
  kinds: [
    'library_fic',
    'library_reading_day',
    'library_reading_feedback',
    'library_hosted_reading',
    'library_passage_bookmark',
    'library_workspace',
  ],
  async preview(tx, item, ctx) {
    requireOwner(item, ctx, false);
    if (item.kind === 'library_workspace') {
      const owner = item.parentId!;
      const row = await nativeSourceQuery(tx, readWorkspace, {
        owner,
        id: item.id,
        actor: item.ownerId,
        deletion: item.deletionId,
        route: routeOf(owner)!,
      });
      return row ? { title: row.title || item.id, ...(row.detail ? { text: row.detail } : {}) } : null;
    }
    const saved = await snapshot(tx, item);
    switch (saved.kind) {
      case 'library_fic':
        return { title: saved.draft.label, ...(saved.draft.note ? { text: saved.draft.note } : {}) };
      case 'library_reading_day':
        return { title: saved.day };
      case 'library_reading_feedback':
        return { title: item.id, text: JSON.stringify(saved.feedback) };
      case 'library_hosted_reading':
        return { title: item.id, text: saved.address.occurrenceId };
      case 'library_passage_bookmark':
        return { title: saved.bookmark.name };
    }
  },
  async restoreNative(item, ctx) {
    const action = requireOwner(item, ctx, true);
    try {
      return await createLibraryCommandRunner(ctx).ownAccountPrepared(
        ctx.actor,
        {
          action,
          kind: item.kind === 'library_hosted_reading' ? 'library.hosted_reading.restore' : 'library.trash.restore',
          input: { kind: item.kind, id: item.id, deletionId: item.deletionId },
          requestKey: ctx.idempotencyKey,
          deadline: ctx.deadline,
          prepare: (attempt) => prepare(item, ctx, commandAttemptDeadline(attempt)),
        },
        async (tx, command, saved) => {
          if (!(await consumeTrash(tx, item))) throw new ProblemError('not_found');
          const result = await apply(tx, item, ctx, authoritativeTimeValue(command.time), saved);
          if (saved.kind !== 'library_workspace' && !(await release.run(tx, locator(item))))
            throw new ProblemError('conflict');
          // A native restore exposes only command coordinates. Retain the consumed
          // episode in its private receipt so History can verify the original digest.
          return saved.kind === 'library_hosted_reading'
            ? { ...result, value: { ...result.value, deletionId: item.deletionId } }
            : result;
        },
      );
    } catch (error) {
      if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
      throw error;
    }
  },
};
