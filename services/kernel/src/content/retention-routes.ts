import type { Pool } from 'pg';
import { jsonParameter } from '../database/json.ts';
import { partitionOf } from '../route/contract.ts';
import collectDue from './collect-retention-due.sql';
import noticeDue from './notice-retention-due.sql';
import openPass from './retention-pass-open.sql';
import advancePass from './retention-pass-advance.sql';

export type RetentionFamily = 'collect' | 'notice';
export type RetentionFrontier = Record<string, { through: string; route: number }>;
export type RetentionPartition = { partition: number; routes: number[]; media: boolean };

/** Keep one owner clock across the hosted cleanup segments, including replay.
 * Each segment retains its own idempotency key in the hosted cursor. */
export async function advanceHostedRetentionSegment(
  pool: Pool,
  cutoff: Date,
  last: boolean,
  advance: (cutoff: Date) => Promise<boolean>,
): Promise<boolean> {
  const family = 'hosted';
  const pass = await openPass.run(pool, { family, cutoff: cutoff.toISOString() });
  if (!pass?.cutoff || !pass.version) throw new Error('Missing hosted retention pass');
  const more = await advance(new Date(pass.cutoff));
  if (!more || last) await advancePass.run(pool, { family, version: pass.version, complete: true, frontier: {} });
  return more;
}

/** Each indexed witness elects at most one owner per partition. If an owner
 * fills a page, probe from the same frontier again. Rows sharing its last
 * (time, route) key may still be due. Only committed pages remove those rows. */
export async function advanceRetentionPage(
  pool: Pool,
  family: RetentionFamily,
  cutoff: Date,
  selected: ReadonlySet<number>,
  concurrency: number,
  drain: (work: RetentionPartition, cutoff: Date) => Promise<boolean>,
): Promise<boolean> {
  if (!Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > 8)
    throw new RangeError('Invalid Content retention concurrency');
  const pass = await openPass.run(pool, { family, cutoff: cutoff.toISOString() });
  if (!pass?.cutoff || !pass.version) throw new Error('Missing Content retention pass');
  const due = await readDueContentRetention(pool, family, pass.cutoff, pass.frontier as RetentionFrontier);
  const work = due.work.filter((item) => selected.has(item.partition));
  let drained = true;
  for (let i = 0; i < work.length; i += concurrency) {
    const results = await Promise.all(work.slice(i, i + concurrency).map((item) => drain(item, new Date(due.cutoff))));
    if (!results.every(Boolean)) drained = false;
  }
  if (!drained) return false;
  const advanced = await advancePass.run(pool, {
    family,
    version: pass.version,
    complete: due.complete,
    frontier: jsonParameter(due.frontier),
  });
  return !!advanced?.moved && due.complete;
}

/** Fresh bounded index witnesses elect the existing route owners. Each owner rechecks its own rows. */
export async function readDueContentRetention(
  pool: Pool,
  family: RetentionFamily,
  cutoff: string,
  frontier: RetentionFrontier,
) {
  const params = { cutoff, frontier };
  const rows = family === 'collect' ? await collectDue.run(pool, params) : await noticeDue.run(pool, params);
  const next = { ...frontier };
  const counts = new Map<string, number>();
  const partitions = new Map<number, RetentionPartition>();
  for (const row of rows) {
    if (row.kind === null || row.through === null || row.route === null)
      throw new Error('Content retention index returned an incomplete witness');
    const { kind, through, route } = row;
    next[kind] = { through, route };
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
    const partition = partitionOf(route);
    let work = partitions.get(partition);
    if (!work) {
      work = { partition, routes: [], media: false };
      partitions.set(partition, work);
    }
    if (kind === 'eligible' || kind === 'pending') work.media = true;
    else if (!work.routes.includes(route)) work.routes.push(route);
  }
  return {
    cutoff,
    frontier: next,
    work: [...partitions.values()],
    complete: [...counts.values()].every((count) => count < 8),
  };
}
