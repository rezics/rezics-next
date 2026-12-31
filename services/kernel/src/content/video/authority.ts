import type { VideoOccurrence, VideoPublicationScope } from '@rezics/definitions/video';
import type { Pool } from 'pg';
import {
  HOSTED_MEDIA_EXPOSURE_GROUPS,
  type HostedMediaAuthorityAction,
  type VideoAuthorityAction,
} from '../../access/contract/index.ts';
import {
  authoritativeTimeValue,
  releaseOperationalTime,
  type AuthoritativeTime,
  type CommandAuthorization,
} from '../../command/command.ts';
import { currentRealmMembers, prepareRealmHeadRead } from '../../community/realm-read.ts';
import { partitionReadClient, readSnapshotPartitions } from '../../database/read-snapshot.ts';
import { ProblemError } from '../../http/problem-error.ts';
import type { Access, AccessCheck, AccessClient, AccountActor, Actor } from '../../request/access.ts';
import { partitionOf, routeOf } from '../../route/route.ts';
import { globalContextAnchor, publicContextEligibility, readContextDefaultsSnapshot } from '../../semantic/context.ts';
import { subjectReadEligibility } from '../../semantic/eligibility.ts';
import { withReadTransaction } from '../../semantic/read.ts';
import { readVideoSelection, type VideoSelection } from '../../semantic/video.ts';
import {
  accessCheck,
  allowsAutomaticMedia,
  authorizeExposureGroup,
  prepareReadDecisions,
  readNativeAccessTime,
  resourceAuthorization,
} from '../access-port.ts';

export type { VideoAuthorityAction };
export type VideoAuthorityDependencies = {
  pool: Pool;
  access: Access;
  clock: () => Date;
  routeKey: Uint8Array;
};

export async function withTime<T>(
  deps: VideoAuthorityDependencies,
  deadline: number,
  supplied: AuthoritativeTime | undefined,
  read: (time: AuthoritativeTime) => Promise<T>,
): Promise<T> {
  if (supplied) return read(supplied);
  const time = await readNativeAccessTime({ pool: deps.pool, deadline }, deps.clock);
  try {
    return await read(time);
  } finally {
    releaseOperationalTime(time);
  }
}

export function independentContributor(
  actor: AccountActor,
  item: { owner_id: string | null; contributor_principal: string | null },
) {
  return ![item.owner_id, item.contributor_principal].some(
    (id) => id && (actor.accountId === id || actor.requestedBy === id),
  );
}

function inScope(actor: Actor, action: HostedMediaAuthorityAction): actor is AccountActor {
  return (
    actor.kind === 'account' && Object.hasOwn(HOSTED_MEDIA_EXPOSURE_GROUPS, action) && actor.scopes.includes(action)
  );
}

async function requireGate(
  access: Access,
  actor: AccountActor,
  action: HostedMediaAuthorityAction,
  context: { pool: Pool; deadline: number; time: AuthoritativeTime },
  client?: AccessClient,
) {
  const admitted = await authorizeExposureGroup({
    access,
    actor,
    group: HOSTED_MEDIA_EXPOSURE_GROUPS[action],
    clientAction: action,
    context,
    at: authoritativeTimeValue(context.time),
    ...(client ? { client } : {}),
  });
  if (!admitted) throw new ProblemError('platform_closed');
}

/** The gate and the independent Global operation share one native read window.
 * No application, bearer scope, catalogue claim or administrator label implies either grant. */
export async function requireHostedMedia(
  deps: VideoAuthorityDependencies,
  actor: Actor,
  action: HostedMediaAuthorityAction,
  deadline: number,
  time?: AuthoritativeTime,
): Promise<void> {
  if (!inScope(actor, action)) throw new ProblemError('platform_closed');
  await withTime(deps, deadline, time, async (at) => {
    const context = { pool: deps.pool, deadline, time: at };
    const actions = new Set([action]);
    const resourceType = 'semantic.context';
    const decisions = await prepareReadDecisions(deps.access, {
      actor,
      actions,
      typeActions: new Map([[resourceType, actions]]),
      context,
      time: at,
    });
    await withReadTransaction(
      deps.pool,
      async (client) => {
        const { id, route } = globalContextAnchor.resource;
        await partitionReadClient(client, partitionOf(route));
        await requireGate(deps.access, actor, action, context, client);
        if (!(await globalContextAnchor.validate(client, at))) throw new ProblemError('forbidden');
        const answer = await decisions.decide(client, { action, resourceType, ids: [id] }, at);
        if (!answer[id]?.allowed) throw new ProblemError('forbidden');
      },
      deadline,
    );
  });
}

/** One native reader preference per page of passive images. No account read means no passive image. */
export async function showVideoPosters(deps: VideoAuthorityDependencies, actor: AccountActor, deadline: number) {
  const { accountId } = actor;
  const route = routeOf(accountId);
  if (route === null || !actor.scopes.includes('account:read')) return false;
  const check = await accessCheck(
    deps.access,
    actor,
    'account:read',
    { id: accountId, route },
    { pool: deps.pool, deadline },
  );
  return withReadTransaction(
    deps.pool,
    async (client) => {
      await partitionReadClient(client, partitionOf(route));
      return (await check(client)) && allowsAutomaticMedia(client, accountId);
    },
    deadline,
  );
}

export async function canVideo(
  deps: VideoAuthorityDependencies,
  actor: Actor,
  action: VideoAuthorityAction,
  deadline: number,
  time?: AuthoritativeTime,
): Promise<boolean> {
  try {
    await requireHostedMedia(deps, actor, action, deadline, time);
    return true;
  } catch (error) {
    if (error instanceof ProblemError && (error.code === 'platform_closed' || error.code === 'forbidden')) return false;
    throw error;
  }
}

/** Re-evaluate the exact operation, exposure and caller's current domain prerequisites
 * on every attempt, before the native executor may consult a receipt. */
export function hostedMediaAuthorization(
  deps: VideoAuthorityDependencies,
  actor: AccountActor,
  action: HostedMediaAuthorityAction,
  partition: number,
  deadline: number,
  validate?: (time: AuthoritativeTime) => Promise<boolean>,
): CommandAuthorization {
  const native = resourceAuthorization({
    access: deps.access,
    actor,
    action,
    anchor: {
      resource: globalContextAnchor.resource,
      async validate(client, time) {
        await partitionReadClient(client, partitionOf(globalContextAnchor.resource.route));
        return globalContextAnchor.validate(client, time);
      },
    },
    context: { pool: deps.pool, deadline, partition },
  });
  return Object.freeze<CommandAuthorization>({
    ...native,
    async prepare(attempt) {
      if (!inScope(actor, action)) throw new ProblemError('platform_closed');
      await requireGate(deps.access, actor, action, { pool: deps.pool, deadline, time: attempt.time });
      const proof = await native.prepare!(attempt);
      if (validate && !(await validate(attempt.time))) throw new ProblemError('not_found');
      return proof;
    },
  });
}

type Scope = Omit<VideoPublicationScope, 'audience'> & { audience?: VideoPublicationScope['audience'] };
type Target = Scope & { subjectId: string; occurrence?: VideoOccurrence; spoilerLevel?: 0 | 1 | 2 };

/** Scope-only selections support private drafts. A supplied work always requires its own
 * canonical identity and any exact host occurrence, even for a public catalogue read. */
async function selection(
  deps: VideoAuthorityDependencies,
  actor: Actor,
  scope: Scope,
  target: Target | undefined,
  includeWatch: boolean,
  deadline: number,
  supplied?: AuthoritativeTime,
): Promise<VideoSelection | true | null> {
  return withTime(deps, deadline, supplied, async (time) => {
    const evaluate = await prepareSelection(deps, actor, scope, target, includeWatch, deadline, time);
    return evaluate ? withReadTransaction(deps.pool, evaluate, deadline) : null;
  });
}

/** Prepare remote access decisions before any write transaction. The callback
 * checks them and the selected placement on the caller's current snapshot. */
export function prepareVideoGallery(
  deps: VideoAuthorityDependencies,
  actor: AccountActor,
  subjectId: string,
  occurrence: VideoOccurrence,
  deadline: number,
  time: AuthoritativeTime,
) {
  const target = { subjectId, occurrence, context: globalContextAnchor.resource.id, audience: 'public' as const };
  return prepareSelection(deps, actor, target, target, false, deadline, time);
}

async function prepareSelection(
  deps: VideoAuthorityDependencies,
  actor: Actor,
  scope: Scope,
  target: Target | undefined,
  includeWatch: boolean,
  deadline: number,
  time: AuthoritativeTime,
): Promise<((client: AccessClient) => Promise<VideoSelection | true | null>) | null> {
  const { context, realmId, audience } = scope;
  const subjectId = target?.subjectId;
  const occurrence = target?.occurrence === undefined ? undefined : { ...target.occurrence };
  if (
    (audience !== undefined && audience !== 'public' && audience !== 'members') ||
    (audience === 'members' && (!realmId || actor.kind !== 'account')) ||
    routeOf(context) === null ||
    (realmId !== undefined && routeOf(realmId) === null) ||
    (target && (!subjectId || routeOf(subjectId) === null)) ||
    (occurrence &&
      (routeOf(occurrence.subjectId) === null || routeOf(occurrence.statementId) !== routeOf(occurrence.subjectId)))
  )
    return null;

  const ids = [...new Set([...(subjectId ? [subjectId] : []), ...(occurrence ? [occurrence.subjectId] : [])])];
  // Release and inherited selection heads live on Global even for a community Context.
  const homes = [globalContextAnchor.resource.id, context, ...ids, ...(realmId ? [realmId] : [])].map((id) =>
    partitionOf(routeOf(id)!),
  );
  const readers: Actor[] = [actor];
  if (audience === 'public' && actor.kind === 'account') readers.push({ kind: 'anonymous' });
  const checks: AccessCheck[] = [];
  const access = { pool: deps.pool, deadline, time };
  const realm = realmId ? { route: routeOf(realmId)!, id: realmId } : undefined;
  const realmChecks: Awaited<ReturnType<typeof prepareRealmHeadRead>>[] = [];
  for (const reader of readers) {
    const point = { route: routeOf(context)!, id: context };
    checks.push(
      await accessCheck(
        deps.access,
        reader,
        'context:read',
        {
          ...point,
          eligibility: publicContextEligibility(point),
        },
        access,
      ),
    );
    for (const id of ids) {
      const subject = { route: routeOf(id)!, id };
      checks.push(
        await accessCheck(
          deps.access,
          reader,
          'subject:read',
          {
            ...subject,
            eligibility: subjectReadEligibility(subject),
          },
          access,
        ),
      );
    }
    if (realm) realmChecks.push(await prepareRealmHeadRead(deps, reader, realm, deadline, time));
  }
  return async (client) => {
    const partitions = await readSnapshotPartitions(client, homes);
    for (const check of checks) if (!(await check(client, time))) return null;
    if (context === globalContextAnchor.resource.id && !(await globalContextAnchor.validate(client, time))) return null;
    const defaults = await readContextDefaultsSnapshot(client, context);
    if (!defaults) return null;
    for (const readRealm of realmChecks) {
      const head = await readRealm(client, time);
      if (!head || head.realm_id !== realmId || head.context_id !== context) return null;
      if (audience === 'public' && head.visibility !== 'public') return null;
    }
    if (audience === 'members' && (!realmId || !(await currentRealmMembers(client, actor, realmId, time)))) return null;
    if (!subjectId) return true as const;
    return readVideoSelection(client, {
      subjectId,
      context,
      defaults,
      partitions,
      includeWatch,
      spoilerLevel: target?.spoilerLevel ?? 0,
      routeKey: deps.routeKey,
      ...(occurrence ? { occurrence } : {}),
    });
  };
}

export async function canReadVideoScope(
  deps: VideoAuthorityDependencies,
  actor: Actor,
  scope: Scope,
  deadline: number,
  time?: AuthoritativeTime,
): Promise<boolean> {
  return (await selection(deps, actor, scope, undefined, false, deadline, time)) === true;
}

export async function canReadVideoTarget(
  deps: VideoAuthorityDependencies,
  actor: Actor,
  target: Target,
  deadline: number,
  time?: AuthoritativeTime,
): Promise<boolean> {
  const result = await selection(deps, actor, target, target, false, deadline, time);
  return result !== null && result !== true;
}

export async function readVideoTarget(
  deps: VideoAuthorityDependencies,
  actor: Actor,
  target: Target,
  deadline: number,
  time?: AuthoritativeTime,
): Promise<VideoSelection | null> {
  const result = await selection(deps, actor, target, target, true, deadline, time);
  return result === true ? null : result;
}
