import type { PoolClient } from 'pg';
import type { CopyOperationWork } from './contract/index.ts';
import type { EntryShelfWrite, HeadSnapshot } from './shelf-contract.ts';
import { assertPreProfileLibraryRead } from './profile-read-gate.ts';
import { newId, routeOf } from '../route/route.ts';
import type copyRead from './entry-store-copy-read.sql';
import entryDelete from './entry-store-entry-delete.sql';
import entryInsert from './entry-store-entry-insert.sql';
import entryPage from './entry-store-entry-page.sql';
import entryRead from './entry-store-entry-read.sql';
import entryUpdate from './entry-store-entry-update.sql';
import { decodeLibraryProfilePin } from './profile-pin.ts';
import { decodeCopyConditionFacts } from './copy-condition.ts';
import type { LibraryProfilePin } from './profile.ts';
import {
  copyDeleteStatementPlan,
  copyInsertStatementPlan,
  copyPageStatementPlan,
  copyReadStatementPlan,
  copyUpdateStatementPlan,
  executeCopyStatementWork,
} from './copy-operation-bounds.ts';
import { copyProfileMigrationWork } from './copy-operation-bounds.ts';
import {
  MAX_LIBRARY_PAGE_SIZE,
  type Copy,
  type CopyChanges,
  type CopyDraft,
  type CopyPage,
  type CopyStatus,
  type Entry,
  type EntryDraft,
  type EntryPage,
  type EntryState,
} from './entry-model.ts';

type Client = Pick<PoolClient, 'query'>;
type ProfileReadWork = CopyOperationWork['sessionProfileMigrationWork'];
type WriteContext = { transactionId: string; time: string };
type EntryResult = Omit<NonNullable<Awaited<ReturnType<typeof entryRead.run>>>, 'state' | 'libraryProfilePin'> & {
  state: string;
  libraryProfilePin?: unknown;
};
type CopyResult = Omit<
  NonNullable<Awaited<ReturnType<typeof copyRead.run>>>,
  'status' | 'kind' | 'libraryProfilePin' | 'mediaCondition' | 'packagingCondition'
> & { status: string; kind?: string | null; mediaCondition?: unknown; packagingCondition?: unknown };
type CopyAcceptance = Readonly<{ pin: LibraryProfilePin; kind: string; statusSupplied?: boolean }>;

const ENTRY_STATES = new Set<string>(['planned', 'in_progress', 'completed', 'paused', 'dropped']);
const COPY_STATUSES = new Set<string>(['ordered', 'owned', 'lent', 'disposed']);

function queryClient(client: Client): Client {
  return { query: client.query.bind(client) };
}

async function assertCopyProfileRead(client: Client, accountId: string, suppliedWork?: ProfileReadWork): Promise<void> {
  const route = routeOf(accountId)!;
  await executeCopyStatementWork(
    'copy.profile-migration',
    (suppliedWork ?? copyProfileMigrationWork)(route, accountId),
    () => assertPreProfileLibraryRead(client, accountId),
  );
}

function iso(value: string): string {
  return new Date(value).toISOString();
}

function asEntry(row: EntryResult): Entry {
  return {
    accountId: row.accountId,
    subjectId: row.subjectId,
    requestedSubjectId: row.requestedSubjectId,
    incarnationId: row.incarnationId,
    state: row.state,
    revision: row.revision,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    transactionId: row.transactionId,
  };
}

function asCopy(row: CopyResult): Copy {
  const conditionFacts = decodeCopyConditionFacts(row.mediaCondition, row.packagingCondition);
  return {
    id: row.id,
    accountId: row.accountId,
    subjectId: row.subjectId,
    ...(row.kind === undefined ? {} : { kind: row.kind }),
    status: row.status,
    ...(row.platformId
      ? {
          platformId: row.platformId,
          externalItemId: row.externalItemId,
          platformAccount: row.platformAccount,
        }
      : {}),
    location: row.location,
    source: row.source,
    acquiredOn: row.acquiredOn,
    disposedOn: row.disposedOn,
    note: row.note,
    ...(conditionFacts === undefined ? {} : { conditionFacts }),
    revision: row.revision,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    transactionId: row.transactionId,
  };
}

/** The caller owns current profile/access acceptance; storage only checks its private representation. */
function copyAcceptance(accepted: CopyAcceptance | undefined) {
  if (accepted === undefined) return { kind: null, library_profile_pin: null };
  const pin = decodeLibraryProfilePin(accepted.pin);
  if (pin === null) throw new Error('Invalid stored library profile pin');
  if (typeof accepted.kind !== 'string' || !/^[a-z][a-z0-9_.-]{0,63}(?![\s\S])/.test(accepted.kind))
    throw new TypeError('Invalid library copy kind');
  return { kind: accepted.kind, library_profile_pin: pin };
}

function assertState(state: string): void {
  if (!ENTRY_STATES.has(state as EntryState)) throw new TypeError('Unknown library entry state');
}

function assertStatus(status: string): void {
  if (!COPY_STATUSES.has(status as CopyStatus)) throw new TypeError('Unknown library copy status');
}

function assertLimit(limit: number): void {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('Page limit must be a positive integer');
}

function write(context: WriteContext) {
  return { transaction_id: context.transactionId, time: context.time };
}

export async function insertEntry(
  client: Client,
  route: number,
  entry: EntryDraft,
  context: WriteContext,
  pin?: LibraryProfilePin,
  shelf?: EntryShelfWrite & { head: HeadSnapshot },
): Promise<Entry> {
  const acceptedPin = pin === undefined ? null : decodeLibraryProfilePin(pin);
  if (acceptedPin === null) assertState(entry.state);
  const rows = await entryInsert.run(queryClient(client), {
    route,
    account_id: entry.accountId,
    subject_id: entry.subjectId,
    requested_subject_id: entry.requestedSubjectId,
    incarnation_id: shelf?.incarnationId ?? newId(route),
    type_id: shelf?.type?.typeId ?? null,
    source_id: shelf?.type?.sourceId ?? null,
    source_partition: shelf?.type?.stamp.partition ?? null,
    source_epoch: shelf?.type?.stamp.epoch ?? null,
    source_position: shelf?.type?.stamp.position.toString() ?? null,
    last_changed_at: shelf?.head.lastChangedAt ?? null,
    last_completed_at: shelf?.head.lastCompletedAt ?? null,
    state: entry.state,
    library_profile_pin: acceptedPin,
    ...write(context),
  });
  const row = rows[0];
  if (!row) throw new Error('Library entry insert returned no row');
  return asEntry(row);
}

export async function readEntry(
  client: Client,
  route: number,
  accountId: string,
  subjectId: string,
): Promise<Entry | null> {
  const row = await entryRead.run(queryClient(client), { route, account_id: accountId, subject_id: subjectId });
  if (row && decodeLibraryProfilePin(row.libraryProfilePin) === null) {
    await assertPreProfileLibraryRead(client, accountId);
    assertState(row.state);
  }
  return row ? asEntry(row) : null;
}

export async function readEntryFact(
  client: Client,
  route: number,
  accountId: string,
  subjectId: string,
): Promise<{ entry: Entry; pin: LibraryProfilePin | null } | null> {
  const row = await entryRead.run(queryClient(client), { route, account_id: accountId, subject_id: subjectId });
  return row ? { entry: asEntry(row), pin: decodeLibraryProfilePin(row.libraryProfilePin) } : null;
}

export async function updateEntryState(
  client: Client,
  route: number,
  accountId: string,
  subjectId: string,
  revision: number,
  state: EntryState,
  context: WriteContext,
  pin?: LibraryProfilePin,
  expectedIncarnationId?: string,
): Promise<Entry | null> {
  const acceptedPin = pin === undefined ? null : decodeLibraryProfilePin(pin);
  if (acceptedPin === null) assertState(state);
  const [row] = await entryUpdate.run(queryClient(client), {
    route,
    account_id: accountId,
    subject_id: subjectId,
    revision,
    state,
    library_profile_pin: acceptedPin,
    expected_incarnation_id: expectedIncarnationId ?? null,
    ...write(context),
  });
  return row ? asEntry(row) : null;
}

export async function deleteEntry(
  client: Client,
  route: number,
  accountId: string,
  subjectId: string,
  revision: number,
  expectedIncarnationId?: string,
): Promise<Entry | null> {
  const [row] = await entryDelete.run(queryClient(client), {
    route,
    account_id: accountId,
    subject_id: subjectId,
    revision,
    expected_incarnation_id: expectedIncarnationId ?? null,
  });
  return row ? asEntry(row) : null;
}

export async function pageEntries(client: Client, route: number, accountId: string, page: EntryPage): Promise<Entry[]> {
  assertLimit(page.limit);
  const rows = await entryPage.run(queryClient(client), {
    route,
    account_id: accountId,
    state: page.state,
    after_updated_at: page.after?.updatedAt ?? '2026-01-01T00:00:00.000Z',
    after_subject_id: page.after?.subjectId ?? '00000000-0000-0000-0000-000000000000',
    has_cursor: page.after !== null,
    limit: Math.min(MAX_LIBRARY_PAGE_SIZE, page.limit),
  });
  if (rows.some((row) => row.libraryProfilePin === null)) {
    await assertPreProfileLibraryRead(client, accountId);
    for (const row of rows) if (row.libraryProfilePin === null) assertState(row.state);
  }
  return rows.map((row) => asEntry(row));
}

export async function insertCopy(
  client: Client,
  route: number,
  copy: CopyDraft,
  context: WriteContext,
  accepted?: CopyAcceptance,
): Promise<Copy> {
  const acceptance = copyAcceptance(accepted);
  if (accepted === undefined) assertStatus(copy.status);
  const plan = copyInsertStatementPlan({
    route,
    copy_id: copy.id,
    account_id: copy.accountId,
    subject_id: copy.subjectId,
    status: copy.status,
    platform_id: copy.platformId ?? null,
    external_item_id: copy.externalItemId ?? null,
    platform_account: copy.platformAccount ?? null,
    location: copy.location,
    source: copy.source,
    acquired_on: copy.acquiredOn,
    disposed_on: copy.disposedOn,
    note: copy.note,
    media_condition: copy.conditionFacts?.mediaCondition ?? null,
    packaging_condition: copy.conditionFacts?.packagingCondition ?? null,
    ...acceptance,
    ...write(context),
  });
  const rows = await plan.run(queryClient(client));
  const row = rows[0];
  if (!row) throw new Error('Library copy insert returned no row');
  return asCopy(row);
}

export async function readCopy(
  client: Client,
  route: number,
  copyId: string,
  profileReadWork?: ProfileReadWork,
): Promise<Copy | null> {
  const row = await copyReadStatementPlan({ route, copy_id: copyId }).run(queryClient(client));
  if (row && decodeLibraryProfilePin(row.libraryProfilePin) === null) {
    await assertCopyProfileRead(client, row.accountId, profileReadWork);
    assertStatus(row.status);
  }
  return row ? asCopy(row) : null;
}

/** Read the exact stored fact without resolving or revalidating current definitions. */
export async function readCopyFact(
  client: Client,
  route: number,
  copyId: string,
): Promise<{ copy: Copy; pin: LibraryProfilePin | null; kind: string | null } | null> {
  const row = await copyReadStatementPlan({ route, copy_id: copyId }).run(queryClient(client));
  return row ? { copy: asCopy(row), pin: decodeLibraryProfilePin(row.libraryProfilePin), kind: row.kind } : null;
}

export async function updateCopy(
  client: Client,
  route: number,
  copyId: string,
  revision: number,
  changes: CopyChanges,
  context: WriteContext,
  accepted?: CopyAcceptance,
): Promise<Copy | null> {
  const acceptance = copyAcceptance(accepted);
  if (accepted === undefined) assertStatus(changes.status);
  const plan = copyUpdateStatementPlan({
    route,
    copy_id: copyId,
    revision,
    status: changes.status,
    platform_id: changes.platformId ?? null,
    external_item_id: changes.externalItemId ?? null,
    platform_account: changes.platformAccount ?? null,
    location: changes.location,
    source: changes.source,
    acquired_on: changes.acquiredOn,
    disposed_on: changes.disposedOn,
    note: changes.note,
    media_condition: changes.conditionFacts?.mediaCondition ?? null,
    packaging_condition: changes.conditionFacts?.packagingCondition ?? null,
    ...acceptance,
    // Only an explicit status accepts new meaning; metadata preserves every pin.
    library_profile_pin: accepted?.statusSupplied === false ? null : acceptance.library_profile_pin,
    ...write(context),
  });
  const row = await plan.run(queryClient(client));
  return row ? asCopy(row) : null;
}

export async function deleteCopy(
  client: Client,
  route: number,
  copyId: string,
  revision: number,
  context: WriteContext,
): Promise<Copy | null> {
  const plan = copyDeleteStatementPlan({
    route,
    copy_id: copyId,
    revision,
    deletion_id: context.transactionId,
    time: context.time,
  });
  const rows = await plan.run(queryClient(client));
  const row = rows[0];
  return row ? asCopy({ ...row, revision }) : null;
}

export async function pageCopies(
  client: Client,
  route: number,
  accountId: string,
  page: CopyPage,
  subjectId: string | null = null,
  kind: string | null = null,
  status: string | null = null,
  profileReadWork?: ProfileReadWork,
  location?: string | null,
  platformId?: string,
): Promise<Copy[]> {
  assertLimit(page.limit);
  const parameters = {
    route,
    account_id: accountId,
    after_created_at: page.after?.createdAt ?? null,
    after_copy_id: page.after?.copyId ?? null,
    limit: Math.min(MAX_LIBRARY_PAGE_SIZE, page.limit),
  };
  const plan = copyPageStatementPlan(parameters, subjectId, kind, status, location, platformId);
  const rows = await plan.run(queryClient(client));
  if (rows.some((row) => row.libraryProfilePin === null)) {
    await assertCopyProfileRead(client, accountId, profileReadWork);
    for (const row of rows) if (row.libraryProfilePin === null) assertStatus(row.status);
  }
  return rows.map((row) => asCopy(row));
}
