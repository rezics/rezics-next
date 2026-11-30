import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { readModerationAccessCandidates } from '../access/moderation-access-candidates.ts';
import { mintReadTime, releaseOperationalTime } from '../command/command.ts';
import { readRealmVisibilityEpoch } from '../community/realm-visibility-epoch.ts';
import type {
  ModerationDirectoryAuthorityReader,
  ModerationDirectoryCandidateReader,
} from '../content/moderation-directory-authority.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { readNativePartitionCoverage } from '../partition/partition.ts';
import type { Access, AccessClient } from '../request/access.ts';

async function observeDirectorySource(client: AccessClient): Promise<string | null> {
  const topology = await readNativePartitionCoverage(client);
  if (!topology) return null;
  const parents = await readRealmVisibilityEpoch(client);
  return parents ? `${topology}/${parents}` : null;
}

export function createModerationDirectoryReaders(
  options: Readonly<{
    pool: Pool;
    clock: () => Date;
    access(): Access;
  }>,
): Readonly<{
  readModerationAuthority: ModerationDirectoryAuthorityReader;
  readModerationCandidates: ModerationDirectoryCandidateReader;
}> {
  const { pool, clock, access } = options;
  const readModerationCandidates: ModerationDirectoryCandidateReader = async ({ actor, deadline, after, limit }) => {
    const original = await withBoundedReadOnlyTransaction(pool, deadline, async (client) => {
      const source = await observeDirectorySource(client);
      return source ? { source, at: await mintReadTime(client, clock, pool) } : null;
    });
    if (!original) return null;
    try {
      const page = await readModerationAccessCandidates(access(), {
        actor,
        context: { pool, deadline },
        at: original.at,
        after,
        limit,
      });
      if (page.status !== 'ready') return null;
      const current = await withBoundedReadOnlyTransaction(pool, deadline, observeDirectorySource);
      if (current !== original.source) return null;
      return {
        epoch: createHash('sha256')
          .update(JSON.stringify([current, page.epoch]))
          .digest('base64url'),
        validUntil: page.validUntil,
        source: page.mode,
        items: page.items,
        next: page.next,
      };
    } finally {
      releaseOperationalTime(original.at);
    }
  };
  const readModerationAuthority: ModerationDirectoryAuthorityReader = async ({ actor, deadline }) => {
    const page = await readModerationCandidates({ actor, deadline, after: null, limit: 1 });
    return page ? { epoch: page.epoch, validUntil: page.validUntil, source: page.source } : null;
  };
  return { readModerationAuthority, readModerationCandidates };
}
