import {
  createResourcePublicEligibility,
  deadlineClient,
  accessCheck,
  canShareDiscussionReadSnapshot,
} from './domain-ports.ts';
import { nativeSourceQuery, preparedStatementClient } from '../database/native-source-query.ts';
import { correlateSql } from '../database/pg-parameters.ts';
import { memoizedValue } from '../memoized.ts';
import type { ResourceEligibility } from '../access/index.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessCheck, AccessClient, Actor, Resource } from '../request/access.ts';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import { systemCommunityAmbient, type CommunityAmbient } from './ambient.ts';
import {
  realmEligibilityAccessWork,
  realmReadBanAccounts,
  viewerActionEligibilityWork,
} from './eligibility-access-work.ts';
import { realmRecord as record } from './realm-record.ts';
import type { RealmDependencies, RealmView } from './realm.ts';
import { readActiveRealmHead, type ActiveRealmHead } from './active-realm-head.ts';
import read from './realm-read.sql';
import readIdentity from './realm-read-identity.sql';
import discussionPolicy from './realm-discussion-policy.sql';
import bindingRead from './container-lifecycle-binding.sql';
import currentReadBan from './read-ban-current.sql';
import currentMembership from './membership-current.sql';

/** Exact current source for a composed management read. The caller owns disclosure,
 * management, partition and lifecycle checks on this same snapshot. */
export async function readRealmSettingsHead(
  client: Parameters<typeof readActiveRealmHead>[0],
  realmId: string,
  at: string,
): Promise<RealmView | null> {
  const route = routeOf(realmId);
  if (route === null) return null;
  const row = await readActiveRealmHead(client, { route, id: realmId, at });
  return row ? record(row) : null;
}

/** One head seek at Access's authoritative T, with the native grant branch
 * and no current ban required for protected Realms. Missing and denied resources both return null.
 */
export async function readRealm(
  deps: Pick<RealmDependencies, 'pool' | 'access'> & Partial<CommunityAmbient>,
  actor: Actor,
  realmId: string,
  context: { deadline: number },
): Promise<RealmView | null> {
  return readVisibleRealm(deps, actor, realmId, context, (point) => record(fullHead(point).row));
}

type ObservedRealm = { row: ActiveRealmHead; version: string };
type Identity = NonNullable<Awaited<ReturnType<typeof readIdentity.run>>>;
type Observation = ObservedRealm | Identity;
type Projection = 'head' | 'identity';

function fullHead(point: Observation) {
  if (!('row' in point)) throw realmReadDeniedError();
  return point;
}

function realmIdentity(realmId: string, row: Identity | null) {
  if (
    !row ||
    row.realm_id !== realmId ||
    row.state !== 'active' ||
    (row.visibility !== 'public' && row.visibility !== 'protected') ||
    !row.head_revision_id ||
    row.context_id === undefined ||
    typeof row.realm_version !== 'string' ||
    !/^(0|[1-9]\d{0,18})$/.test(row.realm_version)
  )
    return null;
  return {
    headRevisionId: row.head_revision_id,
    contextId: row.context_id,
    realmVersion: row.realm_version,
    state: row.state,
    visibility: row.visibility,
  };
}

/** The same identity is compared by the authorized reader and the private
 * window. Only the former can grant access to a Realm. */
export function readRealmIdentity(
  deps: Pick<RealmDependencies, 'pool' | 'access'> & Partial<CommunityAmbient>,
  actor: Actor,
  realmId: string,
  context: { deadline: number },
) {
  return readVisibleRealm(
    deps,
    actor,
    realmId,
    context,
    (point) => ('row' in point ? null : realmIdentity(realmId, point)),
    'identity',
  );
}

/** Observe the head and lifecycle on the caller's snapshot. This point supplies no read authority. */
export async function readRealmIdentityAt(client: AccessClient, realmId: string, at: string) {
  const route = routeOf(realmId);
  if (route === null) return null;
  return realmIdentity(realmId, await nativeSourceQuery(client, readIdentity, { route, id: realmId, at }));
}

/** The selected reader needs only the authorized identity and its lifecycle.
 * The publication owner supplies the final authorized title after its own fence. */
export function readRealmAnchor(
  deps: Pick<RealmDependencies, 'pool' | 'access'> & Partial<CommunityAmbient>,
  actor: Actor,
  realmId: string,
  context: { deadline: number },
) {
  return readVisibleRealm(deps, actor, realmId, context, (point) => {
    const { row, version } = fullHead(point);
    return Object.freeze({
      realmId: row.realm_id,
      contextId: row.context_id,
      headRevisionId: row.head_revision_id,
      realmVersion: version,
      address: row.address,
    });
  });
}

async function readVisibleRealm<T>(
  deps: Pick<RealmDependencies, 'pool' | 'access'> & Partial<CommunityAmbient>,
  actor: Actor,
  realmId: string,
  context: { deadline: number },
  project: (point: Observation) => T,
  mode: Projection = 'head',
): Promise<T | null> {
  const route = routeOf(realmId);
  const now = deps.deadlineNow ?? systemCommunityAmbient.deadlineNow;
  if (route === null || !Number.isFinite(context.deadline) || now() >= context.deadline) return null;
  try {
    const readHead = await prepareObservedRealm(deps, actor, { route, id: realmId }, context.deadline, mode);
    return await withBoundedReadConnection(
      deps.pool,
      context.deadline,
      async (client) => {
        const current = await readHead(client);
        return current ? project(current) : null;
      },
      { isUncertainSettledQueryError: () => true },
    );
  } catch (error) {
    if (realmReadDenied(error)) return null;
    throw error;
  }
}

// Access and HTTP problem mapping share this module graph; construct the error only during a read.
const realmReadDenials = new WeakSet<Error>();
function realmReadDeniedError(): ProblemError {
  const error = new ProblemError('not_found');
  realmReadDenials.add(error);
  return error;
}

function realmReadDenied(error: unknown): boolean {
  return (
    (error instanceof Error && realmReadDenials.has(error)) ||
    (error instanceof ProblemError && error.code === 'not_found')
  );
}

/** Boolean Realm-read checks conceal eligibility not_found as a closed miss. */
export async function allowRealmRead(
  check: AccessCheck,
  client: AccessClient,
  time?: AuthoritativeTime,
): Promise<boolean> {
  try {
    return await check(client, time);
  } catch (error) {
    if (realmReadDenied(error)) return false;
    throw error;
  }
}

type BindingRow = Awaited<ReturnType<typeof bindingRead.run>>;

// These projections use the same Realm anchor. A false public floor leaves the
// private grant branch available. A changed lifecycle or a protected ban vetoes both.
function currentHead(projection: Projection) {
  const headOperands = { route: '$1', id: '$2', at: '$3' };
  const binding = projection === 'identity' ? 'head' : 'b';
  const source =
    projection === 'identity'
      ? `SELECT head.*, head.visibility = 'public' AS public_floor
  FROM (${correlateSql(readIdentity, headOperands)}) head`
      : `SELECT head.*, b.realm_version, head.visibility = 'public' AS public_floor
  FROM (${correlateSql(read, headOperands)}) head
  JOIN (${correlateSql(bindingRead, { ...headOperands, subject: 'NULL' })}) b ON b.realm_id = head.realm_id`;
  return `${source}
  WHERE ${binding}.context_id IS NOT DISTINCT FROM $4::uuid AND ${binding}.realm_version = $5::text
    AND CASE WHEN head.visibility = 'protected' AND cardinality($6::uuid[]) > 0 THEN
      NOT EXISTS (${correlateSql(currentReadBan, { route: '$1', realm_id: '$2', at: '$3', account_ids: '$6' })})
      ELSE true END`;
}

const currentIdentity = () => currentHead('identity');
const currentRecord = () => currentHead('head');

function readEligibility(
  identity: Resource,
  observe?: (point: Observation) => void,
  projection?: Projection,
): ResourceEligibility {
  const resource = Object.freeze({ route: identity.route, id: identity.id });
  const native = realmEligibilityAccessWork<{ binding: BindingRow; unmetered: boolean }>(resource);
  return createResourcePublicEligibility({
    resource,
    action: 'realm:read',
    point: projection !== undefined,
    work: native.work,
    async prepare(context) {
      const parameters = { ...resource, at: 'infinity', subject: null };
      if (context.preparePoint) {
        const binding = await context.preparePoint(
          deadlineClient(context.pool, context.deadline),
          bindingRead,
          parameters,
        );
        if (!binding) throw realmReadDeniedError();
        return { unmetered: true, binding };
      }
      return native.prepare(context, async (dispatch) => {
        return {
          unmetered: !context.work,
          binding: await dispatch(
            native.bindingPlan,
            parameters,
            () => bindingRead.run(deadlineClient(context.pool, context.deadline), parameters),
            true,
          ),
        };
      });
    },
    async verify(context) {
      const { client, actor, at, evidence } = context;
      if (context.readPoint) {
        const previous = evidence.binding;
        if (!previous || previous.realm_id !== resource.id) throw realmReadDeniedError();
        const parameters = [
          resource.route,
          resource.id,
          at,
          previous.context_id,
          previous.realm_version,
          realmReadBanAccounts(actor),
        ];
        if (projection === 'identity') {
          const row = await context.readPoint<Identity>(
            memoizedValue(currentIdentity, currentIdentity),
            parameters,
            'identity',
          );
          if (
            !row ||
            row.realm_id !== previous.realm_id ||
            row.context_id !== previous.context_id ||
            row.realm_version !== previous.realm_version
          )
            throw realmReadDeniedError();
          observe?.(row);
          return row.visibility === 'public';
        }
        const row = await context.readPoint<ActiveRealmHead & { realm_version: string }>(
          memoizedValue(currentRecord, currentRecord),
          parameters,
        );
        if (!row) throw realmReadDeniedError();
        observe?.({ row, version: row.realm_version });
        return row.visibility === 'public';
      }
      return native.verify(context, async (dispatch) => {
        const parameters = { ...resource, at };
        const binding = { ...resource, at, subject: null };
        // Only these two points share an instant and snapshot. The earlier binding,
        // independent protected ban and later ACL still have their own observations.
        const compact = !observe && evidence.unmetered && canShareDiscussionReadSnapshot(context);
        const identityOnly = projection === 'identity';
        const row =
          compact || identityOnly
            ? undefined
            : await dispatch(native.realmPlan, parameters, () => readActiveRealmHead(client, parameters));
        const narrow = identityOnly
          ? await dispatch(native.realmPlan, parameters, () => nativeSourceQuery(client, readIdentity, parameters))
          : undefined;
        const policy = compact
          ? await dispatch(native.discussionPlan, binding, () =>
              discussionPolicy.run(
                preparedStatementClient(
                  client,
                  discussionPolicy['~standard'].query.text,
                  'community_discussion_policy_v1',
                ),
                binding,
              ),
            )
          : undefined;
        const current =
          identityOnly || compact
            ? (narrow ?? policy)
            : await dispatch(native.bindingPlan, binding, () => bindingRead.run(client, binding));
        const visibility = (narrow ?? policy ?? row)?.visibility;
        if (
          !visibility ||
          !current ||
          !evidence.binding ||
          // Compare the same three native scalars. A metadata revision is not a lifecycle transition.
          current.realm_id !== evidence.binding.realm_id ||
          current.context_id !== evidence.binding.context_id ||
          current.realm_version !== evidence.binding.realm_version
        )
          throw realmReadDeniedError();
        if (visibility === 'protected' && actor.kind === 'account') {
          // Auth/Access validates the assignment reference. Its principal is a
          // second fixed identity, never an expansion of grants or memberships.
          const accountIds = realmReadBanAccounts(actor);
          const ban = { route: resource.route, realm_id: resource.id, account_ids: accountIds, at };
          if (await dispatch(native.banPlan(accountIds.length), ban, () => currentReadBan.run(client, ban)))
            // A false floor alone would leave independent grants available.
            throw realmReadDeniedError();
        }
        if (row) observe?.({ row, version: current.realm_version });
        if (narrow) observe?.(narrow);
        return visibility === 'public';
      });
    },
  });
}

export function realmReadEligibility(identity: Resource): ResourceEligibility {
  return readEligibility(identity);
}

/** One prepared handle for sequential checks of one exact Realm. Never release the
 * eligibility row before Access has also checked the viewer and any required grant.
 */
export async function prepareRealmHeadRead(
  deps: Pick<RealmDependencies, 'pool' | 'access'>,
  actor: Actor,
  resource: { route: number; id: string },
  deadline: number,
  time?: AuthoritativeTime,
) {
  const readPoint = await prepareObservedRealm(deps, actor, resource, deadline, undefined, time);
  return async (client: AccessClient, at = time): Promise<ActiveRealmHead | null> => {
    const point = await readPoint(client, at);
    return point && fullHead(point).row;
  };
}

/** A members-only audience additionally requires current membership of the viewer and
 * any represented principal, even when the Realm itself is public or readable by grant. */
export async function currentRealmMembers(
  client: AccessClient,
  actor: Actor,
  realmId: string,
  time: AuthoritativeTime,
): Promise<boolean> {
  const route = routeOf(realmId);
  if (route === null || actor.kind !== 'account') return false;
  const accounts = realmReadBanAccounts(actor);
  if (accounts.some((id) => routeOf(id) === null)) return false;
  const point = { route, realm_id: realmId, at: authoritativeTimeValue(time) };
  if (await currentReadBan.run(client, { ...point, account_ids: accounts })) return false;
  for (const account_id of accounts) {
    if (!(await currentMembership.run(client, { ...point, account_id }))) return false;
  }
  return true;
}

async function prepareObservedRealm(
  deps: Pick<RealmDependencies, 'pool' | 'access'>,
  actor: Actor,
  resource: { route: number; id: string },
  deadline: number,
  projection?: Projection,
  time?: AuthoritativeTime,
) {
  let current: Observation | null = null;
  const eligibility = readEligibility(
    resource,
    (observed) => {
      current = observed;
    },
    projection,
  );
  const check = await accessCheck(
    deps.access,
    actor,
    'realm:read',
    { ...resource, eligibility },
    {
      pool: deps.pool,
      deadline,
      ...(time ? { time } : {}),
    },
  );
  return async (client: AccessClient, at?: AuthoritativeTime): Promise<Observation | null> => {
    current = null;
    return (await allowRealmRead(check, client, at)) ? current : null;
  };
}

type RealmViewerResource = import('../access/viewer-actions.ts').ViewerActionResource;

type RealmActionAvailability = Record<string, { 'realm:publish': boolean; 'realm:manage': boolean }>;

function realmViewerRead(
  accounts: readonly string[],
  actions?: RealmActionAvailability,
  joinable?: Set<string>,
): RealmViewerResource['read'] {
  return async (client, ids, at, _time, work) => {
    const dispatch = async () => {
      // A false public floor still admits independent grants. A protected ban
      // must remove the key itself, at the same instant as the exact head.
      const result = await client.query<{
        id: string;
        public: boolean;
        configured: boolean;
        writable: boolean;
        joinable: boolean;
      }>(
        `SELECT row.* FROM unnest($1::integer[], $2::uuid[]) AS wanted(route,id)
       CROSS JOIN LATERAL (
         WITH identity AS MATERIALIZED (
           SELECT h.route, h.realm_id, h.head_revision_id, h.visibility, h.context_id, h.join_policy,
                  h.ownership_state, h.state, h.created_at
           FROM community.realm h
           WHERE h.route = wanted.route AND h.realm_id = wanted.id
           ORDER BY h.route, h.realm_id LIMIT 1
         )
         SELECT h.realm_id AS id, h.visibility = 'public' AS public,
                h.join_policy = 'open' AS joinable, h.context_id IS NOT NULL AS configured, h.ownership_state = 'owned' AS writable
         FROM identity h
         CROSS JOIN LATERAL (
           SELECT r.created_at FROM community.realm_revision r
           WHERE r.route = h.route AND r.realm_id = h.realm_id AND r.revision_id = h.head_revision_id
           ORDER BY r.route, r.realm_id, r.revision_id LIMIT 1
         ) r
         WHERE h.state = 'active'
           AND h.created_at <= $3::timestamptz AND r.created_at <= $3::timestamptz
           AND (h.visibility = 'public' OR NOT EXISTS (
             SELECT 1 FROM unnest($4::uuid[]) AS reader(account_id)
             CROSS JOIN LATERAL (
               SELECT 1 FROM community.realm_ban b
               WHERE b.route = h.route AND b.realm_id = h.realm_id
                 AND b.account_id = reader.account_id AND b.valid @> $3::timestamptz
               LIMIT 1
             ) current_ban
           ))
       ) row`,
        [ids.map((id) => routeOf(id)!), ids, at, accounts],
      );
      if (actions) {
        for (const row of result.rows) {
          if (row.public && row.joinable) joinable?.add(row.id);
          actions[row.id] = {
            'realm:manage': row.writable === true,
            'realm:publish': row.writable === true && row.configured === true,
          };
        }
      }
      return Object.fromEntries(result.rows.map((row) => [row.id, row.public]));
    };
    return work
      ? work.run('community.realm.viewer-resource', viewerActionEligibilityWork(ids, at, accounts), dispatch)
      : dispatch();
  };
}

/** Shared with display-only reads. A missing key vetoes disclosure even with an explicit grant. */
export function realmViewerEligibility(actor: Actor, actions?: RealmActionAvailability) {
  return realmViewerRead(realmReadBanAccounts(actor), actions);
}

export const realmViewerActionResource: RealmViewerResource = {
  readAction: 'realm:read',
  // Public discovery uses the anonymous floor directly. Viewer batches
  // prepare the authenticated identities before acquiring their snapshot.
  read: realmViewerRead([]),
  async prepare({ actor }) {
    const actions: RealmActionAvailability = {};
    const joinable = new Set<string>();
    return {
      readAction: 'realm:read',
      read: realmViewerRead(realmReadBanAccounts(actor), actions, joinable),
      // Leave, requests and invitation decisions also use realm:join.
      operationAvailable: (id, operation) => operation !== 'realm.join' || joinable.has(id),
      async actionAvailability() {
        return actions;
      },
    };
  },
};
