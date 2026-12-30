import { registerTrash, type TrashItem } from '../command/trash.ts';
import { restoreSavedDiscussion, withdrawSavedDiscussion } from './discussion-retention.ts';
import lockList from './discussion-list-lock.sql';
import { randomUUID } from 'node:crypto';
import { noEffect, principalCommandIdentity, runCommand } from '../command/command.ts';
import { readRealm } from '../community/realm-read.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { lockErasureFence } from './erasure-fence.ts';
import type { RequestContext } from './model.ts';
import { snapshot } from './reads.ts';
import {
  declareWatchHistory,
  requireWatchOwner,
  watchAuthorization,
  watchOwner,
  watchReceipt,
  type WatchDependencies,
} from './watch-authority.ts';
import { requireCurrentWatchSession } from './watch-management.ts';

const kind = 'content.discussion_list.set';
const event = 'com.rezics.content.discussion-list.changed.v1';

type Row = { slot: number; version: string; title: string; realm_ids: string[] };
type Change = {
  slot: number;
  expectedVersion: string | null;
  list: { title: string; realmIds: string[] } | null;
};
type Source = { state: 'unavailable' } | { state: 'available'; id: string; title: string };

// The private selection holds only IDs. Names and access always come from Community.
async function resolveSources(deps: WatchDependencies, actor: Actor, ids: string[], deadline: number) {
  const read = (id: string) => readRealm(deps, actor, id, { deadline });
  const initial = await Promise.all(ids.map(read));
  return Promise.all(
    ids.map(async (id, index): Promise<Source> => {
      const before = initial[index];
      if (before?.state !== 'active' || before.realmId !== id) return { state: 'unavailable' };
      const current = await read(id);
      if (current?.state !== 'active' || current.realmId !== id || current.headRevisionId !== before.headRevisionId)
        return { state: 'unavailable' };
      return { state: 'available', id, title: current.title };
    }),
  );
}

export async function readDiscussionLists(
  deps: WatchDependencies,
  actor: Actor,
  slot: number | undefined,
  deadline: number,
) {
  const owner = await requireWatchOwner(deps, actor, deadline);
  const select = () =>
    snapshot(deps, owner.id, { deadline }, async (client) => {
      const result = await client.query<Row>(
        `SELECT slot, version, title, realm_ids FROM content.discussion_list
        WHERE route=$1 AND account_id=$2 AND deletion_id IS NULL ORDER BY slot LIMIT 8`,
        [owner.route, owner.id],
      );
      return result.rows;
    });
  const first = await select();
  const row = first.value.find((item) => item.slot === slot);
  const selected = row
    ? { slot: row.slot, version: row.version, sources: await resolveSources(deps, actor, row.realm_ids, deadline) }
    : null;
  const current = row ? await select() : first;
  if (current.anchor.epoch !== first.anchor.epoch) throw new ProblemError('partition_unavailable');
  if (row && current.value.find((item) => item.slot === slot)?.version !== row.version)
    throw new ProblemError('dependency_unavailable');
  await requireWatchOwner(deps, actor, deadline, owner.id);
  await requireCurrentWatchSession(deps, actor, owner.route, owner.id, deadline);
  const items = current.value.map(({ slot, title, version }) => ({ slot, title, version }));
  return { anchor: current.anchor, value: { items, selected } };
}

export async function setDiscussionList(
  deps: WatchDependencies,
  actor: Actor,
  { slot, expectedVersion, list }: Change,
  context: RequestContext,
  retained?: TrashItem,
) {
  const owner = watchOwner(actor);
  if (!list && !expectedVersion) throw new ProblemError('invalid_request');
  if (list) {
    const { title, realmIds } = list;
    if (
      !title ||
      title !== title.trim() ||
      !title.isWellFormed() ||
      [...title].length > 64 ||
      /[\p{Cc}\p{Zl}\p{Zp}]/u.test(title) ||
      realmIds.length < 1 ||
      realmIds.length > 4 ||
      new Set(realmIds).size !== realmIds.length ||
      realmIds.some((id) => routeOf(id) === null)
    )
      throw new ProblemError('invalid_request');
  }
  const base = watchAuthorization(deps, actor, context.deadline);
  const authorization = {
    ...base,
    async prepare(attempt: Parameters<NonNullable<typeof base.prepare>>[0]) {
      if (list) {
        const sources = await resolveSources(deps, actor, list.realmIds, context.deadline);
        if (sources.some((source) => source.state !== 'available')) throw new ProblemError('not_found');
      }
      return base.prepare!(attempt);
    },
  };
  return runCommand(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition: partitionOf(owner.route),
      deadline: context.deadline,
      clock: deps.clock,
      authorization,
      receipt: watchReceipt(actor, kind, context.idempotencyKey, [
        slot,
        expectedVersion,
        list?.title,
        list?.realmIds,
        retained?.deletionId,
      ]),
    },
    async (tx) => {
      if (await lockErasureFence(tx, owner.id)) throw new ProblemError('not_found');
      const key = [owner.route, owner.id, slot];
      const previous = await lockList.run(tx, { route: owner.route, owner: owner.id, slot });
      if ((previous?.version ?? null) !== expectedVersion) throw new ProblemError('conflict');
      const changed =
        !list ||
        previous?.title !== list.title ||
        previous.realm_ids.length !== list.realmIds.length ||
        previous.realm_ids.some((id, index) => id !== list.realmIds[index]);
      await declareWatchHistory(tx, kind, owner, changed);
      if (!changed) return noEffect(null);
      if (retained) {
        await restoreSavedDiscussion(tx, retained);
      } else if (!list) {
        const item = await registerTrash(tx, {
          route: owner.route,
          ownerId: owner.id,
          kind: 'discussion_list',
          id: previous!.version,
        });
        await withdrawSavedDiscussion(tx, item);
      } else {
        await tx.query(
          `INSERT INTO content.discussion_list (route, account_id, slot, version, title, realm_ids)
           VALUES ($1,$2,$3,$4,$5,$6::uuid[])
           ON CONFLICT (route, account_id, slot) WHERE deletion_id IS NULL DO UPDATE
             SET version=EXCLUDED.version, title=EXCLUDED.title, realm_ids=EXCLUDED.realm_ids`,
          [...key, randomUUID(), list.title, list.realmIds],
        );
      }
      return { value: null, events: [{ type: event, subject: owner.id, data: {} }] };
    },
  );
}
