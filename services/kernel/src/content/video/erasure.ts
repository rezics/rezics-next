import type { Pool } from 'pg';
import {
  authoritativeTimeValue,
  CommandUnavailableError,
  noEffect,
  runCommand,
  type CommandEvent,
  type CommandTransaction,
} from '../../command/command.ts';
import { deadlineFor } from '../../request/deadline.ts';
import { partitionOf } from '../../route/route.ts';
import { markAccountErasureFound } from '../account-erasure-progress.ts';
import { getSubmission, query } from './database.ts';
import lock from './erasure-lock.sql';
import owned from './erasure-owned.sql';
import proof from './erasure-proof.sql';
import quota from './erasure-quota.sql';
import roles from './erasure-roles.sql';
import scrub from './erasure-scrub.sql';
import current from './erasure-step.sql';
import wait from './erasure-wait.sql';
import { retireVideo } from './lifecycle.ts';
import { route } from './model.ts';

type Role = { package_id: string; revision: number | null };
type Page = { more: boolean; pending: boolean };
const pending: Page = { more: true, pending: true };
const more: Page = { more: true, pending: false };
const done: Page = { more: false, pending: false };

function changed(subject: string): CommandEvent {
  return { type: 'com.rezics.content.video.changed.v1', subject, data: {} };
}

export async function videoErasureComplete(db: CommandTransaction, account: string) {
  return (await query<{ ready: boolean }>(db)(proof, { account })).rows[0]?.ready === true;
}

function batches(rows: readonly Role[]) {
  const homes = new Map<number, Map<string, Set<number>>>();
  for (const { package_id: id, revision } of rows) {
    const partition = partitionOf(route(id));
    const packages = homes.get(partition) ?? new Map<string, Set<number>>();
    const revisions = packages.get(id) ?? new Set<number>();
    if (revision !== null) revisions.add(revision);
    packages.set(id, revisions);
    homes.set(partition, packages);
  }
  return homes;
}

/** The fence closes all producers. Removing the first keys is a restartable
 * keyset walk, including a crash before the outer progress CAS. */
export async function eraseVideoAccountPage(pool: Pool, account: string, step: number): Promise<Page> {
  const owner = { account, route: route(account) };
  const deadline = deadlineFor(120_000);
  const home = { maintenance: true as const, partition: partitionOf(owner.route), deadline };
  const check = async (tx: CommandTransaction) => {
    const root = (await query<{ ready: boolean }>(tx)(current, { ...owner, step: String(step) })).rows[0];
    if (!root) throw new Error('Video erasure requires the current terminal account step');
    return root.ready;
  };
  try {
    const { value } = await runCommand<Page | Role[]>(pool, home, async (tx, { time }) => {
      const covered = await check(tx);
      const targets = (await query<{ id: string }>(tx)(owned, owner)).rows;
      if (targets.length > 0) {
        const at = new Date(authoritativeTimeValue(time)).toISOString();
        let reserved = false;
        for (const { id } of targets) {
          const item = await getSubmission(tx, id, true);
          if (item.owner_id !== account || item.route !== owner.route) throw new Error('Video owner changed');
          reserved ||= item.reserved_parts > 0;
          await retireVideo(tx, item, 'erased', at, true);
          const linked = await query(tx)(wait, { ...owner, id });
          if (linked.rowCount !== 1) throw new Error('Video erasure lost its storage obligation');
        }
        await markAccountErasureFound(tx, account, reserved ? 'delivery' : 'content');
        return { value: more, events: targets.map(({ id }) => changed(id)) };
      }
      if (!covered) return noEffect(pending);
      const removed = await query(tx)(quota, { account });
      const links = (await query<Role>(tx)(roles, { account })).rows;
      // A retry after a successful foreign write must not report an empty account.
      if (removed.rowCount || links.length) await markAccountErasureFound(tx, account, 'content');
      if (links.length) return noEffect(links);
      return noEffect((await videoErasureComplete(tx, account)) ? done : pending);
    });
    if (!Array.isArray(value)) return value;

    for (const [partition, packages] of batches(value)) {
      const result = await runCommand(pool, { ...home, partition }, async (tx) => {
        if (!(await check(tx))) return noEffect(false);
        const events: CommandEvent[] = [];
        for (const id of [...packages.keys()].sort()) {
          const target = { id, route: route(id) };
          const locked = await query(tx)(lock, target);
          if (!locked.rowCount) throw new Error('Missing package for a video decision');
          const revisions = [...packages.get(id)!];
          const cleared = await query<{ changed: boolean }>(tx)(scrub, { ...target, account, revisions });
          if (cleared.rows[0]?.changed) events.push(changed(id));
        }
        return events.length ? { value: true, events } : noEffect(true);
      });
      if (!result.value) return pending;
    }
    return more;
  } catch (error) {
    if (error instanceof CommandUnavailableError) return pending;
    throw error;
  }
}
