import type { Pool } from 'pg';
import { ApprovalIdentityDeniedError } from '../access/contract/index.ts';
import { AuthenticationError } from '../access/contract/authentication.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { accessCheck, actorOf, readAccount, verifiedBearerExpiry } from './access-port.ts';
import { moderationReadSnapshot } from './moderation-read-connection.ts';
import readStatus from './read-own-appeal-status.sql';

export type OwnAppealStatus = Readonly<{
  id: string;
  decisionId: string;
  status: 'pending' | 'upheld' | 'reversed';
}>;

/** An appeal receipt selects only the submitting account's retained outcome. */
export async function readOwnAppealStatus(
  dependencies: { pool: Pool; access: Access },
  id: string,
  request: Request,
  { actor, deadline }: { actor: Actor; deadline: number },
) {
  const route = routeOf(id);
  const authorization = request.headers.get('authorization');
  if (actor.kind !== 'account' || route === null || authorization === null) return null;
  const accountRoute = routeOf(actor.accountId);
  if (accountRoute === null) return null;

  const accessContext = { pool: dependencies.pool, deadline };
  const identity = JSON.stringify(actor);
  let currentActor: Actor;
  try {
    currentActor = await actorOf(dependencies.access, request, accessContext);
  } catch (error) {
    if (error instanceof AuthenticationError || (error instanceof ProblemError && error.code === 'account_suspended'))
      return null;
    throw error;
  }
  const originalBearer = () => request.headers.get('authorization') === authorization;
  if (currentActor.kind !== 'account' || JSON.stringify(currentActor) !== identity || !originalBearer()) return null;
  const { accountId, authnEpoch } = currentActor;

  const check = await accessCheck(
    dependencies.access,
    currentActor,
    'account:read',
    { route: accountRoute, id: accountId },
    accessContext,
  );
  const result = await moderationReadSnapshot(dependencies.pool, route, deadline, async (client) => {
    const account = await readAccount(client, accountRoute, accountId);
    if (
      !account ||
      account.accountId !== accountId ||
      account.kind !== 'actor' ||
      account.state !== 'active' ||
      account.fenced ||
      BigInt(authnEpoch) < account.minimumAuthnEpoch ||
      !(await check(client))
    )
      return null;
    const row = await readStatus.run(client, { route, appeal_id: id, appellant_id: accountId });
    if (!row || (row.outcome !== null && row.outcome !== 'upheld' && row.outcome !== 'reversed')) return null;
    return {
      id: row.appeal_id,
      decisionId: row.decision_id,
      status: row.outcome ?? 'pending',
    } satisfies OwnAppealStatus;
  });
  if (!result.value || !originalBearer()) return null;
  try {
    verifiedBearerExpiry(dependencies.access, currentActor, accessContext);
  } catch (error) {
    if (error instanceof ApprovalIdentityDeniedError) return null;
    throw error;
  }
  return { value: result.value, anchor: result.anchor };
}
