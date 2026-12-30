import { authoritativeTimeValue, principalCommandIdentity, runCommand } from '../../command/command.ts';
import { requestDigest } from '../../command/request.ts';
import { consumeTrash, type TrashContext, type TrashItem } from '../../command/trash.ts';
import { partitionOf } from '../../route/route.ts';
import { lockKnowledgeRevisionAccounts, shareAccount } from '../access-port.ts';
import { hostedMediaAuthorization } from './authority.ts';
import { getCustody, query, requireVideoHomes } from './database.ts';
import { conflict, missing } from './model.ts';
import inflight from './inflight.sql';
import reserved from '../music/reserved.sql';
import restoreVideo from './restore.sql';
import restoreMusic from '../music/restore.sql';

export async function restoreSubmission(item: TrashItem, ctx: TrashContext) {
  const { id, route, ownerId: owner, deletionId } = item;
  const { actor, pool, deadline, clock } = ctx;
  const partition = partitionOf(route);
  const video = item.kind === 'video_submission';
  const kind = video ? 'content.video.restore' : 'content.music.restore';
  const authorization = hostedMediaAuthorization(
    ctx,
    actor,
    video ? 'video:upload' : 'music:upload',
    partition,
    deadline,
  );
  return runCommand(
    pool,
    {
      ...principalCommandIdentity(actor),
      partition,
      deadline,
      clock,
      authorization,
      receipt: { kind, key: ctx.idempotencyKey, digest: requestDigest(kind, actor, { id, deletionId }) },
    },
    async (db, { time }) => {
      await requireVideoHomes(db, actor.accountId, id);
      if (
        actor.accountId !== owner ||
        (await lockKnowledgeRevisionAccounts(db, actor.accountId, owner, route)) !== 'active'
      )
        missing();
      if (actor.requestedBy && actor.requestedBy !== actor.accountId) {
        await requireVideoHomes(db, actor.requestedBy, id);
        await shareAccount(db, actor.requestedBy);
      }
      const args = { id, route, owner };
      if (video) {
        const row = await getCustody(db, id, true);
        if (row.owner_id !== owner || !row.deleted_at) missing();
        if (
          ['draft', 'uploading', 'verifying'].includes(row.state) &&
          (await query(db)(inflight, { owner })).rows.length >= 8
        )
          conflict();
        if ((await query(db)(restoreVideo, { ...args, at: authoritativeTimeValue(time) })).rowCount !== 1) missing();
      } else {
        if ((await query(db)(reserved, { owner })).rows.length >= 128) conflict();
        if ((await query(db)(restoreMusic, args)).rowCount !== 1) missing();
      }
      if (!(await consumeTrash(db, item))) missing();
      const type = video ? 'com.rezics.content.video.changed.v1' : 'com.rezics.content.music.changed.v1';
      return { value: { id }, events: [{ type, subject: id, data: {} }] };
    },
  );
}
