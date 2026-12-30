import { admitGroup } from '../access/gates/admission.ts';
import { shareAccount } from '../access/account-share.ts';
import { authoritativeTimeValue, principalCommandIdentity, runCommand } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { consumeTrash, type TrashAdapter, type TrashContext, type TrashItem } from '../command/trash.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck, accessCommandAuthorization } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { declareFileHistory, type Db } from './store.ts';
import retained from './retained-file.sql';
import restore from './restore-file.sql';

const forbidden = () => new ProblemError('forbidden');
const missing = () => new ProblemError('not_found');

async function ownerFor(item: TrashItem, ctx: TrashContext, clientAction: string) {
  const { route, ownerId } = item;
  if (ctx.actor.requestedBy !== null || ctx.actor.accountId !== ownerId || routeOf(ownerId) !== route)
    throw forbidden();
  await admitGroup({ ...ctx, access: () => ctx.access, group: 'private_files', clientAction });
  return { route, id: ownerId };
}
async function snapshot(db: Db, key: (string | number)[]) {
  const { rows } = await db.query<{ profile_id: string; kind: string; world_id: string | null; size_bytes: string }>(
    retained.sql,
    key,
  );
  return rows[0];
}

export const privateFileTrash: readonly TrashAdapter[] = [
  {
    kinds: ['private_file'],
    async preparePreview(item, ctx) {
      const owner = await ownerFor(item, ctx, 'private_file:read');
      const check = await accessCheck(ctx.access, ctx.actor, 'private_file:read', owner, ctx);
      return async (client) => {
        if (!(await check(client))) throw forbidden();
      };
    },
    async preview(client, item) {
      const file = await snapshot(client, [item.route, item.ownerId, item.id]);
      return file ? { title: file.world_id ?? file.profile_id, text: file.kind } : null;
    },
    async restoreNative(item, ctx) {
      const owner = await ownerFor(item, ctx, 'private_file:write');
      const { pool, actor, access, clock, deadline, idempotencyKey } = ctx;
      const authorization = await accessCommandAuthorization(
        access,
        actor,
        'private_file:write',
        owner,
        ctx,
        forbidden,
      );
      const digest = requestDigest('private_file.restore', actor, { id: item.id, deletionId: item.deletionId });
      return runCommand(
        pool,
        {
          ...principalCommandIdentity(actor),
          partition: partitionOf(owner.route),
          clock,
          deadline,
          authorization,
          receipt: { kind: 'access.private_file.change', key: idempotencyKey, digest },
        },
        async (tx, { time }) => {
          await shareAccount(tx, owner.id);
          const key = [owner.route, owner.id, item.id];
          const file = await snapshot(tx, key);
          if (!file) throw missing();
          // The storage ledger keeps this slot and its declared bytes reserved.
          // The metadata trigger converts them back to usage without charging twice.
          await declareFileHistory(tx, owner, true);
          if (
            !(await tx.query(restore.sql, [...key, authoritativeTimeValue(time)])).rowCount ||
            !(await consumeTrash(tx, item))
          )
            throw missing();
          return { value: { done: true }, events: [{ type: 'com.rezics.access.private-file.changed.v1', data: {} }] };
        },
      );
    },
  },
];
