import type { PoolClient } from 'pg';
import releaseRead from './release-read.sql';
import { releaseView } from './release-view.ts';

type Database = Pick<PoolClient, 'query'>;

/** Read one currently published release on the caller's connection. */
export async function readLauncherRelease(db: Database, packageId: string, releaseId: string) {
  const row = await releaseRead.run(db, { package_id: packageId, release_id: releaseId });
  return row ? releaseView(row) : null;
}
