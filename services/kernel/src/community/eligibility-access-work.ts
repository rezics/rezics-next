import type {
  ResourceEligibilityOptions,
  ResourceEligibilityPrepareContext,
  ResourceEligibilityVerifyContext,
} from '../access/eligibility.ts';
import { ACCESS_WORK_AXES, EMPTY_ACCESS_WORK, type AccessWork } from '../access/work.ts';
import type { Actor, Resource } from '../request/access.ts';
import { routeOf } from '../route/route.ts';

const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value) ?? 'null');
const uuid = 'x'.repeat(36);
// Same native timestamp text envelope as Access; bigint lifecycle versions have
// at most 19 decimal digits. JSON escaping takes at most six bytes per character.
const timestamp = 'x'.repeat(64);
const text = (characters: number) => '\u0001'.repeat(characters);
const bindingProjection = {
  realm_id: uuid,
  context_id: uuid,
  head_revision_id: uuid,
  realm_version: '9'.repeat(19),
  publication_id: null,
};
const realmProjection = {
  address: 'a'.repeat(64),
  realm_id: uuid,
  visibility: 'protected',
  context_id: uuid,
  state: 'active',
  head_revision_id: uuid,
  created_at: timestamp,
  creator: uuid,
  ownership_state: 'orphaned',
  orphaned_at: timestamp,
  claim_eligible_at: timestamp,
  predecessor: uuid,
  title: text(1024),
  summary: text(4096),
  public_description: text(1024),
  discoverability: 'unlisted',
  join_policy: 'approval_required',
  votes: { upvote: -1, downvote: -1, like: -1, love: -1, laugh: -1, insightful: -1, sad: -1 },
  presentation: { avatarMediaId: uuid, bannerMediaId: uuid, rules: { postId: uuid, revisionId: uuid } },
  app_ids: [uuid, uuid, uuid, uuid],
  revision_created_at: timestamp,
  author: uuid,
  inserted_here: false,
};

type Plan = Readonly<{ keys: number; rows: number; projection: unknown }>;
/** Explicit native plans, not returned row counts or SQL classification.
 *
 * realm-read.sql: two unique candidates, plus input, materialized identity,
 * outer input cross product, head join and projection: 2 + 5 = 7.
 * container-lifecycle-binding.sql: one Realm key and one projection. The
 * null Subject always used here prevents any publication head probe.
 * read-ban-current.sql: n <= 2 unique temporal keys at T, n filter candidates,
 * one projection and one LIMIT output: 2n + 2. The temporal primary key excludes
 * ended episodes. No result, including an empty seek, refunds these rows.
 *
 * Each dispatch also charges its query point; prepare includes the pool wait.
 * These projections follow schema.sql's UUIDs, enums, bigint, title/summary,
 * address grammar and realm_votes_allowed, realm_presentation_allowed and
 * realm_app_ids_allowed constraints.
 */
export const realmPlan: Plan = { keys: 2, rows: 7, projection: realmProjection };
const bindingPlan: Plan = { keys: 1, rows: 2, projection: bindingProjection };
// Unmetered discussion eligibility reads the two exact head keys with a null Subject.
// Metered owner work always retains the two separately admitted statements.
const discussionPlan: Plan = {
  keys: 2,
  rows: 7,
  projection: {
    realm_id: uuid,
    context_id: uuid,
    realm_version: '9'.repeat(19),
    visibility: 'protected',
    publication_id: null,
  },
};
const banPlan = (accounts: number): Plan => ({ keys: accounts, rows: 2 * accounts + 2, projection: { banned: true } });

function planWork(plan: Plan, parameters: unknown, pool = false): AccessWork {
  return {
    keys: plan.keys,
    points: plan.keys + 1 + Number(pool),
    witnesses: 0,
    rows: plan.rows,
    bytes: bytes(parameters) + bytes(plan.projection),
    emptySeeks: 1,
  };
}
function sum(values: readonly AccessWork[]): AccessWork {
  return Object.fromEntries(
    ACCESS_WORK_AXES.map((axis) => [axis, values.reduce((total, value) => total + value[axis], 0)]),
  ) as AccessWork;
}
function validIdentity(resource: Pick<Resource, 'route' | 'id'>): boolean {
  return routeOf(resource.id) === resource.route;
}
function validTime(at: string): boolean {
  return typeof at === 'string' && Buffer.byteLength(at) <= 64 && Number.isFinite(Date.parse(at));
}

/** The same fixed actor/principal pair used by the native protected-read check. */
export function realmReadBanAccounts(actor: Actor): string[] {
  if (actor.kind !== 'account') return [];
  const principal = actor.requestedBy?.split(':')[3];
  return [...new Set([actor.accountId, ...(principal ? [principal] : [])])];
}

type Prepare = ResourceEligibilityPrepareContext;
type Verify<E> = ResourceEligibilityVerifyContext<E>;
type Receipt = Readonly<{ result: WeakRef<object> | boolean | null | undefined; work: AccessWork }>;
type NativeRead = <T>(plan: Plan, parameters: unknown, dispatch: () => Promise<T>, pool?: boolean) => Promise<T>;

/** Private callback receipt plumbing for these three native eligibility owners.
 * Each callback explicitly names its dispatched plan. Receipts retain no row,
 * actor or permission, are consumed synchronously, and cannot move to another
 * context/result. Failure/timeout has no completed receipt: Access retains the
 * entire admitted envelope. There is no second admission sink here.
 */
function receipts<E extends object | null, V = E>(bounds: {
  prepare(context: Prepare): AccessWork | undefined;
  verify(context: Verify<V>): AccessWork | undefined;
}) {
  const completed = new WeakMap<object, Receipt>();
  const invoked = new WeakSet<object>();
  async function run<C extends object, R extends object | boolean | null | undefined>(
    context: C,
    callback: (read: NativeRead) => Promise<R>,
  ): Promise<R> {
    // Reusing a callback context must never overwrite an earlier invocation's receipt.
    if (invoked.has(context)) throw new Error('Community eligibility context already invoked');
    invoked.add(context);
    const dispatched: AccessWork[] = [];
    const result = await callback(async (plan, parameters, dispatch, pool) => {
      const work = planWork(plan, parameters, pool);
      const index = dispatched.push(work) - 1;
      const result = await dispatch();
      dispatched[index] = {
        ...work,
        bytes: bytes(parameters) + bytes(result),
        emptySeeks: result === null || result === undefined ? 1 : 0,
      };
      return result;
    });
    completed.set(context, {
      result: typeof result === 'object' && result !== null ? new WeakRef(result) : result,
      work: sum(dispatched),
    });
    return result;
  }
  function actual(context: object, result: unknown): AccessWork | undefined {
    const receipt = completed.get(context);
    completed.delete(context);
    const expected = receipt?.result instanceof WeakRef ? receipt.result.deref() : receipt?.result;
    return receipt && Object.is(expected, result) ? receipt.work : undefined;
  }
  const work = {
    prepare: { bound: bounds.prepare, actual: (context: Prepare, result: E) => actual(context, result) },
    verify: { bound: bounds.verify, actual: (context: Verify<V>, result: boolean) => actual(context, result) },
  } satisfies {
    prepare: NonNullable<ResourceEligibilityOptions<E>['work']>['prepare'];
    verify: NonNullable<ResourceEligibilityOptions<V>['work']>['verify'];
  };
  return {
    work,
    prepare: (context: Prepare, callback: (read: NativeRead) => Promise<E>) => run(context, callback),
    verify: (context: Verify<V>, callback: (read: NativeRead) => Promise<boolean>) => run(context, callback),
  };
}

export function realmEligibilityAccessWork<E extends object>(resource: Pick<Resource, 'route' | 'id'>) {
  return {
    ...receipts<E>({
      prepare: () =>
        validIdentity(resource)
          ? planWork(bindingPlan, { ...resource, at: 'infinity', subject: null }, true)
          : undefined,
      verify: ({ actor, at }) => {
        if (!validIdentity(resource) || !validTime(at)) return undefined;
        const accounts = realmReadBanAccounts(actor);
        return sum([
          planWork(realmPlan, { ...resource, at }),
          planWork(bindingPlan, { ...resource, at, subject: null }),
          ...(accounts.length
            ? [
                planWork(banPlan(accounts.length), {
                  route: resource.route,
                  realm_id: resource.id,
                  account_ids: accounts,
                  at,
                }),
              ]
            : []),
        ]);
      },
    }),
    realmPlan,
    discussionPlan,
    bindingPlan,
    banPlan,
  };
}

export function participationEligibilityAccessWork<E extends object>(resource: Pick<Resource, 'route' | 'id'>) {
  return {
    ...receipts<E>({
      // Identity construction dispatches nothing; there is no native evidence read.
      prepare: () => EMPTY_ACCESS_WORK,
      verify: ({ at }) =>
        validIdentity(resource) && validTime(at) ? planWork(realmPlan, { ...resource, at }) : undefined,
    }),
    realmPlan,
  };
}

/** One batch dispatch. Each Realm reserves its unnest row, two point
 * candidates and their limits, two subquery outputs and two joins.
 * For each of at most two readers, reserve the unnest row, a temporal-key
 * candidate, LIMIT output and lateral join row. A hit may short-circuit the
 * remaining probes. Negative lookups still consume their full envelope. */
export function viewerActionEligibilityWork(
  ids: readonly string[],
  at: string,
  accounts: readonly string[],
): AccessWork {
  const banKeys = ids.length * accounts.length;
  const keys = 2 * ids.length + banKeys;
  return Object.freeze({
    keys,
    points: keys + 1,
    rows: 9 * ids.length + 4 * banKeys,
    witnesses: 0,
    emptySeeks: 1 + banKeys,
    bytes:
      bytes([ids.map((id) => routeOf(id)!), ids, at, accounts]) +
      2 +
      ids.length * (bytes({ id: uuid, public: false, configured: false, writable: false, joinable: false }) + 1),
  });
}
