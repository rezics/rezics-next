import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { Actor, AccessClient } from '../request/access.ts';
import { GrantDeniedError } from '../access/resource-access-errors.ts';
import { normalizeHandle, authorizeResource as resourceAuthorization } from './domain-ports.ts';
import {
  authoritativeTimeValue,
  principalCommandIdentity,
  runCommand,
  type AuthoritativeTime,
} from '../command/command.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { derivedId, newId, partitionOf, routeOf } from '../route/route.ts';
import {
  RealmConflictError,
  RealmInputError,
  type RealmView,
  type RealmDependencies,
  type RealmContext,
} from './realm.ts';
import { readRealm, readRealmSettingsHead } from './realm-read.ts';
import { realmGovernanceAuthorization } from './realm-governance.ts';
import { bindRealmDiscoveryCommand } from './discovery-source.ts';
import readAddress from './realm-address-read.sql';
import readActiveAddresses from './realm-address-batch-active.sql';
import reserveAddress from './realm-address-pending.sql';
import activateAddress from './realm-address-activate.sql';
import redirectAddress from './realm-address-reserve.sql';
import appendRevision from './realm-address-revision.sql';
import moveRealmHead from './realm-head.sql';

const REALM_ADDRESS_PENDING_TTL_MS = 30 * 60 * 1000;
const REALM_ADDRESS_RESERVED_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const ID_NAMESPACE = '613b8772-23c0-4b88-97fb-843e30582c7a';

export class RealmAddressConflictError extends Error {
  constructor() {
    super('Realm address is unavailable');
    this.name = 'RealmAddressConflictError';
  }
}

type AddressRow = Readonly<{ realmId: string; state: string }>;
type AddressStepContext = Readonly<{
  dependencies: RealmDependencies;
  actor: Actor;
  realmId: string;
  realmRoute: number;
  targetRoute: number;
  context: RealmContext;
}>;

function account(actor: Actor) {
  if (actor.kind !== 'account') throw new GrantDeniedError();
  return actor;
}

function addressRoute(address: string): number {
  return createHash('sha256').update(address).digest().readUInt16BE(0);
}

export function realmAddressPartition(address: string) {
  return partitionOf(addressRoute(normalizeAddress(address)));
}

function normalizeAddress(value: string): string {
  try {
    return normalizeHandle(value);
  } catch {
    throw new RealmInputError();
  }
}

function stepOptions(input: AddressStepContext, kind: string, body: unknown) {
  const identity = principalCommandIdentity(account(input.actor));
  return {
    ...identity,
    partition: partitionOf(input.targetRoute),
    deadline: input.context.deadline,
    clock: input.dependencies.clock,
    receipt: {
      kind,
      key: input.context.idempotencyKey,
      digest: createHash('sha256')
        .update(canonicalize([identity, kind, body])!)
        .digest(),
    },
  };
}

function realmAuthorization(input: AddressStepContext) {
  const current = new WeakMap<AuthoritativeTime, RealmView>();
  const authorization = resourceAuthorization({
    access: input.dependencies.access,
    actor: input.actor,
    action: 'realm:manage',
    anchor: {
      resource: { route: input.realmRoute, id: input.realmId },
      async validate(client, time) {
        const row = await readRealmSettingsHead(client, input.realmId, authoritativeTimeValue(time));
        if (!row || row.governanceReadOnly) return false;
        current.set(time, row);
        return true;
      },
    },
    context: {
      pool: input.dependencies.pool,
      deadline: input.context.deadline,
      partition: partitionOf(input.targetRoute),
    },
  });
  return { authorization, current };
}

function affected(value: unknown): boolean {
  return Array.isArray(value) ? value.length > 0 : value !== null && value !== undefined;
}

/** Point-resolve an active address. Permission for the Realm remains the caller's responsibility. */
export function readRealmAddress(client: AccessClient, address: string): Promise<AddressRow | null> {
  return activeClaim(client, normalizeAddress(address));
}

async function activeClaim(client: AccessClient, address: string): Promise<AddressRow | null> {
  const row = await readAddress.run(client, { route: addressRoute(address), address });
  return row ? { realmId: row.realmId, state: row.state } : null;
}

/** Release the claim checkout before the final authorized Realm read. A rename can leave a stale claim. */
export async function resolveRealmAddress(
  dependencies: RealmDependencies,
  actor: Actor,
  address: string,
  deadline: number,
): Promise<RealmView | null> {
  let normalized: string;
  try {
    normalized = normalizeHandle(address);
  } catch {
    return null;
  }
  const claim = await withBoundedReadConnection(dependencies.pool, deadline, (client) =>
    activeClaim(client, normalized),
  );
  if (!claim) return null;
  const realm = await readRealm(dependencies, actor, claim.realmId, { deadline });
  return realm?.address === normalized ? realm : null;
}

/** Batch-check active address anchors before the final Realm home read. */
export async function readActiveRealmAddressClaims(
  client: AccessClient,
  targets: readonly Readonly<{ realmId: string; address: string }>[],
): Promise<ReadonlySet<string>> {
  if (!targets.length) return new Set();
  const normalized = targets.map(({ realmId, address }) => ({ realmId, address: normalizeAddress(address) }));
  const rows = await readActiveAddresses.run(client, {
    routes: normalized.map(({ address }) => addressRoute(address)),
    addresses: normalized.map(({ address }) => address),
    realm_ids: normalized.map(({ realmId }) => realmId),
  });
  const valid = new Set<string>();
  for (const row of rows)
    if (row.requested_realm_id === row.claimed_realm_id)
      valid.add(JSON.stringify([row.requested_realm_id, row.address]));
  return valid;
}

/** Change the active address through separately receipted address and Realm partitions. */
export async function claimRealmAddress(
  dependencies: RealmDependencies,
  actor: Actor,
  input: Readonly<{ realmId: string; expectedHead: string; address: string }>,
  context: RealmContext,
) {
  const author = account(actor).accountId;
  const address = normalizeAddress(input.address);
  const realmRoute = routeOf(input.realmId);
  if (realmRoute === null || routeOf(input.expectedHead) !== realmRoute) throw new RealmInputError();
  const targetRoute = addressRoute(address);
  const reservationId = derivedId(ID_NAMESPACE, `${author}\n${input.realmId}\n${context.idempotencyKey}`, targetRoute);
  const pendingContext: AddressStepContext = {
    dependencies,
    actor,
    realmId: input.realmId,
    realmRoute,
    targetRoute,
    context,
  };

  const pendingBody = {
    realmId: input.realmId,
    expectedHead: input.expectedHead,
    address,
    reservationId,
  };
  const pendingAuth = realmAuthorization(pendingContext);
  const pending = await runCommand(
    dependencies.pool,
    {
      ...stepOptions(pendingContext, 'community.realm.address.pending', pendingBody),
      authorization: pendingAuth.authorization,
    },
    async (tx, command) => {
      const previous = pendingAuth.current.get(command.time);
      if (!previous) throw new RealmConflictError();
      if (previous.headRevisionId !== input.expectedHead) throw new RealmConflictError();
      const at = authoritativeTimeValue(command.time);
      const result = await reserveAddress.run(tx, {
        route: targetRoute,
        address,
        realm_id: input.realmId,
        reservation_id: reservationId,
        expires_at: new Date(Date.parse(at) + REALM_ADDRESS_PENDING_TTL_MS).toISOString(),
        at,
        transaction_id: command.transactionId,
      });
      if (!result) throw new RealmAddressConflictError();
      const alreadyActive = result.state === 'active';
      return {
        value: { realmId: input.realmId, alreadyActive },
        events: [
          {
            type: alreadyActive
              ? 'com.rezics.community.realm.address-claim-accepted.v1'
              : 'com.rezics.community.realm.address-claim-pending.v1',
            subject: input.realmId,
            data: { realmId: input.realmId, address },
          },
        ],
      };
    },
  );

  const realmContext: AddressStepContext = {
    ...pendingContext,
    targetRoute: realmRoute,
  };
  const realmBody = { ...pendingBody };
  const realmAuth = realmAuthorization(realmContext);
  const changed = await runCommand(
    dependencies.pool,
    {
      ...stepOptions(realmContext, 'community.realm.address', realmBody),
      authorization: realmGovernanceAuthorization(realmAuth.authorization, { route: realmRoute, id: input.realmId }),
    },
    async (tx, command) => {
      bindRealmDiscoveryCommand(tx);
      const previous = realmAuth.current.get(command.time);
      if (!previous) throw new RealmConflictError();
      if (previous.headRevisionId !== input.expectedHead) throw new RealmConflictError();
      if (previous.address === address) {
        return {
          value: { realmId: input.realmId, revisionId: previous.headRevisionId, previousAddress: previous.address },
          events: [
            {
              type: 'com.rezics.community.realm.address-claim-accepted.v1',
              subject: input.realmId,
              data: { realmId: input.realmId, revisionId: previous.headRevisionId, address },
            },
          ],
        };
      }
      const revisionId = newId(realmRoute);
      await appendRevision.run(tx, {
        route: realmRoute,
        id: input.realmId,
        revision: revisionId,
        predecessor: input.expectedHead,
        address,
        at: authoritativeTimeValue(command.time),
        author,
      });
      const moved = await moveRealmHead.run(tx, {
        route: realmRoute,
        id: input.realmId,
        revision: revisionId,
        expected: input.expectedHead,
        visibility: previous.visibility,
        discoverability: previous.discoverability,
        join_policy: previous.joinPolicy,
        context: previous.contextId,
      });
      if (!affected(moved)) throw new RealmConflictError();
      return {
        value: { realmId: input.realmId, revisionId, previousAddress: previous.address },
        events: [
          {
            type: 'com.rezics.community.realm.address-changed.v1',
            subject: input.realmId,
            data: { realmId: input.realmId, revisionId, address },
          },
        ],
      };
    },
  );

  if (!pending.value.alreadyActive) {
    const activateContext = { ...pendingContext };
    const activateBody = { ...pendingBody, revisionId: changed.value.revisionId };
    const activateAuth = realmAuthorization(activateContext);
    await runCommand(
      dependencies.pool,
      {
        ...stepOptions(activateContext, 'community.realm.address.activate', activateBody),
        authorization: activateAuth.authorization,
      },
      async (tx, command) => {
        const current = activateAuth.current.get(command.time);
        if (!current || current.address !== address) throw new RealmConflictError();
        const result = await activateAddress.run(tx, {
          route: targetRoute,
          address,
          realm_id: input.realmId,
          reservation_id: reservationId,
          at: authoritativeTimeValue(command.time),
          transaction_id: command.transactionId,
        });
        if (!affected(result)) throw new RealmAddressConflictError();
        return {
          value: { realmId: input.realmId, address },
          events: [
            {
              type: 'com.rezics.community.realm.address-activated.v1',
              subject: input.realmId,
              data: { realmId: input.realmId, address },
            },
          ],
        };
      },
    );
  }

  const oldAddress = changed.value.previousAddress;
  if (oldAddress && oldAddress !== address) {
    const oldRoute = addressRoute(oldAddress);
    const reserveOldContext: AddressStepContext = { ...pendingContext, targetRoute: oldRoute };
    const reserveOldBody = { realmId: input.realmId, oldAddress, address, revisionId: changed.value.revisionId };
    const reserveOldAuth = realmAuthorization(reserveOldContext);
    await runCommand(
      dependencies.pool,
      {
        ...stepOptions(reserveOldContext, 'community.realm.address.reserve-old', reserveOldBody),
        authorization: reserveOldAuth.authorization,
      },
      async (tx, command) => {
        const current = reserveOldAuth.current.get(command.time);
        if (!current) throw new RealmConflictError();
        if (current.address === oldAddress) {
          return {
            value: { realmId: input.realmId, oldAddress },
            events: [
              {
                type: 'com.rezics.community.realm.address-reservation-skipped.v1',
                subject: input.realmId,
                data: { realmId: input.realmId, address: oldAddress },
              },
            ],
          };
        }
        const result = await redirectAddress.run(tx, {
          route: oldRoute,
          address: oldAddress,
          realm_id: input.realmId,
          reserved_until: new Date(
            Date.parse(authoritativeTimeValue(command.time)) + REALM_ADDRESS_RESERVED_TTL_MS,
          ).toISOString(),
          transaction_id: command.transactionId,
        });
        if (!affected(result)) throw new RealmAddressConflictError();
        return {
          value: { realmId: input.realmId, oldAddress },
          events: [
            {
              type: 'com.rezics.community.realm.address-reserved.v1',
              subject: input.realmId,
              data: { realmId: input.realmId, address: oldAddress },
            },
          ],
        };
      },
    );
  }

  return changed;
}
