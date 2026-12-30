import { GrantDeniedError } from '../access/contract/errors.ts';
import type { CommandOutcome, CommandTransaction } from '../command/command.ts';
import type { TrashAdapter, TrashContext, TrashItem } from '../command/trash.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { partitionReadClient, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { createCollectionCommands } from './collections.ts';
import { LibraryNotFoundError } from './command-support.ts';
import { CopyConflictError, createCopyCommands } from './copies.ts';
import { createEntryCommands } from './entries.ts';
import { LibraryConflictError } from './entry-errors.ts';
import { createPersonalLabelCommands } from './label-commands.ts';
import { createPublishedLogCommands } from './published-logs.ts';
import { admitGroup, readAccount } from './access-port.ts';
import { grantCapable } from './account-grant.ts';
import { resourceTrash } from './resource-authority.ts';
import { sessionTrash } from './trash-session.ts';
import { importTrash } from './trash-imports.ts';
import { privateTrash } from './trash-private.ts';
import nativeRead from './trash-native-read.sql';

const nativeScopes: Record<string, readonly [string, string]> = {
  library_entry: ['library_entry:read', 'library_entry:update'],
  library_copy: ['copy:read', 'copy:update'],
  library_collection: ['collection:read', 'collection:update'],
  library_collection_member: ['collection:read', 'collection:update'],
  library_label: ['library_entry:read', 'library_entry:update'],
  library_published_log: ['published_log:read', 'published_log:create'],
};

async function requireScope(item: TrashItem, ctx: TrashContext, index: 0 | 1) {
  const resource = item.kind === 'library_resource';
  const workspace = item.kind === 'library_workspace';
  const group = item.kind.startsWith('library_collection')
    ? 'collections'
    : resource || workspace || ['library_entry', 'library_label', 'library_copy'].includes(item.kind)
      ? 'personal_library'
      : 'reading_progress';
  const action =
    nativeScopes[item.kind]?.[index] ??
    (resource
      ? ['library_resource:read', 'library_resource:write']
      : workspace
        ? ['asset_workspace:read', 'asset_workspace:write']
        : [
            item.kind === 'library_session' ? 'progress_session:read' : 'progress_session:list',
            'progress_session:update',
          ]
    )[index];
  if (
    !action ||
    ctx.actor.accountId !== item.ownerId ||
    routeOf(item.ownerId) !== item.route ||
    ctx.actor.requestedBy !== null ||
    !ctx.actor.scopes.includes(action)
  )
    throw new ProblemError('forbidden');
  await admitGroup({ ...ctx, access: () => ctx.access, group, clientAction: action });
  return action;
}

async function preparePreview(item: TrashItem, ctx: TrashContext) {
  const action = await requireScope(item, ctx, 0);
  // Withdrawn Collections and logs no longer have a public point reader. The
  // retained read binds their curator or author and checks current owner standing.
  if (action === 'collection:read' || action === 'published_log:read') {
    return async (db: CommandTransaction) => {
      const owner = await readAccount(db, item.route, item.ownerId);
      if (
        !owner ||
        owner.kind !== 'actor' ||
        owner.state !== 'active' ||
        owner.fenced ||
        !Number.isSafeInteger(ctx.actor.authnEpoch) ||
        ctx.actor.authnEpoch < 1 ||
        BigInt(ctx.actor.authnEpoch) < owner.minimumAuthnEpoch ||
        (action === 'collection:read' && !grantCapable(owner, ctx.actor))
      )
        throw new ProblemError('forbidden');
    };
  }
  const check = await accessCheck(ctx.access, ctx.actor, action, { route: item.route, id: item.ownerId }, ctx);
  return async (db: CommandTransaction) => {
    if (!(await check(db))) throw new ProblemError('forbidden');
  };
}

async function retained(tx: CommandTransaction, item: TrashItem) {
  const values = nativeQueryValues(nativeRead, {
    route: item.route,
    owner_id: item.ownerId,
    kind: item.kind,
    id: item.id,
    parent: item.parentId,
    episode: item.deletionId,
  });
  const { rows } = await tx.query<{ revision: number; title: string | null; detail: string | null; visible: boolean }>(
    nativeRead.sql,
    values,
  );
  return rows[0];
}

// Native commands recheck the episode, revision, admission and current parent state under their own locks.
// No publication, counter or identity update is delegated to a generic unhide.
async function restore(item: TrashItem, ctx: TrashContext): Promise<CommandOutcome<unknown>> {
  const { actor, idempotencyKey: key } = ctx;
  const row = await withBoundedReadOnlyTransaction(ctx.pool, ctx.deadline, async (db) =>
    retained(await partitionReadClient(db, partitionOf(item.route)), item),
  );
  if (!row) throw new ProblemError('not_found');
  const expected = { deletionId: item.deletionId, revision: row.revision };
  switch (item.kind) {
    case 'library_entry':
      return createEntryCommands(ctx).restoreEntry(actor, item.id, expected, key);
    case 'library_copy':
      return createCopyCommands(ctx).restoreCopy(actor, item.id, expected, key);
    case 'library_label':
      return createPersonalLabelCommands(ctx).restoreLabel(actor, item.id, row.revision, key);
    case 'library_published_log':
      return createPublishedLogCommands(ctx).restoreLog(actor, item.id, expected, key, ctx.deadline);
    case 'library_collection':
      return createCollectionCommands(ctx).restoreCollection(actor, item.id, expected, key);
    case 'library_collection_member': {
      if (!item.parentId) throw new ProblemError('not_found');
      const { createNativeResourceReader } = await import('../resource/native.ts');
      const commands = createCollectionCommands({ ...ctx, readResources: createNativeResourceReader(ctx) });
      return commands.restoreMember(actor, item.parentId, item.id, expected, key);
    }
    default:
      throw new ProblemError('not_found');
  }
}

const nativeTrash: TrashAdapter = {
  kinds: Object.keys(nativeScopes),
  async preview(tx, item, ctx) {
    const row = await retained(tx, item);
    return row
      ? { title: row.title || item.id, ...(row.detail ? { text: row.detail } : {}), public: row.visible }
      : null;
  },
  async restoreNative(item, ctx) {
    try {
      return await restore(item, ctx);
    } catch (error) {
      if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
      if (error instanceof LibraryNotFoundError) throw new ProblemError('not_found');
      if (
        error instanceof LibraryConflictError ||
        error instanceof CopyConflictError ||
        (error instanceof ProblemError && (error.code.includes('_restore_') || error.code === 'collection_full'))
      )
        throw new ProblemError('conflict');
      throw error;
    }
  },
};

export function libraryTrash(): readonly TrashAdapter[] {
  return [
    importTrash,
    ...[nativeTrash, privateTrash, resourceTrash, sessionTrash].map((adapter): TrashAdapter => ({
      kinds: adapter.kinds,
      preparePreview,
      preview: adapter.preview,
      async restoreNative(item, ctx) {
        await requireScope(item, ctx, 1);
        return adapter.restoreNative!(item, ctx);
      },
    })),
  ];
}
