import type { StoredIntroductionPatch } from './collection-introduction.ts';
import { collectionCapabilities } from './collection-capabilities.ts';
import { nativeTargetFamily, type ReadingDestination } from '@rezics/operations/resource';
import { jsonObjectParameter } from '../database/json.ts';
import type { PoolClient } from 'pg';
import type {
  Collection,
  CollectionChanges,
  CollectionDraft,
  CollectionMember,
  CollectionMemberDraft,
  MemberNeighbors,
  MemberPage,
  MemberPosition,
  MemberReordering,
  CollectionVisibility,
} from './collection-model.ts';
import collectionInsert from './collection-store-collection-insert.sql';
import collectionRead from './collection-store-collection-read.sql';
import collectionUpdate from './collection-store-collection-update.sql';
import { collectionMutationApplication } from './collection-mutation.ts';
import collectionTombstone from './collection-store-collection-tombstone.sql';
import collectionDeletionRead from './collection-store-collection-deletion-read.sql';
import collectionRestore from './collection-store-collection-restore.sql';
import collectionListCurator from './collection-store-collection-list-curator.sql';
import { memberTarget } from './member-target.ts';
import memberInsert from './collection-store-collection-member-insert.sql';
import memberRead from './collection-store-collection-member-read.sql';
import memberNeighborsSql from './collection-store-collection-member-neighbors.sql';
import memberNote from './collection-store-collection-member-note.sql';
import memberMove from './collection-store-collection-member-move.sql';
import memberDelete from './collection-store-collection-member-delete.sql';
import memberRestore from './collection-store-collection-member-restore.sql';
import memberRetentionRead from './collection-store-collection-member-retention-read.sql';
import membersList from './collection-store-collection-members-list.sql';
import membersRespace from './collection-store-collection-members-respace.sql';
import { executeCollectionRetentionQuery } from './collection-retention-execution.ts';

type Client = Pick<PoolClient, 'query'>;
type WriteContext = { transactionId: string; time: string };
type CollectionResult = NonNullable<Awaited<ReturnType<typeof collectionRead.run>>>;
type MemberResult = NonNullable<Awaited<ReturnType<typeof memberRead.run>>>;

function iso(value: string): string {
  return new Date(value).toISOString();
}

function asCollection(
  row: Omit<CollectionResult, 'membershipKind' | 'builtinKind' | 'hasSavedRule'> & {
    membershipKind?: string;
    builtinKind?: string | null;
    hasSavedRule?: boolean;
  },
): Collection {
  const membershipKind = row.membershipKind === undefined ? 'curated' : row.membershipKind;
  if (membershipKind !== 'curated' && membershipKind !== 'dynamic')
    throw new Error('Invalid Collection membership kind');
  if (membershipKind === 'curated' && (row.builtinKind != null || row.hasSavedRule === true))
    throw new Error('Invalid curated Collection metadata');
  return {
    id: row.id,
    curatorAccountId: row.curatorAccountId,
    title: row.title,
    description: row.description,
    visibility: row.visibility,
    capabilities: collectionCapabilities(row.capabilities),
    presentationKind: row.presentationKind,
    coverMediaId: row.coverMediaId,
    state: row.state,
    revision: row.revision,
    memberCount: row.memberCount,
    orderEpoch: row.orderEpoch,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    ...(membershipKind === 'dynamic'
      ? {
          membershipKind,
          builtinKind: row.builtinKind ?? null,
          hasSavedRule: row.hasSavedRule ?? false,
        }
      : { membershipKind, builtinKind: null }),
  };
}

function asMember(row: MemberResult): CollectionMember {
  if (row.ordinalKey === null || row.addedAt === null)
    throw new Error('A live Collection member must retain its ordinal and added time');
  return {
    collectionId: row.collectionId,
    id: row.id,
    target: memberTarget(row),
    subjectId: row.subjectId,
    note: row.note,
    ordinalKey: row.ordinalKey,
    addedAt: iso(row.addedAt),
  };
}

function assertLimit(limit: number): void {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 5000) {
    throw new RangeError('Page limit must be an integer from 1 through 5000');
  }
}

function write(context: WriteContext) {
  return { transaction_id: context.transactionId, time: context.time };
}

export async function insertCollection(
  client: Client,
  route: number,
  collection: CollectionDraft,
  context: WriteContext,
): Promise<Collection> {
  return collectionMutationApplication().create(client, { route, collection, ...context }, async () => {
    const row = await collectionInsert.run(client, {
      route,
      id: collection.id,
      curator_account_id: collection.curatorAccountId,
      title: collection.title,
      description: collection.description,
      visibility: collection.visibility,
      capabilities: [...(collection.capabilities ?? [])],
      presentation_kind: collection.presentationKind ?? null,
      cover_media_id: collection.coverMediaId ?? null,
      ...write(context),
    });
    if (!row) throw new Error('Collection insert returned no row');
    return asCollection(row);
  });
}

export async function readCollection(client: Client, route: number, id: string): Promise<Collection | null> {
  const row = await executeCollectionRetentionQuery('collectionRead', collectionRead, client, {
    route,
    id,
  });
  return row ? asCollection(row) : null;
}

export async function updateCollection(
  client: Client,
  route: number,
  id: string,
  revision: number,
  changes: CollectionChanges,
  context: WriteContext,
  membership?: Pick<Collection, 'membershipKind' | 'builtinKind' | 'hasSavedRule'>,
  introduction?: StoredIntroductionPatch,
): Promise<Collection | null> {
  const row = await collectionUpdate.run(client, {
    route,
    id,
    revision,
    title: changes.title,
    description: changes.description,
    set_document: introduction?.description !== undefined,
    document: introduction?.description ?? null,
    set_about: introduction?.about !== undefined,
    about: introduction?.about ?? null,
    visibility: changes.visibility,
    set_capabilities: changes.capabilities !== undefined,
    capabilities: [...(changes.capabilities ?? [])],
    set_presentation_kind: changes.presentationKind !== undefined,
    presentation_kind: changes.presentationKind ?? null,
    set_cover_media_id: changes.coverMediaId !== undefined,
    cover_media_id: changes.coverMediaId ?? null,
    ...write(context),
  });
  return row
    ? asCollection({
        ...row,
        ...(membership?.membershipKind === undefined ? {} : { membershipKind: membership.membershipKind }),
        ...(membership?.builtinKind === undefined ? {} : { builtinKind: membership.builtinKind }),
        ...(membership?.hasSavedRule === undefined ? {} : { hasSavedRule: membership.hasSavedRule }),
      })
    : null;
}

export async function tombstoneCollection(
  client: Client,
  route: number,
  id: string,
  context: WriteContext,
): Promise<Collection | null> {
  const row = await executeCollectionRetentionQuery('tombstone', collectionTombstone, client, {
    route,
    id,
    ...write(context),
  });
  return row ? asCollection(row) : null;
}

// Private source metadata; purge must serialize and recheck state, revision and stamp before destructive work.
export async function readCollectionDeletion(
  client: Client,
  route: number,
  id: string,
): Promise<{
  revision: number;
  deletionId: string | null;
  deletedAt: string | null;
  purgeAfter: string | null;
} | null> {
  const row = await collectionDeletionRead.run(client, { route, id });
  return row
    ? {
        revision: row.revision,
        deletionId: row.deletionId,
        deletedAt: row.deletedAt,
        purgeAfter: row.purgeAfter,
      }
    : null;
}

export async function restoreCollection(
  client: Client,
  route: number,
  id: string,
  expectedRevision: number,
  deletionId: string,
  context: WriteContext,
): Promise<Collection | null> {
  const row = await executeCollectionRetentionQuery('restore', collectionRestore, client, {
    route,
    id,
    revision: expectedRevision,
    deletion_id: deletionId,
    ...write(context),
  });
  return row ? asCollection(row) : null;
}

export async function listCuratorCollections(
  client: Client,
  route: number,
  curatorAccountId: string,
  page: { after: string | null; visibility: CollectionVisibility | null; limit: number },
): Promise<Collection[]> {
  assertLimit(page.limit);
  const rows = await collectionListCurator.run(client, {
    route,
    curator_account_id: curatorAccountId,
    after: page.after,
    visibility: page.visibility,
    limit: page.limit,
  });
  return rows.map(asCollection);
}

export async function insertMember(
  client: Client,
  route: number,
  collectionId: string,
  member: CollectionMemberDraft,
  context: WriteContext,
): Promise<CollectionMember | null> {
  const row = await memberInsert.run(client, {
    route,
    collection_id: collectionId,
    member_id: member.id,
    target_family: nativeTargetFamily(member.target),
    target_id: member.target.id,
    note: member.note,
    destination: member.destination ? jsonObjectParameter(member.destination) : null,
    ordinal_key: member.ordinalKey,
    ...write(context),
  });
  return row ? asMember(row) : null;
}

export async function readMember(
  client: Client,
  route: number,
  collectionId: string,
  memberId: string,
): Promise<CollectionMember | null> {
  const row = await memberRead.run(client, { route, collection_id: collectionId, member_id: memberId });
  return row ? asMember(row) : null;
}

export async function memberNeighbors(
  client: Client,
  route: number,
  collectionId: string,
  position: MemberPosition,
  excludedIds: readonly string[] = [],
): Promise<MemberNeighbors | null> {
  const row = await memberNeighborsSql.run(client, {
    route,
    collection_id: collectionId,
    kind: position.kind,
    excluded_ids: [...excludedIds],
    member_id: position.kind === 'after' ? position.memberId : null,
  });
  if (!row || !row.found) return null;
  return { before: row.beforeKey, after: row.afterKey };
}

export async function updateMemberNote(
  client: Client,
  route: number,
  collectionId: string,
  memberId: string,
  note: string | null,
  context: WriteContext,
  destination?: ReadingDestination | null,
): Promise<CollectionMember | null> {
  const row = await memberNote.run(client, {
    route,
    collection_id: collectionId,
    member_id: memberId,
    note,
    set_destination: destination !== undefined,
    destination: destination ? jsonObjectParameter(destination) : null,
    transaction_id: context.transactionId,
  });
  return row ? asMember(row as MemberResult) : null;
}

export async function moveMember(
  client: Client,
  route: number,
  collectionId: string,
  memberId: string,
  ordinalKey: string,
  context: WriteContext,
): Promise<CollectionMember | null> {
  // Only the addressed occurrence is a logical move. Later physical respacing updates in the same
  // transaction remain silent in the structure journal.
  await client.query("SELECT set_config('library.collection_structure_move_member', $1, true)", [memberId]);
  const row = await memberMove.run(client, {
    route,
    collection_id: collectionId,
    member_id: memberId,
    ordinal_key: ordinalKey,
    transaction_id: context.transactionId,
  });
  await client.query("SELECT set_config('library.collection_structure_move_member', '', true)");
  return row ? asMember(row as MemberResult) : null;
}

export async function deleteMember(
  client: Client,
  route: number,
  collectionId: string,
  memberId: string,
  expectedRevision: number,
  deletionId: string,
  context: WriteContext,
): Promise<(CollectionMember & { deletionId: string; revision: number }) | null> {
  const rows = await deleteMembers(client, route, collectionId, [{ memberId, deletionId }], expectedRevision, context);
  return rows[0] ?? null;
}

/** The one native retained-deletion producer, shared by single and selected removal. */
export async function deleteMembers(
  client: Client,
  route: number,
  collectionId: string,
  items: readonly { memberId: string; deletionId: string }[],
  expectedRevision: number,
  context: WriteContext,
): Promise<(CollectionMember & { deletionId: string; revision: number })[]> {
  if (items.length < 1 || items.length > 100 || new Set(items.map((item) => item.memberId)).size !== items.length)
    throw new RangeError('Removal requires 1–100 distinct occurrences');
  const input: (typeof memberDelete)['~reylo']['input'] = {
    route,
    collection_id: collectionId,
    items: items.map((item) => ({ member_id: item.memberId, deletion_id: item.deletionId })),
    expected_revision: expectedRevision,
    ...write(context),
  };
  // Bind the JSON document once, as in native ordinal respacing; never JSON-encode an already encoded string.
  const values = memberDelete.params.map((name) => {
    const value = input[name as keyof typeof input];
    return name === 'items' ? JSON.stringify(value) : value;
  });
  const { rows } = await client.query<(typeof memberDelete)['~reylo']['element']>(memberDelete.sql, values);
  return rows.map((row) => {
    if (row.deletionId === null || row.revision === null || row.ordinalKey === null || row.addedAt === null)
      throw new Error('A removed Collection member must return its deletion episode revision');
    return {
      collectionId: row.collectionId,
      id: row.id,
      target: memberTarget(row),
      subjectId: row.subjectId,
      note: row.note,
      ordinalKey: row.ordinalKey,
      addedAt: iso(row.addedAt),
      deletionId: row.deletionId,
      revision: Number(row.revision),
    };
  });
}

export async function readMemberDeletion(client: Client, route: number, collectionId: string, memberId: string) {
  const row = await memberRetentionRead.run(client, {
    route,
    collection_id: collectionId,
    member_id: memberId,
  });
  if (!row) return row;
  return {
    ...row,
    target: memberTarget(row),
    deletionRevision: row.deletionRevision === null ? null : BigInt(row.deletionRevision),
  };
}

export async function restoreMember(
  client: Client,
  route: number,
  collectionId: string,
  memberId: string,
  deletionId: string,
  expectedRevision: number,
  context: WriteContext,
): Promise<CollectionMember | null> {
  const row = await memberRestore.run(client, {
    route,
    collection_id: collectionId,
    member_id: memberId,
    deletion_id: deletionId,
    expected_revision: expectedRevision,
    ...write(context),
  });
  return row ? asMember(row) : null;
}

export async function listMembers(
  client: Client,
  route: number,
  collectionId: string,
  page: MemberPage,
): Promise<CollectionMember[]> {
  assertLimit(page.limit);
  const rows = await membersList.run(client, {
    route,
    collection_id: collectionId,
    after_ordinal_key: page.after?.ordinalKey ?? null,
    after_member_id: page.after?.memberId ?? null,
    limit: page.limit,
  });
  return rows.map(asMember);
}

export async function respaceMembers(
  client: Client,
  route: number,
  collectionId: string,
  members: readonly MemberReordering[],
  context: WriteContext,
): Promise<number | null> {
  const memberIds = new Set<string>();
  const ordinalKeys = new Set<string>();
  for (const member of members) {
    if (memberIds.has(member.memberId)) throw new RangeError('Respace member IDs must be unique');
    if (ordinalKeys.has(member.ordinalKey)) throw new RangeError('Respace ordinal keys must be unique');
    memberIds.add(member.memberId);
    ordinalKeys.add(member.ordinalKey);
  }
  const input: (typeof membersRespace)['~reylo']['input'] = {
    route,
    collection_id: collectionId,
    items: members.map(({ memberId, ordinalKey }) => ({ member_id: memberId, ordinal_key: ordinalKey })),
    ...write(context),
  };
  const values = membersRespace.params.map((name) => {
    const value = input[name as keyof typeof input];
    return name === 'items' ? JSON.stringify(value) : value;
  });
  const { rows } = await client.query<(typeof membersRespace)['~reylo']['element']>(membersRespace.sql, values);
  return rows[0]?.orderEpoch ?? null;
}
