import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { currentCommand, currentCommandResources, type CommandTransaction } from '../command/command.ts';
import { jsonParameter } from '../database/json.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { discardConnection, withConnection } from '../database/pool.ts';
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

class MoreFollows extends CommandUnavailableError {
  constructor(
    partition: number,
    readonly pool: Pool,
    readonly deadline: number,
    readonly proof: string,
    readonly page: Scan,
    readonly observed: Version[],
    readonly updates: FollowStep[],
  ) {
    super('contention', partition);
  }
}

/** The proposed command has already rolled back, including its receipt, source and outbox.
 * Persist only derived traversal keys. Never hold a writer while checking out another client.
 * An intervening vertex write, scan advance or expired lease discards this page atomically. */
export async function retainFollowsProgress(error: unknown): Promise<never> {
  if (!(error instanceof MoreFollows)) throw error;
  const { pool, deadline, proof, page, observed, updates } = error;
  const pending = new CommandUnavailableError('contention', error.partition);
  if (deadline <= Date.now()) throw pending;
  await withConnection(pool, async (client) => {
    await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    try {
      await client.query("SET LOCAL lock_timeout = '100ms'; SET LOCAL statement_timeout = '500ms'");
      await drain.run(client, { page_size: 256 });
      await expire.run(client, { proof });
      const next = await client.query(advance.sql, nativeQueryValues(advance, {
        proof, scan_id: page.id, step: page.step,
      }));
      if (next.rowCount !== 1) throw pending;
      await priority.run(client, { proof, vertices: observed.map(({ vertex }) => vertex) });
      const pinned = await client.query(pin.sql, nativeQueryValues(pin, {
        scan_id: page.id, versions: jsonParameter(observed),
      }));
      if (pinned.rowCount !== observed.length) throw pending;
      await save.run(client, { scan_id: page.id, steps: jsonParameter(updates) });
      await client.query('COMMIT');
    } catch (cause) {
      try {
        await client.query('ROLLBACK');
      } catch (rollback) {
        discardConnection(client, rollback as Error);
      }
      if (cause !== pending) pending.cause = cause;
    }
  });
  throw pending;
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
    ? (await tx.query<FollowStep>(frontier.sql, nativeQueryValues(frontier, {
        scan_id: page.id, page_size: FOLLOW_STEPS + 1,
      }))).rows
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
      if (saved && (await tx.query(seen.sql, nativeQueryValues(seen, {
        scan_id: page.id, context_id: context, root, vertex,
      }))).rowCount) return;
      updates.set(key(row), row);
      queue.push(row);
    },
    async finish(vertices: Set<string>) {
      if (queue.length || rows.length > FOLLOW_STEPS) {
        const observed = (await tx.query<Version>(versions.sql, nativeQueryValues(versions, {
          vertices: [...vertices],
        }))).rows;
        const { pool, deadline } = currentCommandResources(tx);
        throw new MoreFollows(partition, pool, deadline, proof, page, observed, [...updates.values()]);
      }
      if (saved) {
        const result = await tx.query(claim.sql, nativeQueryValues(claim, {
          proof, scan_id: page.id, step: page.step,
        }));
        if (result.rowCount !== 1) throw new CommandUnavailableError('contention', partition);
      }
    },
  };
}
