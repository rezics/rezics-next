import { appendSql, correlateSql, sqlParameter } from '../database/pg-parameters.ts';
import { ordinaryPermissionPoint, withCompiledPermissionChecks } from '../access/permission.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import { currentReadSnapshot } from './read.ts';
import readSubjectIdentity from './read-subject-identity.sql';
import {
  globalReadPreparation,
  installBookGlobalRead,
  retainGlobalReadPreparation,
} from '../access/global-read-preparation.ts';
import { canObserveGuestSearchGroups, PlatformClosedError } from '../access/gates/admission.ts';
import { accessEvidenceDeadline } from '../access/evidence-deadline.ts';
import openingAdmission from '../access/gates/opening-admission.sql';
import { withManagementReadConnection } from '../access/management-read-connection.ts';
import { createResourcePublicEligibility, type ResourceEligibility } from '../access/eligibility.ts';
import type {
  ResourceEligibilityPrepareContext,
  ResourceEligibilityVerifyContext,
} from '../access/public-eligibility.ts';
import { addAccessWork, EMPTY_ACCESS_WORK, type AccessWork, type AccessWorkProducer } from '../access/work.ts';
import {
  AccessUnavailableError,
  classifyUnavailability,
  requireAccessDeadline,
  throwAccessUnavailable,
} from '../access/unavailable.ts';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { nativeQueryValues, nativeSourceQuery, preparedStatementClient } from '../database/native-source-query.ts';
import { hasPretransactionReadSession, hasQueryAccounting, withBoundedReadConnection } from '../database/pool.ts';
import {
  prepareReadDecisions,
  type Access,
  type AccessCheck,
  type AccessClient,
  type AccessContext,
  type Actor,
  type ReadDecisionEligibility,
  type Resource,
} from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import contextPublicExists from './context-public-exists.sql';
import {
  bindBookDetailCheck,
  bookDetailObservation,
  bindSubjectDetailPermissionClock,
  captureSubjectDetailPermissionClock,
  withSubjectDetailPermissionClock,
  type SubjectDetailPermissionClock,
} from '../access/subject-detail-permission-clock.ts';
import { memoizedValue } from '../memoized.ts';
import contextPublicEvidence from './context-public-evidence.sql';
import { standardQuestionPreparation, type StandardQuestionValidator } from './standard-question-preparation.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import detailEligibility from './detail-eligibility.sql';
import subjectPublicEvidence from './scope-leaf-evidence-eligibility.sql';
import readSubjectRelatedStates from './read-subject-related-states.sql';

export function prepareSubjectReadDecisions(deps: { access: Access; actor: Actor; pool: Pool; deadline: number }) {
  const { access, actor, pool, deadline } = deps;
  return prepareReadDecisions(access, { actor, actions: new Set(['subject:read']), context: { pool, deadline } });
}

const bytes = (value: unknown): number => Buffer.byteLength(JSON.stringify(value) ?? 'null');
type Identity = { route: number; id: string };
// Both SQL parameter names (subject_id and context_id) have the same UTF-8 size.
const parameterBytes = (identity: Identity): number => bytes({ route: identity.route, subject_id: identity.id });
/** Execute only the declared point plan. The typed run() convenience wrapper can
 * dispatch catalogue freshness reads, which have no place in a reserved receipt.
 */
async function point<I extends Record<string, unknown>, R extends QueryResultRow>(
  client: Pick<PoolClient, 'query'>,
  statement: { sql: string; params: readonly string[]; '~reylo': { input: I; element: R } },
  input: I,
): Promise<R | null> {
  return (
    (
      await client.query<R>(
        statement.sql,
        statement.params.map((name) => input[name]),
      )
    ).rows[0] ?? null
  );
}
type PublicState = { visibility: string; security_revision: string } | null;
type Prepare = ResourceEligibilityPrepareContext;
type Verify<E> = ResourceEligibilityVerifyContext<E>;

/** Access's unavailable reasons also describe deadline and transport failures
 * from this finite native checkout. A settled server rejection leaves the client
 * usable; client-side timeout and connection failures do not.
 */
function eligibilityReadOptions(deadline: number) {
  return {
    deadlineError: () => new AccessUnavailableError('deadline'),
    mapError(error: unknown) {
      throwAccessUnavailable(error, deadline);
      return error;
    },
    isUncertainSettledQueryError(error: unknown) {
      const reason = classifyUnavailability(error);
      return reason === 'deadline' || reason === 'overloaded';
    },
  };
}

/** One exact primary-key probe, including an empty probe. No history or payload
 * ranges enter these plans. Prepare additionally acquires and releases one pool
 * connection; verify uses the supplied resource connection. Native examined work
 * is the dispatched point plan, never the count of returned rows.
 */
function pointWork(identity: Identity, projectionBytes: number, checkout: boolean): AccessWork {
  return {
    keys: 1,
    points: checkout ? 2 : 1,
    witnesses: 0,
    rows: 1,
    bytes: parameterBytes(identity) + projectionBytes,
    emptySeeks: 1,
  };
}

/** Receipts belong to the exact callback invocation, including branches that
 * dispatch nothing. Access reserves the declaration before calling run. A failed
 * callback has no successful receipt and Access burns its reserved bound.
 */
function measured<C extends object, R>(
  bound: (context: C) => AccessWork,
  dispatch: (context: C) => Promise<{ value: R; usage: AccessWork }>,
): { run(context: C): Promise<R>; producer: AccessWorkProducer<C, R> } {
  const receipts = new WeakMap<C, AccessWork>();
  return {
    async run(context) {
      const result = await dispatch(context);
      receipts.set(context, result.usage);
      return result.value;
    },
    producer: {
      bound,
      actual(context) {
        const receipt = receipts.get(context);
        receipts.delete(context);
        return receipt;
      },
    },
  };
}

// Visibility is a closed enum and security_revision is a nonnegative bigint.
// Deliberately omit the unbounded type and label columns from eligibility IO.
const publicStateBytes = bytes({ visibility: 'taken_down', security_revision: '9223372036854775807' });

export function subjectDetailEligibilityClockSql() {
  return memoizedValue(subjectDetailEligibilityClockSql, () => {
    const route = sqlParameter(subjectPublicEvidence, 'route');
    const id = sqlParameter(subjectPublicEvidence, 'subject_id');
    return `WITH observed AS MATERIALIZED (
      SELECT visibility,security_revision::text AS security_revision,type='schema:Book' AS book
      FROM semantic.subject WHERE route=${route}::integer AND subject_id=${id}::uuid
    ) SELECT observed.*,clock_timestamp()::text AS "databaseAt" FROM observed`;
  });
}

// One indexed probe per requesting original. Preserve duplicate ids, empty
// probes and separate database clocks. Neither a grant nor an authorization
// result can enter this queue.
export const subjectDetailEligibilityBatchSql = `WITH observed AS MATERIALIZED (
  SELECT key.ordinal,s.subject_id::text AS id,s.visibility,s.security_revision::text AS security_revision,
         s.type='schema:Book' AS book
  FROM jsonb_to_recordset($1::jsonb) key(ordinal integer, route integer, subject_id uuid)
  CROSS JOIN LATERAL (
    SELECT subject_id,visibility,security_revision,type FROM semantic.subject
    WHERE route=key.route AND subject_id BETWEEN key.subject_id AND key.subject_id
    ORDER BY subject_id LIMIT 1
  ) s
) SELECT observed.*,clock_timestamp()::text AS "databaseAt" FROM observed`;

type ClockedState = NonNullable<PublicState> & { databaseAt: string; book: boolean };
type EligibilityPoint = {
  identity: Identity;
  deadline: number;
  result: PromiseWithResolvers<{ row?: ClockedState; observedAt: number } | undefined>;
};
const waiting = new WeakMap<Pool, EligibilityPoint[]>();

async function dispatchEligibility(pool: Pool, roster: EligibilityPoint[]) {
  if (waiting.get(pool) !== roster) return;
  waiting.delete(pool);
  const now = Date.now();
  const ready = roster.filter((point) => point.deadline > now);
  for (const point of roster) if (point.deadline <= now) point.result.reject(new AccessUnavailableError('deadline'));
  if (ready.length < 2) {
    ready[0]?.result.resolve(undefined);
    return;
  }
  const deadline = Math.min(...ready.map((point) => point.deadline));
  try {
    const keys = ready.map(({ identity }, ordinal) => ({ ordinal, route: identity.route, subject_id: identity.id }));
    const { rows, observedAt } = await withBoundedReadConnection(
      pool,
      deadline,
      async (client) => {
        const observedAt = Date.now();
        const { rows } = await client.query<ClockedState & { ordinal: number; id: string }>({
          name: 'semantic_detail_eligibility_points_v1',
          text: subjectDetailEligibilityBatchSql,
          values: [JSON.stringify(keys)],
        });
        return { rows, observedAt };
      },
      eligibilityReadOptions(deadline),
    );
    const points = new Map<number, ClockedState>();
    for (const { ordinal, id, ...row } of rows) {
      if (keys[ordinal]?.subject_id !== id || points.has(ordinal)) throw new AccessUnavailableError('overloaded');
      points.set(ordinal, row);
    }
    for (const [ordinal, point] of ready.entries()) {
      const row = points.get(ordinal);
      point.result.resolve({ observedAt, ...(row && { row }) });
    }
  } catch (error) {
    for (const point of ready) {
      // A shorter peer's timeout cannot extend this original's evidence
      // lifetime. Its normal point read still uses the original deadline.
      if (error instanceof AccessUnavailableError && error.reason === 'deadline' && point.deadline > Date.now())
        point.result.resolve(undefined);
      else point.result.reject(error);
    }
  }
}

function enrollEligibility(pool: Pool, identity: Identity, deadline: number) {
  let roster = waiting.get(pool);
  if (!roster) {
    roster = [];
    waiting.set(pool, roster);
    setImmediate(dispatchEligibility, pool, roster);
  }
  const result: EligibilityPoint['result'] = Promise.withResolvers();
  roster.push({ identity, deadline, result });
  if (roster.length === 4) void dispatchEligibility(pool, roster);
  return result.promise;
}

function measuredPoint(identity: Identity, checkout: boolean, row: PublicState) {
  return {
    value: row,
    usage: {
      ...pointWork(identity, publicStateBytes, checkout),
      bytes: parameterBytes(identity) + bytes(row),
      emptySeeks: row === null ? 1 : 0,
    },
  };
}

function clockedState(
  identity: Identity,
  capture: NonNullable<ReturnType<typeof captureSubjectDetailPermissionClock>>,
  observed: ClockedState | undefined,
  observedAt: number,
) {
  if (!observed) return measuredPoint(identity, true, null);
  const { databaseAt, book, ...state } = observed;
  capture.record(databaseAt, observedAt, book && state.visibility === 'visible' && state.security_revision === '0');
  return measuredPoint(identity, true, state);
}

async function publicState(
  client: ResourceEligibilityVerifyContext<unknown>['client'],
  identity: Identity,
  checkout: boolean,
  capture?: ReturnType<typeof captureSubjectDetailPermissionClock>,
): Promise<{ value: PublicState; usage: AccessWork }> {
  const input = { route: identity.route, subject_id: identity.id };
  if (capture) {
    const observedAt = Date.now();
    const {
      rows: [observed],
    } = await client.query<ClockedState>({
      name: 'semantic_detail_eligibility_with_clock_v2',
      text: subjectDetailEligibilityClockSql(),
      values: [...subjectPublicEvidence['~standard'].query.encode(input)],
    });
    return clockedState(identity, capture, observed, observedAt);
  }
  return measuredPoint(identity, checkout, await point(client, subjectPublicEvidence, input));
}

export type GlobalReadAction = 'subject:read' | 'definitions:read' | 'presentation:read';

const globalReadActions: ReadonlySet<string> = new Set(['subject:read', 'definitions:read', 'presentation:read']);

export function globalReadEligibility(action: GlobalReadAction): ResourceEligibility {
  if (!globalReadActions.has(action)) throw new TypeError('Unsupported global read action');
  return globalEligibility(action);
}

export function standardDefinitionEligibility(accept: StandardQuestionValidator) {
  const question = standardQuestionPreparation(accept);
  return question && globalEligibility('definitions:read', question);
}

function globalEligibility(
  action: GlobalReadAction,
  question?: ReturnType<typeof standardQuestionPreparation>,
): ResourceEligibility {
  const resource = { route: 0, id: GLOBAL_CONTEXT };
  let consumed = false;
  const prepare = measured<Prepare, { kind: string } | null>(
    ({ resource }) => pointWork(resource, bytes({ kind: 'community' }), true),
    async ({ pool, resource: identity, deadline, preparePoint }) => {
      const shared = globalReadPreparation(pool);
      if (shared?.context !== undefined) return { value: shared.context, usage: EMPTY_ACCESS_WORK };
      const row =
        (await withBoundedReadConnection(
          pool,
          deadline,
          (client) => {
            const input = { route: identity.route, context_id: identity.id };
            return preparePoint
              ? preparePoint(client, contextPublicEvidence, input)
              : point(client, contextPublicEvidence, input);
          },
          eligibilityReadOptions(deadline),
        )) ?? null;
      if (row && shared) shared.context = row;
      return {
        value: row,
        usage: {
          ...pointWork(identity, bytes({ kind: 'community' }), true),
          bytes: parameterBytes(identity) + bytes(row),
          emptySeeks: row === null ? 1 : 0,
        },
      };
    },
  );
  const verify = measured<Verify<{ kind: string } | null>, boolean>(
    ({ resource }) => pointWork(resource, bytes({ present: 1 }), false),
    async ({ client, resource: identity }) => {
      const row = await point(client, contextPublicExists, { route: identity.route, context_id: identity.id });
      return {
        value: row !== null,
        usage: {
          ...pointWork(identity, bytes({ present: 1 }), false),
          bytes: parameterBytes(identity) + bytes(row),
          emptySeeks: row === null ? 1 : 0,
        },
      };
    },
  );
  return createResourcePublicEligibility({
    resource,
    action,
    point: action === 'definitions:read',
    work: { prepare: prepare.producer, verify: verify.producer },
    prepare(context) {
      if (!question) return prepare.run(context);
      const { pool, deadline, preparePoint } = context;
      if (consumed || !preparePoint || context.work || context.time || globalReadPreparation(pool))
        throw new AccessUnavailableError('overloaded');
      consumed = true;
      return withBoundedReadConnection(
        pool,
        deadline,
        (client) => preparePoint(client, question, undefined),
        eligibilityReadOptions(deadline),
      );
    },
    async verify(context) {
      if (!context.readPoint) return verify.run(context);
      const current = await context.readPoint<{ public_floor: boolean }>(
        `SELECT EXISTS (${contextPublicExists.sql.trim().replace(/;$/, '')}) AS public_floor`,
        nativeQueryValues(contextPublicExists, { route: context.resource.route, context_id: context.resource.id }),
      );
      return current?.public_floor === true;
    },
  });
}

function bookSearchOpeningSql() {
  return memoizedValue(
    bookSearchOpeningSql,
    () => `SELECT admission.open, context.kind, clock_timestamp()::text AS "databaseAt"
  FROM (${openingAdmission.sql.trim().replace(/;$/, '')}) admission
  LEFT JOIN LATERAL (
    ${correlateSql(contextPublicEvidence, { route: '0', context_id: '$3' })}
  ) context ON admission.open`,
  );
}

function bookGlobalReadSql() {
  return memoizedValue(
    bookGlobalReadSql,
    () => `SELECT EXISTS (${contextPublicExists.sql.trim().replace(/;$/, '')}) AS active,
  clock_timestamp() < $3::timestamptz AS live`,
  );
}

/** The Global reader owns its query, parameters and verdict. A public
 * projection may append its own static SELECT on the same closing cut.
 * No decision returned by that projection can supply an Access fact. */
type PublicBookStatement = { text: string; values: readonly unknown[]; name?: string };
export type BookGlobalCompanion = (
  client: AccessClient,
  dispatch: <Row extends Record<string, unknown>>(statement: PublicBookStatement) => Promise<Row>,
) => Promise<void>;

function publicAdmissionSql() {
  return memoizedValue(publicAdmissionSql, () => correlateSql(openingAdmission, { groups: '$4', at: '$5' }));
}

async function closePublicBook(
  client: AccessClient,
  deadline: string,
  groups: readonly string[],
  clock: () => Date,
  close: BookGlobalCompanion,
) {
  let decision: { active: boolean; live: boolean; atMs: number } | undefined;
  let used = false;
  await close(client, async <Row extends Record<string, unknown>>(projection: PublicBookStatement) => {
    if (used) throw new Error('Book disclosure observation already used');
    used = true;
    const values: unknown[] = [0, GLOBAL_CONTEXT, deadline, groups, clock().toISOString()];
    const text = appendSql(values, projection.text, projection.values);
    const {
      rows: [row],
    } = await client.query<{ active: boolean; live: boolean; open: boolean; atMs: number; projection: Row }>({
      ...(projection.name && { name: projection.name }),
      text: `SELECT access.*, floor(extract(epoch FROM clock_timestamp()) * 1000)::float8 AS "atMs",
                    admission.open AND EXISTS (
                    SELECT FROM core.partition WHERE partition_no=0 AND write_state='active' AND moved_to IS NULL
                  ) AS open, (SELECT row_to_json(checked) FROM (${text}) checked) AS projection
                  FROM (${bookGlobalReadSql()}) access CROSS JOIN (${publicAdmissionSql()}) admission`,
      values,
    });
    if (
      !row ||
      typeof row.active !== 'boolean' ||
      !Number.isSafeInteger(row.atMs) ||
      typeof row.live !== 'boolean' ||
      typeof row.open !== 'boolean' ||
      !row.projection
    )
      throw new Error('Book disclosure observation is invalid');
    if (!row.open) throw new PlatformClosedError();
    decision = { active: row.active, live: row.live, atMs: row.atMs };
    return row.projection;
  });
  if (!decision) throw new Error('Missing Book disclosure observation');
  return decision;
}

async function readBookGlobalContextDeadline(client: AccessClient, databaseDeadline: string) {
  const {
    rows: [observed],
  } = await client.query<{ active: boolean; live: boolean }>({
    name: 'semantic_book_global_access_v1',
    text: bookGlobalReadSql(),
    values: [0, GLOBAL_CONTEXT, databaseDeadline],
  });
  if (typeof observed?.active !== 'boolean' || typeof observed.live !== 'boolean')
    throw new Error('Book Global Context observation is invalid');
  return observed;
}

const currentBookGlobalRead = {
  check: readBookGlobalContextDeadline,
  async observe(client: AccessClient) {
    const {
      rows: [observed],
    } = await client.query<{ active: boolean; atMs: number }>({
      name: 'semantic_book_global_peer_access_v1',
      text: `SELECT EXISTS (${contextPublicExists.sql.trim().replace(/;$/, '')}) AS active,
        floor(extract(epoch FROM clock_timestamp()) * 1000)::float8 AS "atMs"`,
      values: [0, GLOBAL_CONTEXT],
    });
    if (typeof observed?.active !== 'boolean' || !Number.isSafeInteger(observed.atMs))
      throw new Error('Book Global peer observation is invalid');
    return observed;
  },
};

/** Observe the native opening inputs once for the anonymous requests already waiting. */
export async function observeAnonymousBookSearchOpening(
  context: AccessContext,
  groups: readonly ['search', 'search_advanced'],
  at: Date,
  companion?: BookGlobalCompanion,
  disclosureClock?: () => Date,
  peers = false,
) {
  return observeSearchOpening(context, groups, at, undefined, companion, disclosureClock, peers);
}

/** One observation per phase. Search already ran alone before request validation.
 * Neither the opening nor its clock supplies the final Global decision. */
export async function observeGuestCollectionSearchOpening(
  context: AccessContext,
  access: Access,
  actor: Actor,
  phase: 'advanced' | 'repeat',
  clock: () => Date,
) {
  const { pool } = context;
  const groups = phase === 'advanced' ? (['search_advanced'] as const) : (['search', 'search_advanced'] as const);
  if (
    context.work ||
    context.time ||
    hasQueryAccounting(pool) ||
    hasPretransactionReadSession(pool) ||
    currentReadSnapshot(pool) ||
    !ordinaryPermissionPoint() ||
    !canObserveGuestSearchGroups(access, actor, groups, clock)
  )
    return;
  const deadline = accessEvidenceDeadline(context.deadline);
  const opening = await observeSearchOpening(context, groups, clock(), deadline);
  function requireLive() {
    requireAccessDeadline(deadline);
    if (!ordinaryPermissionPoint() || !canObserveGuestSearchGroups(access, actor, groups, clock))
      throw new AccessUnavailableError('overloaded');
  }
  requireLive();
  return { eligibility: opening(actor, context), deadline, requireLive };
}

async function observeSearchOpening(
  context: AccessContext,
  groups: readonly ['search_advanced'] | readonly ['search', 'search_advanced'],
  at: Date,
  openingDeadline?: number,
  companion?: BookGlobalCompanion,
  disclosureClock?: () => Date,
  peers = false,
) {
  const instant = at.toISOString();
  const { pool, deadline } = context;
  const { row, observedAt } = await withManagementReadConnection(pool, openingDeadline ?? deadline, async (client) => {
    const observedAt = Date.now();
    const { rows } = await client.query<{ open: boolean; kind: string | null; databaseAt: string }>({
      name: 'semantic_book_search_opening_v1',
      text: bookSearchOpeningSql(),
      values: [groups, instant, GLOBAL_CONTEXT],
    });
    return { row: rows[0], observedAt };
  });
  if (typeof row?.open !== 'boolean') throw new Error('Exposure catalogue read failed');
  if (!row.open) throw new PlatformClosedError();
  const currentContext = row.kind === null ? null : { kind: row.kind };
  const clock = { at: instant, databaseAt: row.databaseAt, observedAt };
  // Only checks on the same sealed peer client share this reader. Access
  // compares the single native clock sample to each member's own deadline.
  let pending = peers ? companion : undefined;
  const group = pending && {
    check: readBookGlobalContextDeadline,
    async observe(client: AccessClient) {
      if (!pending) throw new Error('Book peer observation already consumed');
      const close = pending;
      pending = undefined;
      return closePublicBook(
        client,
        new Date(deadline).toISOString(),
        groups,
        disclosureClock ?? (() => new Date()),
        close,
      );
    },
  };
  return (actor: Actor, request: AccessContext) => {
    const eligibility = globalReadEligibility('subject:read');
    if (request.pool === pool && request.deadline <= deadline) {
      retainGlobalReadPreparation(actor, request, eligibility, currentContext, clock, openingDeadline);
      if (actor.kind === 'anonymous') {
        if (group) installBookGlobalRead(eligibility, group);
        else if (!companion) installBookGlobalRead(eligibility, currentBookGlobalRead);
        else {
          let read: BookGlobalCompanion | undefined = companion;
          installBookGlobalRead(eligibility, {
            ...currentBookGlobalRead,
            async check(client, deadline) {
              if (!read) return readBookGlobalContextDeadline(client, deadline);
              const close = read;
              read = undefined;
              return closePublicBook(client, deadline, groups, disclosureClock ?? (() => new Date()), close);
            },
          });
        }
      }
    }
    return eligibility;
  };
}

/** Related-read floor for a bounded summary page: visibility alone, one exact subject point each. */
export async function relatedReadVisibility(
  client: ResourceEligibilityVerifyContext<unknown>['client'],
  ids: readonly string[],
): Promise<Readonly<Record<string, boolean>>> {
  if (ids.length > 256) throw new TypeError('A related read accepts at most 256 ids');
  const result: Record<string, boolean> = Object.create(null);
  const keys: Identity[] = [];
  for (const id of ids) {
    result[id] = false;
    const route = routeOf(id);
    if (route !== null) keys.push({ route, id });
  }
  if (keys.length) {
    const rows = await nativeSourceQuery(client, readSubjectRelatedStates, {
      routes: keys.map(({ route }) => route),
      subject_ids: keys.map(({ id }) => id),
    });
    for (const { id, visibility } of rows) if (id !== null) result[id] = visibility === 'visible';
  }
  return result;
}

function relatedReadPointWork(ids: readonly string[]): AccessWork {
  return addAccessWork(
    EMPTY_ACCESS_WORK,
    ...ids.map((id) => {
      const route = routeOf(id);
      return route === null ? EMPTY_ACCESS_WORK : pointWork({ route, id }, publicStateBytes, false);
    }),
  );
}

/** One ReadDecisions eligibility handle: the same points as related-read verify, declared once for the page. */
export function relatedReadDecisionEligibility(): ReadDecisionEligibility {
  const receipts = new WeakMap<object, AccessWork>();
  const eligibility: ReadDecisionEligibility = async (client, ids) => {
    const result = await relatedReadVisibility(client, ids);
    receipts.set(ids, relatedReadPointWork(ids));
    return result;
  };
  eligibility.work = {
    bound: ({ ids }) => relatedReadPointWork(ids),
    actual: ({ ids }) => {
      const receipt = receipts.get(ids);
      receipts.delete(ids);
      return receipt;
    },
  };
  return eligibility;
}

/** Related eligibility needs visibility alone; it never hydrates labels/history. */
export function relatedReadEligibility(
  resource: { route: number; id: string },
  ids: readonly string[],
): ResourceEligibility {
  const batch = [...ids];
  const prepare = measured<Prepare, { ids: string[] }>(
    () => EMPTY_ACCESS_WORK,
    async () => ({ value: { ids: batch }, usage: EMPTY_ACCESS_WORK }),
  );
  const verify = measured<Verify<{ ids: string[] }>, boolean>(
    ({ resource }) => (batch.includes(resource.id) ? pointWork(resource, publicStateBytes, false) : EMPTY_ACCESS_WORK),
    async ({ client, resource: identity }) => {
      if (batch.length > 256) throw new TypeError('A related read accepts at most 256 ids');
      if (!batch.includes(identity.id)) return { value: false, usage: EMPTY_ACCESS_WORK };
      const current = await publicState(client, identity, false);
      return { value: current.value?.visibility === 'visible', usage: current.usage };
    },
  );
  return createResourcePublicEligibility({
    resource,
    action: 'subject:read',
    work: { prepare: prepare.producer, verify: verify.producer },
    prepare: prepare.run,
    verify: verify.run,
  });
}

const identityReads = new AsyncLocalStorage<{ pool: Pool; client: PoolClient; subject: string; revision: string }>();

export type SubjectDetailIdentity = NonNullable<Awaited<ReturnType<typeof readSubjectIdentity.run>>>;

export function authorizeObservedSubjectIdentity(
  pool: Pool,
  client: PoolClient,
  subject: string,
  identity: SubjectDetailIdentity,
  authorize: (client: PoolClient) => Promise<boolean>,
) {
  if (identity.visibility !== 'visible') return Promise.resolve(false);
  return identityReads.run({ pool, client, subject, revision: identity.securityRevision }, () => authorize(client));
}

/** The detail reader owns this repeatable-read snapshot. Its identity row supplies the
 * same visibility and security revision as the public-floor point on this client. */
export async function readAuthorizedSubjectIdentity(
  pool: Pool,
  client: PoolClient,
  route: number,
  subject: string,
  authorize: (client: PoolClient) => Promise<boolean>,
  linkConsumer = '',
  observeGlobalHeads = false,
) {
  const identity = await readSubjectIdentity.run(
    preparedStatementClient(client, readSubjectIdentity['~standard'].query.text, 'semantic_subject_identity_v3'),
    {
      route,
      subject_id: subject,
      partition_no: partitionOf(route),
      link_consumer: linkConsumer,
      observe_global_heads: observeGlobalHeads,
    },
  );
  return identity && (await authorizeObservedSubjectIdentity(pool, client, subject, identity, authorize))
    ? identity
    : null;
}

export type SubjectDetailCheck = AccessCheck & { readonly termCandidate?: boolean };

/** Planning a signed Global detail can share its visibility preparation with the statement-presence probe.
 * The resource snapshot checks the hint before any statement audience is used. */
export async function prepareSubjectDetailCheck(
  resource: Identity,
  planTerms: boolean,
  prepare: (resource: Resource) => Promise<AccessCheck>,
  clock?: SubjectDetailPermissionClock,
): Promise<SubjectDetailCheck> {
  if (!planTerms) {
    const eligibility = subjectReadEligibility(resource, 'subject:read', undefined, clock);
    const check = await withSubjectDetailPermissionClock(clock, () => prepare({ ...resource, eligibility }));
    if (clock) bindBookDetailCheck(clock, check);
    return check;
  }
  let termCandidate = false;
  const eligibility = subjectReadEligibility(resource, 'subject:read', (candidate) => {
    termCandidate = candidate;
  });
  const check = await withCompiledPermissionChecks(() => prepare({ ...resource, eligibility }), 'subject-detail');
  if (!termCandidate) return check;
  const verify: AccessCheck = (client, time) =>
    withCompiledPermissionChecks(() => check(client, time), 'subject-detail');
  return Object.assign(verify, check, { termCandidate });
}

/** Public eligibility requires the same visible security revision on both observations. */
export function subjectRevisionEligibility(
  prepared: ReadonlyMap<string, string>,
  current: ReadonlyMap<string, string>,
): ReadDecisionEligibility {
  return async (_client, ids) =>
    Object.fromEntries(
      ids.map((id) => {
        const revision = current.get(id);
        return [id, revision !== undefined && prepared.get(id) === revision];
      }),
    );
}

export function subjectReadEligibility(
  resource: { route: number; id: string },
  action = 'subject:read',
  observeTermCandidate?: (candidate: boolean) => void,
  clock?: SubjectDetailPermissionClock,
): ResourceEligibility {
  const prepare = measured<Prepare, PublicState>(
    ({ resource }) => pointWork(resource, publicStateBytes, true),
    async (context) => {
      const { pool, resource, deadline, work } = context;
      const capture =
        !observeTermCandidate && clock ? captureSubjectDetailPermissionClock(clock, eligibility, context) : undefined;
      if (
        capture?.pool &&
        !hasQueryAccounting(capture.pool) &&
        !hasQueryAccounting(pool) &&
        !hasPretransactionReadSession(capture.pool) &&
        !currentReadSnapshot(capture.pool)
      ) {
        const grouped = await enrollEligibility(capture.pool, resource, deadline);
        if (grouped) return clockedState(resource, capture, grouped.row, grouped.observedAt);
      }
      return withBoundedReadConnection(
        pool,
        deadline,
        async (client) => {
          if (!observeTermCandidate || work) return publicState(client, resource, true, capture);
          const row = await point(client, detailEligibility, { route: resource.route, subject_id: resource.id });
          observeTermCandidate(row?.no_statements === true);
          const pointUsage = pointWork(resource, bytes(row), true);
          return {
            value: row,
            usage: {
              ...pointUsage,
              keys: row ? 2 : 1,
              points: row ? 3 : 2,
              rows: (row ? 1 : 0) + (row?.no_statements === false ? 1 : 0),
              emptySeeks: row?.no_statements === false ? 0 : 1,
            },
          };
        },
        eligibilityReadOptions(deadline),
      );
    },
  );
  const verify = measured<Verify<PublicState>, boolean>(
    ({ resource, evidence }) =>
      evidence?.visibility === 'visible' ? pointWork(resource, publicStateBytes, false) : EMPTY_ACCESS_WORK,
    async ({ client, resource, evidence, work }) => {
      if (evidence?.visibility !== 'visible') return { value: false, usage: EMPTY_ACCESS_WORK };
      const observed = !work && identityReads.getStore();
      // Deadline facades inherit the exact source client. Other checkouts do their own point read.
      if (
        observed &&
        observed.subject === resource.id &&
        (currentReadSnapshot(observed.pool) === observed.client ||
          bookDetailObservation(client, eligibility) !== undefined) &&
        (observed.client === client || Object.prototype.isPrototypeOf.call(observed.client, client))
      ) {
        return { value: observed.revision === evidence.security_revision, usage: EMPTY_ACCESS_WORK };
      }
      const current = await publicState(client, resource, false);
      return {
        value:
          current.value?.visibility === 'visible' && current.value.security_revision === evidence.security_revision,
        usage: current.usage,
      };
    },
  );
  const eligibility: ResourceEligibility = createResourcePublicEligibility({
    resource,
    action,
    work: { prepare: prepare.producer, verify: verify.producer },
    prepare: prepare.run,
    verify: verify.run,
  });
  if (clock) bindSubjectDetailPermissionClock(clock, eligibility, resource.id);
  return eligibility;
}
