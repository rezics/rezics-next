import { principalCommandIdentity, runCommand, type CommandTransaction } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { consumeTrash, type TrashAdapter, type TrashContext, type TrashItem } from '../command/trash.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { partitionReadClient, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck, accessCommandAuthorization } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import restoreEntry from './entry-restore.sql';
import { FOOTPRINT_CHANGED } from './events.ts';
import restoreProvider from './provider-restore.sql';
import { lockOwner, type Db, type Owner } from './store.ts';
import read from './trash-read.sql';

const denied = () => new ProblemError('forbidden');
const missing = () => new ProblemError('not_found');

function owner(item: TrashItem, ctx: TrashContext, action: string) {
  if (
    item.ownerId !== ctx.actor.accountId ||
    routeOf(item.ownerId) !== item.route ||
    ctx.actor.requestedBy !== null ||
    !ctx.actor.scopes.includes(action)
  )
    throw denied();
  return { accountId: item.ownerId, route: item.route };
}

function locator(item: TrashItem) {
  return { route: item.route, account: item.ownerId, id: item.id, deletion: item.deletionId };
}

async function retained(tx: CommandTransaction, item: TrashItem) {
  const { rows } = await tx.query<{
    target_id: string;
    device_id: string | null;
    software_id: string | null;
    platform_id: string | null;
    progress_session_id: string | null;
    title: string;
    seconds: string | null;
  }>(read.sql, nativeQueryValues(read, { ...locator(item), entry: item.kind === 'footprint_entry' }));
  return rows[0];
}

type Sources = {
  subjectSummaries(
    ctx: TrashContext,
    ids: readonly string[],
  ): Promise<{
    summaries: ReadonlyMap<string, unknown>;
    verify(): Promise<void>;
  }>;
  canLinkProgress(db: Db, input: Owner & { sessionId: string; targetId: string }): Promise<boolean>;
};

export function createFootprintTrash(sources: Sources): TrashAdapter {
  return {
    kinds: ['footprint_entry', 'footprint_provider_total'],
    async preparePreview(item, ctx) {
      const account = owner(item, ctx, 'footprint:read');
      const check = await accessCheck(
        ctx.access,
        ctx.actor,
        'footprint:read',
        { route: account.route, id: account.accountId },
        ctx,
      );
      return async (db) => {
        if (!(await check(db))) throw denied();
      };
    },
    async preview(tx, item) {
      const row = await retained(tx, item);
      // No Subject or session identifier is disclosed outside its current read gate.
      return row ? { title: row.title, ...(row.seconds === null ? {} : { text: row.seconds + ' s' }) } : null;
    },
    async restoreNative(item, ctx) {
      const account = owner(item, ctx, 'footprint:write');
      const { actor, pool, clock, deadline } = ctx;
      const authorization = await accessCommandAuthorization(
        ctx.access,
        actor,
        'footprint:write',
        { route: account.route, id: account.accountId },
        ctx,
        denied,
      );
      const partition = partitionOf(account.route);
      const saved = await withBoundedReadOnlyTransaction(pool, deadline, async (db) =>
        retained(await partitionReadClient(db, partition), item),
      );
      if (!saved) throw missing();
      const ids = [saved.target_id, saved.device_id, saved.software_id, saved.platform_id].filter((id) => id !== null);
      const subjects = await sources.subjectSummaries(ctx, ids);
      if (ids.some((id) => !subjects.summaries.get(id))) throw missing();
      await subjects.verify();
      const kind = 'footprint.restore';
      const input = locator(item);
      return runCommand(
        pool,
        {
          partition,
          clock,
          deadline,
          authorization,
          ...principalCommandIdentity(actor),
          receipt: { kind, key: ctx.idempotencyKey, digest: requestDigest(kind, actor, input) },
        },
        async (tx) => {
          await lockOwner(tx, account);
          if (saved.progress_session_id) {
            if (!actor.scopes.includes('progress_session:read')) throw denied();
            if (
              !(await sources.canLinkProgress(tx, {
                ...account,
                sessionId: saved.progress_session_id,
                targetId: saved.target_id,
              }))
            )
              throw missing();
          }
          if (!(await consumeTrash(tx, item))) throw missing();
          const write = item.kind === 'footprint_entry' ? restoreEntry : restoreProvider;
          if (!(await write.run(tx, input))) throw new ProblemError('conflict');
          return {
            value: { id: item.id },
            events: [{ type: FOOTPRINT_CHANGED, subject: account.accountId, data: { id: item.id } }],
          };
        },
      );
    },
  };
}
