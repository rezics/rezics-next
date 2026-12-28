import type { Pool, PoolClient } from 'pg';
import type { CommandTransaction } from '../command/command.ts';
import type { IndexedSubject } from '../search/source.ts';
import { withReadTransaction } from './read.ts';

export type SubjectRow = {
  selection_ready: boolean;
  current_revision: number | null;
  route: number;
  id: string;
  type: string;
  visibility: IndexedSubject['visibility'];
  securityRevision: string;
  currentRelease: string | null;
  redirect: string | null;
};

/** Current name/fact/visibility publication fence used by complete Search traversals. */
export const readSearchCanonicalGenerationSql =
  'SELECT last_value::text,is_called FROM semantic.search_canonical_generation';
export async function readSearchCanonicalGeneration(pool: CommandTransaction): Promise<string> {
  const result = await pool.query<{ last_value: string; is_called: boolean }>(readSearchCanonicalGenerationSql);
  const row = result.rows[0];
  if (!row || !/^[0-9]+$/.test(row.last_value)) throw new Error('Search canonical generation is unavailable');
  return `${row.last_value}:${row.is_called ? 1 : 0}`;
}

export async function inSearchSnapshot<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  return withReadTransaction(pool, work);
}
