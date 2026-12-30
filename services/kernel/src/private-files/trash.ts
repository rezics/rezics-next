import { admitGroup } from '../access/gates/admission.ts';
import { shareAccount } from '../access/account-share.ts';
import { principalCommandIdentity, runCommand } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { consumeTrash, type TrashAdapter, type TrashContext, type TrashItem } from '../command/trash.ts';
import { partitionReadClient } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck, accessCommandAuthorization } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { snapshotLimit } from './contract.ts';
import { declareFileHistory, listFiles, type Db } from './store.ts';
import retained from './retained-file.sql';
import restore from './restore-file.sql';

const forbidden = () => new ProblemError('forbidden');
const missing = () => new ProblemError('not_found');

async function ownerFor(item: TrashItem, ctx: TrashContext, clientAction: string) {
  const { route, ownerId } = item;
  if (ctx.actor.requestedBy !== null || ctx.actor.accountId !== ownerId || routeOf(ownerId) !== route) throw forbidden();
  await admitGroup({ ...ctx, access: () => ctx.access, group: 'private_files', clientAction });
  return { route, id: ownerId };
}
async function snapshot(db: Db, key: (string | number)[]) {
  const { rows } = await db.query<{ profile_id: string; kind: string; world_id: string | null; size_bytes: string }>(
    retained.sql, key,
  );
  return rows[0];
}

export const privateFileTrash: readonly TrashAdapter[] = [{
  kinds: ['private_file'],
  async preview(db, item, ctx) {
    const owner = await ownerFor(item, ctx, 'private_file:read');
    const check = await accessCheck(ctx.access, ctx.actor, 'private_file:read', owner, ctx);
    const client = await partitionReadClient(db, partitionOf(owner.route));
    if (!(await check(client))) throw forbidden();
    const file = await snapshot(client, [owner.route, owner.id, item.id]);
    return file ? { title: file.world_id ?? file.profile_id, text: file.kind } : null;
  },
  async restoreNative(item, ctx) {
    const owner = await ownerFor(item, ctx, 'private_file:write');
    const { pool, actor, access, clock, deadline, idempotencyKey } = ctx;
    const authorization = await accessCommandAuthorization(access, actor, 'private_file:write', owner, ctx, forbidden);
    const digest = requestDigest('private_file.restore', actor, { id: item.id, deletionId: item.deletionId });
    return runCommand(pool, {
      ...principalCommandIdentity(actor), partition: partitionOf(owner.route), clock, deadline, authorization,
      receipt: { kind: 'access.private_file.change', key: idempotencyKey, digest },
    }, async (tx) => {
      await shareAccount(tx, owner.id);
      const key = [owner.route, owner.id, item.id];
      const file = await snapshot(tx, key);
      if (!file) throw missing();
      const { snapshots, usedBytes, quotaBytes } = await listFiles(tx, owner);
      if (snapshots.length >= snapshotLimit || usedBytes + Number(file.size_bytes) > quotaBytes)
        throw new ProblemError('conflict');
      await declareFileHistory(tx, owner, true);
      if (!(await tx.query(restore.sql, key)).rowCount || !(await consumeTrash(tx, item))) throw missing();
      return { value: { done: true }, events: [{ type: 'com.rezics.access.private-file.changed.v1', data: {} }] };
    });
  },
}];
