import { declareRealmHistory } from './erasure-history.ts';
import { RealmBanInputError } from './contract/index.ts';
export { RealmBanInputError } from './contract/index.ts';
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { GrantDeniedError } from '../access/resource-access-errors.ts';
import { endResourceDenial, recordResourceDenial, accessCommandAuthorization } from './domain-ports.ts';
import { authoritativeTimeValue, principalCommandIdentity, runCommand } from '../command/command.ts';
import type { AccountActor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { WorkClient } from '../work/client.ts';
import { enqueueRealmRemoval } from './join.ts';
import type { RealmDependencies } from './realm.ts';
import openBan from './ban-open.sql';
import originalBan from './ban-original.sql';
import closeBan from './ban-close.sql';
import lockRealm from './membership-realm.sql';
import expireAdmission from './admission-expire.sql';
import readMembership from './membership-current.sql';
import { assertRealmBanTarget } from './ban-protection.ts';
import { realmBanExpiry, realmBanExpiryPattern } from './ban-expiration.ts';
export { RealmBanRoleError } from './ban-protection.ts';

export type BanDependencies = RealmDependencies & { tokens: KeyRing; workClient: () => Promise<WorkClient> };
export type Ban = {
  realmId: string;
  accountId: string;
  reason: string;
  actor: string | null;
  at: string;
  expiresAt: string | null;
  workflowId: string | null;
};
type Context = { idempotencyKey: string; deadline: number };
type Target = { realmId: string; accountId: string };
const episodeUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function target(input: Target) {
  const route = routeOf(input.realmId);
  if (route === null || routeOf(input.accountId) === null) throw new RealmBanInputError();
  return { route, id: input.realmId };
}
function receipt(actor: AccountActor, kind: string, input: unknown, key: string) {
  return {
    kind,
    key,
    digest: createHash('sha256')
      .update(canonicalize([principalCommandIdentity(actor), kind, input])!)
      .digest(),
  };
}

/** Commit the Realm record and both identity denials at one authoritative T.
 * The receipted reservation lets a retry finish enqueueing after a lost response.
 */
export async function banAccount(
  deps: BanDependencies,
  actor: AccountActor,
  input: Target & { reason: string; expiresAt?: string },
  context: Context,
) {
  const resource = target(input);
  const { expiresAt } = input;
  if (
    typeof input.reason !== 'string' ||
    [...input.reason].length > 1024 ||
    input.reason.includes('\0') ||
    (expiresAt !== undefined &&
      (typeof expiresAt !== 'string' ||
        !new RegExp(realmBanExpiryPattern).test(expiresAt) ||
        !Number.isFinite(Date.parse(expiresAt)) ||
        realmBanExpiry(expiresAt) !== expiresAt))
  )
    throw new RealmBanInputError();
  const authorization = await accessCommandAuthorization(
    deps.access,
    actor,
    'realm:ban',
    resource,
    { pool: deps.pool, deadline: context.deadline },
    () => new GrantDeniedError(),
  );
  const result = await runCommand(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition: partitionOf(resource.route),
      deadline: context.deadline,
      clock: deps.clock,
      receipt: receipt(actor, 'community.realm.ban', input, context.idempotencyKey),
      authorization,
    },
    async (tx, command) => {
      const at = authoritativeTimeValue(command.time);
      if (expiresAt !== undefined && Date.parse(expiresAt) <= Date.parse(at)) throw new RealmBanInputError();
      const parameters = { route: resource.route, realm_id: input.realmId, account_id: input.accountId, at };
      const realm = await lockRealm.run(tx, { ...resource, at });
      if (!realm) throw new GrantDeniedError();
      await assertRealmBanTarget(tx, { resource, accountId: input.accountId, at: command.time });
      const previous = await originalBan.run(tx, { ...parameters, episode: null });
      // A ban retry can copy the original moderator's reason. A detached
      // retained reason is limited to complaint handling and cannot be recopied.
      if (previous?.has_reason && !previous.actor) throw new GrantDeniedError();
      await declareRealmHistory(tx, 'community.realm.ban', input.accountId, true,
        previous?.actor && previous.actor !== actor.accountId ? previous.actor : undefined);
      const record = (
        await openBan.run(tx, {
          ...parameters,
          reason: input.reason,
          expires_at: expiresAt ?? null,
          actor: actor.accountId,
          transaction_id: command.transactionId,
        })
      )[0];
      if (!record || record.at === null) throw new GrantDeniedError();
      const end = realmBanExpiry(record.expiresAt);
      for (const action of ['realm:join', 'realm:participate']) {
        await recordResourceDenial(tx, {
          resource,
          subjectId: input.accountId,
          subjectRole: '',
          action,
          reason: 'realm_ban',
          at: command.time,
          ...(end === null ? {} : { expiresAt: end }),
        });
      }
      await expireAdmission.run(tx, parameters);
      const membership = await readMembership.run(tx, parameters);
      const value = {
        realmId: input.realmId,
        accountId: input.accountId,
        ...record,
        at: record.at,
        expiresAt: end,
        reservationId: membership?.reservationId ?? null,
      };
      return {
        value,
        events: [
          {
            type: 'com.rezics.community.realm.ban.v1',
            subject: input.realmId,
            data: {
              realmId: input.realmId,
              accountId: input.accountId,
              reason: record.reason,
              actor: record.actor,
              at,
              ...(end === null ? {} : { expiresAt: end }),
              transactionId: command.transactionId,
            },
          },
        ],
      };
    },
  );
  const { reservationId, transactionId, ...record } = result.value;
  const workflowId =
    reservationId === null
      ? null
      : (
          await enqueueRealmRemoval(
            {
              pool: deps.pool,
              access: deps.access,
              clock: deps.clock,
              tokens: deps.tokens,
              client: await deps.workClient(),
            },
            {
              actor,
              realmId: input.realmId,
              memberAccountId: input.accountId,
              reservationId,
              banId: transactionId,
              deadline: context.deadline,
            },
          )
        ).workflowId;
  return { ...result, value: { ...record, expiresAt: record.expiresAt ?? null, workflowId } satisfies Ban };
}

export class RealmBanEpisodeConflictError extends Error {
  constructor() {
    super('The reviewed Realm ban is no longer current');
    this.name = 'RealmBanEpisodeConflictError';
  }
}

/** Ending a ban ends only its two denials; membership is never recreated. */
export async function unbanAccount(
  deps: BanDependencies,
  actor: AccountActor,
  input: Target & { expectedEpisode?: string },
  context: Context,
) {
  const resource = target(input);
  if (
    input.expectedEpisode !== undefined &&
    (typeof input.expectedEpisode !== 'string' || !episodeUuid.test(input.expectedEpisode))
  )
    throw new RealmBanInputError();
  const authorization = await accessCommandAuthorization(
    deps.access,
    actor,
    'realm:ban',
    resource,
    { pool: deps.pool, deadline: context.deadline },
    () => new GrantDeniedError(),
  );
  return runCommand(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition: partitionOf(resource.route),
      deadline: context.deadline,
      clock: deps.clock,
      receipt: receipt(actor, 'community.realm.unban', input, context.idempotencyKey),
      authorization,
    },
    async (tx, command) => {
      const at = authoritativeTimeValue(command.time);
      const parameters = { route: resource.route, realm_id: input.realmId, account_id: input.accountId, at };
      if (!(await lockRealm.run(tx, { ...resource, at }))) throw new GrantDeniedError();
      const previous = await originalBan.run(tx, { ...parameters, episode: input.expectedEpisode ?? null });
      await declareRealmHistory(tx, 'community.realm.unban', input.accountId, !!previous?.closable);
      const closed = await closeBan.run(tx, { ...parameters, expected_episode: input.expectedEpisode ?? null });
      if (input.expectedEpisode !== undefined && closed.length === 0) throw new RealmBanEpisodeConflictError();
      for (const action of ['realm:join', 'realm:participate']) {
        await endResourceDenial(tx, {
          resource,
          subjectId: input.accountId,
          subjectRole: '',
          action,
          reason: 'realm_ban',
          at: command.time,
        });
      }
      const value = { realmId: input.realmId, accountId: input.accountId, at, transactionId: command.transactionId };
      return {
        value,
        events: closed.length
          ? [{ type: 'com.rezics.community.realm.unban.v1', subject: input.realmId, data: value }]
          : [],
      };
    },
  );
}

// The existing list entry owns the review envelope; commands keep their native authority.
export { readBanReviewPage as listBans } from './ban-review-page.ts';
