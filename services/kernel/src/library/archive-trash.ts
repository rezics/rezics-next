import { archiveTables } from './archive-withdrawal.ts';
import { authoritativeTimeValue, commandTime, type CommandTransaction } from '../command/command.ts';
import type { TrashAdapter, TrashContext, TrashItem } from '../command/trash.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { admitGroup } from './access-port.ts';
import { COPY_ARCHIVE_LIMITS } from './copy-archive-format.ts';
import { LIBRARY_ARCHIVE_MERGE_LIMITS } from './library-archive-merge.ts';

async function prepare(item: TrashItem, ctx: TrashContext, write: boolean) {
  const { actor } = ctx;
  const { route, ownerId, id } = item;
  const copy = item.kind === 'copy_archive';
  const action = copy ? 'copy:list' : write ? 'library_entry:update' : 'library_entry:read';
  if (
    actor.accountId !== ownerId ||
    routeOf(ownerId) !== route ||
    routeOf(id) !== route ||
    !actor.scopes.includes(action)
  )
    throw new ProblemError('forbidden');
  await admitGroup({ ...ctx, access: () => ctx.access, group: 'personal_library', clientAction: action });
  const check = await accessCheck(ctx.access, actor, action, { route, id: ownerId }, ctx);
  return async (tx: CommandTransaction) => {
    if (!(await check(tx))) throw new ProblemError('forbidden');
  };
}

function source({ route, ownerId, id, kind }: TrashItem) {
  const copy = kind === 'copy_archive';
  return {
    copy,
    params: [route, ownerId, id],
    table: copy ? archiveTables.copy_archive : archiveTables.library_archive_merge,
  };
}

export const archiveTrash: readonly TrashAdapter[] = [
  {
    kinds: ['copy_archive', 'library_archive_merge'],
    preparePreview: (item, ctx) => prepare(item, ctx, false),
    prepareRestore: (item, ctx) => prepare(item, ctx, true),
    async preview(tx, item) {
      const { params, table } = source(item);
      const row = await tx.query(
        `SELECT 1 FROM ${table} WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND deleted_at IS NOT NULL`,
        params,
      );
      // Never disclose archive rows, historical targets or journal fields in a preview.
      return row.rowCount ? { title: item.id } : null;
    },
    async restore(tx, item) {
      const { params, table, copy } = source(item);
      const now = authoritativeTimeValue(commandTime(tx)!);
      const days = copy ? COPY_ARCHIVE_LIMITS.lifetimeDays : LIBRARY_ARCHIVE_MERGE_LIMITS().lifetimeDays;
      const until = new Date(Date.parse(now) + days * 86400000).toISOString();
      // Reopen inspection only. No old approval, retry or progress command is issued.
      const stop = copy ? 'cancelled=true' : 'cancelled_at=COALESCE(cancelled_at,$5::timestamptz)';
      try {
        const result = await tx.query(
          `UPDATE ${table} SET deleted_at=NULL,expires_at=$4::timestamptz,${stop}
         WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND deleted_at IS NOT NULL`,
          copy ? [...params, until] : [...params, until, now],
        );
        if (!result.rowCount) throw new ProblemError('conflict');
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === '23505') throw new ProblemError('conflict');
        throw error;
      }
    },
  },
];
