import type { Pool, PoolClient } from 'pg';
import {
  AccessUnavailableError,
  CommandUnavailableError,
  classifyUnavailability,
  throwAccessUnavailable,
} from '../access/unavailable.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import type { Access } from '../request/access.ts';
import { partitionOf } from '../route/route.ts';
import { accountStandingCheck } from './access-port.ts';
import type { ContentEventData } from './events.ts';
import { postReadableByAccount } from './reads.ts';
import readRevision from './read-post-notice-revision.sql';

export function readPostNoticeSource<T>(
  pool: Pool,
  route: number,
  deadline: number,
  read: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return withBoundedReadOnlyTransaction(
    pool,
    deadline,
    async (client) => {
      const partitionNo = partitionOf(route);
      const partition = await readPartition(client, partitionNo);
      if (!partition) throw new CommandUnavailableError('deadline', partitionNo);
      if (partition.writeState === 'moved') throw new CommandUnavailableError('moved', partitionNo, partition.movedTo);
      return read(client);
    },
    {
      deadlineError: () => new AccessUnavailableError('deadline'),
      mapError(error: unknown) {
        try {
          throwAccessUnavailable(error, deadline);
        } catch (mapped) {
          return mapped;
        }
        return error;
      },
      isUncertainError: (error: unknown) => classifyUnavailability(error) !== undefined,
      isUncertainSettledQueryError: () => true,
    },
  );
}

export async function postNoticeReadable(
  pool: Pool,
  access: Access,
  accountId: string,
  route: number,
  source: ContentEventData<'com.rezics.content.post.published.v1'>,
  deadline: number,
): Promise<boolean> {
  const { threadId, itemId, revisionId } = source;
  if (!(await postReadableByAccount({ pool, access }, accountId, threadId, itemId, { deadline }))) return false;

  // A readable current head does not authorize metadata from a restricted first publication.
  const publication = () =>
    readPostNoticeSource(pool, route, deadline, (client) =>
      readRevision.run(client, { route, thread_id: threadId, post_id: itemId, revision_id: revisionId }),
    );
  const revision = await publication();
  if (revision?.restriction === null) return true;
  if (revision?.restriction !== 'public') return false;

  // Public-only restrictions leave independent Post grants intact. Supply no public eligibility.
  const decisions = await accountStandingCheck(access, {
    accountId,
    action: 'post:read',
    target: { route, id: itemId },
    context: { pool, deadline },
  });
  if (decisions[itemId] !== true) return false;
  const current = await publication();
  return current?.restriction === null || current?.restriction === 'public';
}
