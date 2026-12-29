import type { Pool } from 'pg';
import { readPublicAccountActivity } from '../access/public-identity.ts';
import { allowRealmRead } from '../community/realm-read.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { AccessCheck, AccessClient } from '../request/access.ts';
import matchText from './author-contribution-text.sql';
import { readAuthorItemCandidates, type AuthorItemCandidate } from './author-item-candidates.ts';
import type { AuthorItemCursorKey } from './author-item-cursor.ts';
import { withAuthorReadConnection } from './author-read-connection.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';

export type { AuthorItemCandidate };
export type AuthorContributionQuery = Readonly<{
  accountId: string;
  query: string;
  view: 'posts' | 'comments' | 'discussion';
}>;

export type ContributionTextMatch = {
  itemId: string;
  postId: string;
  revisionId: string;
  opening: boolean;
  title: string | null;
};

/** Native Content text predicate over a bounded locator set. This supplies no display or Access authority. */
async function matchAuthorContributionText(
  client: AccessClient,
  candidates: readonly AuthorItemCandidate[],
  input: AuthorContributionQuery,
): Promise<Map<string, ContributionTextMatch>> {
  const matches = new Map<string, ContributionTextMatch>();
  if (candidates.length === 0) return matches;
  const parameters = {
    keys: JSON.stringify(
      candidates.map(({ itemId, threadId }) => ({
        route: routeOf(threadId),
        item_id: itemId,
        thread_id: threadId,
        post_id: input.view === 'comments' ? itemId : null,
      })),
    ),
    author_id: input.accountId,
    query: input.query,
    reply_only: input.view === 'comments',
  };
  const rows = await client.query<ContributionTextMatch>(
    matchText.sql,
    matchText.params.map((name) => parameters[name as keyof typeof parameters]),
  );
  for (const row of rows.rows) matches.set(row.itemId, row);
  return matches;
}

// The extra locator detects continuation and never enters the text predicate.
const CANDIDATE_LIMIT = 80;

// undefined means no Realm filter. null means the requested Realm could not be prepared.
type RealmCheck = AccessCheck | null | undefined;

/** Check the public view even for an author looking at their own profile.
 * Only the admitted epoch crosses into Search's cursor reader. Recheck after disclosure. */
export async function readAuthorContributionMatches(
  pool: Pool,
  deadline: number,
  input: AuthorContributionQuery &
    Readonly<{
      route: number;
      handle: string;
      authorize: AccessCheck;
      realmCheck: RealmCheck;
      resume: ((epoch: number) => Promise<AuthorItemCursorKey>) | undefined;
    }>,
) {
  const { route, authorize } = input;
  const observe = async (client: AccessClient, realmCheck: RealmCheck) => {
    if (!(await authorize(client))) throw new ProblemError('forbidden');
    const partition = await readPartition(client, partitionOf(route));
    if (!partition || partition.writeState === 'moved') throw new ProblemError('dependency_unavailable');
    const activity = await readPublicAccountActivity(client, route, input.accountId);
    if (activity?.handle !== input.handle) throw new ProblemError('not_found');
    if (!activity.posts) return { epoch: partition.epoch, enabled: false };
    if (realmCheck !== undefined && (!realmCheck || !(await allowRealmRead(realmCheck, client))))
      throw new ProblemError('not_found');
    return { epoch: partition.epoch, enabled: true };
  };

  const initial = await withAuthorReadConnection(pool, deadline, async (client) => {
    const authority = await observe(client, input.realmCheck);
    if (!authority.enabled) return null;

    const after = input.resume ? await input.resume(authority.epoch) : null;
    const openings = input.view !== 'comments';
    const candidates = await readAuthorItemCandidates(client, {
      route,
      accountId: input.accountId,
      list: openings ? 'threads' : 'posts',
      kind: openings ? 'discussion' : null,
      after,
      limit: CANDIDATE_LIMIT + 1,
    });
    return { epoch: authority.epoch, candidates };
  });
  if (!initial) return null;

  // Release the author snapshot before visiting the current Post revisions.
  const candidates = initial.candidates.slice(0, CANDIDATE_LIMIT);
  const matches = await withAuthorReadConnection(pool, deadline, (client) =>
    matchAuthorContributionText(client, candidates, input),
  );
  return {
    epoch: initial.epoch,
    candidates,
    hasMore: initial.candidates.length > CANDIDATE_LIMIT,
    matches,
    recheckVisibility(realmCheck: RealmCheck) {
      return withAuthorReadConnection(pool, deadline, (client) => observe(client, realmCheck));
    },
  };
}
