import type { Pool, PoolClient } from 'pg';
import { enqueueIntent } from '../../command/operational.ts';
import { withConnection } from '../../database/pool.ts';
import type { FollowTargetType } from '../follow-model.ts';
import type { CountKey, CountReplacement } from '../contract/index.ts';
import { countRoute, countTransaction, ZERO_COUNT_KEY, type CountRuntime } from './follow-count-runtime.ts';
export { countRoute, countTransaction, ZERO_COUNT_KEY, type CountRuntime } from './follow-count-runtime.ts';
export type { CountKey, CountReplacement } from '../contract/index.ts';
type Client = Pick<PoolClient, 'query'>;

/** The owner counter is the all-writer mutex. Native account share serializes lifecycle;
 * this internal derived operation admits suspended/deleted states without active-account authority. */
export async function lockCountOwner(tx: Client, accountId: string) {
  const route = countRoute(accountId);
  const account = (
    await tx.query<{ state: string; authn_fenced: boolean }>(
      'SELECT state,authn_fenced FROM access.account WHERE route=$1 AND account_id=$2 FOR SHARE',
      [route, accountId],
    )
  ).rows[0];
  if (!account) throw new Error('Follow count source account is absent');
  if (account.state === 'deleted' && account.authn_fenced) return { route, active: false, terminal: true };
  await tx.query(
    `INSERT INTO library.follow_count_owner(route,account_id) VALUES($1,$2)
    ON CONFLICT(route,account_id) DO UPDATE SET observed_live_count=library.follow_count_owner.observed_live_count`,
    [route, accountId],
  );
  return {
    route,
    active: account.state === 'active' && !account.authn_fenced,
    terminal: account.state === 'deleted' && account.authn_fenced,
  };
}

/** Native bootstrap observes finite immutable keys; updates behind its cursor are already
 * represented by the installed trigger. Existing negatives/revisions always win first seeding. */
export async function bootstrapFollowCountOwner(deps: CountRuntime, accountId: string) {
  return countTransaction(deps, countRoute(accountId), 'library.follow-count.bootstrap', async (tx) => {
    // Resolve the mutex by owner even while a small set of repeatedly updated
    // counters occupies many heap pages. A sort after a feed-index prefix can
    // also consume the whole history before either ordered page reaches LIMIT.
    await tx.query(
      "SELECT set_config('enable_seqscan','off',true), set_config('enable_sort','off',true), set_config('enable_incremental_sort','off',true)",
    );
    const owner = await lockCountOwner(tx, accountId);
    if (owner.terminal) return { examined: 0, complete: false };
    const coverage = (
      await tx.query<{
        bootstrap_complete: boolean;
        bootstrap_started: boolean;
        bootstrap_upper: string | null;
        bootstrap_after: string | null;
      }>(
        'SELECT bootstrap_complete,bootstrap_started,bootstrap_upper,bootstrap_after FROM library.follow_count_owner WHERE route=$1 AND account_id=$2',
        [owner.route, accountId],
      )
    ).rows[0]!;
    if (coverage.bootstrap_complete) return { examined: 0, complete: true };
    let upper = coverage.bootstrap_upper;
    if (!coverage.bootstrap_started) {
      upper =
        (
          await tx.query<{ target_id: string }>(
            'SELECT target_id FROM library.follow WHERE route=$1 AND account_id=$2 ORDER BY target_id DESC LIMIT 1',
            [owner.route, accountId],
          )
        ).rows[0]?.target_id ?? null;
      await tx.query(
        'UPDATE library.follow_count_owner SET bootstrap_started=true,bootstrap_upper=$3 WHERE route=$1 AND account_id=$2',
        [owner.route, accountId, upper],
      );
    }
    // Both endpoints have the same owner in the exact primary-key order.
    // The cursor includes conflicts. Only inserted positives change the count.
    const page = await tx.query<{ examined: number; complete: boolean; after_key: string | null }>(
      `WITH page AS MATERIALIZED (
          SELECT route,account_id,target_type,target_id,state='following' AS live
          FROM library.follow
          WHERE (route,account_id,target_id)>($1,$2,$3)
            AND (route,account_id,target_id)<=($1,$2,$4)
          ORDER BY route,account_id,target_id LIMIT 100
        ), boundary AS (
          SELECT target_id FROM page ORDER BY target_id DESC LIMIT 1
        ), retained AS MATERIALIZED (
          -- A trigger-installed page should not pay 100 separate unique
          -- checks. Extra negative keys can fill this read, so an absence
          -- is only a candidate for insertion. The native constraint wins.
          SELECT target_id,target_type FROM library.follow_count_source
          WHERE (route,account_id,target_id)>($1,$2,$3)
            AND (route,account_id,target_id)<=($1,$2,(SELECT target_id FROM boundary))
          ORDER BY route,account_id,target_id,target_type LIMIT 100
        ), seeded AS (
          INSERT INTO library.follow_count_source
            (route,account_id,target_type,target_id,revision,source_following,desired_eligible,pending_since)
          SELECT route,account_id,target_type,target_id,1,live,$5::boolean AND live,statement_timestamp()
          FROM page p
          WHERE NOT EXISTS (SELECT FROM retained r WHERE (r.target_id,r.target_type)=(p.target_id,p.target_type))
          ORDER BY target_id
          ON CONFLICT DO NOTHING RETURNING source_following
        ), progress AS (
          SELECT (SELECT count(*)::integer FROM page) AS examined,
                 (SELECT target_id FROM boundary) AS after_key,
                 (SELECT count(*) FROM seeded WHERE source_following) AS positives
        )
        UPDATE library.follow_count_owner o
           SET observed_live_count=o.observed_live_count+p.positives,
               bootstrap_complete=p.examined<100,bootstrap_after=coalesce(p.after_key,o.bootstrap_after)
          FROM progress p WHERE o.route=$1 AND o.account_id=$2
        RETURNING p.examined,o.bootstrap_complete AS complete,o.bootstrap_after AS after_key`,
      [owner.route, accountId, coverage.bootstrap_after ?? ZERO_COUNT_KEY, upper, owner.active],
    );
    const { examined, complete, after_key } = page.rows[0]!;
    if (!complete)
      await enqueueIntent(tx, {
        queue: 'maintenance',
        workflowName: 'library.followCountBootstrapOwner',
        workflowId: `library:follow-count:bootstrap:${accountId}:${upper}:${after_key}`,
        input: { accounts: [], accountId },
      });
    return { examined, complete };
  });
}

/** Every target attempt re-reads current source, even a delayed first positive. */
export async function reconcileFollowCountSource(deps: CountRuntime, key: CountKey): Promise<CountReplacement | null> {
  return countTransaction(deps, countRoute(key.accountId), 'library.follow-count.reconcile', (tx) =>
    reconcileFollowCountSourceAt(tx, key),
  );
}

/** The caller owns the live account-home transaction. */
export async function reconcileFollowCountSourceAt(tx: Client, key: CountKey): Promise<CountReplacement | null> {
  const owner = await lockCountOwner(tx, key.accountId);
  if (owner.terminal) return null;
  const args = [owner.route, key.accountId, key.targetType, key.targetId];
  const source = (
    await tx.query<{ revision: string; source_following: boolean; desired_eligible: boolean }>(
      `SELECT revision::text,source_following,desired_eligible FROM library.follow_count_source
     WHERE route=$1 AND account_id=$2 AND target_type=$3 AND target_id=$4 FOR UPDATE`,
      args,
    )
  ).rows[0];
  if (!source) return null; // Unobserved absence cannot authorize a revision or target.
  const raw = (
    await tx.query<{ state: string; target_type: string }>(
      'SELECT state,target_type FROM library.follow WHERE route=$1 AND account_id=$2 AND target_id=$3',
      [owner.route, key.accountId, key.targetId],
    )
  ).rows[0];
  const following = raw?.target_type === key.targetType && raw.state === 'following';
  const eligible = owner.active && following;
  let revision = source.revision;
  if (source.source_following !== following || source.desired_eligible !== eligible) {
    const updated = await tx.query<{ revision: string }>(
      `UPDATE library.follow_count_source SET revision=revision+1,
      source_following=$5,desired_eligible=$6,pending_since=LEAST(pending_since,statement_timestamp())
      WHERE route=$1 AND account_id=$2 AND target_type=$3 AND target_id=$4 RETURNING revision::text`,
      [...args, following, eligible],
    );
    revision = updated.rows[0]!.revision;
    if (source.source_following !== following)
      await tx.query(
        `UPDATE library.follow_count_owner
      SET observed_live_count=observed_live_count+$3 WHERE route=$1 AND account_id=$2`,
        [owner.route, key.accountId, following ? 1 : -1],
      );
  }
  return { ...key, revision, eligible };
}

export async function acknowledgeFollowCount(deps: CountRuntime, replacement: CountReplacement) {
  return countTransaction(deps, countRoute(replacement.accountId), 'library.follow-count.ack', async (tx) => {
    await lockCountOwner(tx, replacement.accountId);
    await tx.query(
      `UPDATE library.follow_count_source SET pending_since=NULL
      WHERE route=$1 AND account_id=$2 AND target_type=$3 AND target_id=$4 AND revision=$5`,
      [
        countRoute(replacement.accountId),
        replacement.accountId,
        replacement.targetType,
        replacement.targetId,
        replacement.revision,
      ],
    );
  });
}

export async function pendingFollowCountKeys(pool: Pool, partition: number): Promise<CountKey[]> {
  return withConnection(pool, async (tx) =>
    (
      await tx.query<{ account_id: string; target_type: FollowTargetType; target_id: string }>(
        `SELECT account_id,target_type,target_id FROM library.follow_count_source WHERE partition_no=$1
     AND pending_since IS NOT NULL ORDER BY pending_since,route,account_id,target_type,target_id LIMIT 100`,
        [partition],
      )
    ).rows.map((row) => ({ accountId: row.account_id, targetType: row.target_type, targetId: row.target_id })),
  );
}
