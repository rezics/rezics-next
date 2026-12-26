import { createHash } from 'node:crypto';
import type { PublishingAs, PublishingGrantInput } from '@rezics/access';
import type { Pool } from 'pg';
import { authoritativeTimeValue, currentCommand, principalCommandIdentity, runCommand } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, AccessContext, Actor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { accessClock } from './access-clock.ts';
import { publishingRecipients } from './publishing-read.ts';
import { GrantDeniedError } from './resource-access-errors.ts';
import { resourceAuthorization } from './resource-authorization.ts';
import create from './publishing-create.sql';
import claim from './publishing-claim.sql';
import revoke from './publishing-revoke.sql';

type Config = { pool: Pool; access: Access; clock?: () => Date };
type Context = AccessContext & { actor: Actor };
type Issue = { accountId: string; grant: PublishingGrantInput; key: string };
type Withdraw = PublishingAs & { key: string };
type Claim = Withdraw & { pairing: string };
type Operation =
  | (Omit<Issue, 'grant'> & { kind: 'create'; grant: Omit<PublishingGrantInput, 'pairing'>; digest: string | null })
  | (Withdraw & { kind: 'claim'; digest: string })
  | (Withdraw & { kind: 'revoke' });

function pairingDigest(code: string): string {
  if (!/^[A-Za-z0-9_-]{43}$/.test(code) || Buffer.from(code, 'base64url').toString('base64url') !== code)
    throw new ProblemError('invalid_request');
  return createHash('sha256').update(code).digest('hex');
}

export function createPublishingGrant(config: Config, context: Context, input: Issue) {
  const { pairing, ...grant } = structuredClone(input.grant);
  const { recipient, placeId, threadId, actions, expiresAt } = grant;
  if (
    recipient.id === input.accountId ||
    routeOf(recipient.id) === null ||
    routeOf(placeId) === null ||
    (recipient.kind === 'organization'
      ? (recipient.role !== 'owner' && recipient.role !== 'member') || pairing !== undefined
      : recipient.kind !== 'account') ||
    actions.length < 1 ||
    actions.length > 2 ||
    new Set(actions).size !== actions.length ||
    actions.some((action) => action !== 'post:create' && action !== 'thread:create') ||
    (threadId !== undefined && (routeOf(threadId) === null || actions.includes('thread:create'))) ||
    !Number.isFinite(Date.parse(expiresAt))
  )
    throw new ProblemError('invalid_request');
  grant.actions.sort();
  grant.expiresAt = new Date(expiresAt).toISOString();
  return change(config, context, {
    kind: 'create',
    accountId: input.accountId,
    key: input.key,
    grant,
    digest: pairing === undefined ? null : pairingDigest(pairing),
  });
}

export function revokePublishingGrant(config: Config, context: Context, input: Withdraw) {
  return change(config, context, { ...input, kind: 'revoke' });
}

export function claimPublishingGrant(config: Config, context: Context, input: Claim) {
  const { pairing, ...reference } = input;
  return change(config, context, { ...reference, digest: pairingDigest(pairing), kind: 'claim' });
}

/** Only the account itself may issue or revoke. Claim is a limited command by
 * the named automated recipient on the issuer's partition, never a login. */
function change(config: Config, context: Context, input: Operation) {
  const { actor, deadline } = context;
  const route = routeOf(input.accountId);
  if (
    actor.kind !== 'account' ||
    actor.requestedBy !== null ||
    route === null ||
    context.pool !== config.pool ||
    !input.key ||
    input.key.length > 255 ||
    (input.kind === 'claim') === (actor.accountId === input.accountId) ||
    (input.kind !== 'create' && routeOf(input.grantId) !== route)
  )
    throw new GrantDeniedError();
  const action = input.kind === 'claim' ? 'publishing_grant:claim' : 'publishing_grant:manage';
  const resource = { route: routeOf(actor.accountId)!, id: actor.accountId };
  const partition = partitionOf(route);
  let recipientVersion: string;
  const authorization = resourceAuthorization({
    access: config.access,
    actor,
    action,
    context: { ...context, partition },
    anchor: {
      resource,
      async validate(client) {
        const recipient = input.kind === 'create' ? input.grant.recipient : { kind: 'account', id: actor.accountId };
        const [account] = await publishingRecipients(client, [recipient.id]);
        if (!account || account.kind !== (recipient.kind === 'organization' ? 'organization' : 'actor')) return false;
        if (input.kind === 'create' && account.operatorId !== (input.grant.expectedOperatorId ?? null)) return false;
        if (input.kind !== 'revoke' && input.digest !== null && account.operatorId === null) return false;
        recipientVersion = account.version;
        return true;
      },
    },
  });
  const kind = `access.assignment.${input.kind}`;
  return runCommand(
    config.pool,
    {
      ...principalCommandIdentity(actor),
      partition,
      deadline,
      authorization,
      clock: config.clock ?? accessClock(config.access),
      receipt: { kind, key: input.key, digest: requestDigest(kind, actor, input) },
    },
    async (tx, { transactionId }) => {
      const at = authoritativeTimeValue(currentCommand(tx).time);
      const grantId = input.kind === 'create' ? newId(route) : input.grantId;
      const key = { route, account_id: input.accountId, grant_id: grantId, at };
      if (input.kind === 'create') {
        const { placeId, threadId, recipient, actions, expiresAt } = input.grant;
        const duration = Date.parse(expiresAt) - Date.parse(at);
        if (duration <= 0 || duration > 366 * 86_400_000) throw new ProblemError('invalid_request');
        if (
          !(await create.run(tx, {
            ...key,
            recipient_id: recipient.id,
            authn_epoch: actor.authnEpoch,
            transaction_id: transactionId,
            place_id: placeId,
            thread_id: threadId ?? null,
            actions,
            expires_at: expiresAt,
            role: recipient.kind === 'organization' ? recipient.role : null,
            recipient_version: recipientVersion,
            pairing: input.digest,
          }))
        )
          throw new GrantDeniedError();
      } else if (input.kind === 'claim') {
        if (
          !(await claim.run(tx, {
            ...key,
            recipient_id: actor.accountId,
            recipient_version: recipientVersion,
            pairing: input.digest,
          }))
        )
          throw new GrantDeniedError();
      } else if (!(await revoke.run(tx, { ...key, authn_epoch: actor.authnEpoch }))) throw new GrantDeniedError();
      const value = { requestedBy: `urn:rezics:request:${input.accountId}:${grantId}` };
      return { value, events: [{ type: `com.rezics.${kind}.v1`, subject: input.accountId, data: value }] };
    },
  );
}
