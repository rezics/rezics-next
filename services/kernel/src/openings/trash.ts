import { admitGroup, PlatformClosedError } from '../access/gates/admission.ts';
import { shareAccount } from '../access/account-share.ts';
import { principalCommandIdentity, runCommand } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { consumeTrash, type TrashAdapter, type TrashContext, type TrashItem } from '../command/trash.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { partitionReadClient } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck, accessCommandAuthorization } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { requireReader } from './store.ts';
import retained from './standing/retained.sql';
import restore from './standing/restore.sql';

const forbidden = () => new ProblemError('forbidden');
async function ownerOf(item: TrashItem, ctx: TrashContext, clientAction: 'opening:read' | 'opening:write') {
  requireReader(ctx.actor);
  const route = routeOf(item.ownerId);
  if (
    route === null ||
    item.route !== 0 ||
    item.ownerId !== ctx.actor.accountId ||
    !ctx.actor.scopes.includes(clientAction)
  )
    throw forbidden();
  await admitGroup({ ...ctx, access: () => ctx.access, group: 'openings', clientAction });
  return { id: item.ownerId, route };
}

export const openingTrash: readonly TrashAdapter[] = [
  {
    kinds: ['opening_standing'],
    async preview(db, item, ctx) {
      try {
        const owner = await ownerOf(item, ctx, 'opening:read');
        const check = await accessCheck(ctx.access, ctx.actor, 'opening:read', owner, ctx);
        const client = await partitionReadClient(db, 0);
        if (!(await check(client))) return null;
        const result = await db.query(retained.sql, nativeQueryValues(retained, { id: item.id, account_id: owner.id }));
        // As in the saved list, the owner may see the record identifier without its Subject terms.
        return result.rowCount ? { title: item.id } : null;
      } catch (error) {
        if (error instanceof PlatformClosedError || (error instanceof ProblemError && error.code === 'forbidden'))
          return null;
        throw error;
      }
    },
    async restoreNative(item, ctx) {
      const owner = await ownerOf(item, ctx, 'opening:write');
      const { actor, pool, access, deadline, clock, idempotencyKey } = ctx;
      const authorization = await accessCommandAuthorization(access, actor, 'opening:write', owner, ctx, forbidden);
      const kind = 'opening.restoreStanding';
      return runCommand(
        pool,
        {
          partition: 0,
          authorization,
          deadline,
          clock,
          ...principalCommandIdentity(actor),
          receipt: {
            kind,
            key: idempotencyKey,
            digest: requestDigest(kind, actor, { id: item.id, deletionId: item.deletionId }),
          },
        },
        async (tx) => {
          await shareAccount(tx, owner.id);
          try {
            const result = await tx.query<{ id: string; version: number }>(
              restore.sql,
              nativeQueryValues(restore, { id: item.id, account_id: owner.id }),
            );
            const value = result.rows[0];
            if (!value || !(await consumeTrash(tx, item))) throw new ProblemError('conflict');
            return { value, events: [{ type: 'com.rezics.opening.changed.v1', subject: item.id, data: {} }] };
          } catch (error) {
            if (error instanceof Error && 'code' in error && error.code === '23505') throw new ProblemError('conflict');
            throw error;
          }
        },
      );
    },
  },
];
