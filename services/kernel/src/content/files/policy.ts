import type { PoolClient } from 'pg';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import policy from './policy.sql';

export async function storagePolicy(db: Pick<PoolClient, 'query'>, ownerId: string, category: string) {
  const row = (
    await db.query<{ mode: 'observe' | 'warn' | 'enforce'; limit_bytes: string | null; limit_files: number | null }>(
      policy.sql,
      nativeQueryValues(policy, { owner: ownerId, category }),
    )
  ).rows[0]!;
  return {
    mode: row.mode,
    limitBytes: row.limit_bytes === null ? null : Number(row.limit_bytes),
    limitFiles: row.limit_files,
  };
}
