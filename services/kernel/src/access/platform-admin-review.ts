import { PLATFORM_ADMIN_PROFILE } from '@rezics/auth-contract';
import type { AuthoritativeTime } from '../command/command.ts';
import type { AccessClient, AccountActor } from '../request/access.ts';
import { PLATFORM_RESOURCE } from './governance-reach.ts';
import { resourceRoleHeld } from './resource-role-held.ts';
import governance from './platform-governance.json';
import account from './platform-admin-account.sql';

/** Trusted preconditions for this profile only. No field grants authority. */
export type AdminReview = { accountTransaction: string; grantTransaction?: string };

export class AdminReviewChanged extends Error {
  readonly status = 409;
}

export function holdsGovernance(client: AccessClient, at: AuthoritativeTime, accountId: string) {
  return resourceRoleHeld(client, { resource: PLATFORM_RESOURCE, role: governance.role, accountId, at });
}

/** Native commands call this on their Global anchor, including retries and receipt replay. */
export async function adminRoleCurrent(
  client: AccessClient,
  at: AuthoritativeTime,
  actor: AccountActor,
  suspensionTarget?: string,
) {
  if (actor.clientId !== PLATFORM_ADMIN_PROFILE.client_id) return true;
  if (actor.requestedBy !== null || !(await holdsGovernance(client, at, actor.accountId))) return false;
  return (
    !suspensionTarget ||
    (suspensionTarget !== actor.accountId && !(await holdsGovernance(client, at, suspensionTarget)))
  );
}

export async function requireReviewedAccount(
  client: AccessClient,
  route: number,
  accountId: string,
  review?: AdminReview,
) {
  if (!review) return;
  const current = await account.run(client, { route, account_id: accountId });
  if (current?.transactionId !== review.accountTransaction) throw new AdminReviewChanged();
}
