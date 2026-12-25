import type { Pool } from 'pg';
import type { ContributionAttribution, LiveContributionAttribution } from '../access/public-identity.ts';
import { AccessUnavailableError } from '../access/contract/errors.ts';
import { currentCommandWorkAssociation } from '../command/work-context.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { agentContributionAttribution, readFollowAgentAttributions } from './access-port.ts';
import type { FollowAccountKind } from './follow-model.ts';

function readFollowAccounts(pool: Pool, subjectIds: readonly string[], deadline: number) {
  return withBoundedReadConnection(
    pool,
    deadline,
    (client) => readFollowAgentAttributions(client, subjectIds, currentCommandWorkAssociation()?.access),
    { deadlineError: () => new AccessUnavailableError('deadline') },
  );
}

/** Observe the private index key during preparation, before opening the follower's transaction. */
export async function followAccountKind(pool: Pool, subjectId: string, deadline: number) {
  const accounts = await readFollowAccounts(pool, [subjectId], deadline);
  return accounts.get(subjectId)?.kind ?? null;
}

/** Only edges recorded as account follows can use the current binding of an admitted terminal. */
export async function followAccountTargets(
  pool: Pool,
  rows: readonly { accountKind: string | null; target?: { id: string } | null }[],
  deadline: number,
): Promise<((LiveContributionAttribution & { handle: string | null }) | null)[]> {
  const ids = [...new Set(rows.flatMap(({ accountKind, target }) => (accountKind && target ? [target.id] : [])))];
  const accounts = ids.length ? await readFollowAccounts(pool, ids, deadline) : null;
  return rows.map(({ accountKind, target }) => {
    const account = target && accounts?.get(target.id);
    return account && account.kind === accountKind ? account : null;
  });
}

/** FULL has already resolved original and terminal access. Never fall back to a stale Subject name. */
export async function withFollowAccountTargets<T extends { target?: { id: string } | null }>(
  pool: Pool,
  follows: readonly T[],
  selection: FollowAccountKind | readonly { accountKind: string | null }[],
  deadline: number,
  subjectSummaries = false,
) {
  const rows = follows.map(({ target }, index) => ({
    target: target ?? null,
    accountKind: typeof selection === 'string' ? selection : selection[index]!.accountKind,
  }));
  const accounts = await followAccountTargets(pool, rows, deadline);
  return follows.map((edge, index) => {
    if (!rows[index]!.accountKind) return edge;
    const account = accounts[index];
    if (!account) return { ...edge, target: null };
    if (subjectSummaries) return edge;
    const { handle, ...attribution } = account;
    return { ...edge, target: attribution, ...(handle ? { accountHandle: handle } : {}) };
  });
}

type FollowWithContribution<T extends object> = 'target' extends keyof T
  ? T extends { target: infer Target }
    ? Omit<T, 'target'> & { target: Target | Exclude<ContributionAttribution, null> }
    : Omit<T, 'target'> & {
        target?: (T extends { target?: infer Target } ? Target : never) | Exclude<ContributionAttribution, null>;
      }
  : T & { target: Exclude<ContributionAttribution, null> };

/** Agent-subject follows present the bound account as contribution attribution. */
export async function followContributionTarget(
  pool: Pool,
  targetId: string,
  targetType: string,
): Promise<ContributionAttribution | null> {
  if (targetType !== 'subject') return null;
  return agentContributionAttribution(pool, targetId);
}

/** Apply the public agent projection without undoing FULL's current Source gate. */
export function withFollowContribution<T extends object>(
  follow: T,
  contribution: ContributionAttribution | null,
  full: boolean,
): FollowWithContribution<T> {
  if ((full && 'target' in follow && follow.target === null) || contribution === null)
    return follow as FollowWithContribution<T>;
  return { ...follow, target: contribution } as FollowWithContribution<T>;
}
