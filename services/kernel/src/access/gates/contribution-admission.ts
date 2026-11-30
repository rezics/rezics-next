import type { AccessClient } from '../../request/access.ts';
import { partitionOf, routeOf } from '../../route/route.ts';
import { AccessUnavailableError } from '../unavailable.ts';
import { GLOBAL_CONTEXT } from './catalogue.ts';

export const CONTRIBUTION_PROGRESS_GATE = 'contribution_progress';

/** The private test trial uses the collocated native Account and its exact Global grant. */
export async function lockNativeContributionAdmission(
  client: AccessClient,
  input: { accountId: string; node: string },
): Promise<boolean> {
  const route = routeOf(input.accountId);
  if (route === null) return false;
  const homes = [...new Set([partitionOf(GLOBAL_CONTEXT.route), partitionOf(route)])];
  const owned = await client.query(
    `SELECT partition_no FROM core.partition
     WHERE partition_no = ANY($1::integer[]) AND node = $2 AND write_state = 'active'
     ORDER BY partition_no FOR SHARE`,
    [homes, input.node],
  );
  if (owned.rows.length !== homes.length) throw new AccessUnavailableError('overloaded');
  const account = await client.query<{ state: string; authn_fenced: boolean; kind: string }>(
    `SELECT state, authn_fenced, kind FROM access.account WHERE route = $1 AND account_id = $2 FOR SHARE`,
    [route, input.accountId],
  );
  const current = account.rows[0];
  if (current?.state !== 'active' || current.authn_fenced || current.kind !== 'actor') return false;
  const grant = await client.query(
    `WITH locked AS MATERIALIZED (
       SELECT valid FROM access.resource_grant
       WHERE route = 0 AND resource_id = $1 AND subject_kind = 'identity' AND subject_role = ''
         AND subject_id = $2 AND action = $3 AND valid @> statement_timestamp()
       FOR SHARE
     )
     SELECT 1 FROM locked WHERE valid @> clock_timestamp()`,
    [GLOBAL_CONTEXT.id, input.accountId, `gate:${CONTRIBUTION_PROGRESS_GATE}`],
  );
  return grant.rows.length > 0;
}
