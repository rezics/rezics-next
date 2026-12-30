import {
  isLibraryDraft,
  isLibraryId,
  isLibraryResource,
  matchesLibraryQuery,
  type LibraryPage,
  type LibraryQuery,
  type LibraryReceipt,
  type LibraryResource,
  type LibraryWrite,
} from '@rezics/library-contract';
import { limit, orderBy, where } from 'reylo';
import { consumeTrash, registerTrash, type TrashItem } from '../command/trash.ts';
import { routeOf } from '../route/route.ts';
import readWithdrawal from './trash-resource-read.sql';
import reconnect from './trash-resource-reconnect.sql';
import restore from './trash-resource-restore.sql';
import withdraw from './trash-resource-withdraw.sql';
import type { CommandTransaction } from '../command/command.ts';
import { jsonArrayParameter, jsonObjectParameter } from '../database/json.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient, AccountActor } from '../request/access.ts';
import { decodeCursor, encodeCursor } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import advance from './resource-advance.sql';
import generation from './resource-generation.sql';
import page from './resource-page.sql';
import read from './resource-read.sql';
import referenced from './resource-referenced.sql';
import repositoryPage from './resource-repository-page.sql';
import save from './resource-save.sql';
import allocate from './resource-target-allocate.sql';
import release from './resource-target-release.sql';

export type ResourceOwner = { route: number; account_id: string };
export type ResourceVisit = { owner: ResourceOwner; epoch: number; membership: string | null; actor: AccountActor };
const first = '00000000-0000-0000-0000-000000000000';

function resource(row: { id: string; draft: unknown; revision: string }): LibraryResource {
  if (!isLibraryDraft(row.draft)) throw new ProblemError('dependency_unavailable');
  const item = { ...row.draft, id: row.id, revision: Number(row.revision) };
  if (!isLibraryResource(item)) throw new ProblemError('dependency_unavailable');
  return item;
}

export async function getResource(db: AccessClient, owner: ResourceOwner, id: string) {
  const row = await nativeSourceQuery(db, read, { ...owner, id });
  return !row || row.draft === null ? null : resource(row);
}

export async function listResources(
  db: AccessClient,
  tokens: KeyRing,
  { actor, epoch, owner, membership }: ResourceVisit,
  query: LibraryQuery,
): Promise<LibraryPage> {
  const size = query.limit ?? 24;
  const binding = {
    operation: 'library_resource.list',
    parameters: {
      accountId: actor.accountId,
      authnEpoch: actor.authnEpoch,
      clientId: actor.clientId,
      membership,
      scope: query.scope,
      kind: query.kind ?? null,
      repositoryId: query.repositoryId ?? null,
      query: query.query ?? '',
      size,
    },
  };
  const cursor = query.cursor === undefined ? null : decodeCursor(tokens, binding, query.cursor);
  if (cursor && !cursor.ok) throw new ProblemError(cursor.reason === 'expired' ? 'stale_cursor' : 'invalid_cursor');
  const after = cursor ? cursor.after[0] : first;
  if (cursor && (cursor.after.length !== 2 || !isLibraryId(after))) throw new ProblemError('invalid_cursor');
  const head = (await nativeSourceQuery(db, generation, owner))?.generation;
  if (cursor && (cursor.epoch !== epoch || cursor.after[1] !== head)) throw new ProblemError('stale_cursor');
  if (!head) return { items: [], next: null };

  const order = orderBy`${page.$id} ASC`;
  const take = limit(size + 1);
  const seek = query.kind
    ? page.extend(where`${page.$kind} = ${query.kind}::text`, order, take)
    : page.extend(order, take);
  const key = { ...owner, after: String(after) };
  const rows = query.repositoryId
    ? await nativeSourceQuery(db, repositoryPage, { ...key, repository_id: query.repositoryId, take: size + 1 })
    : await nativeSourceQuery(db, seek, key);
  // Continue past the last examined row, even when none of the names matched.
  const examined = rows.slice(0, size).map(resource);
  const next =
    rows.length > size ? encodeCursor(tokens, binding, { epoch, after: [examined[size - 1]!.id, head] }) : null;
  return { items: examined.filter((item) => matchesLibraryQuery(item, query)), next };
}

export async function saveResource(
  tx: CommandTransaction,
  owner: ResourceOwner,
  { id, draft, expectedRevision }: LibraryWrite,
  actorId: string,
): Promise<LibraryReceipt> {
  const key = { ...owner, id };
  // The scope lock also orders a repository deletion against new incoming references.
  await nativeSourceQuery(tx, advance, owner);
  const row = await nativeSourceQuery(tx, read, key);
  if (
    row?.draft === null ||
    Number(row?.revision ?? 0) !== expectedRevision ||
    expectedRevision === Number.MAX_SAFE_INTEGER
  )
    throw new ProblemError('conflict');
  const previous = row ? resource(row) : null;
  if (previous && draft && previous.kind !== draft.kind) throw new ProblemError('conflict');
  if (!draft && previous?.kind === 'repository' && (await nativeSourceQuery(tx, referenced, key)))
    throw new ProblemError('conflict');

  const old = new Map(previous?.targets.map((target) => [target.id, target]));
  const added = [];
  for (const target of draft?.targets ?? []) {
    const existing = old.get(target.id);
    if (!existing) added.push({ target_id: target.id, repository_id: target.repositoryId ?? null });
    else if (existing.kind !== target.kind || existing.repositoryId !== target.repositoryId)
      throw new ProblemError('conflict');
    old.delete(target.id);
  }

  const current = { ...key, expected: String(expectedRevision) };
  const saved = draft
    ? await nativeSourceQuery(tx, save, { ...current, draft: jsonObjectParameter(draft) })
    : await nativeSourceQuery(tx, withdraw, {
        ...current,
        deletion_id: (
          await registerTrash(tx, {
            route: routeOf(actorId)!,
            ownerId: actorId,
            kind: 'library_resource',
            id,
            parentId: owner.account_id,
          })
        ).deletionId,
      });
  if (!saved) throw new ProblemError('conflict');
  if (old.size) await nativeSourceQuery(tx, release, { ...key, targets: [...old.keys()] });
  if (added.length) {
    const inserted = await nativeSourceQuery(tx, allocate, { ...key, targets: jsonArrayParameter(added) });
    if (inserted.length !== added.length) throw new ProblemError('conflict');
  }
  return { id, revision: Number(saved.revision) };
}

export async function withdrawnResource(tx: CommandTransaction, owner: ResourceOwner, item: TrashItem) {
  const row = await nativeSourceQuery(tx, readWithdrawal, { ...owner, id: item.id, deletion_id: item.deletionId });
  if (!row || !isLibraryDraft(row.draft)) throw new ProblemError('not_found');
  return row.draft;
}

export async function restoreResource(
  tx: CommandTransaction,
  owner: ResourceOwner,
  item: TrashItem,
): Promise<LibraryReceipt> {
  await nativeSourceQuery(tx, advance, owner);
  const draft = await withdrawnResource(tx, owner, item);
  if (!(await consumeTrash(tx, item))) throw new ProblemError('not_found');
  const key = { ...owner, id: item.id };
  const saved = await nativeSourceQuery(tx, restore, { ...key, deletion_id: item.deletionId });
  if (!saved) throw new ProblemError('conflict');
  if (draft.targets.length) {
    const targets = draft.targets.map((t) => ({ target_id: t.id, repository_id: t.repositoryId ?? null }));
    const rows = await nativeSourceQuery(tx, reconnect, { ...key, targets: jsonArrayParameter(targets) });
    if (rows.length !== targets.length) throw new ProblemError('conflict');
  }
  return { id: item.id, revision: Number(saved.revision) };
}
