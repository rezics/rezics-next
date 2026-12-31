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
import { erasureEvent } from '../account-erasure-event.ts';
import { markAccountErasureFound } from '../account-erasure-progress.ts';
import eraseDrive from '../files/erase.sql';
import {
  interactiveErasureTarget,
  eraseInteractivePage,
  type InteractiveErasureTarget,
} from '../interactive/objects/erasure.ts';
import eraseMusic from '../music/erase.sql';
import musicRoles from '../music/roles.sql';
import scrubMusic from '../music/scrub.sql';
import { getCustody, query } from './database.ts';
import lock from './erasure-lock.sql';
import detachUploader from './erase-gallery-uploader.sql';
import owned from './erasure-owned.sql';
import proof from './erasure-proof.sql';
import roles from './erasure-roles.sql';
import scrub from './erasure-scrub.sql';
import scrubWork from './erasure-scrub-work.sql';
import current from './erasure-step.sql';
import wait from './erasure-wait.sql';
import { retireVideo } from './lifecycle.ts';
import { route } from './model.ts';

type Role = { id: string; revision: number | null; work: boolean; music?: boolean };
type Batch = { packages: Map<string, Set<number>>; work: Set<string>; music: Set<string> };
type Page = { more: boolean; pending: boolean };
const pending: Page = { more: true, pending: true };
const more: Page = { more: true, pending: false };
const done: Page = { more: false, pending: false };

export async function videoErasureComplete(db: CommandTransaction, account: string) {
  return (await query<{ ready: boolean }>(db)(proof, { account })).rows[0]?.ready === true;
}

function batches(rows: readonly Role[]) {
  const homes = new Map<number, Batch>();
  for (const { id, revision, work, music } of rows) {
    const partition = partitionOf(route(id));
    const batch = homes.get(partition) ?? {
      packages: new Map<string, Set<number>>(),
      work: new Set<string>(),
      music: new Set<string>(),
    };
    if (music) batch.music.add(id);
    else if (work) batch.work.add(id);
    else {
      const revisions = batch.packages.get(id) ?? new Set<number>();
      if (revision !== null) revisions.add(revision);
      batch.packages.set(id, revisions);
    }
    homes.set(partition, batch);
  }
  return homes;
}

/** The fence closes all producers. Removing the first keys is a restartable
 * keyset walk, including a crash before the outer progress CAS. */
export async function eraseVideoAccountPage(pool: Pool, account: string, step: number): Promise<Page> {
  const owner = { account, route: route(account) };
  const deadline = deadlineFor(120_000);
  const home = { maintenance: true as const, partition: partitionOf(owner.route), deadline };
  const check = async (tx: CommandTransaction, home = false) => {
    const root = (await query<{ ready: boolean; has_objects: boolean }>(tx)(current, { ...owner, step: String(step) }))
      .rows[0];
    if (!root) throw new Error('Video erasure requires the current terminal account step');
    if (home && root.has_objects) await markAccountErasureFound(tx, account, 'delivery');
    return root.ready;
  };
  try {
    const { value } = await runCommand<Page | Role[] | InteractiveErasureTarget>(pool, home, async (tx, { time }) => {
      const covered = await check(tx, true);
      if (
        covered &&
        (await query<{ more: boolean }>(tx)(eraseDrive, { account, at: authoritativeTimeValue(time) })).rows[0]?.more
      ) {
        await markAccountErasureFound(tx, account, 'delivery');
        return { value: more, events: [erasureEvent()] };
      }
      const deleted = (await query<{ id: string }>(tx)(eraseMusic, owner)).rows[0];
      if (deleted) {
        await markAccountErasureFound(tx, account, 'delivery');
        return {
          value: more,
          events: [erasureEvent()],
        };
      }
      const targets = (await query<{ id: string }>(tx)(owned, owner)).rows;
      if (targets.length > 0) {
        const at = new Date(authoritativeTimeValue(time)).toISOString();
        let reserved = false;
        for (const { id } of targets) {
          const item = await getCustody(tx, id, true);
          if (item.owner_id !== account || item.route !== owner.route) throw new Error('Video owner changed');
          if (item.gallery_purpose) {
            const detached = await query(tx)(detachUploader, { ...owner, id, at });
            if (detached.rowCount !== 1) throw new Error('Lost Gallery custody');
            continue;
          }
          reserved ||= item.reserved_parts > 0;
          await retireVideo(tx, item, at);
          const linked = await query(tx)(wait, { ...owner, id });
          if (linked.rowCount !== 1) throw new Error('Video erasure lost its storage obligation');
        }
        await markAccountErasureFound(tx, account, reserved ? 'delivery' : 'content');
        return { value: more, events: [erasureEvent()] };
      }
      if (!covered) return noEffect(pending);
      const interactive = await interactiveErasureTarget(tx, account);
      if (interactive) {
        await markAccountErasureFound(tx, account, 'content');
        return noEffect(interactive);
      }
      const parties = (await query<{ id: string }>(tx)(musicRoles, { account })).rows;
      if (parties.length) {
        await markAccountErasureFound(tx, account, 'content');
        return noEffect(parties.map(({ id }) => ({ id, revision: null, work: false, music: true })));
      }
      const links = (await query<Role>(tx)(roles, { account })).rows;
      // A retry after a successful foreign write must not report an empty account.
      if (links.length) await markAccountErasureFound(tx, account, 'content');
      if (links.length) return noEffect(links);
      return noEffect((await videoErasureComplete(tx, account)) ? done : pending);
    });
    if (!Array.isArray(value)) {
      if (!('kind' in value)) return value;
      const partition = partitionOf(route(value.id));
      const result = await runCommand(pool, { ...home, partition }, async (tx) => {
        if (!(await check(tx))) return noEffect(pending);
        const changed = await eraseInteractivePage(tx, account, value);
        return changed ? { value: more, events: [erasureEvent()] } : noEffect(more);
      });
      return result.value;
    }

    for (const [partition, { packages, work, music }] of batches(value)) {
      const result = await runCommand(pool, { ...home, partition }, async (tx) => {
        if (!(await check(tx))) return noEffect(false);
        const events: CommandEvent[] = [];
        for (const id of [...packages.keys()].sort()) {
          const target = { id, route: route(id) };
          const locked = await query(tx)(lock, target);
          if (!locked.rowCount) throw new Error('Missing package for a video decision');
          const revisions = [...packages.get(id)!];
          const cleared = await query<{ changed: boolean }>(tx)(scrub, { ...target, account, revisions });
          if (cleared.rows[0]?.changed) events.push(erasureEvent());
        }
        if (music.size) {
          const cleared = await query<{ id: string }>(tx)(scrubMusic, { ids: [...music], account });
          if (cleared.rows.length) events.push(erasureEvent());
        }
        if (work.size) {
          const cleared = await query<{ id: string; subject_id: string }>(tx)(scrubWork, { ids: [...work], account });
          const subjects = new Set<string>();
          for (const row of cleared.rows) {
            if (route(row.id) !== route(row.subject_id)) throw new Error('Misdirected work decision');
            subjects.add(row.subject_id);
          }
          if (subjects.size) events.push(erasureEvent());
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
