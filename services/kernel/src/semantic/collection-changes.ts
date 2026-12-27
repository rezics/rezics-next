import type { Pool, PoolClient } from 'pg';
import { currentReadSnapshot, readLifetimeOptions } from '../access/read-snapshot.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { hasPretransactionReadSession, withBoundedReadConnection } from '../database/pool.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import { routeOf } from '../route/contract.ts';
import barrier from './collection-barrier.sql';
import changes from './collection-changes.sql';

type Visit = Readonly<{ pool: Pool; deadline: number; charge(work: WorkDimensions): void }>;
type Change = Readonly<{ stamp: string; id: string }>;
export type ChangeBatch = Readonly<{ lineage: string; reset: boolean; changes: readonly Change[] }>;

function unavailable(): never {
  throw new ProblemError('index_not_ready');
}

function requireStamp(value: unknown): string {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,18})$/.test(value) || BigInt(value) > 9223372036854775807n)
    unavailable();
  return value;
}

function requireLineage(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) unavailable();
  return value;
}

// The caller may lease one backend for a sequence of independent statements.
// Never borrow an older repeatable-read snapshot or an active command.
async function observe<T>(
  { pool, deadline, charge }: Visit,
  limit: number,
  read: (client: PoolClient) => Promise<T>,
): Promise<T> {
  if (currentReadSnapshot(pool) || hasPretransactionReadSession(pool)) unavailable();
  // System identity, topology, restore and local domain, allocator configuration
  // and issuance, or one routed loss probe and one bounded change seek.
  charge({
    candidateKeys: 0,
    nativeRows: 16 + limit,
    identityMetadataRows: 0,
    emptySeeks: limit ? 3 : 1,
    nativePoints: 12,
    witnessKeys: 0,
    statements: 1,
    bytes: statementBytes(limit ? changes : barrier) + 512 + 80 * limit,
  });
  try {
    return await withBoundedReadConnection(
      pool,
      deadline,
      (client) => {
        if (client.getTransactionStatus() !== 'I') unavailable();
        return read(client);
      },
      readLifetimeOptions,
    );
  } catch {
    unavailable();
  }
}

export async function openCollectionBarrier(input: Visit): Promise<{ lineage: string; stamp: string | null }> {
  return observe(input, 0, async (client) => {
    const { rows } = await client.query<{ lineage: string | null; stamp: string | null }>(barrier.sql);
    const row = rows[0];
    if (rows.length !== 1 || !row || row.stamp === '0') unavailable();
    return { lineage: requireLineage(row.lineage), stamp: row.stamp === null ? null : requireStamp(row.stamp) };
  });
}

/** Includes the caller's sentinel. Text uses public statement names and therefore needs statements too. */
export async function readCollectionChanges(
  input: Visit & { after: string; limit: number; statements: boolean },
): Promise<ChangeBatch> {
  const { after, limit, statements } = input;
  if (!Number.isInteger(limit) || limit < 1 || limit > 101 || typeof statements !== 'boolean') unavailable();
  const since = requireStamp(after);
  return observe(input, limit, async (client) => {
    const { rows } = await client.query<{ lineage: string | null; reset: boolean; changes: unknown }>(
      changes.sql,
      nativeQueryValues(changes, { since, max_keys: limit, include_statements: statements }),
    );
    const row = rows[0];
    if (
      rows.length !== 1 ||
      !row ||
      typeof row.reset !== 'boolean' ||
      !Array.isArray(row.changes) ||
      row.changes.length > limit
    )
      unavailable();
    const lineage = requireLineage(row.lineage);
    const entries: Change[] = [];
    let previous = BigInt(since);
    for (const entry of row.changes) {
      if (!Array.isArray(entry) || entry.length !== 3) unavailable();
      const [value, route, id] = entry;
      const stamp = requireStamp(value);
      if (BigInt(stamp) <= previous || !Number.isInteger(route) || typeof id !== 'string' || routeOf(id) !== route)
        unavailable();
      previous = BigInt(stamp);
      entries.push({ stamp, id });
    }
    return { lineage, reset: row.reset, changes: entries };
  });
}
