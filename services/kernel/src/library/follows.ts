import { sameResource, type Resource } from '@rezics/operations/resource';
import { FOLLOW_TARGET_FAMILIES, isFollowTargetType } from './contract/index.ts';
import type { Pool, PoolClient } from 'pg';
import { commandAccessContext, readAccountCommandState, deadlineClient } from './access-port.ts';
import { currentCommandWorkAssociation } from '../command/work-context.ts';
import { GrantDeniedError } from '../access/contract/errors.ts';
import {
  authoritativeTimeValue,
  currentCommand,
  type CommandTransaction,
  mintReadTime,
  noEffect,
  type CommandAttempt,
  type CommandEvent,
  type CommandOutcome,
} from '../command/command.ts';
import type { KernelClock } from '../clock.ts';
import { allowRealmRead, readRealmSettingsHead, realmReadEligibility } from '../community/realm-read.ts';
import { withConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck } from '../request/access-check.ts';
import type { Access, AccountActor, Actor } from '../request/access.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readCollection } from './collection-store.ts';
import { createLibraryCommandRunner } from './command-support.ts';
import { LibraryNotFoundError, workStepDeadline } from './collection-command-work.ts';
import type {
  Follow,
  FollowPoint,
  FollowAccountKind,
  FollowPageCursor,
  FollowSelection,
  FollowTargetType,
} from './follow-model.ts';
import { followAccountKind } from './follow-contribution.ts';
import updateAudience from './follow-audience.sql';
import { applyFollow, pageFollows, readFollow as readStoredFollow, readOwnerFollow } from './follow-store.ts';
import { resolveSubject } from './subject-anchor.ts';
import {
  consumeFollowWork,
  followAccountWork,
  followMembershipRemovalPlan,
  followMembershipReservationPlan,
  withFollowWork,
} from './follow-operation-bounds.ts';
import { admitPrivateFollowRead, type FollowReadAdmission } from './follow-read-admission.ts';

export { followedPages, pageRelationship, pageFollowCounts } from './adapters/page-follows.ts';

const FOLLOW_EVENT = 'com.rezics.library.follow.updated.v1';

export type FollowTarget = { targetId: string; targetType: FollowTargetType };
type PreparedFollowTarget = FollowTarget & { accountKind?: FollowAccountKind | null };

/** Frozen original command identity. Replay and disclosure keep this frame, never a mutated live actor. */
export type FollowCommandFrame = Readonly<{
  accountId: string;
  clientId: string;
  requestedBy: string | null;
  authnEpoch: number;
  scopes: readonly string[];
  targetId: string;
  requestKey: string;
  deadline: number;
}>;

function freezeFollowFrame(
  actor: AccountActor,
  targetId: string,
  requestKey: string,
  deadline: number,
): FollowCommandFrame {
  return Object.freeze({
    accountId: actor.accountId,
    clientId: actor.clientId,
    requestedBy: actor.requestedBy,
    authnEpoch: actor.authnEpoch,
    scopes: Object.freeze([...actor.scopes]),
    targetId,
    requestKey,
    deadline,
  });
}

/** A committed follow command, or the current row when the follow did not change. */
export type FollowWrite = {
  follow: Follow;
  changed: boolean;
  command: CommandOutcome<Follow> | null;
};

export type LibraryFollow = {
  accountId: string;
  accountKind: FollowAccountKind | null;
  subjectId: string;
  transactionId: string;
  time: string;
};

type QueryClient = Pick<PoolClient, 'query'>;
type FollowDeps = {
  pool: Pool;
  access: Access;
  clock?: KernelClock;
  followTargets?: readonly import('./contract/index.ts').NativeFollowTargetAdapter[];
};

class UnchangedFollow extends Error {
  constructor() {
    super('Follow row is unchanged');
    this.name = 'UnchangedFollow';
  }
}

class MembershipFollowEnded extends Error {}

type MembershipFollowInput = { accountId: string; realmId: string; stepKey: string };
type MembershipFollowSource = { realmId: string; reservationId: string };

function followEvent(accountId: string, targetId: string): CommandEvent {
  return { type: FOLLOW_EVENT, subject: accountId, data: { targetId } };
}

/** Ban cleanup joins the authorized inverse release on the follower's partition. */
export async function removeMembershipFollow(
  tx: CommandTransaction,
  accountId: string,
  realmId: string,
): Promise<CommandEvent | null> {
  const route = routeOf(accountId);
  const command = currentCommand(tx);
  if (route === null || command.partition !== partitionOf(route) || routeOf(realmId) === null)
    throw new GrantDeniedError();
  const removed = await followMembershipRemovalPlan(
    { route, account_id: accountId, target_id: realmId },
    authoritativeTimeValue(command.time),
  ).run(tx);
  return removed?.changed ? followEvent(accountId, realmId) : null;
}

function requireAccount(actor: Actor): AccountActor {
  if (actor.kind !== 'account' || routeOf(actor.accountId) === null) throw new GrantDeniedError();
  return actor;
}

function followResource(target: FollowTarget): Resource<FollowTargetType> {
  if (!target || typeof target.targetId !== 'string' || !isFollowTargetType(target.targetType))
    throw new LibraryNotFoundError();
  return { family: target.targetType, id: target.targetId };
}

/** Library follow commands. Follows stay in the follower's partition and are never counted in public. */
export function createFollowCommands(config: FollowDeps) {
  const { pool, access, clock } = config;
  const runner = createLibraryCommandRunner({ pool, access, ...(clock === undefined ? {} : { clock }) });

  async function admit(actor: Actor, action: string, deadline: number): Promise<AccountActor> {
    const account = requireAccount(actor);
    if (!account.scopes.includes(action)) throw new GrantDeniedError();
    const route = routeOf(account.accountId)!;
    const current = await consumeFollowWork('admit', followAccountWork(account.accountId), () =>
      withConnection(pool, (client) =>
        readAccountCommandState(deadlineClient(client, deadline), route, account.accountId),
      ),
    );
    if (
      !current ||
      current.kind !== 'actor' ||
      current.state !== 'active' ||
      current.fenced ||
      !Number.isSafeInteger(account.authnEpoch) ||
      account.authnEpoch <= 0 ||
      current.minimumAuthnEpoch > BigInt(account.authnEpoch)
    ) {
      throw new GrantDeniedError();
    }
    return account;
  }

  async function readable(
    actor: AccountActor,
    target: FollowTarget,
    deadline: number,
    attempt?: CommandAttempt,
  ): Promise<PreparedFollowTarget | null> {
    if (target.targetType === 'zone' || target.targetType === 'realm_category' || target.targetType === 'page') {
      const adapter = config.followTargets?.find((entry) => entry.targetType === target.targetType);
      if (!adapter) return null;
      const observation = await adapter.observe(actor, target.targetId, deadline);
      return observation.value !== null && (await observation.current()) ? target : null;
    }
    const work = currentCommandWorkAssociation()?.access;
    const base = { pool, deadline, ...(work ? { work } : {}) };
    const context = attempt ? commandAccessContext(base, attempt) : base;
    const time =
      attempt?.time ?? (await withConnection(pool, (client) => mintReadTime(deadlineClient(client, deadline), clock)));
    const route = routeOf(target.targetId);
    if (route === null) return null;
    if (target.targetType === 'realm') {
      const identity = { route, id: target.targetId };
      const check = await accessCheck(
        access,
        actor,
        'realm:read',
        {
          ...identity,
          eligibility: realmReadEligibility(identity),
        },
        context,
      );
      const allowed = await withConnection(pool, async (client) => {
        const db = deadlineClient(client, deadline);
        if (!(await allowRealmRead(check, db, time))) return false;
        return (await readRealmSettingsHead(db, target.targetId, authoritativeTimeValue(time))) !== null;
      });
      return allowed ? target : null;
    }
    if (target.targetType === 'subject') {
      const resolved = await resolveSubject({ pool, access }, actor, target.targetId, time, context);
      if (!resolved) return null;
      if (!attempt) return target;
      return { ...target, accountKind: await followAccountKind(pool, resolved.subjectId, deadline) };
    }
    const collection = await withConnection(pool, (client) =>
      readCollection(deadlineClient(client, deadline), route, target.targetId),
    );
    return collection?.state === 'active' &&
      (collection.visibility === 'public' ||
        collection.visibility === 'unlisted' ||
        collection.curatorAccountId === actor.accountId)
      ? target
      : null;
  }

  async function resolveTarget(
    actor: AccountActor,
    input: FollowTarget | string,
    deadline: number,
    attempt?: CommandAttempt,
  ): Promise<PreparedFollowTarget> {
    const candidates: FollowTarget[] =
      typeof input === 'string'
        ? FOLLOW_TARGET_FAMILIES.map((targetType) => ({
            targetId: input,
            targetType,
          }))
        : [input];
    for (const target of candidates) {
      const resolved = await readable(actor, target, deadline, attempt);
      if (resolved) return resolved;
    }
    throw new LibraryNotFoundError();
  }

  async function load(accountId: string, targetId: string, deadline = workStepDeadline()): Promise<Follow | null> {
    const route = routeOf(accountId);
    if (route === null || routeOf(targetId) === null) return null;
    return withConnection(pool, (client) =>
      readStoredFollow(deadlineClient(client, deadline), route, accountId, targetId),
    );
  }

  async function finish(
    run: () => Promise<CommandOutcome<Follow>>,
    accountId: string,
    resource: Resource<FollowTargetType>,
    deadline = workStepDeadline(),
  ): Promise<FollowWrite> {
    try {
      const command = await run();
      // A guarded no-op receipt retains the previous edge's transaction ID.
      const changed = !command.replayed && command.value.transactionId === command.transactionId;
      return { follow: command.value, changed, command };
    } catch (error) {
      if (!(error instanceof UnchangedFollow)) throw error;
      const follow = await load(accountId, resource.id, deadline);
      if (!follow) throw error;
      if (!sameResource(followResource(follow), resource)) throw new LibraryNotFoundError();
      return { follow, changed: false, command: null };
    }
  }

  async function write(
    actor: AccountActor,
    input: FollowTarget | string,
    requestKey: string,
    deadline: number,
    change:
      | { intent: 'follow'; audience: FollowPoint['audience']; pageSubscription: boolean | undefined }
      | { intent: 'unfollow'; expectedAudience: FollowPoint['audience'] | undefined },
  ): Promise<FollowWrite> {
    const { intent } = change;
    const expectedAudience = change.intent === 'unfollow' ? change.expectedAudience : undefined;
    const action = intent === 'follow' ? 'follow:create' : 'follow:delete';
    const kind = intent === 'follow' ? 'library.follow' : 'library.unfollow';
    const requested = typeof input === 'string' ? input : followResource(input);
    const pageRequest = typeof requested !== 'string' && requested.family === 'page';
    if (change.intent === 'follow' && change.pageSubscription !== undefined && !pageRequest)
      throw new LibraryNotFoundError();
    const targetId = typeof requested === 'string' ? requested : requested.id;
    if (routeOf(targetId) === null) throw new LibraryNotFoundError();
    const frame = freezeFollowFrame(actor, targetId, requestKey, deadline);
    // Production Access binds identity by reference. The frozen frame is command
    // identity only; Access admission and target reads keep the verified actor.
    const existing = await load(frame.accountId, frame.targetId, frame.deadline);
    if (typeof requested !== 'string' && existing && !sameResource(requested, followResource(existing)))
      throw new LibraryNotFoundError();
    const target: Readonly<PreparedFollowTarget> = Object.freeze(
      existing
        ? { targetId: existing.targetId, targetType: existing.targetType }
        : typeof requested === 'string'
          ? await resolveTarget(actor, requested, frame.deadline)
          : { targetId: requested.id, targetType: requested.family },
    );
    return finish(
      () =>
        runner.ownAccountPrepared(
          actor,
          {
            action,
            kind,
            requestKey: frame.requestKey,
            input:
              change.intent === 'follow'
                ? {
                    ...target,
                    audience: change.audience,
                    ...(change.pageSubscription === undefined ? {} : { pageSubscription: change.pageSubscription }),
                  }
                : expectedAudience === undefined
                  ? target
                  : { ...target, expectedAudience },
            deadline: frame.deadline,
            followOperation: true,
            async prepare(attempt) {
              // Business failure is deferred until AFTER current owner admission and
              // exact receipt replay. A stored removal never visits the target home.
              if (intent === 'unfollow' && (existing || pageRequest)) return { target, error: null };
              try {
                return { target: await resolveTarget(actor, target, frame.deadline, attempt), error: null };
              } catch (error) {
                return { target: null, error };
              }
            },
          },
          async (tx, command, prepared) => {
            if (prepared.error) {
              throw prepared.error;
            }
            if (!prepared.target) throw new LibraryNotFoundError();
            const route = routeOf(frame.accountId)!;
            const stored = await readOwnerFollow(tx, route, frame.accountId, frame.targetId);
            if (stored && !sameResource(followResource(stored), followResource(prepared.target)))
              throw new LibraryNotFoundError();
            // Check the owner's point in the serializable attempt after exact replay. The
            // preflight identity read cannot tell us which audience this write would remove.
            if (expectedAudience !== undefined) {
              const isPublic = stored?.state === 'following' && stored.audience === 'public';
              if (isPublic !== (expectedAudience === 'public')) throw new ProblemError('conflict');
            }
            if (intent === 'unfollow' && pageRequest && !stored) {
              // Acknowledge only the supplied ID. The nil transaction marks the absence of
              // an edge in this private receipt. No target lookup or negative row is needed.
              const time = new Date(authoritativeTimeValue(command.time)).toISOString();
              return noEffect<Follow>({
                accountId: frame.accountId,
                targetId: frame.targetId,
                targetType: 'page',
                state: 'unfollowed',
                reason: 'explicit',
                createdAt: time,
                updatedAt: time,
                transactionId: '00000000-0000-0000-0000-000000000000',
              });
            }
            if (
              intent === 'unfollow' &&
              (expectedAudience !== undefined || pageRequest) &&
              stored?.state === 'unfollowed'
            ) {
              // Bind this success too. Retrying after a refollow must not delete the new edge.
              const { audience: _audience, ...edge } = stored;
              return noEffect(edge);
            }
            if (intent === 'unfollow' && existing && !stored) throw new LibraryNotFoundError();
            const changed = await applyFollow(tx, route, {
              accountId: frame.accountId,
              targetId: frame.targetId,
              targetType: stored?.targetType ?? prepared.target.targetType,
              accountKind: intent === 'follow' ? (prepared.target.accountKind ?? null) : null,
              audience: change.intent === 'follow' ? change.audience : 'private',
              pageSubscription: change.intent === 'follow' ? (change.pageSubscription ?? null) : false,
              intent,
              reason: 'explicit',
              transactionId: command.transactionId,
              time: authoritativeTimeValue(command.time),
            });
            if (!changed) {
              if (pageRequest && stored) {
                const { audience: _audience, ...edge } = stored;
                return noEffect(edge);
              }
              throw new UnchangedFollow();
            }
            const follow = await readStoredFollow(tx, route, frame.accountId, frame.targetId);
            if (!follow) throw new Error('Follow write did not leave a row');
            return { value: follow, events: [followEvent(frame.accountId, frame.targetId)] };
          },
        ),
      frame.accountId,
      followResource(target),
      frame.deadline,
    );
  }

  async function follow(
    actor: Actor,
    input: FollowTarget | string,
    requestKey: string,
    deadline = workStepDeadline(),
    audience: 'public' | 'private' = 'private',
    pageSubscription?: boolean,
  ): Promise<FollowWrite> {
    const original = typeof input === 'string' ? input : Object.freeze({ ...input });
    return withFollowWork(deadline, () =>
      withRequestDeadline(deadline, async () =>
        write(await admit(actor, 'follow:create', deadline), original, requestKey, deadline, {
          intent: 'follow',
          audience,
          pageSubscription,
        }),
      ),
    );
  }

  async function setAudience(
    actor: Actor,
    targetId: string,
    transactionId: string,
    audience: 'private' | 'public',
    requestKey: string,
    deadline: number,
  ) {
    const owner = requireAccount(actor);
    return runner.ownAccount(
      owner,
      {
        action: 'follow:create',
        kind: 'library.follow.audience',
        requestKey,
        input: { targetId, transactionId, audience },
        deadline,
      },
      async (tx) => {
        // A stale editor must not publish a later refollow, resurrect an edge or change its reason.
        const changed = await updateAudience.run(tx, {
          account_id: owner.accountId,
          route: routeOf(owner.accountId)!,
          target_id: targetId,
          transaction_id: transactionId,
          audience,
        });
        if (!changed?.changed) throw new LibraryNotFoundError();
        return {
          value: {},
          events: [{ type: 'com.rezics.library.follow.audience.v1', subject: owner.accountId, data: {} }],
        };
      },
    );
  }

  async function unfollow(
    actor: Actor,
    input: FollowTarget | string,
    requestKey: string,
    deadline = workStepDeadline(),
    expectedAudience?: FollowPoint['audience'],
  ): Promise<FollowWrite> {
    const original = typeof input === 'string' ? input : Object.freeze({ ...input });
    return withFollowWork(deadline, () =>
      withRequestDeadline(deadline, async () =>
        write(await admit(actor, 'follow:delete', deadline), original, requestKey, deadline, {
          intent: 'unfollow',
          expectedAudience,
        }),
      ),
    );
  }

  function followForMembership(input: MembershipFollowInput): Promise<FollowWrite>;
  function followForMembership(
    input: MembershipFollowInput,
    source: MembershipFollowSource,
  ): Promise<FollowWrite | null>;
  async function followForMembership(input: MembershipFollowInput, source?: MembershipFollowSource) {
    const { accountId, realmId, stepKey } = input;
    const deadline = workStepDeadline();
    return withFollowWork(deadline, () =>
      withRequestDeadline(deadline, () =>
        finish(
          () =>
            runner.trustedAccount(
              accountId,
              {
                kind: 'library.follow.membership',
                stepKey,
                input: { accountId, realmId },
                followOperation: true,
                deadline,
              },
              async (tx, command) => {
                const route = routeOf(accountId)!;
                if (source) {
                  if (source.realmId !== realmId) throw new MembershipFollowEnded();
                  // The Library command shares the same account row that inverse release locks.
                  const current = await followMembershipReservationPlan({
                    route,
                    account_id: accountId,
                    kind: 'realm',
                    group_id: source.realmId,
                  }).run(tx);
                  if (current?.reservationId !== source.reservationId) throw new MembershipFollowEnded();
                }
                const changed = await applyFollow(tx, route, {
                  accountId,
                  targetId: realmId,
                  targetType: 'realm',
                  intent: 'implied',
                  reason: 'membership',
                  transactionId: command.transactionId,
                  time: authoritativeTimeValue(command.time),
                });
                if (!changed) {
                  throw new UnchangedFollow();
                }
                const follow = await readStoredFollow(tx, route, accountId, realmId);
                if (!follow) throw new Error('Follow write did not leave a row');
                return { value: follow, events: [followEvent(accountId, realmId)] };
              },
            ),
          accountId,
          { family: 'realm', id: realmId },
          deadline,
        ),
      ),
    ).catch((error: unknown) => {
      if (error instanceof MembershipFollowEnded) return null;
      throw error;
    });
  }

  /** Implied library follow inside an entry command already open on the follower's partition. */
  async function followFromLibrary(tx: QueryClient, route: number, input: LibraryFollow): Promise<CommandEvent | null> {
    const changed = await applyFollow(tx, route, {
      accountId: input.accountId,
      targetId: input.subjectId,
      accountKind: input.accountKind,
      targetType: 'subject',
      intent: 'implied',
      reason: 'library',
      transactionId: input.transactionId,
      time: input.time,
    });
    return changed ? followEvent(input.accountId, input.subjectId) : null;
  }

  async function readFollow(
    actor: Actor,
    targetId: string,
    deadline = workStepDeadline(),
    admission?: FollowReadAdmission,
  ): Promise<FollowPoint | null> {
    const account = requireAccount(actor);
    const selectedAt = admission ?? (await admitPrivateFollowRead(pool, account, deadline));
    const follow =
      routeOf(targetId) === null
        ? null
        : await withConnection(pool, (client) =>
            readOwnerFollow(deadlineClient(client, deadline), selectedAt.route, account.accountId, targetId),
          );
    await admitPrivateFollowRead(pool, account, deadline, selectedAt);
    return follow;
  }

  async function listFollows(
    actor: Actor,
    { cursor, ...page }: FollowSelection & { cursor: FollowPageCursor | null; limit: number },
    deadline = workStepDeadline(),
    admission?: FollowReadAdmission,
  ) {
    const account = requireAccount(actor);
    const selectedAt = admission ?? (await admitPrivateFollowRead(pool, account, deadline));
    const route = selectedAt.route;
    const rows = await withConnection(pool, (client) =>
      pageFollows(deadlineClient(client, deadline), route, account.accountId, { ...page, after: cursor }),
    );
    await admitPrivateFollowRead(pool, account, deadline, selectedAt);
    return rows;
  }

  return { follow, setAudience, unfollow, followForMembership, followFromLibrary, readFollow, listFollows };
}
