import type { Pool } from 'pg';

export async function admitTestRankBuild(pool: Pick<Pool, 'query'>, index: string, incarnation: string) {
  await pool.query(
    'INSERT INTO search.type_collection_rank_build(physical_target,incarnation,publication_job) VALUES($1,$2,gen_random_uuid())',
    [index, incarnation],
  );
}
