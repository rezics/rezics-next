import type { AccessClient } from '../../request/access.ts';
import { partitionOf, routeOf } from '../../route/route.ts';
import { readNativeAccountStates } from '../account-authority.ts';
import { AccessUnavailableError } from '../unavailable.ts';
import {
  CHECKIN_GLOBAL_XP_GATE,
  CHECKIN_SPACE_XP_GATE,
  GLOBAL_CONTEXT,
  readExplicitExposureGrant,
} from './catalogue.ts';

export { CHECKIN_GLOBAL_XP_GATE, CHECKIN_SPACE_XP_GATE } from './catalogue.ts';
export const CONTRIBUTION_PROGRESS_GATE = 'contribution_progress';

export type CheckInXpScope = Readonly<{ kind: 'global' } | { kind: 'space'; spaceId: string }>;

type ContributionGate =
  | typeof CONTRIBUTION_PROGRESS_GATE
  | typeof CHECKIN_GLOBAL_XP_GATE
  | typeof CHECKIN_SPACE_XP_GATE;
type ScopedContributionGate = Readonly<{ gate: ContributionGate; spaceRoute?: number }>;

function checkInGate(scope: CheckInXpScope): ScopedContributionGate | null {
  if (scope.kind === 'global') return { gate: CHECKIN_GLOBAL_XP_GATE };
  const spaceRoute = routeOf(scope.spaceId);
  return spaceRoute === null ? null : { gate: CHECKIN_SPACE_XP_GATE, spaceRoute };
}

function isActiveActor(account: { state: string; kind: string; fenced: boolean } | undefined): boolean {
  return account?.state === 'active' && account.kind === 'actor' && !account.fenced;
}

async function lockNativeActiveActor(
  client: AccessClient,
  input: Readonly<{ accountId: string; node?: string | undefined; authorityRoutes: readonly number[] }>,
): Promise<boolean> {
  const route = routeOf(input.accountId);
  if (route === null) return false;
  const homes = new Set([partitionOf(route), ...input.authorityRoutes.map(partitionOf)]);
  const owned = await client.query<{ node: string }>(
    `SELECT node FROM core.partition
     WHERE partition_no = ANY($1::integer[]) AND write_state = 'active' AND ($2::text IS NULL OR node = $2)
     ORDER BY partition_no FOR SHARE`,
    [[...homes], input.node ?? null],
  );
  if (owned.rows.length !== homes.size || new Set(owned.rows.map(({ node }) => node)).size !== 1)
    throw new AccessUnavailableError('overloaded');

  const account = await client.query<{ state: string; kind: string; fenced: boolean }>(
    `SELECT state, kind, authn_fenced AS fenced FROM access.account WHERE route = $1 AND account_id = $2 FOR SHARE`,
    [route, input.accountId],
  );
  return isActiveActor(account.rows[0]);
}

async function lockNativeContributionGate(
  client: AccessClient,
  input: Readonly<{
    accountId: string;
    node?: string | undefined;
    sourceRoutes?: readonly number[];
  }> &
    ScopedContributionGate,
): Promise<boolean> {
  const authorityRoutes = [GLOBAL_CONTEXT.route, ...(input.sourceRoutes ?? [])];
  if (input.spaceRoute !== undefined) authorityRoutes.push(input.spaceRoute);
  if (!(await lockNativeActiveActor(client, { accountId: input.accountId, node: input.node, authorityRoutes })))
    return false;
  const grant = await client.query(
    `WITH locked AS MATERIALIZED (
       SELECT valid FROM access.resource_grant
       WHERE route = 0 AND resource_id = $1 AND subject_kind = 'identity' AND subject_role = ''
         AND subject_id = $2 AND action = $3 AND valid @> statement_timestamp()
       FOR SHARE
     )
     SELECT 1 FROM locked WHERE valid @> clock_timestamp()`,
    [GLOBAL_CONTEXT.id, input.accountId, `gate:${input.gate}`],
  );
  return grant.rows.length > 0;
}

/** The first-post trial uses the collocated native Account and its exact Global grant. */
export function lockNativeContributionAdmission(
  client: AccessClient,
  input: Readonly<{ accountId: string; node: string }>,
): Promise<boolean> {
  return lockNativeContributionGate(client, { ...input, gate: CONTRIBUTION_PROGRESS_GATE });
}

/** Read the scope's platform admission. The consumer separately checks the exact Space's authority. */
export async function readNativeCheckInAdmission(
  client: AccessClient,
  input: Readonly<{ accountId: string; scope: CheckInXpScope }>,
): Promise<boolean> {
  const scoped = checkInGate(input.scope);
  if (!scoped || routeOf(input.accountId) === null) return false;
  const [account] = await readNativeAccountStates(client, [input.accountId]);
  return isActiveActor(account) && (await readExplicitExposureGrant(client, scoped.gate, input.accountId));
}

/** Hold the native Account and selected attendance homes on the caller's write transaction. */
export async function lockNativeCheckInAccount(
  client: AccessClient,
  input: Readonly<{ accountId: string; scope: CheckInXpScope }>,
): Promise<boolean> {
  const scoped = checkInGate(input.scope);
  if (!scoped) return false;
  const authorityRoutes = scoped.spaceRoute === undefined ? [] : [scoped.spaceRoute];
  return lockNativeActiveActor(client, { accountId: input.accountId, authorityRoutes });
}

/** Hold the active Account, exact grant and supplied native source homes on the XP write transaction. */
export async function lockNativeCheckInAdmission(
  client: AccessClient,
  input: Readonly<{
    accountId: string;
    node?: string | undefined;
    scope: CheckInXpScope;
    sourceIds?: readonly string[];
  }>,
): Promise<boolean> {
  const scoped = checkInGate(input.scope);
  if (!scoped) return false;
  const sourceRoutes: number[] = [];
  for (const sourceId of input.sourceIds ?? []) {
    const route = routeOf(sourceId);
    if (route === null) return false;
    sourceRoutes.push(route);
  }
  return lockNativeContributionGate(client, { accountId: input.accountId, node: input.node, ...scoped, sourceRoutes });
}
