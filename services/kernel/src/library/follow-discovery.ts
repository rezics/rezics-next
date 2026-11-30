/** Private bounded follow preparation for disclosed discovery and feed targets. The writer remains follows.ts. */
import type { Pool, PoolClient } from 'pg';
import { isDeepStrictEqual } from 'node:util';
import { readAccount } from './access-port.ts';
import { classifyUnavailability, requireAccessDeadline } from '../access/unavailable.ts';
import { CommandUnavailableError } from '../access/contract/errors.ts';
import { mintReadTime, releaseOperationalTime } from '../command/command.ts';
import { partitionReadClientObservation } from '../database/read-snapshot.ts';
import { readPartition, type Partition } from '../partition/partition.ts';
import { accessCheck } from '../request/access-check.ts';
import type { Access, Actor, AccountActor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { KernelClock } from '../clock.ts';
import { withFollowDiscoveryReadConnection } from './follow-discovery-read-connection.ts';

export type FollowDiscoveryTarget = Readonly<{
  targetId: string;
  targetType: 'subject' | 'collection' | 'space';
  source: string;
}>;
export type FollowDiscoveryRow = FollowDiscoveryTarget &
  Readonly<{
    following: boolean;
    actions: Readonly<{ follow: boolean; unfollow: boolean }>;
  }>;
export type FollowDiscovery =
  | Readonly<{ state: 'signed-out' }>
  | Readonly<{ state: 'unavailable'; reason: 'identity' | 'changed' | 'native' }>
  | Readonly<{ state: 'current'; accountId: string; partition: number; rows: readonly FollowDiscoveryRow[] }>;
export type FollowDiscoveryDependencies = Readonly<{ pool: Pool; access: Access; clock?: KernelClock }>;

type FollowSnapshot = { epoch: number; node: string; rows: FollowDiscoveryRow[] };
type FollowRead = (client: Pick<PoolClient, 'query'>, home: Partition) => Promise<FollowSnapshot>;

function ownFollowTargets(targets: readonly FollowDiscoveryTarget[]) {
  if (
    !Array.isArray(targets) ||
    targets.length > 100 ||
    targets.some(
      (target) =>
        routeOf(target.targetId) === null ||
        !['subject', 'collection', 'space'].includes(target.targetType) ||
        typeof target.source !== 'string' ||
        target.source.length > 1024,
    ) ||
    new Set(targets.map((target) => target.targetId)).size !== targets.length
  )
    throw new RangeError('Invalid bounded follow discovery targets');
  return targets.map((target) => ({ ...target }));
}

function compareFollowSnapshots(
  actor: AccountActor,
  before: FollowSnapshot | null,
  final: FollowSnapshot | null,
  deadline: number,
): FollowDiscovery {
  const accountId = actor.accountId;
  const partition = partitionOf(routeOf(accountId)!);
  if (!before || !final) return { state: 'unavailable', reason: 'identity' };
  if (!isDeepStrictEqual(before, final)) return { state: 'unavailable', reason: 'changed' };
  requireAccessDeadline(deadline);
  const result = { state: 'current', accountId, partition, rows: final.rows } as const;
  return Buffer.byteLength(JSON.stringify(result)) <= 32768 ? result : { state: 'unavailable', reason: 'native' };
}

async function prepareFollowSnapshot(
  dependencies: FollowDiscoveryDependencies,
  actor: AccountActor,
  owned: readonly FollowDiscoveryTarget[],
  deadline: number,
): Promise<FollowRead> {
  requireAccessDeadline(deadline);
  const { accountId, scopes } = actor;
  const route = routeOf(accountId)!;
  const context = { pool: dependencies.pool, deadline };
  // Each phase prepares these permissions before acquiring the account-home client.
  const follow = scopes.includes('follow:create')
    ? await accessCheck(dependencies.access, actor, 'follow:create', { route, id: accountId }, context)
    : null;
  const unfollow = scopes.includes('follow:delete')
    ? await accessCheck(dependencies.access, actor, 'follow:delete', { route, id: accountId }, context)
    : null;
  return async (client, home) => {
    requireAccessDeadline(deadline);
    if (home.partitionNo !== partitionOf(route) || home.writeState !== 'active' || home.movedTo !== null)
      throw new CommandUnavailableError('fenced', partitionOf(route));
    const time = follow || unfollow ? await mintReadTime(client, dependencies.clock) : undefined;
    try {
      const actions = {
        follow: follow && time ? await follow(client, time) : false,
        unfollow: unfollow && time ? await unfollow(client, time) : false,
      };
      const found = owned.length
        ? await client.query<{ targetId: string; targetType: string; state: string }>(
            `SELECT f.target_id::text AS "targetId", f.target_type AS "targetType", f.state
           FROM unnest($3::uuid[]) requested(id)
           JOIN library.follow f ON f.route=$1 AND f.account_id=$2 AND f.target_id=requested.id`,
            [route, accountId, owned.map((target) => target.targetId)],
          )
        : { rows: [] };
      const rows = new Map(found.rows.map((row) => [row.targetId, row]));
      if (rows.size !== found.rows.length || rows.size > owned.length)
        throw new Error('Follow discovery exceeded its full-key bound');
      return {
        epoch: home.epoch,
        node: home.node,
        rows: owned.map((target) => {
          const row = rows.get(target.targetId);
          if (row && row.targetType !== target.targetType) throw new Error('Follow discovery target type changed');
          if (row && !['following', 'unfollowed'].includes(row.state)) throw new Error('Follow discovery row changed');
          return { ...target, following: row?.state === 'following', actions: { ...actions } };
        }),
      };
    } finally {
      if (time) releaseOperationalTime(time);
    }
  };
}

type FollowPhase = 'before' | 'final';
type FollowStage = Readonly<{ phase: FollowPhase }>;
type StageRead = (client: Pick<PoolClient, 'query'>, home: Partition, viewer: object) => Promise<void>;
const followStages = new WeakMap<FollowStage, { actor: AccountActor; observe: StageRead }>();

/** The grant stage can observe only this live client after both native account proofs succeed. */
export async function readViewerAccountWithFollows(
  client: Pick<PoolClient, 'query'>,
  actor: AccountActor,
  viewer: object,
  phase: FollowPhase,
  stage?: FollowStage,
) {
  const follow = stage && followStages.get(stage);
  if (stage) {
    if (!follow || follow.actor !== actor || stage.phase !== phase)
      throw new Error('Follow snapshot does not belong to this actor and phase');
    followStages.delete(stage);
  }
  const route = routeOf(actor.accountId)!;
  const { partition } = await partitionReadClientObservation(client, partitionOf(route));
  const account = await readAccount(client, route, actor.accountId);
  if (
    !account ||
    account.kind !== 'actor' ||
    account.state !== 'active' ||
    account.fenced ||
    account.minimumAuthnEpoch > BigInt(actor.authnEpoch)
  )
    return false;
  await follow?.observe(client, partition, viewer);
  return true;
}

/** Each private observation consumes its own grants on the viewer's fresh account snapshot. */
export function prepareViewerFollowSnapshots(
  dependencies: FollowDiscoveryDependencies,
  actor: AccountActor,
  targets: readonly FollowDiscoveryTarget[],
  deadline: number,
) {
  const owned = ownFollowTargets(targets);
  const observations: Partial<Record<FollowPhase, FollowSnapshot>> = {};
  const prepared = new Set<FollowPhase>();
  let firstViewer: object | undefined;
  let failed = false;
  return {
    async prepare(phase: FollowPhase) {
      if (failed) return;
      if (prepared.has(phase) || (phase === 'final' && !observations.before))
        throw new Error('Invalid follow snapshot phase');
      prepared.add(phase);
      try {
        const read = await prepareFollowSnapshot(dependencies, actor, owned, deadline);
        const stage = Object.freeze({ phase });
        followStages.set(stage, {
          actor,
          async observe(client, home, viewer) {
            if (phase === 'before') firstViewer = viewer;
            else if (firstViewer !== viewer) throw new Error('Follow snapshots belong to different viewer pages');
            try {
              observations[phase] = await read(client, home);
            } catch (error) {
              if (classifyUnavailability(error) === undefined) throw error;
              failed = true;
            }
          },
        });
        return stage;
      } catch (error) {
        if (classifyUnavailability(error) === undefined) throw error;
        failed = true;
      }
    },
    observed() {
      return failed || observations.before !== undefined;
    },
    result(): FollowDiscovery {
      return failed
        ? { state: 'unavailable', reason: 'native' }
        : compareFollowSnapshots(actor, observations.before ?? null, observations.final ?? null, deadline);
    },
  };
}
export type ViewerFollowSnapshots = ReturnType<typeof prepareViewerFollowSnapshots>;

/** Targets must come from the composing owner's final public disclosure, never from a public index.
 * The account partition is derived only from the authenticated actor. No target-home inference.
 */
export async function readFollowDiscovery(
  dependencies: FollowDiscoveryDependencies,
  actor: Actor,
  targets: readonly FollowDiscoveryTarget[],
  deadline: number,
): Promise<FollowDiscovery> {
  const owned = ownFollowTargets(targets);
  if (actor.kind === 'anonymous') return { state: 'signed-out' };
  const { accountId, authnEpoch } = actor;
  const route = routeOf(accountId);
  if (route === null || !Number.isSafeInteger(authnEpoch) || authnEpoch <= 0)
    return { state: 'unavailable', reason: 'identity' };
  // Production Access binds prepared checks to the verified actor object.
  const partition = partitionOf(route);
  const snapshot = async () => {
    const observe = await prepareFollowSnapshot(dependencies, actor, owned, deadline);
    return withFollowDiscoveryReadConnection(dependencies.pool, deadline, async (client) => {
      const home = await readPartition(client, partition);
      if (!home || home.writeState !== 'active' || home.movedTo !== null)
        throw new CommandUnavailableError('fenced', partition);
      const account = await readAccount(client, route, accountId);
      if (
        !account ||
        account.kind !== 'actor' ||
        account.state !== 'active' ||
        account.fenced ||
        account.minimumAuthnEpoch > BigInt(authnEpoch)
      )
        return null;
      return observe(client, home);
    });
  };
  try {
    const before = await snapshot();
    const final = await snapshot();
    return compareFollowSnapshots(actor, before, final, deadline);
  } catch (error) {
    if (classifyUnavailability(error) !== undefined) return { state: 'unavailable', reason: 'native' };
    throw error;
  }
}
