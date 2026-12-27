import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { readAccount, within, admitGroup } from './access-port.ts';
import { AccessUnavailableError, throwAccessUnavailable } from '../access/unavailable.ts';
import type { KernelClock } from '../clock.ts';
import { authoritativeTimeValue, mintReadTime, releaseOperationalTime } from '../command/command.ts';
import { withBoundedReadLifetime } from '../database/bounded-read-lifetime.ts';
import { discardConnection, withConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import type { Access, AccountActor, Actor } from '../request/access.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readSubjectSummaries, type SubjectSummary } from '../semantic/summaries.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { reportedYearRevision } from './reported-year-summary.ts';
import {
  DIARY_LIMIT,
  DIARY_PAYLOAD_BYTES,
  type DiaryFilter,
  type DiaryQuery,
  type DiaryPage,
  type DiarySubject,
} from './diary-model.ts';
import {
  cancelDiaryNavigation,
  createDiaryNavigation,
  diaryRows,
  readDiaryNavigation,
  type DiaryNavigation,
  type DiarySeek,
} from './diary-store.ts';

type Dependencies = {
  pool: Pool;
  access: Access;
  tokens: KeyRing;
  clock: KernelClock;
  routeKey: Uint8Array;
};
type Client = Pick<PoolClient, 'query'>;
type PageOptions = DiaryQuery;

function ownerOf(actor: Actor): AccountActor {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  if (routeOf(actor.accountId) === null || !actor.scopes.includes('progress_session:list'))
    throw new ProblemError('forbidden');
  return actor;
}

/** Do not retain credentials or permissions. A changed caller must start again with current authority. */
function callerOf(owner: AccountActor): string {
  return createHash('sha256')
    .update(JSON.stringify([owner.clientId, owner.requestedBy, owner.authnEpoch, [...new Set(owner.scopes)].sort()]))
    .digest('hex');
}

/** UTF-8 bounded display strings; never return a partial surrogate or a byte-fragment replacement. */
function bounded(value: string, bytes: number): string {
  let result = '';
  let length = 0;
  for (const point of value) {
    length += Buffer.byteLength(point);
    if (length > bytes) break;
    result += point;
  }
  return result;
}

function subjectView(value: SubjectSummary | null | undefined): DiarySubject | null {
  return value
    ? {
        id: value.id,
        ...(value.type === 'schema:Movie' ? { film: true as const } : {}),
        label: value.label ? bounded(value.label.value, 256) : null,
        language: value.label ? bounded(value.label.language, 64) : null,
      }
    : null;
}

function sizeOf(options: PageOptions): number {
  const size = options.limit ?? 20;
  if (!Number.isInteger(size) || size < 1 || size > DIARY_LIMIT) throw new ProblemError('invalid_request');
  return size;
}

function filterOf(options: PageOptions): DiaryFilter | null {
  if (options.year === undefined) {
    if (options.month !== undefined) throw new ProblemError('invalid_request');
    return null;
  }
  if (
    !Number.isInteger(options.year) ||
    options.year < 1 ||
    options.year > 9999 ||
    (options.month !== undefined &&
      options.month !== 'unallocated' &&
      (!Number.isInteger(options.month) || options.month < 1 || options.month > 12))
  )
    throw new ProblemError('invalid_request');
  return {
    year: options.year,
    ...(options.month === undefined ? {} : { month: options.month }),
  };
}

function filterKey(filter: DiaryFilter | null) {
  return filter ? [filter.year, filter.month === 'unallocated' ? 13 : (filter.month ?? 0)] : [0, 0];
}

/** Owner-only indexed occurrence reader. No subject enumeration, copied facts or per-row owner reads. */
export function createDiaryReads(deps: Dependencies) {
  const { pool, access, clock, tokens } = deps;

  function binding(owner: AccountActor): CursorBinding {
    return {
      operation: 'library.diary',
      parameters: { accountId: owner.accountId, caller: callerOf(owner) },
    };
  }

  function decode(owner: AccountActor, token: string, now: Date, limit?: number, filter: DiaryFilter | null = null) {
    if (token.length === 0 || token.length > 2048) throw new ProblemError('invalid_cursor');
    const decoded = decodeCursor(tokens, binding(owner), token, now.getTime());
    if (!decoded.ok) throw new ProblemError(decoded.reason === 'expired' ? 'stale_cursor' : 'invalid_cursor');
    // Filter metadata is sealed with the caller binding and is retained on cancellation handles.
    const filtered = decoded.after.length === 5 || decoded.after.length === 7;
    const [id, size] = decoded.after;
    const [year, bucket, revision] = filtered ? decoded.after.slice(2, 5) : [0, 0, null];
    const keys = decoded.after.slice(filtered ? 5 : 2);
    const [time, sessionId] = keys;
    const expected = filterKey(filter);
    if (
      (!filtered && decoded.after.length !== 2 && decoded.after.length !== 4) ||
      (filtered &&
        (typeof year !== 'number' ||
          !Number.isInteger(year) ||
          year < 1 ||
          year > 9999 ||
          typeof bucket !== 'number' ||
          !Number.isInteger(bucket) ||
          bucket < 0 ||
          bucket > 13 ||
          typeof revision !== 'string' ||
          revision.length > 36)) ||
      typeof id !== 'string' ||
      routeOf(id) !== routeOf(owner.accountId) ||
      typeof size !== 'number' ||
      !Number.isInteger(size) ||
      size < 1 ||
      size > DIARY_LIMIT ||
      (limit !== undefined &&
        (size !== limit || keys.length !== 2 || year !== expected[0] || bucket !== expected[1])) ||
      (keys.length === 2 &&
        (typeof time !== 'string' ||
          !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(time) ||
          !Number.isFinite(Date.parse(time)) ||
          typeof sessionId !== 'string' ||
          routeOf(sessionId) !== routeOf(owner.accountId)))
    )
      throw new ProblemError('invalid_cursor');
    return {
      id,
      epoch: decoded.epoch,
      after: keys.length === 2 ? { recordedStartedAt: time as string, id: sessionId as string } : null,
      revision: revision as string | null,
    };
  }

  /** The authenticated owner and client scope select this private partition, as for Continue. */
  async function snapshot<T>(
    owner: AccountActor,
    deadline: number,
    body: (client: Client, epoch: number, now: Date) => Promise<T>,
  ) {
    const route = routeOf(owner.accountId)!;
    let transaction: 'none' | 'beginning' | 'open' | 'committing' | 'rolling-back' | 'closed' = 'none';
    let uncertain = false;
    let failed = false;
    let failure: unknown;
    const remember = (error: unknown) => {
      if (!failed) {
        failed = true;
        failure = error;
      }
      return failure;
    };
    const discard = (connection: PoolClient, error: Error) => {
      uncertain = true;
      discardConnection(connection, error);
    };
    return withBoundedReadLifetime(
      (work) =>
        withConnection(pool, async (connection) => {
          try {
            return await work(connection);
          } finally {
            // The native read lifetime does not own this read/write transaction.
            if (transaction !== 'none' && transaction !== 'closed')
              discard(
                connection,
                failure instanceof Error ? failure : new Error('Diary navigation transaction did not settle'),
              );
          }
        }),
      discard,
      deadline,
      async (client) => {
        const at = await mintReadTime(client, clock);
        let now: Date;
        try {
          now = new Date(authoritativeTimeValue(at));
        } finally {
          releaseOperationalTime(at);
        }
        try {
          transaction = 'beginning';
          await client.query('BEGIN');
          transaction = 'open';
          // Serializes slot allocation and prevents terminal erasure from racing a retained navigation write.
          await client.query('SELECT account_id FROM access.account WHERE route=$1 AND account_id=$2 FOR UPDATE', [
            route,
            owner.accountId,
          ]);
          const account = await readAccount(client, route, owner.accountId);
          if (
            !account ||
            account.kind !== 'actor' ||
            account.state !== 'active' ||
            account.fenced ||
            !Number.isSafeInteger(owner.authnEpoch) ||
            owner.authnEpoch < 1 ||
            account.minimumAuthnEpoch > BigInt(owner.authnEpoch)
          )
            throw new ProblemError('forbidden');
          const partition = await readPartition(client, partitionOf(route));
          if (!partition || partition.writeState !== 'active' || partition.movedTo !== null)
            throw new ProblemError('partition_unavailable');
          const result = await body(client, partition.epoch, now);
          transaction = 'committing';
          await client.query('COMMIT');
          transaction = 'closed';
          return result;
        } catch (error) {
          remember(error);
          if (transaction === 'open' && !uncertain && Date.now() < deadline) {
            transaction = 'rolling-back';
            try {
              await client.query('ROLLBACK');
              transaction = 'closed';
            } catch {
              // The lifetime discards uncertain cleanup; the first failure remains authoritative.
            }
          }
          throw failure;
        }
      },
      {
        deadlineError: () => new AccessUnavailableError('deadline'),
        mapError(error) {
          try {
            throwAccessUnavailable(error);
          } catch (mapped) {
            return remember(mapped);
          }
          return remember(error);
        },
        isUncertainSettledQueryError: () => true,
      },
    );
  }

  async function currentNavigation(
    client: Client,
    owner: AccountActor,
    id: string,
    epoch: number,
    now: Date,
  ): Promise<DiaryNavigation> {
    const value = await readDiaryNavigation(client, routeOf(owner.accountId)!, owner.accountId, id, callerOf(owner));
    if (!value || value.epoch !== epoch || Date.parse(value.expiresAt) <= now.getTime())
      throw new ProblemError('stale_cursor');
    return value;
  }

  return {
    async list(actor: Actor, options: PageOptions, deadline: number, signal?: AbortSignal): Promise<DiaryPage> {
      const owner = ownerOf(actor);
      const limit = sizeOf(options);
      const filter = filterOf(options);
      if (options.startAt !== undefined && (options.cursor !== undefined || routeOf(options.startAt) === null))
        throw new ProblemError('invalid_request');
      const route = routeOf(owner.accountId)!;
      deadline = Math.min(deadline, deadlineFor(Math.max(1, deadline - Date.now())));
      const alive = () => {
        if (signal?.aborted || Date.now() >= deadline) throw new ProblemError('deadline_exceeded');
      };
      alive();
      return withRequestDeadline(deadline, async () => {
        await within(deadline, () =>
          admitGroup({
            ...deps,
            access: () => access,
            actor: owner,
            group: 'reading_progress',
            clientAction: 'progress_session:list',
            deadline,
          }),
        );
        let seek: DiarySeek = options.startAt ? { startAt: options.startAt } : null;
        let navigation: DiaryNavigation | null = null;
        const before = await snapshot(owner, deadline, async (client, epoch, now) => {
          alive();
          const revision = filter ? await reportedYearRevision(client, route, owner.accountId) : null;
          if (options.cursor !== undefined) {
            const decoded = decode(owner, options.cursor, now, limit, filter);
            if (decoded.epoch !== epoch || decoded.revision !== revision) throw new ProblemError('stale_cursor');
            navigation = await currentNavigation(client, owner, decoded.id, epoch, now);
            seek = decoded.after;
          }
          return {
            epoch,
            revision,
            rows: await diaryRows(client, route, owner.accountId, seek, limit + 1, filter),
          };
        });
        const shown = before.rows.slice(0, limit);
        const ids = [
          ...new Set(
            shown.flatMap((row) => (row.versionSubjectId ? [row.subjectId, row.versionSubjectId] : [row.subjectId])),
          ),
        ];
        // Shared native summary projection batches current disclosure, including redirects and missing subjects.
        const summaries = await within(deadline, () => readSubjectSummaries({ ...deps, actor: owner, deadline }, ids));
        const occurrences = shown.map((row) => ({
          ...row,
          subject: subjectView(summaries.get(row.subjectId)),
          versionSubject: row.versionSubjectId ? subjectView(summaries.get(row.versionSubjectId)) : null,
        }));
        const more = before.rows.length > limit;
        navigation = await snapshot(owner, deadline, async (client, epoch, now) => {
          alive();
          if (epoch !== before.epoch) throw new ProblemError('stale_cursor');
          const current = await diaryRows(client, route, owner.accountId, seek, limit + 1, filter);
          if (filter && (await reportedYearRevision(client, route, owner.accountId)) !== before.revision)
            throw new ProblemError('conflict');
          if (JSON.stringify(current) !== JSON.stringify(before.rows)) throw new ProblemError('conflict');
          alive();
          if (navigation) return currentNavigation(client, owner, navigation.id, epoch, now);
          return more ? createDiaryNavigation(client, route, owner.accountId, callerOf(owner), epoch, now) : null;
        });
        const last = shown.at(-1);
        const token = (keys: (string | number)[]) =>
          navigation
            ? encodeCursor(
                tokens,
                binding(owner),
                {
                  epoch: navigation.epoch,
                  after: [navigation.id, limit, ...(filter ? [...filterKey(filter), before.revision!] : []), ...keys],
                },
                Date.parse(navigation.createdAt),
              )
            : null;
        const result: DiaryPage = {
          occurrences,
          order: 'recorded_started_desc_id_desc',
          ...(before.revision
            ? {
                currentness: {
                  state: 'snapshot' as const,
                  revision: before.revision,
                },
              }
            : {}),
          next: more && last ? token([last.recordedStartedAt, last.id]) : null,
          continuation: token([]),
          expiresAt: navigation?.expiresAt ?? null,
        };
        if (Buffer.byteLength(JSON.stringify(result)) > DIARY_PAYLOAD_BYTES) throw new ProblemError('overloaded');
        alive();
        return result;
      });
    },

    /** Authenticated, caller-bound and idempotent, including an already cancelled/expired navigation. */
    async cancel(actor: Actor, token: string, deadline: number): Promise<{ cancelled: true }> {
      const owner = ownerOf(actor);
      deadline = Math.min(deadline, deadlineFor(Math.max(1, deadline - Date.now())));
      return withRequestDeadline(deadline, async () => {
        await within(deadline, () =>
          admitGroup({
            ...deps,
            access: () => access,
            actor: owner,
            group: 'reading_progress',
            clientAction: 'progress_session:list',
            deadline,
          }),
        );
        await snapshot(owner, deadline, async (client, _epoch, now) => {
          let decoded: ReturnType<typeof decode>;
          try {
            decoded = decode(owner, token, now);
          } catch (error) {
            // Expiration is already retirement; a malformed or foreign token is still invalid.
            if (error instanceof ProblemError && error.code === 'stale_cursor') return;
            throw error;
          }
          await cancelDiaryNavigation(client, routeOf(owner.accountId)!, owner.accountId, decoded.id);
        });
        return { cancelled: true };
      });
    },
  };
}
