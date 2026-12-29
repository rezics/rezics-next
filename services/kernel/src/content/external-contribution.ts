import { documentTextWithoutSpoilers } from '@rezics/document';
import type { CommandTransaction } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { GrantDeniedError } from '../access/contract/index.ts';
import type { Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { accessCheck, requireLinkedContributionSource, resolveExternalContributionSource } from './access-port.ts';
import {
  ContentNotFoundError,
  readPost,
  readThreadSearchMetadata,
  snapshot,
  type ContentReadDependencies,
} from './reads.ts';
import type { ContentCommandValue, ReadContext, ThreadInput } from './model.ts';
import insert from './external-contribution-insert.sql';
import read from './external-contribution-source.sql';
import page from './external-contribution-page.sql';

export async function enrollContribution(
  tx: CommandTransaction,
  actor: Actor,
  source: ThreadInput['externalContribution'],
  value: ContentCommandValue,
  transactionId: string,
) {
  if (!source) return [];
  if (actor.kind !== 'account') throw new GrantDeniedError();
  const sourceId = await resolveExternalContributionSource(tx, actor, source);
  await insert.run(tx, {
    route: routeOf(value.itemId)!,
    post_id: value.itemId,
    thread_id: value.threadId,
    publisher_id: actor.accountId,
    revision_id: value.revisionId,
    source_id: sourceId,
    source_route: routeOf(sourceId)!,
    transaction_id: transactionId,
  });
  return [
    { type: 'com.rezics.content.contribution.submitted.v1', subject: value.itemId, data: { postId: value.itemId } },
  ];
}

// The cursor advances over the raw private seek, including undisclosable rows. No refill scan.
const take = 5;
export async function listContributions(
  deps: ContentReadDependencies,
  ctx: ReadContext,
  accountId: string,
  linkId: string,
  before?: string,
) {
  const check = await accessCheck(
    deps.access,
    ctx.actor,
    'account:read',
    { id: accountId, route: routeOf(accountId)! },
    { pool: deps.pool, deadline: ctx.deadline },
  );
  const current = async () =>
    (
      await snapshot(deps, accountId, ctx, async (client) => {
        if (!(await check(client))) throw new GrantDeniedError();
        return requireLinkedContributionSource(client, ctx.actor, accountId, linkId);
      })
    ).value;
  const sourceId = await current();
  const { value: rows } = await snapshot(deps, sourceId, ctx, (client) =>
    nativeSourceQuery(client, page, {
      route: routeOf(sourceId)!,
      source_id: sourceId,
      before: before ?? 'ffffffff-ffff-ffff-ffff-ffffffffffff',
      take: take + 1,
    }),
  );
  const items = [];
  for (const row of rows.slice(0, take)) {
    const id = row.post_id;
    try {
      const guest = { actor: { kind: 'anonymous' as const }, deadline: ctx.deadline };
      const { value: post } = await readPost(deps, row.thread_id, id, guest);
      if (post?.availability !== 'available' || !post.body || post.visibility !== 'published') continue;
      const { value: proof } = await snapshot(deps, id, ctx, (client) =>
        nativeSourceQuery(client, read, { route: routeOf(id)!, post_id: id }),
      );
      if (
        proof?.source_id !== sourceId ||
        proof.revision_id !== post.revisionId ||
        proof.publisher_id !== post.authorId ||
        proof.thread_id !== post.threadId
      )
        continue;
      // The enrollment is private evidence only. Even its author's preview
      // uses the public opening projection for the current discussion title.
      const { value: opening } = await readThreadSearchMetadata(deps, row.thread_id, guest);
      if (!opening?.openingRevisionId || opening.kind !== 'discussion') continue;
      items.push({
        postId: id,
        threadId: post.threadId,
        revisionId: post.revisionId,
        title: opening.title ?? '',
        createdAt: new Date(post.createdAt).toISOString(),
        text: documentTextWithoutSpoilers(post.body).slice(0, 4096),
      });
    } catch (error) {
      if (!(error instanceof ContentNotFoundError)) throw error;
    }
  }
  if ((await current()) !== sourceId) throw new GrantDeniedError();
  return { items, next: rows.length > take ? rows[take - 1]!.post_id : null };
}
