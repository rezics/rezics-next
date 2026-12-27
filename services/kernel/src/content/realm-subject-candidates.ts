import type { Pool, PoolClient } from 'pg';
import { within, deadlineClient } from './access-port.ts';
import { jsonArrayParameter } from '../database/json.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { withConnection, discardConnection } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { IdentityMapping } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { readOriginalSubjectTypes } from '../semantic/identity-adapters/read.ts';
import type { RealmSubjectIdentityMapping } from './contract/index.ts';
import updateIdentity from './realm-subject-identity-update.sql';
import openingIdentities from './realm-subject-opening-identities.sql';
import writeOpening from './realm-subject-opening-write.sql';

export const REALM_SUBJECT_RAW_LIMIT = 32;
export const REALM_SUBJECT_WRITE_LIMIT = 100;
export type CandidateVersion = Readonly<{ epoch: number; position: string }>;
export type RealmSubjectCandidate = Readonly<{
  realm: string;
  original: string;
  terminal: string | null;
  identityEpoch: string | null;
  thread: string;
  createdAt: string;
  publishedAt: string | null;
  opening: string;
  revision: string;
  board: string;
  kind: 'discussion' | 'review';
  active: boolean;
  discussionType?: string | null;
}>;
export type RealmSubjectCoverage = Readonly<{
  generation: string;
  revision: string;
  unresolved: string;
  ownerEpoch: number;
}>;
export type CandidateKey = Readonly<{ terminal: string; original: string; thread: string }>;
type Identity = RealmSubjectIdentityMapping & { discussionType: string | null };
type Snapshot = RealmSubjectCandidate & CandidateVersion & Identity & { route: number; live: boolean };
type BatchResult = 'written' | 'unchanged' | 'superseded';
export type IdentityReader = (
  pool: Pool,
  originals: readonly string[],
) => Promise<readonly RealmSubjectIdentityMapping[]>;

export function projectRealmSubjectIdentity(mapping: IdentityMapping): RealmSubjectIdentityMapping {
  if (mapping.state === 'mapped') return { terminal: mapping.terminal, identityEpoch: mapping.epoch.toString() };
  if (mapping.state === 'absent') return { terminal: null, identityEpoch: null };
  // A fenced home can reopen without a Subject edit. Keep this delivery or cursor pending.
  throw new ProblemError('dependency_unavailable');
}

function sameIdentity(a: RealmSubjectCandidate | Identity, b: RealmSubjectCandidate | Identity) {
  return (
    a.terminal === b.terminal &&
    a.identityEpoch === b.identityEpoch &&
    (a.discussionType ?? null) === (b.discussionType ?? null)
  );
}

function validateIdentity({ terminal, identityEpoch }: RealmSubjectIdentityMapping) {
  if (terminal !== null) realmSubjectRoute(terminal);
  if (
    (terminal === null) !== (identityEpoch === null) ||
    (identityEpoch !== null &&
      (!/^(0|[1-9][0-9]*)$/.test(identityEpoch) || BigInt(identityEpoch) > 9223372036854775807n))
  )
    throw new TypeError('Invalid candidate identity');
}

/** A repair may have passed an original before its first insertion. Prove the batch again
 * after the writes, while the source event, census ordinal or repair page is still pending. */
export async function observeRealmSubjectIdentities(
  pool: Pool,
  originals: readonly string[],
  readMappings: IdentityReader,
  includeTypes: boolean,
  deadline: number,
  opening?: Pick<RealmSubjectCandidate, 'realm' | 'thread'> & { active?: ReadonlySet<string> },
) {
  if (originals.length > REALM_SUBJECT_WRITE_LIMIT) throw new RangeError('At most 100 original identity keys');
  // A duplicate producer might settle the same ticket or ordinal before this one
  // returns. Capture only these prior mappings before consulting the foreign home.
  const prior = new Map<string, Identity>();
  if (opening) {
    const route = realmSubjectRoute(opening.realm);
    const rows = await realmSubjectHome(pool, route, deadline, false, (client) =>
      nativeSourceQuery(client, openingIdentities, {
        route,
        realm: opening.realm,
        thread: opening.thread,
        originals: [...originals],
      }),
    );
    for (const row of rows) {
      prior.set(row.original_id, {
        terminal: row.terminal_id,
        identityEpoch: row.identity_epoch?.toString() ?? null,
        discussionType: row.discussion_type,
      });
    }
  }
  // A withdrawal only needs the Realm's prior row. It must succeed even if the
  // retired original's Semantic home is fenced or its identity job is pending.
  const active = opening?.active;
  const selected = active ? originals.filter((original) => active.has(original)) : originals;
  async function collect() {
    const [mappings, types] = await within(deadline, () =>
      Promise.all([
        selected.length ? readMappings(pool, selected) : Promise.resolve([]),
        includeTypes && selected.length
          ? readOriginalSubjectTypes(pool, selected, deadline)
          : Promise.resolve(new Map<string, string>()),
      ]),
    );
    if (mappings.length !== selected.length) throw new ProblemError('dependency_unavailable');
    let index = 0;
    return originals.map((original) => {
      if (active && !active.has(original)) return { terminal: null, identityEpoch: null, discussionType: null };
      const { terminal, identityEpoch } = mappings[index++]!;
      return { terminal, identityEpoch, discussionType: types.get(original) ?? null };
    });
  }
  const identities = await collect();
  return {
    prior,
    identities,
    async verify() {
      const current = await collect();
      if (identities.some((before, i) => !sameIdentity(before, current[i]!)))
        throw new ProblemError('dependency_unavailable');
    },
  };
}

export function realmSubjectRoute(id: string): number {
  const route = routeOf(id);
  if (route === null) throw new TypeError('Expected native Realm Subject locator');
  return route;
}
export function candidateVersion(value: CandidateVersion): void {
  if (
    !Number.isInteger(value.epoch) ||
    value.epoch < 1 ||
    value.epoch > 2147483647 ||
    !/^(0|[1-9][0-9]*)$/.test(value.position) ||
    BigInt(value.position) > 9223372036854775807n
  )
    throw new TypeError('Invalid native candidate position');
}
/** A single native home, released before any foreign owner is consulted. */
export async function realmSubjectHome<T>(
  pool: Pool,
  route: number,
  deadline: number,
  write: boolean,
  run: (client: Pick<PoolClient, 'query'>, version: CandidateVersion) => Promise<T>,
): Promise<T> {
  return within(deadline, () =>
    withConnection(pool, async (connection) => {
      const client = deadlineClient(connection, deadline);
      try {
        await client.query(write ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        if (write)
          await client.query('SELECT partition_no FROM core.partition WHERE partition_no=$1 FOR SHARE', [
            partitionOf(route),
          ]);
        const home = await readPartition(client, partitionOf(route));
        if (!home || home.writeState === 'moved' || (write && home.writeState !== 'active'))
          throw new ProblemError('dependency_unavailable');
        const result = await run(client, { epoch: home.epoch, position: home.position.toString() });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        try {
          await connection.query('ROLLBACK');
        } catch (rollback) {
          discardConnection(connection, rollback as Error);
        }
        throw error;
      }
    }),
  );
}
const columns = `realm_id AS realm, original_id AS original, terminal_id AS terminal,
 identity_epoch::text AS "identityEpoch", thread_id AS thread, opening_id AS opening,
 to_char(thread_created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
 to_char(thread_published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "publishedAt",
 revision_id AS revision, board_id AS board, kind, active`;
const snapshotColumns = `route,${columns},discussion_type AS "discussionType",
 live,source_epoch AS epoch,source_position::text AS position`;
const versionEqual = (a: CandidateVersion, b: CandidateVersion) => a.epoch === b.epoch && a.position === b.position;

function sameOpening(a: RealmSubjectCandidate, b: RealmSubjectCandidate) {
  return (
    a.realm === b.realm &&
    a.thread === b.thread &&
    a.opening === b.opening &&
    a.revision === b.revision &&
    a.board === b.board &&
    a.kind === b.kind &&
    a.createdAt === b.createdAt &&
    a.publishedAt === b.publishedAt
  );
}

/** Structural locators only. Callers obtain and validate native provenance before writing. */
export function createRealmSubjectCandidates(pool: Pool) {
  async function generation(client: Pick<PoolClient, 'query'>, route: number, realm: string) {
    await client.query(
      `INSERT INTO content.realm_subject_generation(route,realm_id)
      VALUES($1,$2) ON CONFLICT DO NOTHING`,
      [route, realm],
    );
    const locked = await client.query(
      `SELECT revision FROM content.realm_subject_generation
      WHERE route=$1 AND realm_id=$2 FOR UPDATE`,
      [route, realm],
    );
    if (locked.rowCount !== 1) throw new ProblemError('dependency_unavailable');
  }
  async function bump(client: Pick<PoolClient, 'query'>, route: number, realm: string, delta = 0, changes = 1) {
    const result = await client.query(
      `UPDATE content.realm_subject_generation SET revision=revision+$4,
      unresolved=unresolved+$3 WHERE route=$1 AND realm_id=$2`,
      [route, realm, delta, changes],
    );
    if (result.rowCount !== 1) throw new ProblemError('dependency_unavailable');
  }
  // Only the opening producer can install a candidate or fence a whole Thread. Match the
  // prior mapping as well as the source, since identity epochs belong to control homes.
  async function remap(client: Pick<PoolClient, 'query'>, before: Snapshot, next: Identity) {
    if (!before.active || sameIdentity(before, next)) return false;
    const { route, realm, thread, original, board, kind, opening, revision, live, epoch } = before;
    const result = await client.query(
      updateIdentity.sql,
      nativeQueryValues(updateIdentity, {
        route,
        realm,
        thread,
        original,
        board,
        kind,
        opening,
        revision,
        live,
        epoch,
        position: BigInt(before.position),
        prior_terminal: before.terminal,
        prior_epoch: before.identityEpoch === null ? null : BigInt(before.identityEpoch),
        prior_type: before.discussionType,
        terminal: next.terminal,
        identity_epoch: next.identityEpoch === null ? null : BigInt(next.identityEpoch),
        discussion_type: next.discussionType,
      }),
    );
    if (result.rowCount !== 1) throw new ProblemError('dependency_unavailable');
    await bump(client, route, realm, Number(next.terminal === null) - Number(before.terminal === null));
    return true;
  }
  async function fenceAt(client: Pick<PoolClient, 'query'>, route: number, realm: string, thread: string) {
    return (
      await client.query<CandidateVersion>(
        `SELECT source_epoch AS epoch,
      source_position::text AS position FROM content.realm_subject_thread_fence
      WHERE route=$1 AND realm_id=$2 AND thread_id=$3`,
        [route, realm, thread],
      )
    ).rows[0];
  }
  async function writeBatch(
    batch: readonly RealmSubjectCandidate[],
    version: CandidateVersion,
    mode: 'baseline' | 'live',
    deadline: number,
    prior: ReadonlyMap<string, Identity>,
  ): Promise<BatchResult> {
    candidateVersion(version);
    const first = batch[0];
    if (!first || batch.length > (mode === 'live' ? REALM_SUBJECT_WRITE_LIMIT : 1))
      throw new RangeError('Invalid Realm Subject opening batch');
    const { realm, thread, opening, revision, board, kind, createdAt, publishedAt } = first;
    const route = realmSubjectRoute(realm);
    const threadRoute = realmSubjectRoute(thread);
    realmSubjectRoute(board);
    if (
      realmSubjectRoute(opening) !== threadRoute ||
      realmSubjectRoute(revision) !== threadRoute ||
      (kind !== 'discussion' && kind !== 'review')
    )
      throw new TypeError('Invalid candidate provenance');
    const originals = new Set<string>();
    for (const row of batch) {
      if (!sameOpening(first, row) || originals.has(row.original))
        throw new TypeError('Expected distinct originals of one opening');
      realmSubjectRoute(row.original);
      validateIdentity(row);
      originals.add(row.original);
    }

    return realmSubjectHome<BatchResult>(pool, route, deadline, true, async (client) => {
      await generation(client, route, realm);
      const fence = await fenceAt(client, route, realm, thread);
      if (mode === 'baseline' ? fence !== undefined : !fence || !versionEqual(fence, version)) return 'superseded';
      const stored = await client.query<Snapshot>(
        `SELECT ${snapshotColumns} FROM content.realm_subject_candidate
         WHERE route=$1 AND realm_id=$2 AND thread_id=$3 AND original_id=ANY($4::uuid[])
         ORDER BY original_id FOR UPDATE`,
        [route, realm, thread, [...originals]],
      );
      const existing = new Map(stored.rows.map((row) => [row.original, row]));
      const changed: RealmSubjectCandidate[] = [];
      let delta = 0;
      for (const candidate of batch) {
        const old = existing.get(candidate.original);
        if (old) {
          const expected = prior.get(candidate.original);
          if (!sameIdentity(old, candidate) && (!expected || !sameIdentity(old, expected)))
            throw new ProblemError('dependency_unavailable');
          if (mode === 'baseline') {
            // Only re-observe this ordinal's own insertion after an interrupted verification.
            if (
              old.live ||
              !versionEqual(old, version) ||
              !sameOpening(old, candidate) ||
              old.active !== candidate.active
            )
              return 'superseded';
            const next = { ...candidate, discussionType: candidate.discussionType ?? null };
            return (await remap(client, old, next)) ? 'written' : 'unchanged';
          }
          if (old.createdAt !== createdAt) throw new TypeError('Thread creation time changed');
          if (old.publishedAt !== null && old.publishedAt !== publishedAt)
            throw new TypeError('Thread first publication time changed');
          if (
            old.live &&
            versionEqual(old, version) &&
            sameOpening(old, candidate) &&
            old.active === candidate.active &&
            sameIdentity(old, candidate)
          )
            continue;
          if (old.active && old.terminal === null) delta--;
        }
        if (candidate.active && candidate.terminal === null) delta++;
        changed.push(candidate);
      }
      if (!changed.length) return 'unchanged';
      const result = await client.query(
        writeOpening.sql,
        nativeQueryValues(writeOpening, {
          route,
          realm,
          thread,
          opening,
          revision,
          board,
          kind,
          created_at: createdAt,
          published_at: publishedAt,
          live: mode === 'live',
          epoch: version.epoch,
          position: BigInt(version.position),
          links: jsonArrayParameter(
            changed.map((row) => ({
              original_id: row.original,
              terminal_id: row.terminal,
              identity_epoch: row.identityEpoch,
              discussion_type: row.discussionType ?? null,
              active: row.active,
            })),
          ),
        }),
      );
      if (result.rowCount !== changed.length) throw new ProblemError('dependency_unavailable');
      await bump(client, route, realm, delta, changed.length);
      return 'written';
    });
  }
  function rows(route: number, deadline: number, sql: string, parameters: unknown[]) {
    return realmSubjectHome(
      pool,
      route,
      deadline,
      false,
      async (client) => (await client.query<RealmSubjectCandidate>(sql, parameters)).rows,
    );
  }
  return {
    async byOriginal(
      original: string,
      after: { route: number; realm: string; thread: string },
      deadline: number,
    ) {
      return realmSubjectHome(pool, realmSubjectRoute(original), deadline, false, async (client) =>
        (
          await client.query<Snapshot>(
            `SELECT ${snapshotColumns} FROM content.realm_subject_candidate
             WHERE original_id=$1 AND (route,realm_id,thread_id)>($2::integer,$3::uuid,$4::uuid)
             ORDER BY route,realm_id,thread_id LIMIT $5`,
            [original, after.route, after.realm, after.thread, REALM_SUBJECT_RAW_LIMIT],
          )
        ).rows,
      );
    },
    async repairIdentity(before: Snapshot, next: Identity, deadline: number) {
      const route = realmSubjectRoute(before.realm);
      if (route !== before.route) throw new TypeError('Invalid Realm Subject owner');
      validateIdentity(next);
      return realmSubjectHome(pool, route, deadline, true, async (client) => {
        await generation(client, route, before.realm);
        return remap(client, before, next);
      });
    },
    async observe(realm: string, deadline: number): Promise<RealmSubjectCoverage | null> {
      const route = realmSubjectRoute(realm);
      return realmSubjectHome(pool, route, deadline, false, async (client, version) => {
        const row = (
          await client.query<Omit<RealmSubjectCoverage, 'ownerEpoch'>>(
            `SELECT generation::text,revision::text,unresolved::text FROM content.realm_subject_generation
           WHERE route=$1 AND realm_id=$2`,
            [route, realm],
          )
        ).rows[0];
        return row ? { ...row, ownerEpoch: version.epoch } : null;
      });
    },
    async fence(realm: string, thread: string, version: CandidateVersion, deadline: number) {
      candidateVersion(version);
      realmSubjectRoute(thread);
      if (version.position === '0') throw new TypeError('A live fence needs a committed source position');
      const route = realmSubjectRoute(realm);
      return realmSubjectHome(pool, route, deadline, true, async (client) => {
        await generation(client, route, realm);
        const result = await client.query(
          `INSERT INTO content.realm_subject_thread_fence AS f
          (route,realm_id,thread_id,source_epoch,source_position) VALUES($1,$2,$3,$4,$5)
          ON CONFLICT(route,realm_id,thread_id) DO UPDATE SET source_epoch=$4,source_position=$5
          WHERE (f.source_epoch,f.source_position)<($4::integer,$5::bigint) RETURNING 1`,
          [route, realm, thread, version.epoch, version.position],
        );
        if (result.rowCount) await bump(client, route, realm);
        return versionEqual((await fenceAt(client, route, realm, thread))!, version);
      });
    },
    async write(
      candidate: RealmSubjectCandidate,
      version: CandidateVersion,
      mode: 'baseline' | 'live',
      deadline: number,
      prior?: Identity,
    ) {
      const expected = new Map<string, Identity>();
      if (prior) expected.set(candidate.original, prior);
      return (await writeBatch([candidate], version, mode, deadline, expected)) === 'written';
    },
    // An unchanged batch is complete. A superseded batch must never release a source ticket.
    async writeLiveBatch(
      batch: readonly RealmSubjectCandidate[],
      version: CandidateVersion,
      deadline: number,
      prior: ReadonlyMap<string, Identity>,
    ) {
      return (await writeBatch(batch, version, 'live', deadline, prior)) !== 'superseded';
    },
    async thread(realm: string, thread: string, after: string | null, deadline: number) {
      const route = realmSubjectRoute(realm);
      realmSubjectRoute(thread);
      return rows(
        route,
        deadline,
        `SELECT ${columns} FROM content.realm_subject_candidate
        WHERE route=$1 AND realm_id=$2 AND thread_id=$3 AND original_id>$4::uuid
        ORDER BY original_id LIMIT 32`,
        [route, realm, thread, after ?? zero],
      );
    },
    async page(realm: string, after: CandidateKey | null, subject: string | null, limit: number, deadline: number) {
      if (!Number.isInteger(limit) || limit < 1 || limit > REALM_SUBJECT_RAW_LIMIT)
        throw new RangeError('Invalid raw candidate budget');
      const route = realmSubjectRoute(realm);
      return rows(
        route,
        deadline,
        `SELECT ${columns} FROM content.realm_subject_candidate
        WHERE route=$1 AND realm_id=$2 AND active AND terminal_id IS NOT NULL
        ${subject === null ? '' : 'AND terminal_id=$7::uuid'}
        AND (terminal_id,original_id,thread_id)>($3::uuid,$4::uuid,$5::uuid)
        ORDER BY terminal_id,original_id,thread_id LIMIT $6`,
        [
          route,
          realm,
          after?.terminal ?? zero,
          after?.original ?? zero,
          after?.thread ?? zero,
          limit,
          ...(subject === null ? [] : [subject]),
        ],
      );
    },
  };
}
const zero = '00000000-0000-0000-0000-000000000000';
