import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import {
  resourceAuthorization,
  accessCommandAttempt,
  accessCheck,
  subjectReadEligibility,
  deadlineClient,
} from './domain-ports.ts';
import { deriveAccess } from '../access/derived-access.ts';
import { GrantDeniedError } from '../access/resource-access-errors.ts';
import {
  AccessUnavailableError,
  CommandUnavailableError,
  classifyUnavailability,
  throwAccessUnavailable,
} from '../access/unavailable.ts';
import {
  authoritativeTimeValue,
  principalCommandIdentity,
  mintReadTime,
  runCommand,
  type AuthoritativeTime,
} from '../command/command.ts';
import { withBoundedReadConnection, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import type { AccessCheck, AccessClient, Actor, Resource } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { RealmDependencies } from './realm.ts';
import { readRealmAddress } from './realm-address.ts';
import type { CommunityAmbient } from './ambient.ts';
import { allowRealmRead, prepareRealmHeadRead, readRealmAnchor, realmReadEligibility } from './realm-read.ts';
import { readContainerBinding, revalidateContainerBinding, type ContainerBinding } from './container-lifecycle.ts';
import { realmGovernanceAuthorization } from './realm-governance.ts';
import type { RealmCategory } from './realm-categories.ts';
import { writePublicationDecision } from './publication-decision.ts';
import realmActive from './publication-realm.sql';
import pageHeads from './publication-page.sql';
import readHead from './publication-read.sql';

export type PublicationDependencies = RealmDependencies & CommunityAmbient;
export type PublicationContext = Readonly<{ idempotencyKey: string; deadline: number }>;
export type PublicationReadContext = Readonly<{ actor: Actor; deadline: number; languages?: readonly string[] }>;
export type PublicationInput = Readonly<{ realmId: string; subjectId: string; expectedHead?: string }>;
export type PublicationVerdict = 'adopt' | 'reject' | 'withdraw';
export type PublicationResult = Readonly<{
  publicationId: string;
  realmId: string;
  subjectId: string;
  verdict: PublicationVerdict;
  predecessor: string | null;
  /** Semantic subject point reads expose no revision id, so this stays null. */
  subjectRevisionId: null;
  publishedAt: string;
}>;
export type PublicationHead = Readonly<{
  realmId: string;
  subjectId: string;
  publicationId: string;
  verdict: 'adopt';
  subjectRevisionId: null;
  publishedAt: string;
}>;
export type PublicationPage = Readonly<{ items: readonly PublicationHead[]; next: string | null }>;
export type PublicationQuery = Readonly<{ cursor?: string; limit?: number }>;
/** Trusted composition handle. The raw window and its cursor are selected once;
 * current() checks those exact heads without selecting another window.
 */
export type PublicationSelection = Readonly<{
  page: PublicationPage;
  current: () => Promise<boolean>;
}>;

const PAGE = { default: 20, max: 100 } as const;
const LIST = 'community.publication.list';
const FIRST_AT = 'infinity';
const FIRST_SUBJECT = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
const PUBLISHED_AT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/;

type Statement = { sql: string; params: readonly string[]; '~reylo': { input: object; element: object } };
type PageRow = { subjectId: string; publicationId: string; publishedAt: string };
type HeadRow = { publicationId: string; publishedAt: string };

export class PublicationConflictError extends Error {
  constructor() {
    super('Publication head has changed');
    this.name = 'PublicationConflictError';
  }
}
export class PublicationOccupiedSlotError extends PublicationConflictError {
  constructor() {
    super();
    this.message = 'Publication slot is already occupied';
    this.name = 'PublicationOccupiedSlotError';
  }
}
export class PublicationInputError extends Error {
  constructor() {
    super('Invalid publication identity');
    this.name = 'PublicationInputError';
  }
}
export class PublicationCursorError extends Error {
  readonly reason: 'expired' | 'invalid' | 'stale';
  constructor(reason: 'expired' | 'invalid' | 'stale') {
    super(`Publication cursor is ${reason}`);
    this.name = 'PublicationCursorError';
    this.reason = reason;
  }
}

function account(actor: Actor) {
  if (actor.kind !== 'account') throw new GrantDeniedError();
  return actor;
}
function ring(routeKey: Uint8Array): KeyRing {
  if (routeKey.byteLength < 32) throw new PublicationInputError();
  return { current: 1, keys: new Map([[1, routeKey]]) };
}
function open(deadline: number, now: () => number): boolean {
  return Number.isFinite(deadline) && now() < deadline;
}
function boundedReadOptions() {
  const uncertain = (error: unknown) => {
    const reason = classifyUnavailability(error);
    return reason === 'deadline' || reason === 'overloaded';
  };
  return {
    deadlineError: () => new AccessUnavailableError('deadline'),
    mapError(error: unknown) {
      if (error instanceof CommandUnavailableError) return error;
      try {
        throwAccessUnavailable(error);
      } catch (mapped) {
        return mapped;
      }
      return error;
    },
    isUncertainError: uncertain,
    isUncertainSettledQueryError: () => true,
    isUncertainWorkError: uncertain,
  };
}
async function rows<S extends Statement>(client: AccessClient, statement: S, input: S['~reylo']['input']) {
  const values = statement.params.map((name) => input[name as keyof typeof input]);
  const result = await client.query<S['~reylo']['element']>(statement.sql, values);
  return result.rows;
}
async function snapshot<T>(
  pool: PublicationDependencies['pool'],
  deadline: number,
  work: (client: AccessClient) => Promise<T>,
) {
  return withBoundedReadOnlyTransaction(
    pool,
    deadline,
    async (raw) => {
      const client = raw as AccessClient;
      await client.query("SET LOCAL statement_timeout = '3000ms'");
      return work(client);
    },
    boundedReadOptions(),
  );
}

/** Subject evidence is prepared before the snapshot. A held pool connection cannot
 * prepare another check: withConnection refuses a nested checkout.
 */
function subjectResource(subjectId: string): Resource {
  const route = routeOf(subjectId);
  if (route === null) throw new PublicationInputError();
  const identity = { route, id: subjectId };
  return { ...identity, eligibility: subjectReadEligibility(identity) };
}
async function prepareSubject(deps: PublicationDependencies, actor: Actor, subjectId: string, deadline: number) {
  return accessCheck(deps.access, actor, 'subject:read', subjectResource(subjectId), {
    pool: deps.pool,
    deadline,
  });
}
async function prepareRealm(deps: PublicationDependencies, actor: Actor, realmId: string, deadline: number) {
  const route = routeOf(realmId);
  if (route === null) return null;
  const identity = { route, id: realmId };
  return accessCheck(
    deps.access,
    actor,
    'realm:read',
    { ...identity, eligibility: realmReadEligibility(identity) },
    { pool: deps.pool, deadline },
  );
}

function view(realmId: string, subjectId: string, publicationId: string, publishedAt: string): PublicationHead {
  return { realmId, subjectId, publicationId, verdict: 'adopt', subjectRevisionId: null, publishedAt };
}

async function page(
  client: AccessClient,
  route: number,
  realmId: string,
  afterAt: string,
  afterSubject: string,
  limit: number,
) {
  return rows(client, pageHeads, {
    route,
    realm: realmId,
    after_at: afterAt,
    after_subject: afterSubject,
    limit,
  });
}

export async function publish(
  deps: PublicationDependencies,
  actor: Actor,
  input: PublicationInput,
  context: PublicationContext,
) {
  return decide(deps, actor, input, context, 'adopt');
}
export async function withdraw(
  deps: PublicationDependencies,
  actor: Actor,
  input: PublicationInput,
  context: PublicationContext,
) {
  return decide(deps, actor, input, context, 'withdraw');
}
export async function reject(
  deps: PublicationDependencies,
  actor: Actor,
  input: PublicationInput,
  context: PublicationContext,
) {
  return decide(deps, actor, input, context, 'reject');
}

/** Compose the Realm governance lock and exact original Subject read for publication commands. */
export function publicationAuthorization(
  deps: PublicationDependencies,
  actor: Actor,
  input: PublicationInput,
  context: PublicationContext,
  realmRoute: number,
) {
  const subject = subjectResource(input.subjectId);
  const checks = new WeakMap<AuthoritativeTime, AccessCheck>();
  const wrapped = deriveAccess(deps.access, {
    async prepare(preparedActor, action, resource, preparedContext) {
      const attempt = accessCommandAttempt(preparedContext);
      if (!attempt) throw new GrantDeniedError();
      const primary = await deps.access.prepare?.(preparedActor, action, resource, preparedContext);
      // The same live attempt caches one admission for the Realm and the subject.
      checks.set(attempt.time, await accessCheck(deps.access, preparedActor, 'subject:read', subject, preparedContext));
      return primary;
    },
  });
  const authorization = resourceAuthorization({
    access: wrapped,
    actor,
    action: 'realm:publish',
    anchor: {
      resource: { route: realmRoute, id: input.realmId },
      async validate(client, time) {
        const row = await realmActive.run(client, {
          route: realmRoute,
          id: input.realmId,
          at: authoritativeTimeValue(time),
        });
        const subjectCheck = checks.get(time);
        return !!row && !!subjectCheck && subjectCheck(client, time);
      },
    },
    context: { pool: deps.pool, deadline: context.deadline, partition: partitionOf(realmRoute) },
  });
  return realmGovernanceAuthorization(authorization, { route: realmRoute, id: input.realmId });
}

function decide(
  deps: PublicationDependencies,
  actor: Actor,
  input: PublicationInput,
  context: PublicationContext,
  verdict: PublicationVerdict,
) {
  const author = account(actor);
  if (!open(context.deadline, deps.deadlineNow)) throw new GrantDeniedError();
  const realmRoute = routeOf(input.realmId);
  const subjectRoute = routeOf(input.subjectId);
  if (realmRoute === null || subjectRoute === null) throw new PublicationInputError();
  const expected = input.expectedHead === undefined ? null : input.expectedHead;
  if (expected !== null && routeOf(expected) !== realmRoute) throw new PublicationInputError();
  const body = {
    realmId: input.realmId,
    subjectId: input.subjectId,
    expectedHead: expected,
    verdict,
  };
  const publicationId = newId(realmRoute);
  const identity = principalCommandIdentity(author);
  return runCommand(
    deps.pool,
    {
      ...identity,
      partition: partitionOf(realmRoute),
      deadline: context.deadline,
      clock: deps.clock,
      receipt: {
        kind: `community.publication.${verdict === 'adopt' ? 'publish' : verdict}`,
        key: context.idempotencyKey,
        digest: createHash('sha256')
          .update(canonicalize([identity, verdict, body])!)
          .digest(),
      },
      authorization: publicationAuthorization(deps, actor, input, context, realmRoute),
    },
    async (tx, command) => {
      const result = await writePublicationDecision(tx, {
        realmRoute,
        publicationId,
        realmId: input.realmId,
        subjectId: input.subjectId,
        verdict,
        expected,
        accountId: author.accountId,
        at: authoritativeTimeValue(command.time),
        recordedTransactionId: author.requestedBy === null ? command.transactionId : null,
      });
      if ('conflict' in result) {
        if (result.conflict === 'head' && expected === null) throw new PublicationOccupiedSlotError();
        throw new PublicationConflictError();
      }
      return result;
    },
  );
}

export async function readPublication(
  deps: PublicationDependencies,
  realmId: string,
  subjectId: string,
  context: PublicationReadContext,
): Promise<PublicationHead | null> {
  return (await readAdoptedRealm(deps, realmId, subjectId, context))?.publication ?? null;
}

/** Read the publication and its Realm title under the same native disclosure checks.
 * An observed title cannot escape before the final Realm and publication fences.
 */
export async function readAdoptedRealm(
  deps: PublicationDependencies,
  realmId: string,
  subjectId: string,
  context: PublicationReadContext,
) {
  const result = await observePublication(deps, realmId, subjectId, context);
  return result.state === 'current' && result.publication
    ? {
        publication: result.publication,
        title: result.title,
        visibility: result.visibility,
        realmHead: result.binding.realmHead,
      }
    : null;
}

type RealmAnchor = NonNullable<Awaited<ReturnType<typeof readRealmAnchor>>>;
type PublicationObservation =
  | { state: 'concealed' }
  | { state: 'changed' }
  | {
      state: 'current';
      binding: ContainerBinding;
      title: string;
      visibility: 'public' | 'protected';
      address?: string;
      publication: PublicationHead | null;
    };

/** Only this ordered reader can classify a genuine empty adoption for a selected page.
 * Authorize the Realm before looking up any publication, including on the closing read. */
export async function readPagePublication(
  deps: PublicationDependencies,
  realmId: string,
  subjectId: string,
  context: PublicationReadContext,
): Promise<PublicationObservation> {
  const anchor = await readRealmAnchor(deps, context.actor, realmId, context);
  if (!anchor || anchor.contextId === null) return { state: 'concealed' };
  return observePublication(deps, realmId, subjectId, context, anchor);
}

async function observePublication(
  deps: PublicationDependencies,
  realmId: string,
  subjectId: string,
  context: PublicationReadContext,
  anchor?: RealmAnchor,
): Promise<PublicationObservation> {
  const route = routeOf(realmId);
  if (route === null || routeOf(subjectId) === null || !open(context.deadline, deps.deadlineNow))
    return { state: 'concealed' };
  const realmHead = await prepareRealmHeadRead(deps, context.actor, { route, id: realmId }, context.deadline);
  const before = await withBoundedReadConnection(
    deps.pool,
    context.deadline,
    async (raw) => {
      const client = raw as AccessClient;
      const at = await mintReadTime(client, deps.clock);
      return readContainerBinding(client, { realmId, subjectId, at });
    },
    boundedReadOptions(),
  );
  if (!before || before.contextId === null) return { state: 'concealed' };
  let publication: PublicationHead | null = null;
  if (before.publicationId !== null) {
    const subjectCheck = await prepareSubject(deps, context.actor, subjectId, context.deadline);
    const result = await snapshot(deps.pool, context.deadline, async (client) => {
      if (!(await realmHead(client))) return 'concealed' as const;
      const head = await readHead.run(client, { route, realm: realmId, subject: subjectId });
      if (!head?.publishedAt) return 'changed' as const;
      if (!(await allowRealmRead(subjectCheck, client))) return 'concealed' as const;
      return view(realmId, subjectId, head.publicationId, head.publishedAt);
    });
    if (result === 'concealed') return { state: 'concealed' };
    if (result === 'changed' || result.publicationId !== before.publicationId) return { state: 'changed' };
    publication = result;
  } else if (!anchor) return { state: 'concealed' };

  // Release the origin snapshot first. A selected null also requires a current
  // Realm grant, ban check and the exact still-empty publication binding.
  return withBoundedReadConnection(
    deps.pool,
    context.deadline,
    async (raw): Promise<PublicationObservation> => {
      const client = raw as AccessClient;
      // A revision can name an address whose independent claim has not become active.
      const address = publication && anchor?.address;
      const claim = address ? await readRealmAddress(deadlineClient(client, context.deadline), address) : null;
      const at = await mintReadTime(client, deps.clock);
      const current = await realmHead(client, at);
      if (!current || current.context_id === null) return { state: 'concealed' };
      if (
        current.head_revision_id !== before.realmHead ||
        current.context_id !== before.contextId ||
        !(await revalidateContainerBinding(client, before, at)) ||
        (anchor &&
          (anchor.realmId !== before.realmId ||
            anchor.contextId !== before.contextId ||
            anchor.headRevisionId !== before.realmHead ||
            anchor.realmVersion !== before.realmVersion))
      )
        return { state: 'changed' };
      return {
        state: 'current',
        binding: before,
        title: current.title,
        visibility: current.visibility === 'public' ? 'public' : 'protected',
        ...(address && claim?.realmId === realmId && current.address === address ? { address } : {}),
        publication,
      };
    },
    boundedReadOptions(),
  );
}

export async function listPublications(
  deps: PublicationDependencies,
  realmId: string,
  context: PublicationReadContext,
  query: PublicationQuery = {},
): Promise<PublicationPage | null> {
  const selection = await preparePublicationPage(deps, realmId, context, query);
  return selection && (await selection.current()) ? selection.page : null;
}

/** Release the origin connection before a consumer hydrates selected Subjects.
 * The consumer must call current() after hydration and withhold the entire
 * observation when it fails. A replacement head cannot reuse the old summary.
 */
export async function preparePublicationPage(
  deps: PublicationDependencies,
  realmId: string,
  context: PublicationReadContext,
  query: PublicationQuery = {},
  category?: RealmCategory,
): Promise<PublicationSelection | null> {
  const route = routeOf(realmId);
  if (route === null || !open(context.deadline, deps.deadlineNow)) return null;
  const limit = query.limit === undefined ? PAGE.default : query.limit;
  if (!Number.isInteger(limit) || limit < 1 || limit > PAGE.max) throw new RangeError('Page limit must be 1 to 100');
  const binding: CursorBinding = {
    operation: LIST,
    parameters: {
      realmId,
      limit,
      viewer: context.actor.kind === 'account' ? context.actor.accountId : 'anonymous',
    },
  };
  // Category windows can advance past an undisclosed Subject. Keep its seek key encrypted.
  const categoryBinding: ListCursorBinding | undefined =
    category === undefined
      ? undefined
      : {
          route: 'community.publication.category',
          viewer: context.actor.kind === 'account' ? context.actor.accountId : null,
          query: { realmId, category, limit },
        };
  let afterAt = FIRST_AT;
  let afterSubject = FIRST_SUBJECT;
  let cursorEpoch: number | null = null;
  if (query.cursor !== undefined) {
    const decoded = categoryBinding
      ? await decodeListCursor(ring(deps.routeKey), categoryBinding, query.cursor, deps.clock())
      : decodeCursor(ring(deps.routeKey), binding, query.cursor);
    if (!decoded.ok) throw new PublicationCursorError(decoded.reason);
    const [at, subject] = decoded.after;
    if (
      decoded.after.length !== 2 ||
      typeof at !== 'string' ||
      typeof subject !== 'string' ||
      !PUBLISHED_AT.test(at) ||
      routeOf(subject) === null
    )
      throw new PublicationCursorError('invalid');
    afterAt = at;
    afterSubject = subject;
    cursorEpoch = decoded.epoch;
  }
  const realmCheck = await prepareRealm(deps, context.actor, realmId, context.deadline);
  if (!realmCheck) return null;
  const before = await withBoundedReadConnection(
    deps.pool,
    context.deadline,
    async (raw) => {
      const client = raw as AccessClient;
      const at = await mintReadTime(client, deps.clock);
      return readContainerBinding(client, { realmId, at });
    },
    boundedReadOptions(),
  );
  if (!before || (before.contextId === null && category !== undefined)) return null;
  // A social-only Realm has no catalogue. Preserve Realm admission, cursor and
  // final head checks even for an empty list, without selecting Subject keys.
  const fetched =
    before.contextId === null
      ? []
      : await withBoundedReadConnection(
          deps.pool,
          context.deadline,
          (client) => page(client as AccessClient, route, realmId, afterAt, afterSubject, limit + 1),
          boundedReadOptions(),
        );
  const window = (fetched as PageRow[]).slice(0, limit);
  const more = fetched.length > limit;
  const subjects = new Map<string, AccessCheck>();
  for (const row of window)
    subjects.set(row.subjectId, await prepareSubject(deps, context.actor, row.subjectId, context.deadline));
  const result = await snapshot(deps.pool, context.deadline, async (client) => {
    const partition = await readPartition(client, partitionOf(route));
    if (!partition || !(await allowRealmRead(realmCheck, client))) return null;
    if (cursorEpoch !== null && cursorEpoch !== partition.epoch) throw new PublicationCursorError('stale');
    const items: PublicationHead[] = [];
    for (const row of window) {
      const head = (await readHead.run(client, { route, realm: realmId, subject: row.subjectId })) as HeadRow | null;
      const subjectCheck = subjects.get(row.subjectId);
      if (
        !head ||
        head.publicationId !== row.publicationId ||
        !subjectCheck ||
        !(await allowRealmRead(subjectCheck, client))
      )
        continue;
      items.push(view(realmId, row.subjectId, head.publicationId, head.publishedAt));
    }
    const last = window.at(-1);
    let next = null;
    if (more && last) {
      const position = { epoch: partition.epoch, after: [last.publishedAt, last.subjectId] };
      next = categoryBinding
        ? await encodeListCursor(ring(deps.routeKey), categoryBinding, position, deps.clock())
        : encodeCursor(ring(deps.routeKey), binding, position);
    }
    return { items, next };
  });
  if (!result) return null;
  return {
    page: result,
    async current() {
      // Preparation can address other homes. Never perform it while holding
      // the publication connection, including with a one-connection pool.
      const finalRealm = await prepareRealm(deps, context.actor, realmId, context.deadline);
      if (!finalRealm) return false;
      const finalSubjects = new Map<string, AccessCheck>();
      for (const item of result.items)
        finalSubjects.set(item.subjectId, await prepareSubject(deps, context.actor, item.subjectId, context.deadline));
      return withBoundedReadConnection(
        deps.pool,
        context.deadline,
        async (raw) => {
          const client = raw as AccessClient;
          const at = await mintReadTime(client, deps.clock);
          // Exact selected keys, never a second page or a publication-history scan.
          for (const item of result.items) {
            const head = await readHead.run(client, { route, realm: realmId, subject: item.subjectId });
            if (
              head?.publicationId !== item.publicationId ||
              !(await allowRealmRead(finalSubjects.get(item.subjectId)!, client, at))
            )
              return false;
          }
          return (
            (await allowRealmRead(finalRealm, client, at)) && (await revalidateContainerBinding(client, before, at))
          );
        },
        boundedReadOptions(),
      );
    },
  };
}
