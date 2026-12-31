import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { currentCommand, currentCommandResources, type CommandTransaction } from '../command/command.ts';
import { jsonParameter } from '../database/json.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import advance from './selected-follows-advance.sql';
import claim from './selected-follows-claimed.sql';
import drain from './selected-follows-drain.sql';
import expire from './selected-follows-expire.sql';
import frontier from './selected-follows-frontier.sql';
import pin from './selected-follows-pin.sql';
import priority from './selected-follows-priority.sql';
import save from './selected-follows-save.sql';
import scan from './selected-follows-scan.sql';
import seen from './selected-follows-seen.sql';
import touch from './selected-follows-touch.sql';
import versions from './selected-follows-versions.sql';

export const FOLLOW_STEPS = 32;
export type FollowCursor = {
  group?: number;
  original?: string;
  seen?: number;
  afterSlot?: string;
  afterContext?: string;
};
export type FollowStep = { context: string; root: string; vertex: string; cursor: FollowCursor | null };
type Version = { vertex: string; revision: string };
type Scan = { id: string; step: string };

type Progress = {
  pool: Pool;
  deadline: number;
  proof: string;
  page: Scan;
  observed: Version[];
  updates: FollowStep[];
};
const continuations = new WeakMap<CommandUnavailableError, Progress>();

/** The proposed command has already rolled back, including its receipt, source and outbox.
 * Persist only derived traversal keys. Never hold a writer while checking out another client.
 * An intervening vertex write, scan advance or expired lease discards this page atomically. */
export async function retainFollowsProgress(error: unknown): Promise<never> {
  if (!(error instanceof CommandUnavailableError)) throw error;
  const progress = continuations.get(error);
  if (!progress) throw error;
  continuations.delete(error);
  const { pool, deadline, proof, page, observed, updates } = progress;
  try {
    // The lease bounds checkout, queries and rollback by the original command deadline.
    await withBoundedCommandConnection(
      pool,
      deadline,
      async (client) => {
        await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
        const remaining = Math.max(1, Math.floor(deadline - Date.now()));
        await client.query(`SET LOCAL lock_timeout = '100ms'; SET LOCAL statement_timeout = '${remaining}ms'`);
        await drain.run(client, { page_size: 256 });
        await expire.run(client, { proof });
        const next = await client.query(
          advance.sql,
          nativeQueryValues(advance, {
            proof,
            scan_id: page.id,
            step: page.step,
          }),
        );
        if (next.rowCount !== 1) throw error;
        await priority.run(client, { proof, vertices: observed.map(({ vertex }) => vertex) });
        const pinned = await client.query(
          pin.sql,
          nativeQueryValues(pin, {
            scan_id: page.id,
            versions: jsonParameter(observed),
          }),
        );
        if (pinned.rowCount !== observed.length) throw error;
        await save.run(client, { scan_id: page.id, steps: jsonParameter(updates) });
        await client.query('COMMIT');
      },
      { deadlineError: () => new CommandUnavailableError('deadline', error.partition) },
    );
  } catch (cause) {
    if (cause instanceof CommandUnavailableError) throw cause;
    error.cause = cause;
  }
  throw error;
}

/** Advance the versions of endpoints whose outgoing selection or canonical group can change. */
export async function touchFollowsVertices(tx: CommandTransaction, vertices: Iterable<string>) {
  const ids = [...new Set(vertices)];
  if (ids.length) await touch.run(tx, { vertices: ids });
}

const key = ({ context, root, vertex }: FollowStep) => [context, root, vertex].join('/');

export async function followsCheckpoint(tx: CommandTransaction, proof: string) {
  const saved = (await tx.query<Scan>(scan.sql, nativeQueryValues(scan, { proof }))).rows[0];
  const page = saved ?? { id: randomUUID(), step: '0' };
  const rows = saved
    ? (
        await tx.query<FollowStep>(
          frontier.sql,
          nativeQueryValues(frontier, {
            scan_id: page.id,
            page_size: FOLLOW_STEPS + 1,
          }),
        )
      ).rows
    : [];
  const partition = currentCommand(tx).partition;
  if (saved && !rows.length) throw new CommandUnavailableError('contention', partition);
  const queue = rows.slice(0, FOLLOW_STEPS);
  const updates = new Map(queue.map((row) => [key(row), row]));
  return {
    fresh: !saved,
    queue,
    async enqueue(context: string, root: string, vertex: string) {
      const row = { context, root, vertex, cursor: {} };
      if (updates.has(key(row))) return;
      if (
        saved &&
        (
          await tx.query(
            seen.sql,
            nativeQueryValues(seen, {
              scan_id: page.id,
              context_id: context,
              root,
              vertex,
            }),
          )
        ).rowCount
      )
        return;
      updates.set(key(row), row);
      queue.push(row);
    },
    async finish(vertices: Set<string>) {
      // Even a one-page proof reads the versions of its reachable terminals.
      // Opposite writers each read the other's source and then advance their
      // own. The serializable transaction must retry one of them.
      const observed = (
        await tx.query<Version>(
          versions.sql,
          nativeQueryValues(versions, {
            vertices: [...vertices],
          }),
        )
      ).rows;
      if (observed.length !== vertices.size) throw new CommandUnavailableError('contention', partition);
      if (queue.length || rows.length > FOLLOW_STEPS) {
        const pending = new CommandUnavailableError('contention', partition);
        continuations.set(pending, {
          ...currentCommandResources(tx),
          proof,
          page,
          observed,
          updates: [...updates.values()],
        });
        throw pending;
      }
      if (saved) {
        const result = await tx.query(
          claim.sql,
          nativeQueryValues(claim, {
            proof,
            scan_id: page.id,
            step: page.step,
          }),
        );
        if (result.rowCount !== 1) throw new CommandUnavailableError('contention', partition);
      }
    },
  };
}
