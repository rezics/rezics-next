import type { TrashAdapter, TrashContext, TrashItem } from '../command/trash.ts';
import { isLibraryScope, type LibraryScope, type LibraryWrite } from '@rezics/library-contract';
import type { Pool } from 'pg';
import { authoritativeTimeValue, principalCommandIdentity, runCommand } from '../command/command.ts';
import { declareCommandHistory } from '../history/application/records.ts';
import { ACCOUNT_ROLE_BITS, HistorySealedError } from '../history/contract/index.ts';
import { ProblemError } from '../http/problem-error.ts';
import { requestDigest } from '../http/request.ts';
import { readPartitions } from '../partition/partition.ts';
import { accessCheck, type Access, type AccessClient, type Actor } from '../request/access.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import {
  admitGroup,
  exposureClientScope,
  lockAccountAuthority,
  lockOrganizationOwner,
  readAccountCommandState,
  readOrganizationMembership,
} from './access-port.ts';
import { withCollectionReadSnapshot } from './collection-read-connection.ts';
import { libraryCommandAuthorization } from './command-support.ts';
import { restoreResource, saveResource, withdrawnResource, type ResourceVisit } from './resource-store.ts';

export type ResourceDependencies = { pool: Pool; tokens: KeyRing; access(): Access; clock(): Date };
type Context = ResourceDependencies & { actor: Actor; accountId: string; deadline: number };
export const resourceRead = 'library_resource:read';
export const resourceWrite = 'library_resource:write';
const group = 'personal_library';
const denied = () => new ProblemError('forbidden');

function selection({ actor, accountId }: Context, scope: string, action: string) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const route = routeOf(accountId);
  if (
    route === null ||
    actor.accountId !== accountId ||
    !Number.isSafeInteger(actor.authnEpoch) ||
    actor.authnEpoch <= 0 ||
    !exposureClientScope(actor, group, action)
  )
    throw denied();
  if (!isLibraryScope(scope) || scope === 'local') throw new ProblemError('invalid_request');
  const organization = scope !== 'personal';
  const id = organization ? scope.slice('organization:'.length) : accountId;
  const home = routeOf(id);
  if (home === null) throw new ProblemError('invalid_request');
  return { actor, account: { id: accountId, route }, owner: { route: home, account_id: id }, organization };
}

// A team command belongs to the organization's partition. Never fall back to a local copy of a moved home.
async function authority(
  db: AccessClient,
  { actor, account, owner, organization }: ReturnType<typeof selection>,
  at: string,
  write: boolean,
  requireOwner = write,
): Promise<ResourceVisit> {
  const partition = partitionOf(owner.route);
  const homes = new Set([partition, partitionOf(account.route)]);
  const current = await readPartitions(db, [...homes]);
  const home = current.find((p) => p.partitionNo === partition);
  if (
    !home ||
    current.length !== homes.size ||
    current.some((p) => p.node !== home.node || p.writeState !== 'active' || p.movedTo !== null)
  )
    throw new ProblemError('partition_unavailable');
  const viewer = await (write ? lockAccountAuthority : readAccountCommandState)(db, account.route, account.id);
  if (
    !viewer ||
    viewer.kind !== 'actor' ||
    viewer.state !== 'active' ||
    viewer.fenced ||
    viewer.minimumAuthnEpoch > BigInt(actor.authnEpoch)
  )
    throw denied();
  let membership = null;
  if (organization) {
    const member = await (write ? lockOrganizationOwner : readOrganizationMembership)(
      db,
      owner.route,
      owner.account_id,
      account.id,
      at,
    );
    if (!member || (member.role !== 'owner' && (requireOwner || member.role !== 'member'))) throw denied();
    membership = member.membershipKey;
  }
  return { owner, actor, epoch: home.epoch, membership };
}

export async function visitResources<T>(
  context: Context,
  scope: string,
  load: (db: AccessClient, visit: ResourceVisit) => Promise<T>,
) {
  const selected = selection(context, scope, resourceRead);
  const { pool, deadline } = context;
  const check = await accessCheck(context.access(), selected.actor, resourceRead, selected.account, { pool, deadline });
  return withCollectionReadSnapshot(pool, deadline, async (db) => {
    const visit = await authority(db, selected, context.clock().toISOString(), false);
    if (!(await check(db))) throw denied();
    return load(db, visit);
  });
}

export function changeResource(context: Context, change: LibraryWrite) {
  return writeResource(context, change);
}

type Restore = { scope: LibraryScope; commandId: string; item: TrashItem };

async function writeResource(context: Context, change: LibraryWrite | Restore) {
  const selected = selection(context, change.scope, resourceWrite);
  const { actor, owner, account } = selected;
  const { pool, deadline, clock } = context;
  const native = await libraryCommandAuthorization(
    context.access(),
    actor,
    resourceWrite,
    account,
    { pool, deadline },
    denied,
  );
  // Both save and restore publish the same resource and use its registered history receiver.
  const kind = 'library.resource.put';
  return runCommand(
    pool,
    {
      ...principalCommandIdentity(actor),
      partition: partitionOf(owner.route),
      deadline,
      clock,
      receipt: { kind, key: change.commandId, digest: requestDigest(kind, actor, change) },
      authorization: {
        ...native,
        async prepare(attempt) {
          await admitGroup({ ...context, group, clientAction: resourceWrite, time: attempt.time });
          return native.prepare?.(attempt);
        },
        // The command executor calls this before receipt lookup, including after contention.
        async authorize(tx, attempt, evidence) {
          if ((await native.authorize(tx, attempt, evidence)) !== 'execute') throw denied();
          await authority(tx, selected, authoritativeTimeValue(attempt.time), true);
          return 'execute';
        },
      },
    },
    async (tx) => {
      // Native authorization binds the writer. Add the scope owner to both copies before the first write.
      const accounts = [{ accountRoute: owner.route, accountId: owner.account_id, roles: ACCOUNT_ROLE_BITS.owner }];
      try {
        await declareCommandHistory(tx, kind, {
          response: { artifactType: 'command-receipt/v1', accounts },
          events: [{ artifactType: 'outbox-event/v1', accounts }],
        });
      } catch (error) {
        if (error instanceof HistorySealedError) throw denied();
        throw error;
      }
      return {
        value:
          'item' in change
            ? await restoreResource(tx, owner, change.item)
            : await saveResource(tx, owner, change, actor.accountId),
        events: [{ type: 'com.rezics.library.resource.changed.v1', subject: owner.account_id, data: {} }],
      };
    },
  );
}

function restoreInputs(item: TrashItem, ctx: TrashContext): { context: Context; scope: LibraryScope } {
  if (
    !item.parentId ||
    ctx.actor.accountId !== item.ownerId ||
    routeOf(item.ownerId) !== item.route ||
    ctx.actor.requestedBy !== null
  )
    throw denied();
  return {
    context: { ...ctx, accountId: item.ownerId, access: () => ctx.access },
    scope: item.ownerId === item.parentId ? 'personal' : `organization:${item.parentId}`,
  };
}

export const resourceTrash: TrashAdapter = {
  kinds: ['library_resource'],
  async preview(tx, item, ctx) {
    const { context, scope } = restoreInputs(item, ctx);
    const selected = selection(context, scope, resourceRead);
    const visit = await authority(tx, selected, ctx.clock().toISOString(), false, true);
    const check = await accessCheck(ctx.access, ctx.actor, resourceRead, selected.account, ctx);
    if (!(await check(tx))) throw denied();
    const draft = await withdrawnResource(tx, visit.owner, item);
    return { title: draft.name, ...(draft.description ? { text: draft.description } : {}) };
  },
  async restoreNative(item, ctx) {
    const { context, scope } = restoreInputs(item, ctx);
    return writeResource(context, { scope, commandId: ctx.idempotencyKey, item });
  },
};
