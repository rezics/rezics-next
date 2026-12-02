import type { PoolClient } from 'pg';
import { partitionOf, routeOf } from '../../route/route.ts';
import { GLOBAL_CONTEXT } from './catalogue.ts';

const accountLimit = 32;

/** Native account and grant custody for one bounded private Messaging command. */
export async function lockMessagingAccounts(
  client: Pick<PoolClient, 'query'>,
  accountIds: readonly string[],
): Promise<'allowed' | 'denied' | 'unavailable'> {
  const unique = [...new Set(accountIds)];
  if (unique.length < 1 || unique.length > accountLimit) throw new TypeError('Invalid Messaging account batch');
  const routes = unique.map(routeOf);
  if (routes.some((route) => route === null)) return 'denied';
  const homes = [...new Set([0, ...routes.map((route) => partitionOf(route!))])];
  const partitions = await client.query<{ node: string }>(
    `SELECT node FROM core.partition WHERE partition_no = ANY($1::integer[])
       AND write_state = 'active' ORDER BY partition_no FOR SHARE`,
    [homes],
  );
  if (partitions.rows.length !== homes.length || new Set(partitions.rows.map(({ node }) => node)).size !== 1)
    return 'unavailable';

  // Lifecycle and grant mutations lock the same account/entitlement rows.
  const { rows: accounts } = await client.query<{ account_id: string }>(
    `SELECT a.account_id FROM unnest($1::integer[], $2::uuid[]) AS requested(route, id)
       JOIN access.account a ON (a.route, a.account_id) = (requested.route, requested.id)
       WHERE a.state = 'active' AND a.kind = 'actor' AND NOT a.authn_fenced
       ORDER BY a.route, a.account_id FOR SHARE OF a`,
    [routes, unique],
  );
  if (accounts.length !== unique.length) return 'denied';
  const { rows: grants } = await client.query<{ subject_id: string }>(
    `WITH locked AS MATERIALIZED (
       SELECT subject_id, valid FROM access.resource_grant
       WHERE route = 0 AND resource_id = $1 AND subject_kind = 'identity' AND subject_role = ''
         AND subject_id = ANY($2::uuid[]) AND action = 'gate:messaging' AND valid @> statement_timestamp()
       ORDER BY subject_id, lower(valid) FOR SHARE
     )
     SELECT subject_id FROM locked WHERE valid @> clock_timestamp()`,
    [GLOBAL_CONTEXT.id, unique],
  );
  return new Set(grants.map(({ subject_id }) => subject_id)).size === unique.length ? 'allowed' : 'denied';
}

/** Prefer the first current native actor in the caller's stable ownership order. */
export async function preferMessagingOwner(client: Pick<PoolClient, 'query'>, candidates: readonly string[]) {
  if (candidates.length < 1 || candidates.length > accountLimit)
    throw new TypeError('Invalid Messaging succession batch');
  const routes = candidates.map(routeOf);
  if (routes.some((route) => route === null)) throw new TypeError('Invalid Messaging succession account');
  const {
    rows: [preferred],
  } = await client.query<{ account_id: string }>(
    `SELECT a.account_id
       FROM unnest($1::integer[], $2::uuid[]) WITH ORDINALITY AS candidate(route, id, ordinal)
       JOIN access.account a ON (a.route, a.account_id) = (candidate.route, candidate.id)
       WHERE a.state = 'active' AND a.kind = 'actor' AND NOT a.authn_fenced
         AND EXISTS (
           SELECT 1 FROM access.resource_grant g
           WHERE g.route = 0 AND g.resource_id = $3 AND g.subject_kind = 'identity' AND g.subject_role = ''
             AND g.subject_id = a.account_id AND g.action = 'gate:messaging' AND g.valid @> statement_timestamp()
         )
       ORDER BY candidate.ordinal LIMIT 1`,
    [routes, candidates, GLOBAL_CONTEXT.id],
  );
  return preferred?.account_id;
}
