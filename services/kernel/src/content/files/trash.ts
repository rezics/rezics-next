import { authoritativeTimeValue, principalCommandIdentity, runCommand } from '../../command/command.ts';
import { requestDigest } from '../../command/request.ts';
import type { TrashAdapter, TrashContext, TrashItem } from '../../command/trash.ts';
import { declareCommandHistory } from '../../history/application/records.ts';
import { ACCOUNT_ROLE_BITS, HistorySealedError } from '../../history/contract/index.ts';
import { partitionOf } from '../../route/route.ts';
import { shareAccount } from '../access-port.ts';
import { lockErasureFence } from '../erasure-fence.ts';
import { hostedMediaAuthorization, requireHostedMedia } from '../video/authority.ts';
import { query, requireServingHomes, requireVideoHomes, videoCoverage } from '../video/database.ts';
import { denied, route } from '../video/model.ts';
import { driveFailure } from './failure.ts';
import read from './trash-read.sql';
import restore from './trash-restore.sql';

function locator(item: TrashItem, ctx: TrashContext) {
  if (item.ownerId !== ctx.actor.accountId || ctx.actor.requestedBy !== null || item.route !== route(item.ownerId))
    denied();
  return { owner: item.ownerId, kind: item.kind, id: item.id, episode: item.deletionId };
}

export const driveTrash: readonly TrashAdapter[] = [
  {
    kinds: ['drive_node', 'drive_version'],
    async preparePreview(item, ctx) {
      const key = locator(item, ctx);
      await requireHostedMedia(ctx, ctx.actor, 'drive:read', ctx.deadline);
      return async (tx) => {
        await videoCoverage(tx);
        await requireServingHomes(tx, [key.owner, key.id]);
      };
    },
    async preview(tx, item, ctx) {
      const key = locator(item, ctx);
      const { rows } = await query<{ title: string; detail: string | null }>(tx)(read, key);
      const row = rows[0];
      return row ? { title: row.title, ...(row.detail ? { text: row.detail } : {}) } : null;
    },
    async restoreNative(item, ctx) {
      const input = locator(item, ctx);
      const { actor, pool, deadline, clock } = ctx;
      const partition = partitionOf(route(item.id));
      const kind = 'content.drive.recover';
      try {
        return await runCommand(
          pool,
          {
            ...principalCommandIdentity(actor),
            partition,
            deadline,
            clock,
            authorization: hostedMediaAuthorization(ctx, actor, 'drive:write', partition, deadline),
            receipt: { kind, key: ctx.idempotencyKey, digest: requestDigest(kind, actor, input) },
          },
          async (tx, { time }) => {
            await videoCoverage(tx);
            await requireVideoHomes(tx, input.owner, input.id);
            await shareAccount(tx, input.owner);
            if (await lockErasureFence(tx, input.owner)) denied();
            const accounts = [{ accountId: input.owner, accountRoute: item.route, roles: ACCOUNT_ROLE_BITS.owner }];
            await declareCommandHistory(tx, kind, {
              response: { artifactType: 'command-receipt/v1', accounts },
              events: [{ artifactType: 'outbox-event/v1', accounts }],
            });
            await query(tx)(restore, { ...input, at: authoritativeTimeValue(time) });
            return {
              value: { id: input.id },
              events: [{ type: 'com.rezics.content.drive.changed.v1', subject: input.id, data: {} }],
            };
          },
        );
      } catch (error) {
        if (error instanceof HistorySealedError) denied();
        driveFailure(error);
      }
    },
  },
];
