import type { Pool } from 'pg';
import type { Access, Actor } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { authoritativeTimeValue, commandTime, type CommandOutcome, type CommandTransaction } from './command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import ownerPage from './trash-owner.sql';
import staffPage from './trash-staff.sql';
import ceiling from './trash-ceiling.sql';
import findItem from './trash-item.sql';
import lockItem from './trash-lock.sql';
import clearItem from './trash-clear.sql';
import returnItem from './trash-return.sql';
import register from './register-trash.sql';
import consume from './consume-trash.sql';

type Target = { route: number; ownerId: string; kind: string; id: string };
export type TrashItem = Target & {
  parentId: string | null;
  deletedAt: string;
  deletionId: string;
  restoreUntil: string;
  clearedAt: string | null;
};
export type TrashContext = {
  pool: Pool;
  access: Access;
  tokens: KeyRing;
  clock: () => Date;
  routeKey: Uint8Array;
  node?: string;
  actor: Extract<Actor, { kind: 'account' }>;
  deadline: number;
  idempotencyKey: string;
  requestId: string;
};
export type TrashPreview = { title: string; text?: string; public?: boolean };
export type TrashAdapter = {
  kinds: readonly string[];
  /** Prepare foreign evidence before checkout. Evaluate it on the reselected source snapshot. */
  preparePreview?(item: TrashItem, ctx: TrashContext): Promise<(db: CommandTransaction) => Promise<void>>;
  /** Only direct restores need this hook. Native commands own their own preparation. */
  prepareRestore?(item: TrashItem, ctx: TrashContext): Promise<(db: CommandTransaction) => Promise<void>>;
  preview(tx: CommandTransaction, item: TrashItem, ctx: TrashContext): Promise<TrashPreview | null>;
  /** Use the source command for resources with additional publication or access checks. */
  restoreNative?(
    item: TrashItem,
    ctx: TrashContext,
  ): Promise<Pick<CommandOutcome<unknown>, 'partition' | 'epoch' | 'position'>>;
  /** Direct owner records are restored and consumed in one authorized command. */
  restore?(tx: CommandTransaction, item: TrashItem, ctx: TrashContext): Promise<void>;
};

export async function registerTrash(
  tx: CommandTransaction,
  target: Target & {
    parentId?: string | null;
    deletedAt?: string;
    deletionId?: string | null;
  },
): Promise<TrashItem> {
  const deletedAt = target.deletedAt ?? authoritativeTimeValue(commandTime(tx)!);
  const { rows } = await tx.query<{ deletion_id: string }>(
    register.sql,
    nativeQueryValues(register, {
      route: target.route,
      owner_id: target.ownerId,
      kind: target.kind,
      id: target.id,
      parent: target.parentId ?? null,
      at: deletedAt,
      episode: target.deletionId ?? null,
    }),
  );
  const deletionId = rows[0]?.deletion_id;
  if (!deletionId) throw new Error('Missing Trash episode');
  return {
    ...target,
    parentId: target.parentId ?? null,
    deletedAt,
    deletionId,
    restoreUntil: new Date(Date.parse(deletedAt) + 30 * 86400000).toISOString(),
    clearedAt: null,
  };
}

export async function consumeTrash(
  tx: CommandTransaction,
  target: Target & { deletionId?: string | null },
): Promise<boolean> {
  const { rows } = await tx.query<{ consumed: boolean }>(
    consume.sql,
    nativeQueryValues(consume, {
      route: target.route,
      owner_id: target.ownerId,
      kind: target.kind,
      id: target.id,
      episode: target.deletionId ?? null,
      at: authoritativeTimeValue(commandTime(tx)!),
    }),
  );
  return rows[0]?.consumed === true;
}

export type TrashReference = TrashItem & { ticket: string };

export async function findTrashItem(
  tx: CommandTransaction,
  owner: string,
  ticket: string,
  at: string,
  staff: boolean,
  lock: boolean,
) {
  const query = lock ? lockItem : findItem;
  return (await tx.query<TrashReference>(query.sql, nativeQueryValues(query, { owner, ticket, at, staff }))).rows[0];
}

export async function trashCeiling(tx: CommandTransaction) {
  return (await tx.query<{ ceiling: string }>(ceiling.sql, nativeQueryValues(ceiling, {}))).rows[0]!.ceiling;
}

export async function trashPage(
  tx: CommandTransaction,
  staff: boolean,
  params: {
    owner: string;
    position: string;
    ticket: string;
    ceiling: string;
    take: number;
    at: string;
  },
) {
  const query = staff ? staffPage : ownerPage;
  return (await tx.query<TrashReference & { position: string }>(query.sql, nativeQueryValues(query, params))).rows;
}

export async function endTrashRecovery(tx: CommandTransaction, item: TrashReference, at: string) {
  const { route, ownerId: owner, ticket } = item;
  const updated = await tx.query(clearItem.sql, nativeQueryValues(clearItem, { route, owner, ticket, at }));
  return updated.rowCount === 1;
}

export async function reopenTrashRecovery(
  tx: CommandTransaction,
  item: TrashReference,
  at: string,
  actor: string,
  reason: string,
) {
  const { route, ownerId: owner, ticket } = item;
  const updated = await tx.query(
    returnItem.sql,
    nativeQueryValues(returnItem, { route, owner, ticket, at, actor, reason }),
  );
  return updated.rowCount === 1;
}
