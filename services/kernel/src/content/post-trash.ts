import { GrantDeniedError } from '../access/contract/index.ts';
import { principalCommandIdentity, runCommand } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { consumeTrash, type TrashAdapter, type TrashContext, type TrashItem } from '../command/trash.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf } from '../route/route.ts';
import { accessCheck, accessCommandAuthorization } from './access-port.ts';
import { ContentNotFoundError, ReviewConflictError } from './commands.ts';
import { restoreManuscript } from './manuscript-protection-erase-command.ts';
import { discussionViewTrash } from './discussion-views.ts';
import { guardPilotRestoration, prepareRetainedPilot } from './interactive-audience.ts';
import { restorePost } from './restore-post.ts';
import manuscriptPreview from './manuscript-trash-preview.sql';
import mediaPreview from './media-trash-preview.sql';
import mediaRestore from './media-trash-restore.sql';
import postPreview from './post-trash-preview.sql';

const missing = () => new ProblemError('not_found');

async function restoreMedia(item: TrashItem, ctx: TrashContext) {
  const { actor, access, pool, deadline, clock } = ctx;
  const { id, route, deletionId } = item;
  const kind = 'content.media.restore';
  const authorization = await accessCommandAuthorization(access, actor, 'media:delete', { route, id }, ctx, missing);
  return runCommand(
    pool,
    {
      ...principalCommandIdentity(actor),
      authorization: guardPilotRestoration(ctx, ctx, item, authorization),
      clock,
      deadline,
      partition: partitionOf(route),
      receipt: { kind, key: ctx.idempotencyKey, digest: requestDigest(kind, actor, { id, deletionId }) },
    },
    async (tx) => {
      const media = await mediaRestore.run(tx, { route, id, owner_id: actor.accountId });
      if (!media || !(await consumeTrash(tx, item))) throw missing();
      return {
        value: { mediaId: id },
        events: [
          {
            type: 'com.rezics.content.media.untrashed.v1',
            subject: id,
            data: { mediaId: id, containerId: media.container_id },
          },
          ...(media.state === 'uploaded'
            ? [
                {
                  type: 'com.rezics.content.media.uploaded.v1',
                  subject: id,
                  data: { mediaId: id, containerId: media.container_id, actorId: actor.accountId },
                },
              ]
            : []),
        ],
      };
    },
  );
}

export function postTrash(): readonly TrashAdapter[] {
  return [
    discussionViewTrash,
    {
      kinds: ['post', 'manuscript', 'media'],
      async preparePreview(item, ctx) {
        const { route, ownerId, id, kind, parentId } = item;
        if (ownerId !== ctx.actor.accountId) throw missing();
        const pilot = await prepareRetainedPilot(ctx, ctx, item);
        const resource = { route, id: kind === 'manuscript' ? (parentId ?? id) : id };
        const check = await accessCheck(ctx.access, ctx.actor, kind + ':delete', resource, ctx);
        const read =
          kind === 'manuscript' ? await accessCheck(ctx.access, ctx.actor, 'manuscript:read', resource, ctx) : null;
        return async (client) => {
          if (pilot && !(await pilot.allowsPilot(client, ctx.actor))) throw missing();
          if (!(await check(client)) || (read && !(await read(client)))) throw missing();
        };
      },
      async preview(client, item) {
        const { route, ownerId, id, kind } = item;
        const key = { route, id, owner_id: ownerId };
        if (kind === 'post') {
          const row = await postPreview.run(client, { ...key, deleted_at: item.deletedAt });
          return row ? { title: row.title || id, text: row.text ?? '', public: !!row.public } : null;
        }
        if (kind === 'manuscript') {
          const row = await manuscriptPreview.run(client, key);
          return row ? { title: row.title || id, public: !!row.public } : null;
        }
        const row = await mediaPreview.run(client, key);
        return row ? { title: row.media_type || row.purpose, public: !!row.claimed } : null;
      },
      async restoreNative(item, ctx) {
        if (ctx.actor.accountId !== item.ownerId) throw missing();
        try {
          if (item.kind === 'post') return await restorePost(ctx, ctx.actor, item.id, ctx, item.deletionId);
          if (item.kind === 'media') return await restoreMedia(item, ctx);
          if (!item.parentId) throw missing();
          return await restoreManuscript(
            ctx,
            ctx.actor,
            {
              catalogueId: item.parentId,
              documentId: item.id,
              deletionId: item.deletionId,
            },
            ctx,
          );
        } catch (error) {
          if (error instanceof ReviewConflictError) throw new ProblemError('conflict');
          if (error instanceof ContentNotFoundError || error instanceof GrantDeniedError) throw missing();
          throw error;
        }
      },
    },
  ];
}
