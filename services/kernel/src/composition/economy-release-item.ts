import type { Pool } from 'pg';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { ItemCustodyAuthority } from '../economy/storage/item-custody.ts';
import { readLauncherRelease } from '../launcher/published-release.ts';

type ReleaseItemAuthority = NonNullable<ItemCustodyAuthority['releaseItems']>;

const releaseReadBudgetMs = 2000;

/** Compose published Launcher evidence with the separately installed Economy eligibility authority. */
export function createNativeReleaseItemAuthority(
  pool: Pool,
  findEligibility: ReleaseItemAuthority['findEligibility'],
): ReleaseItemAuthority {
  return {
    async findPublishedRelease({ packageId, releaseId }) {
      const release = await withBoundedReadConnection(pool, Date.now() + releaseReadBudgetMs, (db) =>
        readLauncherRelease(db, packageId, releaseId),
      );
      if (!release || !('artifacts' in release)) return null;
      const { repository, commit, license } = release.provenance;
      return { packageId: release.packageId, releaseId: release.id, repository, commit, license };
    },
    findEligibility,
  };
}
