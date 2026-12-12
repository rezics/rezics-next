import type { Pool } from 'pg';
import { createHash } from 'node:crypto';
import { readAccount, deadlineClient, within } from './access-port.ts';
import { systemClock, type KernelClock } from '../clock.ts';
import type { CommandResult } from '../command/command.ts';
import { boundedReadWindow, withConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import type { Access, AccountActor, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readPartition } from '../partition/partition.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { createLibraryCommandRunner } from './command-support.ts';
import {
  HOSTED_READING_LIST_LIMIT,
  HOSTED_READING_CHANGED_EVENT,
  hostedChapterAddress,
  type HostedReadingAddress,
  type HostedReadingListQuery,
  type HostedReadingListView,
  type HostedReadingClearInput,
  type HostedReadingClearResult,
  type HostedReadingPort,
  type HostedReadingMetadata,
  type HostedReadingResume,
  type HostedReadingMetadataView,
  type HostedReadingSaveInput,
  type HostedReadingSaveResult,
  type HostedReadingView,
} from './contract/hosted-reading.ts';
import {
  addressFromRow,
  hostedReadingPositionFromRow,
  hostedReadingUuid,
  type HostedReadingRow,
  validateHostedReadingClear,
  validateHostedReadingSave,
} from './hosted-reading-validate.ts';
export {
  addressFromRow,
  hostedReadingPositionFromRow,
  parseHostedReadingPosition,
  validateHostedReadingClear,
  validateHostedReadingSave,
  type HostedReadingRow,
} from './hosted-reading-validate.ts';
import readCheckpoint from './hosted-reading-read.sql';
import insertCheckpoint from './hosted-reading-insert.sql';
import updateCheckpoint from './hosted-reading-update.sql';
import deleteCheckpoint from './hosted-reading-delete.sql';
import lockCheckpointFence from './hosted-reading-fence-lock.sql';
import advanceCheckpointFence from './hosted-reading-fence-advance.sql';
import exportPage from './hosted-reading-export.sql';
import checkpointPage from './hosted-reading-page.sql';

export type HostedReadingDependencies = {
  pool: Pool;
  tokens: KeyRing;
  access?: Access;
  clock?: KernelClock;
  content: HostedReadingPort;
};

function requireOwner(actor: Actor, action: string): asserts actor is Actor & { kind: 'account' } {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const route = routeOf(actor.accountId);
  if (route === null || !actor.scopes.includes(action)) throw new ProblemError('forbidden');
}

async function authorizeOwner(
  client: { query: Pool['query'] },
  route: number,
  actor: Actor & { kind: 'account' },
): Promise<void> {
  const owner = await readAccount(client, route, actor.accountId);
  if (
    !owner ||
    owner.kind !== 'actor' ||
    owner.state !== 'active' ||
    owner.fenced ||
    !Number.isSafeInteger(actor.authnEpoch) ||
    actor.authnEpoch < 1 ||
    owner.minimumAuthnEpoch > BigInt(actor.authnEpoch)
  )
    throw new ProblemError('forbidden');
}

function exactChapter(address: HostedReadingAddress, value: HostedReadingMetadata): boolean {
  return (
    value.availability === 'available' &&
    value.kind === 'chapter' &&
    value.occurrenceId === address.occurrenceId &&
    (address.bodyLanguage === undefined || value.bodyLanguage === address.bodyLanguage) &&
    value.target.postId === address.targetPostId &&
    value.target.revisionId === address.targetRevisionId &&
    value.target.sha256 === address.targetSha256
  );
}

function withheldChapter(
  address: HostedReadingAddress,
): Extract<HostedReadingMetadata, { availability: 'unavailable' }> {
  return { availability: 'unavailable', occurrenceId: address.occurrenceId, kind: 'unknown' };
}

function admittedMetadata(address: HostedReadingAddress, value: HostedReadingMetadata): HostedReadingMetadata {
  if (value.availability === 'unavailable' && value.occurrenceId === address.occurrenceId)
    return { availability: 'unavailable', occurrenceId: address.occurrenceId, kind: value.kind };
  if (value.availability !== 'available' || !exactChapter(address, value)) return withheldChapter(address);
  return {
    availability: 'available',
    occurrenceId: value.occurrenceId,
    parentId: value.parentId,
    position: value.position,
    kind: value.kind,
    title: value.title,
    ...(value.bodyLanguage === undefined ? {} : { bodyLanguage: value.bodyLanguage }),
    target: {
      threadId: value.target.threadId,
      postId: value.target.postId,
      revisionId: value.target.revisionId,
      sha256: value.target.sha256,
    },
  };
}

function admittedResume(address: HostedReadingAddress, value: HostedReadingResume): HostedReadingResume {
  const metadata = admittedMetadata(address, value);
  if (metadata.availability === 'unavailable') return metadata;
  if (value.availability === 'available' && value.document.sha256 === address.targetSha256)
    return { ...metadata, document: value.document };
  return withheldChapter(address);
}

type HostedReadingPageRow = HostedReadingRow &
  Readonly<{
    subject_id: string;
    activity_sequence: string;
    activity_at: string;
  }>;

function listCaller(owner: AccountActor): string {
  return createHash('sha256')
    .update(JSON.stringify([owner.clientId, owner.requestedBy, owner.authnEpoch, [...new Set(owner.scopes)].sort()]))
    .digest('hex');
}

function listBinding(owner: AccountActor, route: number, limit: number): CursorBinding {
  return {
    operation: 'library.hosted_reading.list',
    parameters: { accountId: owner.accountId, route, caller: listCaller(owner), limit },
  };
}

function hostedReadingRequestAlive(deadline: number, signal?: AbortSignal): void {
  if (signal?.aborted || Date.now() >= deadline) throw new ProblemError('deadline_exceeded');
}

const HOSTED_READING_METADATA_CONCURRENCY = 4;

type HostedReadingOwnerHome = Readonly<{ route: number; epoch: number }>;

async function admitHostedReadingOwnerHome(
  client: { query: Pool['query'] },
  owner: AccountActor,
): Promise<HostedReadingOwnerHome> {
  const route = routeOf(owner.accountId)!;
  await client.query('SELECT account_id FROM access.account WHERE route=$1 AND account_id=$2 FOR SHARE', [
    route,
    owner.accountId,
  ]);
  await authorizeOwner(client, route, owner);
  const partition = await readPartition(client, partitionOf(route));
  if (!partition || partition.writeState !== 'active' || partition.movedTo !== null)
    throw new ProblemError('partition_unavailable');
  return { route, epoch: partition.epoch };
}

export async function withHostedReadingOwnerHome<T>(
  dependencies: Pick<HostedReadingDependencies, 'pool'>,
  owner: AccountActor,
  deadline: number,
  action: (client: { query: Pool['query'] }, home: HostedReadingOwnerHome) => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  hostedReadingRequestAlive(deadline, signal);
  return within(deadline, () =>
    withConnection(dependencies.pool, async (connection) => {
      const client = deadlineClient(connection, deadline);
      let committed = false;
      try {
        await client.query('BEGIN');
        const home = await admitHostedReadingOwnerHome(client, owner);
        hostedReadingRequestAlive(deadline, signal);
        const result = await action(client, home);
        hostedReadingRequestAlive(deadline, signal);
        await client.query('COMMIT');
        committed = true;
        return result;
      } catch (error) {
        if (!committed) await connection.query('ROLLBACK');
        throw error;
      }
    }),
  );
}

type HostedReadingCheckpointSelection = Readonly<{ epoch: number; row: HostedReadingRow | null }>;

async function readHostedReadingCheckpoint(
  dependencies: HostedReadingDependencies,
  owner: AccountActor,
  subjectId: string,
  deadline: number,
  signal?: AbortSignal,
): Promise<HostedReadingCheckpointSelection> {
  return withHostedReadingOwnerHome(
    dependencies,
    owner,
    deadline,
    async (client, home) => {
      const row = await readCheckpoint.run(client, {
        route: home.route,
        account_id: owner.accountId,
        subject_id: subjectId,
      });
      await authorizeOwner(client, home.route, owner);
      const found = Array.isArray(row) ? row[0] : row;
      return { epoch: home.epoch, row: found ? (found as HostedReadingRow) : null };
    },
    signal,
  );
}

async function confirmHostedReadingOwnerCurrent(
  dependencies: HostedReadingDependencies,
  owner: AccountActor,
  selectedEpoch: number,
  selected: readonly { subjectId: string; revision: string | null }[],
  deadline: number,
  signal?: AbortSignal,
): Promise<void> {
  await withHostedReadingOwnerHome(
    dependencies,
    owner,
    deadline,
    async (client, current) => {
      if (current.epoch !== selectedEpoch) throw new ProblemError('stale_cursor');
      if (!selected.length) return;
      // Content work runs after the selecting transaction releases its home. Recheck the exact displayed
      // checkpoints in one bounded statement. Revisions survive clear and re-creation, so equality detects ABA.
      const { rows } = await client.query<{ changed: boolean }>(
        `SELECT EXISTS (
           SELECT 1
           FROM unnest($3::uuid[], $4::bigint[]) AS expected(subject_id, revision)
           LEFT JOIN LATERAL (
             SELECT revision FROM library.hosted_reading
             WHERE route=$1 AND account_id=$2::uuid AND subject_id=expected.subject_id
             LIMIT 1
           ) AS stored ON true
           WHERE stored.revision IS DISTINCT FROM expected.revision
         ) AS changed`,
        [
          current.route,
          owner.accountId,
          selected.map(({ subjectId }) => subjectId),
          selected.map(({ revision }) => revision),
        ],
      );
      if (rows[0]?.changed !== false) throw new ProblemError('dependency_unavailable');
    },
    signal,
  );
}

export function createHostedReadingReads(dependencies: HostedReadingDependencies) {
  async function readMetadata(owner: AccountActor, address: HostedReadingAddress, deadline: number) {
    const metadata = await dependencies.content.readMetadata(owner, hostedChapterAddress(address), deadline);
    return admittedMetadata(address, metadata);
  }

  return {
    async list(
      actor: Actor,
      query: HostedReadingListQuery,
      deadline: number,
      signal?: AbortSignal,
    ): Promise<HostedReadingListView> {
      requireOwner(actor, 'progress_session:list');
      const owner = actor as AccountActor;
      const limit = query.limit ?? HOSTED_READING_LIST_LIMIT;
      if (!Number.isInteger(limit) || limit < 1 || limit > HOSTED_READING_LIST_LIMIT)
        throw new ProblemError('invalid_request');
      if (
        query.cursor !== undefined &&
        (typeof query.cursor !== 'string' || query.cursor.length < 1 || query.cursor.length > 4096)
      )
        throw new ProblemError('invalid_cursor');
      const route = routeOf(owner.accountId)!;
      const alive = () => {
        if (signal?.aborted || Date.now() >= deadline) throw new ProblemError('deadline_exceeded');
      };
      alive();
      const now = (dependencies.clock ?? systemClock)().getTime();
      const binding = listBinding(owner, route, limit);
      const selected = await withHostedReadingOwnerHome(
        dependencies,
        owner,
        deadline,
        async (client, home) => {
          let afterSequence: string | null = null;
          let afterSubjectId: string | null = null;
          if (query.cursor !== undefined) {
            const cursor = decodeCursor(dependencies.tokens, binding, query.cursor, now);
            if (!cursor.ok) throw new ProblemError(cursor.reason === 'expired' ? 'stale_cursor' : 'invalid_cursor');
            if (cursor.epoch !== home.epoch) throw new ProblemError('stale_cursor');
            const [sequence, subjectId] = cursor.after;
            if (
              cursor.after.length !== 2 ||
              typeof sequence !== 'string' ||
              !/^[1-9][0-9]{0,18}$/.test(sequence) ||
              BigInt(sequence) > 9_223_372_036_854_775_807n ||
              !hostedReadingUuid(subjectId)
            )
              throw new ProblemError('invalid_cursor');
            afterSequence = sequence;
            afterSubjectId = subjectId;
          }
          alive();
          const rows = await checkpointPage.run(client, {
            route,
            account_id: owner.accountId,
            after_sequence: afterSequence,
            after_subject_id: afterSubjectId,
            limit: limit + 1,
          });
          await authorizeOwner(client, home.route, owner);
          return { epoch: home.epoch, rows: rows as HostedReadingPageRow[] };
        },
        signal,
      );

      const shown = selected.rows.slice(0, limit);
      const items = await boundedReadWindow(
        shown,
        HOSTED_READING_METADATA_CONCURRENCY,
        async (row) => {
          const address = addressFromRow(row);
          const metadata = await readMetadata(owner, address, deadline);
          return {
            subjectId: row.subject_id,
            revision: row.revision,
            address,
            activityAt: row.activity_at,
            metadata,
          };
        },
        alive,
      );
      alive();
      await confirmHostedReadingOwnerCurrent(
        dependencies,
        owner,
        selected.epoch,
        shown.map((row) => ({ subjectId: row.subject_id, revision: row.revision })),
        deadline,
        signal,
      );
      const last = shown.at(-1);
      return {
        items,
        nextCursor:
          selected.rows.length > limit && last
            ? encodeCursor(
                dependencies.tokens,
                binding,
                { epoch: selected.epoch, after: [last.activity_sequence, last.subject_id] },
                now,
              )
            : null,
      };
    },
    async get(actor: Actor, subjectId: string, deadline: number, signal?: AbortSignal): Promise<HostedReadingView> {
      if (!hostedReadingUuid(subjectId)) throw new ProblemError('invalid_request');
      requireOwner(actor, 'progress_session:list');
      const owner = actor as AccountActor;
      const stored = await readHostedReadingCheckpoint(dependencies, owner, subjectId, deadline, signal);
      const selected = [{ subjectId, revision: stored.row?.revision ?? null }];
      if (!stored.row) {
        await confirmHostedReadingOwnerCurrent(dependencies, owner, stored.epoch, selected, deadline, signal);
        return { state: 'none' as const, subjectId };
      }
      const address = addressFromRow(stored.row);
      const exact = await dependencies.content.resolveExact(owner, hostedChapterAddress(address), deadline);
      const resume = admittedResume(address, exact);
      await confirmHostedReadingOwnerCurrent(dependencies, owner, stored.epoch, selected, deadline, signal);
      return {
        state: 'saved' as const,
        subjectId,
        revision: stored.row.revision,
        address,
        resume,
      };
    },
    async getMetadata(
      actor: Actor,
      subjectId: string,
      deadline: number,
      signal?: AbortSignal,
    ): Promise<HostedReadingMetadataView> {
      if (!hostedReadingUuid(subjectId)) throw new ProblemError('invalid_request');
      requireOwner(actor, 'progress_session:list');
      const owner = actor as AccountActor;
      const stored = await readHostedReadingCheckpoint(dependencies, owner, subjectId, deadline, signal);
      const selected = [{ subjectId, revision: stored.row?.revision ?? null }];
      if (!stored.row) {
        await confirmHostedReadingOwnerCurrent(dependencies, owner, stored.epoch, selected, deadline, signal);
        return { state: 'none', subjectId };
      }
      const address = addressFromRow(stored.row);
      const metadata = await readMetadata(owner, address, deadline);
      await confirmHostedReadingOwnerCurrent(dependencies, owner, stored.epoch, selected, deadline, signal);
      return {
        state: 'saved',
        subjectId,
        revision: stored.row.revision,
        address,
        metadata,
      };
    },
  };
}

type StoredWrite = HostedReadingRow;

function writeParams(route: number, accountId: string, input: HostedReadingSaveInput) {
  return {
    route,
    account_id: accountId,
    subject_id: input.subjectId,
    catalogue_id: input.catalogueId,
    publication_revision_id: input.publicationRevisionId,
    occurrence_id: input.occurrenceId,
    body_language: input.bodyLanguage ?? null,
    target_post_id: input.targetPostId,
    target_revision_id: input.targetRevisionId,
    target_sha256: input.targetSha256,
    document_block_id: input.documentPosition?.blockId ?? null,
    document_offset: input.documentPosition?.offset ?? null,
  };
}

export function createHostedReadingCommands(dependencies: HostedReadingDependencies) {
  const runner = createLibraryCommandRunner(dependencies);
  return {
    async save(actor: Actor, input: HostedReadingSaveInput, requestKey: string, deadline: number) {
      const value = validateHostedReadingSave(input);
      requireOwner(actor, 'progress_session:update');
      const route = routeOf(actor.accountId)!;
      return runner.ownAccountPrepared(
        actor,
        {
          action: 'progress_session:update',
          kind: 'library.hosted_reading.save',
          requestKey,
          input: value,
          deadline,
          async prepare() {
            const validated = await dependencies.content.validateSelection(
              actor,
              { ...hostedChapterAddress(value), subjectId: value.subjectId },
              deadline,
            );
            if (!validated.ok) {
              if (validated.reason === 'not_found') throw new ProblemError('not_found');
              if (validated.reason === 'unavailable') throw new ProblemError('not_found');
              throw new ProblemError('invalid_request');
            }
            if (
              validated.address.catalogueId !== value.catalogueId ||
              validated.address.publicationRevisionId !== value.publicationRevisionId ||
              validated.address.occurrenceId !== value.occurrenceId ||
              validated.address.bodyLanguage !== value.bodyLanguage ||
              validated.address.targetPostId !== value.targetPostId ||
              validated.address.targetRevisionId !== value.targetRevisionId ||
              validated.address.targetSha256 !== value.targetSha256
            )
              throw new ProblemError('invalid_request');
          },
        },
        async (tx): Promise<CommandResult<HostedReadingSaveResult>> => {
          const params = writeParams(route, actor.accountId, value);
          const locked = await lockCheckpointFence.run(tx, {
            route,
            account_id: actor.accountId,
            subject_id: value.subjectId,
          });
          const fence = (Array.isArray(locked) ? locked[0] : locked) as { revision: string } | undefined;
          if (!fence) throw new ProblemError('conflict');
          const advanced = await advanceCheckpointFence.run(tx, {
            route,
            account_id: actor.accountId,
            subject_id: value.subjectId,
            expected_revision: value.expectedRevision ?? fence.revision,
          });
          const nextFence = (Array.isArray(advanced) ? advanced[0] : advanced) as { revision: string } | undefined;
          if (!nextFence) throw new ProblemError('conflict');
          const written =
            value.expectedRevision === null
              ? await insertCheckpoint.run(tx, { ...params, revision: nextFence.revision })
              : await updateCheckpoint.run(tx, {
                  ...params,
                  revision: nextFence.revision,
                  expected_revision: value.expectedRevision,
                });
          const row = (Array.isArray(written) ? written[0] : written) as StoredWrite | undefined;
          if (!row) throw new ProblemError('conflict');
          return {
            value: { subjectId: value.subjectId, revision: row.revision, address: addressFromRow(row) },
            events: [
              {
                type: HOSTED_READING_CHANGED_EVENT,
                subject: actor.accountId,
                data: { subjectId: value.subjectId, revision: row.revision },
              },
            ],
          };
        },
      );
    },
    async clear(actor: Actor, input: HostedReadingClearInput, requestKey: string) {
      const value = validateHostedReadingClear(input);
      requireOwner(actor, 'progress_session:update');
      const route = routeOf(actor.accountId)!;
      return runner.ownAccount(
        actor,
        {
          action: 'progress_session:update',
          kind: 'library.hosted_reading.clear',
          requestKey,
          input: value,
        },
        async (tx): Promise<CommandResult<HostedReadingClearResult>> => {
          const locked = await lockCheckpointFence.run(tx, {
            route,
            account_id: actor.accountId,
            subject_id: value.subjectId,
          });
          const fence = (Array.isArray(locked) ? locked[0] : locked) as { revision: string } | undefined;
          if (!fence) throw new ProblemError('conflict');
          const advanced = await advanceCheckpointFence.run(tx, {
            route,
            account_id: actor.accountId,
            subject_id: value.subjectId,
            expected_revision: value.expectedRevision,
          });
          if (!(Array.isArray(advanced) ? advanced[0] : advanced)) throw new ProblemError('conflict');
          const removed = await deleteCheckpoint.run(tx, {
            route,
            account_id: actor.accountId,
            subject_id: value.subjectId,
            expected_revision: value.expectedRevision,
          });
          const row = Array.isArray(removed) ? removed[0] : removed;
          if (!row) throw new ProblemError('conflict');
          return {
            value: { subjectId: value.subjectId, cleared: true },
            events: [
              {
                type: HOSTED_READING_CHANGED_EVENT,
                subject: actor.accountId,
                data: { subjectId: value.subjectId, revision: value.expectedRevision },
              },
            ],
          };
        },
      );
    },
  };
}

export async function readHostedReadingExportPage(
  client: { query: Pool['query'] },
  route: number,
  accountId: string,
  afterId: string,
  limit: number,
) {
  const rows = await exportPage.run(client, {
    route,
    account_id: accountId,
    after_id: afterId,
    limit,
  });
  return rows.map((row) => {
    const changedAt = row.changed_at;
    if (changedAt === null) throw new ProblemError('partition_unavailable');
    hostedReadingPositionFromRow(row.document_block_id, row.document_offset);
    return { ...row, changed_at: changedAt };
  });
}
