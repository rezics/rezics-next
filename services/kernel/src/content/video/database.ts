import type { StandardQueryV1 } from 'reylo';
import type { Pool } from 'pg';
import type { CommandTransaction } from '../../command/command.ts';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import { withBoundedReadConnection } from '../../database/pool.ts';
import { readPartition } from '../../partition/partition.ts';
import { partitionOf } from '../../route/route.ts';
import { missing, route, unavailable, type Policy, type Submission } from './model.ts';
import submission from './submission.sql';
import lock from './lock.sql';

/** pg decodes time and JSON columns. Reylo owns the complete parameter codec. */
export function query<R extends Record<string, unknown>>(db: CommandTransaction) {
  return <I>(sql: StandardQueryV1<I, unknown, 'postgres'> & { sql: string }, input: NoInfer<I>) =>
    db.query<R>(sql.sql, nativeQueryValues(sql, input));
}

export function read<T>(pool: Pool, deadline: number, fn: (db: CommandTransaction) => Promise<T>) {
  return withBoundedReadConnection(pool, deadline, fn);
}
export async function epoch(db: CommandTransaction, id: string) {
  const home = await readPartition(db, partitionOf(route(id)));
  if (!home || home.writeState !== 'active') unavailable();
  return home.epoch;
}
export async function getSubmission(db: CommandTransaction, id: string, forUpdate = false) {
  const statement = forUpdate ? lock : submission;
  return (await query<Submission & Policy>(db)(statement, { id, route: route(id) })).rows[0] ?? missing();
}
