import { readOriginalSubjectTypes } from '../semantic/identity-adapters/read.ts';
import { memoizedValue } from '../memoized.ts';
import { jsonParameter } from '../database/json.ts';
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import { Value } from 'typebox/value';
import type { IdentityMapping } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import type { RealmSubjectIdentityMapping } from './contract/index.ts';
import { SEMANTIC_EVENTS, SUBJECT_MERGED, SUBJECT_REVISED } from '../semantic/events.ts';
import { COMMUNITY_EVENTS } from '../community/events.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import readOutboxEvent from './read-outbox-event-index.sql';
import {
  createRealmSubjectCandidates,
  REALM_SUBJECT_RAW_LIMIT,
  realmSubjectHome,
  realmSubjectRoute,
  type CandidateVersion,
  type RealmSubjectCandidate,
} from './realm-subject-candidates.ts';
import { createRealmSubjectCensus } from './realm-subject-census.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import acknowledge from './realm-subject-acknowledge.sql';
import maintenanceRead from './realm-subject-maintenance.sql';
import owner from './realm-subject-owner.sql';
import repair from './realm-subject-repair.sql';
import retire from './realm-subject-retire.sql';
import settle from './realm-subject-settle.sql';
import type { RealmSubjectCoverage, RealmSubjectMaintenance } from './realm-subject-source.ts';
import { createRealmSubjectScope, type RealmSubjectScopeChange } from './realm-subject-scope.ts';
import type { Effect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { CONTENT_EVENTS } from './events.ts';
import { zeroScopeWork } from '../search/contract/index.ts';

const threadCreated = 'com.rezics.content.thread.created.v1';
const postCreated = 'com.rezics.content.post.created.v1';
const postPublished = 'com.rezics.content.post.published.v1';
const revisionCreated = 'com.rezics.content.revision.created.v1';
const postRestored = 'com.rezics.content.post.restored.v1';
const postErased = 'com.rezics.content.post.erased.v1';
const takedown = 'com.rezics.content.moderation.takedown.v1';
const restored = 'com.rezics.content.moderation.restored.v1';
const revisionRestricted = 'com.rezics.content.moderation.revision-restricted.v1';
const revisionRestored = 'com.rezics.content.moderation.revision-restored.v1';
const realmDiscoveryChanged = 'com.rezics.community.realm-discovery.changed.v1';
const contentSourceTypes = [
  threadCreated,
  postCreated,
  postPublished,
  revisionCreated,
  postRestored,
  postErased,
  takedown,
  restored,
  revisionRestricted,
  revisionRestored,
] as const;
const communitySourceTypes = [
  'com.rezics.community.realm.created.v1',
  'com.rezics.community.realm.updated.v1',
  'com.rezics.community.realm.removed.v1',
  'com.rezics.community.realm.restored.v1',
  realmDiscoveryChanged,
] as const;
function identitySourceTypes() {
  return memoizedValue(identitySourceTypes, () => [SUBJECT_MERGED, SUBJECT_REVISED] as const);
}
export const REALM_SUBJECT_LIFECYCLE_EFFECT = 'content_realm_subject_lifecycle';
export const REALM_SUBJECT_IDENTITY_WORKFLOW = 'content.realmSubject.identity';
export const REALM_SUBJECT_CENSUS_WORKFLOW = 'content.realmSubject.census';
export const REALM_SUBJECT_CENSUS_SCHEDULE = 'content.realmSubject.census.minute';
export const REALM_SUBJECT_CENSUS_PAGE = 32;
export function REALM_SUBJECT_IDENTITY_PAGE() {
  return memoizedValue(REALM_SUBJECT_IDENTITY_PAGE, () => REALM_SUBJECT_RAW_LIMIT);
}
const maxPosition = 9_223_372_036_854_775_807n;
function schemas(): readonly Record<string, unknown>[] {
  return memoizedValue(schemas, () => [CONTENT_EVENTS(), COMMUNITY_EVENTS(), SEMANTIC_EVENTS]);
}

export type RealmSubjectIdentityWork = Readonly<{
  original: string;
  partition: number;
  epoch: number;
  position: string;
  eventId: string;
}>;
/** Keep Semantic's identity interpretation at the installed owner boundary. */
export function projectRealmSubjectIdentityMappings(
  mappings: readonly IdentityMapping[],
): readonly RealmSubjectIdentityMapping[] {
  return mappings.map((mapping) =>
    mapping.state === 'mapped'
      ? { terminal: mapping.terminal, identityEpoch: mapping.epoch.toString() }
      : { terminal: null, identityEpoch: null },
  );
}
export type RealmSubjectIdentityPage = Readonly<{
  state: 'done' | 'more' | 'unknown';
  after: Readonly<{ route: number; realm: string; thread: string }> | null;
}>;
export type RealmSubjectSweepCursor = Readonly<{
  generation: string;
  route: number;
  complete: boolean;
  after: string | null;
  ordinal: number;
}>;
export type RealmSubjectSweepPage = Readonly<{ state: 'more' | 'retry' | 'complete'; next: RealmSubjectSweepCursor }>;

type Source = CandidateVersion &
  Readonly<{
    partition: number;
    eventId: string;
    eventIndex: number;
    transactionId: string | null;
  }>;
type ThreadState = Readonly<{
  ticket: string | null;
  placement: string | null;
  realm: string | null;
  createdAt: string;
  publishedAt: string | null;
  thread: string;
  opening: string;
  revision: string;
  board: string;
  kind: 'discussion' | 'review';
  subjects: readonly string[];
  version: CandidateVersion;
  active: boolean;
}>;
type IdentityRow = Readonly<{
  route: number;
  realm: string;
  original: string;
  terminal: string | null;
  identityEpoch: string | null;
  thread: string;
  opening: string;
  revision: string;
  board: string;
  kind: 'discussion' | 'review';
  active: boolean;
}>;

function checkSchema(event: CloudEvent): void {
  const schema = schemas()
    .map((catalogue) => catalogue[event.type])
    .find((value) => value !== undefined);
  if (!schema || !Value.Check(schema as never, event.data)) throw new TypeError('Invalid Realm Subject source event');
}

function sourceId(event: CloudEvent, data: Record<string, unknown>): string {
  if ([threadCreated, postCreated, postPublished, revisionCreated].includes(event.type as never))
    return String(data.threadId);
  if (event.type === postRestored) return String(data.postId);
  if (event.type === postErased) return String(data.postId);
  if (
    event.type === takedown ||
    event.type === restored ||
    event.type === revisionRestricted ||
    event.type === revisionRestored
  )
    return String(data.targetId);
  const id = data.realmId ?? data.id;
  if (typeof id !== 'string') throw new TypeError('Realm Subject source event has no native subject');
  return id;
}

async function sourceAnchor(pool: Pool, event: CloudEvent, nativeId: string, deadline: number): Promise<Source> {
  const route = realmSubjectRoute(nativeId);
  const source = /^urn:rezics:log:(0|[1-9][0-9]*)\.([1-9][0-9]*)$/.exec(event.source);
  const partition = Number(source?.[1]);
  const epoch = Number(source?.[2]);
  if (
    !source ||
    partition < 0 ||
    partition > 4095 ||
    partition !== partitionOf(route) ||
    !Number.isInteger(epoch) ||
    epoch < 1 ||
    epoch > 2_147_483_647 ||
    !/^[0-9]{19}$/.test(event.sequence) ||
    BigInt(event.sequence) < 1n ||
    BigInt(event.sequence) > maxPosition ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(event.id) ||
    event.specversion !== '1.0' ||
    event.datacontenttype !== 'application/json'
  )
    throw new TypeError('Invalid Realm Subject native source envelope');
  const position = BigInt(event.sequence);
  return realmSubjectHome(pool, route, deadline, false, async (client, home) => {
    if (epoch > home.epoch || (epoch === home.epoch && position > BigInt(home.position)))
      throw new TypeError('Realm Subject source is beyond its native home');
    const rows = await readOutboxEvent.run(client, {
      partition_no: partition,
      position,
      epoch,
      id: event.id,
      type: event.type,
      subject: event.subject ?? null,
      data: jsonParameter(event.data),
    });
    const row = rows[0];
    if (
      rows.length !== 1 ||
      !row ||
      !Number.isInteger(row.event_seq) ||
      row.event_seq < 0 ||
      !Number.isInteger(row.event_count) ||
      row.event_seq >= row.event_count ||
      row.event_count > 1000
    )
      throw new TypeError('Realm Subject event has no unique native outbox anchor');
    // Internal semantic/community commands need no idempotency receipt. Their exact native outbox
    // anchor is still required; opening revision events additionally bind their recorded transaction.
    const needsReceipt = [threadCreated, postCreated, postPublished, revisionCreated].includes(event.type as never);
    const receipt = needsReceipt
      ? await client.query<{ transaction_id: string }>(
          `SELECT transaction_id FROM core.receipt WHERE partition_no=$1 AND epoch=$2 AND position=$3`,
          [partition, epoch, position.toString()],
        )
      : null;
    const transactionId = receipt?.rows[0]?.transaction_id ?? null;
    if (needsReceipt && (receipt?.rows.length !== 1 || !transactionId))
      throw new TypeError('Realm Subject event has no original transaction receipt');
    return {
      partition,
      epoch,
      position: position.toString(),
      eventId: event.id,
      eventIndex: row.event_seq,
      transactionId,
    };
  });
}

function currentThreadEvent(event: CloudEvent): boolean {
  return [
    threadCreated,
    postCreated,
    postPublished,
    revisionCreated,
    postRestored,
    postErased,
    takedown,
    restored,
    revisionRestricted,
    revisionRestored,
  ].includes(event.type as never);
}

async function threadIdFor(
  pool: Pool,
  event: CloudEvent,
  data: Record<string, unknown>,
  deadline: number,
): Promise<string | null> {
  if ([threadCreated, postCreated, postPublished, revisionCreated].includes(event.type as never))
    return String(data.threadId);
  if ((event.type === takedown || event.type === restored) && data.targetKind === 'thread')
    return String(data.targetId);
  const post =
    event.type === postRestored || event.type === postErased
      ? data.postId
      : (event.type === takedown || event.type === restored) && data.targetKind === 'post'
        ? data.targetId
        : event.type === revisionRestricted || event.type === revisionRestored
          ? data.targetId
          : null;
  if (typeof post === 'string') return postThread(pool, post, deadline);
  return null;
}

async function postThread(pool: Pool, post: string, deadline: number): Promise<string | null> {
  const route = realmSubjectRoute(post);
  const row = await realmSubjectHome(pool, route, deadline, false, async (client) =>
    client.query<{ thread: string }>(`SELECT thread_id AS thread FROM content.post WHERE route=$1 AND post_id=$2`, [
      route,
      post,
    ]),
  );
  return row.rows[0]?.thread ?? null;
}

async function readThreadState(pool: Pool, thread: string, deadline: number): Promise<ThreadState | null> {
  const route = realmSubjectRoute(thread);
  const observed = await realmSubjectHome(pool, route, deadline, false, async (client, version) => ({
    version,
    rows: (
      await client.query<{
        thread: string;
        ticket: string | null;
        placement: string | null;
        createdAt: string;
        publishedAt: string | null;
        opening: string | null;
        board: string;
        kind: 'discussion' | 'review';
        thread_visibility: string;
        thread_availability: string;
        post_visibility: string | null;
        post_availability: string | null;
        post_deleted_at: string | null;
        revision: string | null;
        subjects: string[] | null;
        revision_availability: string | null;
      }>(
        `SELECT t.thread_id AS thread,t.first_post_id AS opening,t.board_id AS board,t.kind,
        work.ticket, (SELECT generation FROM core.partition_coverage WHERE singleton) AS placement,
        to_char(t.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
        to_char(t.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "publishedAt",
        t.visibility AS thread_visibility,t.availability AS thread_availability,
        p.visibility AS post_visibility,p.availability AS post_availability,p.deleted_at::text AS post_deleted_at,
        r.revision_id AS revision,r.subject_ids AS subjects,r.availability AS revision_availability
       FROM content.thread t
       LEFT JOIN content.realm_subject_pending work ON work.route=t.route AND work.thread_id=t.thread_id
       LEFT JOIN content.post p ON p.route=t.route AND p.thread_id=t.thread_id AND p.post_id=t.first_post_id
       LEFT JOIN content.revision r ON r.route=t.route AND r.thread_id=t.thread_id
         AND r.post_id=p.post_id AND r.revision_id=p.head_revision_id
       WHERE t.route=$1 AND t.thread_id=$2`,
        [route, thread],
      )
    ).rows,
  }));
  const row = observed.rows[0];
  if (!row?.opening || !row.revision || !row.subjects) return null;
  const boardRoute = realmSubjectRoute(row.board);
  const board = await realmSubjectHome(pool, boardRoute, deadline, false, async (client) =>
    client.query<{ realm: string | null; visibility: string; purpose: string }>(
      `SELECT realm_id AS realm,visibility,purpose FROM content.publication_policy WHERE route=$1 AND board_id=$2`,
      [boardRoute, row.board],
    ),
  );
  const nativeBoard = board.rows[0];
  if (!nativeBoard) return null;
  const purposeMatches =
    (row.kind === 'discussion' && nativeBoard.purpose === 'discussion') ||
    (row.kind === 'review' && nativeBoard.purpose === 'reviews');
  return {
    realm: nativeBoard.realm,
    ticket: row.ticket,
    placement: row.placement,
    thread: row.thread,
    createdAt: row.createdAt,
    publishedAt: row.publishedAt,
    opening: row.opening,
    revision: row.revision,
    board: row.board,
    kind: row.kind,
    subjects: row.subjects,
    version: observed.version,
    active:
      purposeMatches &&
      row.thread_visibility === 'published' &&
      row.thread_availability === 'available' &&
      row.post_visibility === 'published' &&
      row.post_availability === 'available' &&
      row.post_deleted_at === null &&
      row.revision_availability === 'available' &&
      nativeBoard.visibility === 'published',
  };
}

async function verifyRevisionAnchor(
  pool: Pool,
  thread: string,
  revision: string,
  transactionId: string,
  deadline: number,
): Promise<void> {
  const route = realmSubjectRoute(thread);
  const rows = await realmSubjectHome(pool, route, deadline, false, async (client) =>
    client.query(
      `SELECT 1 FROM content.revision WHERE route=$1 AND thread_id=$2 AND revision_id=$3
       AND recorded_transaction_id=$4`,
      [route, thread, revision, transactionId],
    ),
  );
  if (rows.rows.length !== 1) throw new TypeError('Realm Subject revision has no original native transaction anchor');
}

function uniqueIds(ids: readonly string[]) {
  return [...new Set(ids)].sort();
}

function chunks<T>(rows: readonly T[], limit: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < rows.length; index += limit) result.push(rows.slice(index, index + limit));
  return result;
}

async function enqueueIdentityWork(pool: Pool, work: RealmSubjectIdentityWork, deadline: number): Promise<void> {
  const route = realmSubjectRoute(work.original);
  await realmSubjectHome(pool, route, deadline, true, async (client) => {
    await client.query(
      `INSERT INTO content.realm_subject_identity_work
       (route,source_partition,source_epoch,source_position,event_id,original_id)
       VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
      [route, work.partition, work.epoch, work.position, work.eventId, work.original],
    );
  });
}

function identityKey(work: RealmSubjectIdentityWork) {
  return `${work.partition}:${work.epoch}:${work.position}:${work.eventId}`;
}

export function realmSubjectIdentityWorkflowId(
  work: RealmSubjectIdentityWork,
  after: RealmSubjectIdentityPage['after'] = null,
): string {
  const cursor = after ? `${after.route}:${after.realm}:${after.thread}` : 'start';
  return `content.realmSubject.identity:${identityKey(work)}:${work.original}:${cursor}`;
}

/** A sparse page can disclose exact witnesses while the census or a repair is pending.
 * Search needs the stronger, complete observation before it can enumerate a population. */
export async function observeRealmSubjectPopulation(
  pool: Pool,
  realm: string,
  coverage: RealmSubjectCoverage | null,
  deadline: number,
) {
  const ancestor = await createRealmSubjectScope(pool).observe(realm, deadline);
  const sweep =
    coverage?.unresolved === '0' && ancestor
      ? await realmSubjectHome(pool, 0, deadline, false, (client) =>
          nativeSourceQuery(client, maintenanceRead, { consumer: REALM_SUBJECT_LIFECYCLE_EFFECT, realm_id: realm }),
        )
      : null;
  const revision = createHash('sha256')
    .update(JSON.stringify([coverage, sweep?.generation ?? null, ancestor]))
    .digest('hex');
  return { revision, complete: sweep?.ready === true, populated: sweep?.populated === true };
}

/** Bounded live producer, captured-cut runner and current ancestor observation adapter. */
export function createRealmSubjectLifecycle(input: {
  pool: Pool;
  readIdentityMappings: (pool: Pool, originals: readonly string[]) => Promise<readonly RealmSubjectIdentityMapping[]>;
  enqueueIdentity?: (work: RealmSubjectIdentityWork) => Promise<void>;
}) {
  const { pool } = input;
  const candidates = createRealmSubjectCandidates(pool);
  const census = createRealmSubjectCensus(pool);
  const scope = createRealmSubjectScope(pool);

  async function invalidateScope(event: CloudEvent, data: Record<string, unknown>, source: Source, deadline: number) {
    const change = (kind: RealmSubjectScopeChange['kind'], id: unknown) => {
      if (typeof id !== 'string' || routeOf(id) === null) return Promise.resolve(false);
      return scope.invalidate(
        {
          kind,
          id,
          eventId: source.eventId,
          partition: source.partition,
          epoch: source.epoch,
          position: source.position,
        },
        deadline,
      );
    };
    if (event.type === realmDiscoveryChanged || event.type.startsWith('com.rezics.community.realm.')) {
      await change('realm', data.realmId ?? data.id);
      return;
    }
  }

  async function receiveThread(event: CloudEvent, data: Record<string, unknown>, source: Source, deadline: number) {
    const thread = await threadIdFor(pool, event, data, deadline);
    if (!thread) return;
    const native = await readThreadState(pool, thread, deadline);
    if (!native?.realm) return;
    if ([threadCreated, postCreated, postPublished, revisionCreated].includes(event.type as never)) {
      if (!source.transactionId) throw new TypeError('Realm Subject revision has no original transaction receipt');
      await verifyRevisionAnchor(pool, thread, String(data.revisionId), source.transactionId, deadline);
      if (data.itemId !== native.opening) return;
      // Do not let a stale creation consume a later revision's removal list.
      if (native.ticket && data.revisionId !== native.revision) return;
    }
    if ((event.type === postRestored || event.type === postErased) && data.postId !== native.opening) return;
    if (
      (event.type === takedown || event.type === restored) &&
      data.targetKind === 'post' &&
      data.targetId !== native.opening
    )
      return;
    if ((event.type === revisionRestricted || event.type === revisionRestored) && data.targetId !== native.opening)
      return;
    const previous =
      event.type === revisionCreated && data.itemId === native.opening && Array.isArray(data.previousSubjectIds)
        ? (data.previousSubjectIds as string[])
        : [];
    await deliverThread(native, previous, source, deadline);
  }

  async function refreshThread(
    native: ThreadState,
    realm: string,
    previous: readonly string[],
    source: CandidateVersion,
    deadline: number,
  ) {
    const thread = native.thread;
    const route = realmSubjectRoute(realm);
    await candidates.initialize(realm, deadline);
    if (!(await candidates.fence(realm, thread, source, deadline))) return false;
    // The latest event may omit an original from a superseded intermediate
    // revision. Reconcile the active set too, without scanning old tombstones.
    const obsolete = native.ticket
      ? await realmSubjectHome(pool, route, deadline, false, (client) =>
          nativeSourceQuery(client, retire, {
            route,
            realm_id: realm,
            thread_id: thread,
            subjects: [...native.subjects],
          }),
        )
      : [];
    // Current live members take priority over historical tombstones. The
    // Thread fence already prevents a delayed baseline from recreating them.
    const removed = new Set(obsolete.slice(0, 128).map((row) => row.original_id));
    for (const id of previous) {
      if (removed.size >= 128) break;
      if (!native.subjects.includes(id)) removed.add(id);
    }
    const originals = uniqueIds([...native.subjects, ...removed]);
    for (const part of chunks(originals, 100)) {
      const [mappings, types] = await Promise.all([
        input.readIdentityMappings(pool, part),
        native.active && native.kind === 'discussion'
          ? readOriginalSubjectTypes(pool, part, deadline)
          : Promise.resolve(new Map<string, string>()),
      ]);
      for (const [index, original] of part.entries()) {
        const { terminal, identityEpoch } = mappings[index]!;
        const candidate: RealmSubjectCandidate = {
          realm,
          original,
          terminal,
          identityEpoch,
          thread,
          createdAt: native.createdAt,
          publishedAt: native.publishedAt,
          opening: native.opening,
          revision: native.revision,
          board: native.board,
          kind: native.kind,
          active: native.active && native.subjects.includes(original),
          discussionType: native.subjects.includes(original) ? (types.get(original) ?? null) : null,
        };
        await candidates.write(candidate, source, 'live', deadline);
      }
    }
    return obsolete.length < 129;
  }

  async function deliverThread(
    native: ThreadState,
    previous: readonly string[],
    source: CandidateVersion,
    deadline: number,
  ) {
    const { realm, ticket, placement, thread } = native;
    if (!realm) return;
    if (!ticket) {
      await refreshThread(native, realm, previous, source, deadline);
      return;
    }
    if (!placement) return;
    const route = realmSubjectRoute(realm);
    const key = {
      route: realmSubjectRoute(thread),
      realm_id: realm,
      board_id: native.board,
      thread_id: thread,
      ticket,
      placement,
    };
    const claimed = await realmSubjectHome(pool, key.route, deadline, false, (client) =>
      nativeSourceQuery(client, owner, { ...key, realm_route: route, board_route: realmSubjectRoute(native.board) }),
    );
    if (!claimed) return;
    // A recovery read and a live event can race. Fence the complete native
    // snapshot, including changes newer than the event's outbox position.
    const version = native.version;
    if (!(await refreshThread(native, realm, previous, version, deadline))) return;
    if (claimed.edited) {
      const settled = await realmSubjectHome(pool, route, deadline, true, (client) =>
        nativeSourceQuery(client, settle, {
          route,
          realm_id: realm,
          thread_id: thread,
          epoch: version.epoch,
          position: BigInt(version.position),
        }),
      );
      if (!settled) return;
    } else if (!(await candidates.fence(realm, thread, version, deadline))) return;
    await realmSubjectHome(pool, key.route, deadline, true, (client) => nativeSourceQuery(client, acknowledge, key));
  }

  /** One durable scheduling turn. A crash leaves the source key for the next pass. */
  async function repairPage(deadline = Date.now() + 30_000) {
    const keys = await withBoundedCommandConnection(pool, Math.min(deadline, Date.now() + 3_000), (client) =>
      repair.run(client, {}),
    );
    let failures = 0;
    for (const key of keys) {
      const until = Math.min(deadline, Date.now() + 3_000);
      try {
        const native = await readThreadState(pool, key.thread_id, until);
        if (native?.ticket) await deliverThread(native, [], native.version, until);
      } catch {
        // A fenced, unavailable or superseded owner cannot monopolize the page.
        failures++;
      }
    }
    return { examined: keys.length, failures };
  }

  async function identityPage(work: RealmSubjectIdentityWork, deadline: number): Promise<RealmSubjectIdentityPage> {
    const route = realmSubjectRoute(work.original);
    const stored = await realmSubjectHome(pool, route, deadline, false, async (client) =>
      client.query<{
        after_route: number;
        after_realm_id: string;
        after_thread_id: string;
        complete: boolean;
      }>(
        `SELECT after_route,after_realm_id AS after_realm_id,after_thread_id AS after_thread_id,complete
         FROM content.realm_subject_identity_work
         WHERE route=$1 AND source_partition=$2 AND source_epoch=$3 AND source_position=$4 AND event_id=$5`,
        [route, work.partition, work.epoch, work.position, work.eventId],
      ),
    );
    const state = stored.rows[0];
    if (!state) return { state: 'unknown', after: null };
    if (state.complete) return { state: 'done', after: null };
    const rows = await realmSubjectHome(pool, route, deadline, false, async (client) =>
      client.query<IdentityRow>(
        `SELECT route,realm_id AS realm,original_id AS original,terminal_id AS terminal,
          identity_epoch::text AS "identityEpoch",thread_id AS thread,opening_id AS opening,
          revision_id AS revision,board_id AS board,kind,active
         FROM content.realm_subject_candidate
         WHERE original_id=$1 AND (route,realm_id,thread_id)>($2::integer,$3::uuid,$4::uuid)
         ORDER BY route,realm_id,thread_id LIMIT $5`,
        [work.original, state.after_route, state.after_realm_id, state.after_thread_id, REALM_SUBJECT_IDENTITY_PAGE()],
      ),
    );
    if (rows.rows.length === 0) {
      await realmSubjectHome(pool, route, deadline, true, async (client) =>
        client.query(
          `UPDATE content.realm_subject_identity_work SET complete=true
           WHERE route=$1 AND source_partition=$2 AND source_epoch=$3 AND source_position=$4 AND event_id=$5 AND NOT complete`,
          [route, work.partition, work.epoch, work.position, work.eventId],
        ),
      );
      return { state: 'done', after: null };
    }
    const [mappings, types] = await Promise.all([
      input.readIdentityMappings(pool, [work.original]),
      readOriginalSubjectTypes(pool, [work.original], deadline),
    ]);
    const { terminal, identityEpoch } = mappings[0]!;
    for (const row of rows.rows) {
      const native = await readThreadState(pool, row.thread, deadline);
      // The opening's own lifecycle event qualifies any new source revision. An
      // identity repair may change the type at the exact revision it observed.
      if (
        !native ||
        native.realm !== row.realm ||
        native.board !== row.board ||
        native.opening !== row.opening ||
        native.revision !== row.revision
      )
        continue;
      if (!(await candidates.fence(row.realm, row.thread, native.version, deadline))) continue;
      await candidates.write(
        {
          ...row,
          createdAt: native.createdAt,
          publishedAt: native.publishedAt,
          terminal,
          identityEpoch,
          active: native.active && native.subjects.includes(row.original),
          discussionType:
            native.active && native.kind === 'discussion' && native.subjects.includes(row.original)
              ? (types.get(row.original) ?? null)
              : null,
        },
        native.version,
        'live',
        deadline,
      );
    }
    const last = rows.rows.at(-1)!;
    const after = { route: last.route, realm: last.realm, thread: last.thread };
    await realmSubjectHome(pool, route, deadline, true, async (client) => {
      await client.query(
        `UPDATE content.realm_subject_identity_work
         SET after_route=$6,after_realm_id=$7,after_thread_id=$8
         WHERE route=$1 AND source_partition=$2 AND source_epoch=$3 AND source_position=$4 AND event_id=$5 AND NOT complete`,
        [route, work.partition, work.epoch, work.position, work.eventId, after.route, after.realm, after.thread],
      );
    });
    return { state: 'more', after };
  }

  async function sweepCursor(deadline: number): Promise<RealmSubjectSweepCursor> {
    const row = await realmSubjectHome(pool, 0, deadline, true, async (client) => {
      await client.query(
        `INSERT INTO content.realm_subject_sweep_state(singleton) VALUES(true) ON CONFLICT DO NOTHING`,
      );
      return (
        await client.query<{ generation: string; next_route: number; complete: boolean }>(
          `SELECT generation::text,next_route,complete FROM content.realm_subject_sweep_state WHERE singleton=true`,
        )
      ).rows[0]!;
    });
    const state = row.complete ? null : await census.observe(row.next_route, deadline);
    return {
      generation: row.generation,
      route: row.next_route,
      complete: row.complete,
      after: state?.after ?? null,
      ordinal: state?.ordinal ?? 0,
    };
  }

  async function sweep(
    route: number,
    limit = REALM_SUBJECT_CENSUS_PAGE,
    deadline = Date.now() + 30_000,
  ): Promise<RealmSubjectSweepPage> {
    if (!Number.isInteger(route) || route < 0 || route >= 65_536 || !Number.isInteger(limit) || limit < 1 || limit > 64)
      throw new RangeError('Invalid Realm Subject census page');
    const before = await sweepCursor(deadline);
    if (before.complete || before.route !== route)
      return { state: before.complete ? 'complete' : 'retry', next: before };
    const cut = await census.capture(route, deadline);
    let unknown = false;
    for (let step = 0; step < limit; step++) {
      const result = await census.step(route, deadline);
      if (result === 'unknown') {
        unknown = true;
        break;
      }
      if (result === 'exhausted') break;
    }
    const observed = await census.observe(route, deadline);
    if (observed?.exhausted) {
      await realmSubjectHome(pool, 0, deadline, true, async (client) => {
        await client.query(
          `UPDATE content.realm_subject_sweep_state
           SET next_route=next_route+1,complete=(next_route=65535)
           WHERE singleton=true AND next_route=$1 AND generation=$2`,
          [route, before.generation],
        );
      });
      const next = await sweepCursor(deadline);
      return { state: next.complete ? 'complete' : 'more', next };
    }
    const next: RealmSubjectSweepCursor = {
      generation: cut.generation,
      route,
      complete: false,
      after: observed?.after ?? null,
      ordinal: observed?.ordinal ?? 0,
    };
    return { state: unknown ? 'retry' : 'more', next };
  }

  const dimensions = Object.freeze({
    ...zeroScopeWork(),
    nativeRows: 10,
    nativePoints: 8,
    statements: 24,
    bytes: 16_384,
  }) satisfies WorkDimensions;
  const maintenance: RealmSubjectMaintenance = {
    bounds: { observe: dimensions, current: dimensions },
    async observe(realm, coverage, context) {
      context.work.consume(dimensions);
      const observed = await observeRealmSubjectPopulation(pool, realm, coverage, context.reader.deadline);
      return observed.complete ? observed.revision : null;
    },
    async current(realm, coverage, token, context) {
      context.work.consume(dimensions);
      const observed = await observeRealmSubjectPopulation(pool, realm, coverage, context.reader.deadline);
      if (!observed.complete) return 'unavailable';
      return observed.revision === token ? 'current' : 'changed';
    },
  };

  const effect: Effect = {
    name: REALM_SUBJECT_LIFECYCLE_EFFECT,
    types: [...contentSourceTypes, ...communitySourceTypes, ...identitySourceTypes()],
    async run(event) {
      checkSchema(event);
      const data = event.data as Record<string, unknown>;
      const nativeId = sourceId(event, data);
      const source = await sourceAnchor(pool, event, nativeId, Date.now() + 30_000);
      // Opening candidates are sourced from the committed thread/post/revision, never the event projection.
      if (currentThreadEvent(event)) await receiveThread(event, data, source, Date.now() + 30_000);
      await invalidateScope(event, data, source, Date.now() + 30_000);
      if (identitySourceTypes().includes(event.type as ReturnType<typeof identitySourceTypes>[number])) {
        const isIdentityRevision = event.type === SUBJECT_MERGED || data.kind === 'identity' || data.kind === 'merge';
        if (isIdentityRevision) {
          const work: RealmSubjectIdentityWork = {
            original: String(data.id),
            partition: source.partition,
            epoch: source.epoch,
            position: source.position,
            eventId: source.eventId,
          };
          await enqueueIdentityWork(pool, work, Date.now() + 30_000);
          await input.enqueueIdentity?.(work);
        }
      }
    },
  };

  return { effect, maintenance, scope, sweep, sweepCursor, repairPage, identityPage, identityKey };
}
