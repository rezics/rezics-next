import type { Pool, PoolClient } from 'pg';
import { ProblemError } from '../http/problem.ts';
import { readPartitions } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { observeContributionLifecycle } from './contribution-lifecycle-read.ts';
import { ContributionLifecycleNotFoundError } from './contribution-lifecycle.ts';
import { readLabels, subjectLabel } from './public-subject-facts.ts';
import { withReadTransaction } from './read.ts';

export const WITHDRAWN_PROPOSAL_PAGE_LIMIT = 20;
const MAX_UUID = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
const TIME_KEY = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

type Withdrawal = { route: number; subject: string; candidate: string; purgeKey: string };
type SubjectCheck = (client: PoolClient) => Promise<boolean>;

export async function readWithdrawnProposals(
  deps: { pool: Pool; routeKey: Uint8Array; tokens: KeyRing; clock: () => Date },
  input: {
    accountId: string;
    accountRoute: number;
    limit: number;
    cursor?: string;
    deadline: number;
    authorizeAccount: SubjectCheck;
    prepareSubject: (resource: { route: number; id: string }) => Promise<SubjectCheck>;
  },
) {
  const { pool, routeKey, tokens, clock } = deps;
  const { accountId, accountRoute, limit, deadline, authorizeAccount, prepareSubject } = input;
  const started = clock();
  const binding = { operation: 'statement.list_owned_withdrawn', parameters: { accountId, limit } };
  const cursor = input.cursor === undefined ? null : decodeCursor(tokens, binding, input.cursor, started.getTime());
  if (cursor && !cursor.ok) throw new ProblemError(cursor.reason === 'expired' ? 'stale_cursor' : 'invalid_cursor');
  const after = cursor?.after ?? ['infinity', MAX_UUID, MAX_UUID];
  if (
    after.length !== 3 ||
    typeof after[0] !== 'string' ||
    (cursor && !TIME_KEY.test(after[0])) ||
    typeof after[1] !== 'string' ||
    typeof after[2] !== 'string' ||
    (cursor && (routeOf(after[1]) === null || routeOf(after[1]) !== routeOf(after[2])))
  )
    throw new ProblemError('invalid_cursor');

  // Advance from the last examined owner key, including on a sparse page.
  const entries = await withReadTransaction(
    pool,
    async (client) => {
      if (!(await authorizeAccount(client))) throw new ProblemError('not_found');
      return (
        await client.query<Withdrawal>(
          `SELECT route, subject_id::text AS subject, candidate_id::text AS candidate,
                  to_char(purge_after AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "purgeKey"
           FROM (SELECT route,parent_id::uuid AS subject_id,resource_id::uuid AS candidate_id,owner_id AS account_id,restore_until AS purge_after FROM core.trash_item WHERE kind='contribution' AND cleared_at IS NULL) tickets
           WHERE account_id=$1 AND purge_after>$2::timestamptz
             AND (purge_after,subject_id,candidate_id)<($3::timestamptz,$4::uuid,$5::uuid)
           ORDER BY purge_after DESC,subject_id DESC,candidate_id DESC
           LIMIT $6`,
          [accountId, started.toISOString(), ...after, limit + 1],
        )
      ).rows;
    },
    deadline,
  );
  const page = entries.slice(0, limit);
  const checks = new Map<string, SubjectCheck>();
  for (const { route, subject } of page) {
    if (!checks.has(subject)) checks.set(subject, await prepareSubject({ route, id: subject }));
  }

  return withReadTransaction(
    pool,
    async (client) => {
      if (!(await authorizeAccount(client))) throw new ProblemError('not_found');
      const ownerPartition = partitionOf(accountRoute);
      const homes = new Map(
        (await readPartitions(client, [ownerPartition, ...page.map(({ route }) => partitionOf(route))])).map(
          (partition) => [partition.partitionNo, partition],
        ),
      );
      const owner = homes.get(ownerPartition);
      if (!owner) throw new ProblemError('partition_unavailable');
      if (cursor && cursor.epoch !== owner.epoch) throw new ProblemError('stale_cursor');

      const now = clock().getTime();
      const proposals = [];
      const observed = new Set([ownerPartition]);
      for (const { route, subject, candidate } of page) {
        try {
          const { located, state } = await observeContributionLifecycle(
            client,
            routeKey,
            { subject, candidate, originalAuthor: accountId },
            checks.get(subject)!,
          );
          if (located.origin !== 'proposal' || state?.state !== 'deleted' || !state.purge_after || !state.deleted_at)
            continue;
          const purgeAfter = new Date(state.purge_after);
          if (purgeAfter.getTime() <= now) continue;
          const partition = partitionOf(route);
          if (!homes.has(partition)) throw new ProblemError('partition_unavailable');
          observed.add(partition);
          proposals.push({
            subject,
            candidate,
            property: located.property,
            deletedAt: new Date(state.deleted_at).toISOString(),
            purgeAfter: purgeAfter.toISOString(),
          });
        } catch (error) {
          if (!(error instanceof ContributionLifecycleNotFoundError)) throw error;
        }
      }
      const labels = await readLabels(
        client,
        proposals.map(({ subject }) => subject),
        homes,
      );
      const last = page.at(-1);
      return {
        proposals: proposals.map((proposal) => ({
          ...proposal,
          subjectLabel: subjectLabel(labels.get(proposal.subject) ?? {}) || null,
        })),
        next:
          entries.length > limit && last
            ? encodeCursor(
                tokens,
                binding,
                { epoch: owner.epoch, after: [last.purgeKey, last.subject, last.candidate] },
                now,
              )
            : null,
        components: [...observed].map((partition) => {
          const { epoch, position } = homes.get(partition)!;
          return { partition, epoch, position };
        }),
      };
    },
    deadline,
  );
}
