import type { PublishingAction, PublishingAs, PublishingGrant, PublishingRecipient } from '@rezics/access';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, AccessClient, AccessContext, AccountActor, Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { accessClock } from './access-clock.ts';
import { accessCheck } from './check.ts';
import { permissionReadClient } from './permission-read-connection.ts';
import { GrantDeniedError } from './resource-access-errors.ts';
import read from './publishing-read.sql';
import recipients from './publishing-recipients.sql';
import membership from './permission-membership.sql';

const firstId = '00000000-0000-0000-0000-000000000000';
const lastId = 'ffffffff-ffff-ffff-ffff-ffffffffffff';

export async function publishingRecipients(client: AccessClient, ids: string[]) {
  return nativeSourceQuery(client, recipients, { ids, routes: ids.map((id) => routeOf(id)!) });
}

async function lookup(
  client: AccessClient,
  accountId: string,
  at: string,
  options: { grantId?: string; before?: string; take: number },
) {
  const route = routeOf(accountId);
  if (route === null || (options.grantId !== undefined && routeOf(options.grantId) !== route))
    throw new GrantDeniedError();
  const rows = await nativeSourceQuery(client, read, {
    route,
    account_id: accountId,
    at,
    first: options.grantId ?? firstId,
    last: options.grantId ?? lastId,
    before: options.before ?? lastId,
    take: options.take,
  });
  const ids = [...new Set(rows.map((row) => row.recipientId))];
  const targets = new Map((ids.length ? await publishingRecipients(client, ids) : []).map((row) => [row.id, row]));
  return rows.map((row) => {
    const target = targets.get(row.recipientId);
    const recipient: PublishingRecipient =
      row.role === null
        ? { kind: 'account', id: row.recipientId }
        : { kind: 'organization', id: row.recipientId, role: row.role as 'member' | 'owner' };
    const current =
      target !== undefined &&
      target.version === row.recipientVersion &&
      target.kind === (recipient.kind === 'account' ? 'actor' : 'organization');
    const grant: PublishingGrant = {
      accountId,
      grantId: row.grantId,
      recipient,
      placeId: row.placeId!,
      ...(row.threadId === null ? {} : { threadId: row.threadId }),
      actions: row.actions as PublishingAction[],
      createdAt: new Date(row.createdAt!).toISOString(),
      expiresAt: new Date(row.expiresAt!).toISOString(),
      // A suspended or fenced recipient has no current authority, but the owner
      // must still be able to revoke before reinstatement. A changed operator
      // version permanently invalidates the assignment.
      status: target && !current ? 'revoked' : (row.status as PublishingGrant['status']),
    };
    return { grant, current, automated: row.automated === true };
  });
}

/** Account and role checks run on the target's own route. Knowledge of a reference never supplies identity. */
export async function publishingForActor(
  client: AccessClient,
  actor: AccountActor,
  reference: PublishingAs,
  at: string,
) {
  const [row] = await lookup(client, reference.accountId, at, { grantId: reference.grantId, take: 1 });
  if (!row || actor.requestedBy !== null) return null;
  if (actor.accountId === reference.accountId) return row;
  if (!row.current) return null;
  const { recipient } = row.grant;
  if (recipient.kind === 'account') return recipient.id === actor.accountId ? row : null;
  const roles = await nativeSourceQuery(client, membership, {
    pairs: null,
    route: routeOf(recipient.id)!,
    organization_id: recipient.id,
    member_id: actor.accountId,
    at,
  });
  return roles.some((role) => role.kind === 'organization' && role.role === recipient.role && role.member) ? row : null;
}

export async function readPublishingGrants(
  access: Access,
  context: AccessContext & { actor: Actor },
  input: { accountId: string; grantId?: string; after?: string; limit?: number },
) {
  const { actor } = context;
  if (actor.kind !== 'account' || actor.requestedBy !== null || (!input.grantId && actor.accountId !== input.accountId))
    throw new GrantDeniedError();
  const resource = { route: routeOf(actor.accountId)!, id: actor.accountId };
  const source = permissionReadClient(context.pool, context.deadline);
  const check = await accessCheck(access, actor, 'publishing_grant:read', resource, context);
  if (!(await check(source))) throw new GrantDeniedError();
  const at = accessClock(access)().toISOString();
  if (input.grantId !== undefined) {
    const row = await publishingForActor(source, actor, { accountId: input.accountId, grantId: input.grantId }, at);
    if (!row) throw new ProblemError('not_found');
    return { grants: [row.grant], next: null };
  }
  const limit = input.limit ?? 20;
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 50 ||
    (input.after !== undefined && routeOf(input.after) !== resource.route)
  )
    throw new ProblemError('invalid_request');
  const rows = await lookup(source, input.accountId, at, {
    ...(input.after !== undefined ? { before: input.after } : {}),
    take: limit + 1,
  });
  return {
    grants: rows.slice(0, limit).map(({ grant }) => grant),
    next: rows.length > limit ? rows[limit - 1]!.grant.grantId : null,
  };
}
