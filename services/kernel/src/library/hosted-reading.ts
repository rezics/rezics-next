import type { Pool } from 'pg';
import { createHash } from 'node:crypto';
import { lockAccountAuthority, deadlineClient, within } from './access-port.ts';
import { systemClock, type KernelClock } from '../clock.ts';
import {
  authoritativeTimeValue,
  checkMainRead,
  type CommandResult,
  type CommandTransaction,
} from '../command/command.ts';
import { boundedReadWindow, rollbackTransaction, withConnection } from '../database/pool.ts';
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
  sameHostedChapter,
  matchesHostedReadingTarget,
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
  type HostedReadingSelection,
  type HostedReadingView,
} from './contract/hosted-reading.ts';
import {
  addressFromRow,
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
import confirmCheckpoints from './hosted-reading-confirm.sql';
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

function exactChapter(address: HostedReadingAddress, value: HostedReadingMetadata): boolean {
  return (
    value.availability === 'available' &&
    value.kind === 'chapter' &&
    value.occurrenceId === address.occurrenceId &&
    (address.bodyLanguage === undefined || value.bodyLanguage === address.bodyLanguage) &&
    matchesHostedReadingTarget(address, value.target)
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
      ...('documentId' in value.target
        ? { catalogueId: value.target.catalogueId, documentId: value.target.documentId }
        : { threadId: value.target.threadId, postId: value.target.postId }),
      revisionId: value.target.revisionId,
      sha256: value.target.sha256,
    },
  };
}

function admittedResume(address: HostedReadingAddress, value: HostedReadingResume): HostedReadingResume {
  const metadata = admittedMetadata(address, value);
  if (metadata.availability === 'unavailable') return metadata;
  if (value.availability === 'available' && value.document.sha256 === address.targetSha256) {
    const { encoding, canonicalBytes, sha256, authorId, licence, byline } = value.document;
    return {
      ...metadata,
      document: {
        encoding,
        canonicalBytes,
        sha256,
        authorId,
        licence,
        ...(byline
          ? { byline: { label: byline.label, ...(byline.subjectId ? { subjectId: byline.subjectId } : {}) } }
          : {}),
      },
    };
  }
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

export function hostedReadingListBinding(
  owner: AccountActor,
  route: number,
  limit: number,
  operation:
    | 'library.hosted_reading.list'
    | 'library.passage_bookmarks.directory'
    | 'library.passage_notebook.export'
    | 'library.fic.list',
): CursorBinding {
  return {
    operation,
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
  // The account lock covers selection only. Reacquire and validate again after the Content read.
  const current = await lockAccountAuthority(client, route, owner.accountId);
  if (
    !current ||
    current.kind !== 'actor' ||
    current.state !== 'active' ||
    current.fenced ||
    !Number.isSafeInteger(owner.authnEpoch) ||
    owner.authnEpoch < 1 ||
    current.minimumAuthnEpoch > BigInt(owner.authnEpoch)
  )
    throw new ProblemError('forbidden');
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
        if (!committed) await rollbackTransaction(connection);
        throw error;
      }
    }),
  );
}

type HostedReadingCheckpointSelection = Readonly<{
  epoch: number;
  revision: string;
  address: HostedReadingAddress | null;
}>;

async function readHostedReadingCheckpoint(
  dependencies: HostedReadingDependencies,
  owner: AccountActor,
  subjectId: string,
  deadline: number,
  signal?: AbortSignal,
): Promise<HostedReadingCheckpointSelection> {
  hostedReadingRequestAlive(deadline, signal);
  await checkMainRead(dependencies.pool, owner, deadline, true);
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
      if (!row || row.saved_revision === null)
        return { epoch: home.epoch, revision: row?.revision ?? '0', address: null };
      if (row.saved_revision !== row.revision) throw new ProblemError('dependency_unavailable');
      return { epoch: home.epoch, revision: row.revision, address: addressFromRow(row) };
    },
    signal,
  );
}

async function confirmHostedReadingOwnerCurrent(
  dependencies: HostedReadingDependencies,
  owner: AccountActor,
  selectedEpoch: number,
  selected: readonly { subjectId: string; revision: string }[],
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
      // The durable revision detects a save followed by a clear even when both observations are empty.
      const result = await confirmCheckpoints.run(client, {
        route: current.route,
        account_id: owner.accountId,
        subject_ids: selected.map(({ subjectId }) => subjectId),
        revisions: selected.map(({ revision }) => revision),
      });
      if (result?.changed !== false) throw new ProblemError('dependency_unavailable');
    },
    signal,
  );
  // Even an empty result exposes the owner's revision. Never hold the home
  // connection across the private authority call, including on a one-slot pool.
  await checkMainRead(dependencies.pool, owner, deadline, true);
  hostedReadingRequestAlive(deadline, signal);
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
      const binding = hostedReadingListBinding(owner, route, limit, 'library.hosted_reading.list');
      await checkMainRead(dependencies.pool, owner, deadline, true);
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
      const { revision, address } = stored;
      const selected = [{ subjectId, revision }];
      if (!address) {
        await confirmHostedReadingOwnerCurrent(dependencies, owner, stored.epoch, selected, deadline, signal);
        return { state: 'none', subjectId, revision };
      }
      const exact = await dependencies.content.resolveExact(owner, hostedChapterAddress(address), deadline);
      const resume = admittedResume(address, exact);
      await confirmHostedReadingOwnerCurrent(dependencies, owner, stored.epoch, selected, deadline, signal);
      return {
        state: 'saved' as const,
        subjectId,
        revision,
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
      const { revision, address } = stored;
      const selected = [{ subjectId, revision }];
      if (!address) {
        await confirmHostedReadingOwnerCurrent(dependencies, owner, stored.epoch, selected, deadline, signal);
        return { state: 'none', subjectId, revision };
      }
      const metadata = await readMetadata(owner, address, deadline);
      await confirmHostedReadingOwnerCurrent(dependencies, owner, stored.epoch, selected, deadline, signal);
      return {
        state: 'saved',
        subjectId,
        revision,
        address,
        metadata,
      };
    },
  };
}

export function checkpointWriteParams(route: number, accountId: string, input: HostedReadingSelection) {
  return {
    route,
    account_id: accountId,
    subject_id: input.subjectId,
    catalogue_id: input.catalogueId,
    publication_revision_id: input.publicationRevisionId,
    occurrence_id: input.occurrenceId,
    body_language: input.bodyLanguage ?? null,
    target_post_id: input.targetPostId ?? null,
    target_document_id: input.targetDocumentId ?? null,
    target_revision_id: input.targetRevisionId,
    target_sha256: input.targetSha256,
    document_block_id: input.documentPosition?.blockId ?? null,
    document_offset: input.documentPosition?.offset ?? null,
  };
}

/** Only a fresh command can advance the revision the reader observed, including an empty position. */
async function advanceObservedCheckpoint(
  tx: CommandTransaction,
  route: number,
  accountId: string,
  { subjectId, expectedRevision }: Pick<HostedReadingSaveInput, 'subjectId' | 'expectedRevision'>,
) {
  const key = { route, account_id: accountId, subject_id: subjectId };
  if (!(await lockCheckpointFence.run(tx, key))) throw new ProblemError('conflict');
  const next = await advanceCheckpointFence.run(tx, { ...key, expected_revision: expectedRevision });
  if (!next) throw new ProblemError('conflict');
  return next;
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
            try {
              return await dependencies.content.validateSelection(
                actor,
                { ...hostedChapterAddress(value), subjectId: value.subjectId },
                deadline,
              );
            } catch (error) {
              return { ok: false as const, error };
            }
          },
        },
        async (tx, _command, validated): Promise<CommandResult<HostedReadingSaveResult>> => {
          // An authorized replay returns its receipt before today's chapter admission and revision checks.
          if (!validated.ok) {
            if ('error' in validated) throw validated.error;
            throw new ProblemError(validated.reason === 'invalid_selection' ? 'invalid_request' : 'not_found');
          }
          if (!sameHostedChapter(value, validated.address)) throw new ProblemError('invalid_request');
          const params = checkpointWriteParams(route, actor.accountId, value);
          const nextFence = await advanceObservedCheckpoint(tx, route, actor.accountId, value);
          const row = nextFence.has_checkpoint
            ? await updateCheckpoint.run(tx, {
                ...params,
                revision: nextFence.revision,
                expected_revision: value.expectedRevision,
              })
            : await insertCheckpoint.run(tx, { ...params, revision: nextFence.revision });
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
        async (tx, command): Promise<CommandResult<HostedReadingClearResult>> => {
          const nextFence = await advanceObservedCheckpoint(tx, route, actor.accountId, value);
          const removed = await deleteCheckpoint.run(tx, {
            at: authoritativeTimeValue(command.time),
            route,
            account_id: actor.accountId,
            subject_id: value.subjectId,
            expected_revision: value.expectedRevision,
          });
          if (!removed) throw new ProblemError('conflict');
          return {
            value: { subjectId: value.subjectId, cleared: true },
            events: [
              {
                type: HOSTED_READING_CHANGED_EVENT,
                subject: actor.accountId,
                data: { subjectId: value.subjectId, revision: nextFence.revision },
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
    const address = addressFromRow(row);
    const { target_post_id: _post, target_document_id: _document, body_language, ...record } = row;
    return {
      ...record,
      ...('targetDocumentId' in address
        ? { target_document_id: address.targetDocumentId }
        : { target_post_id: address.targetPostId }),
      bodyLanguage: body_language,
      changed_at: changedAt,
    };
  });
}
