import {
  isReplicaArea as isSyncArea,
  syncAreas,
  isSyncId,
  syncDocumentBytes,
  validVideoPositionChange,
  syncLimits,
  type ReplicaArea as SyncArea,
  type SyncMutation,
} from '@rezics/operations/account-sync';
import { registerTrash } from '../command/trash.ts';
import type { CommandTransaction } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import headQuery from './sync-heads.sql';
import { createApplicationDataStore, type Owner } from './store.ts';

// One revision covers one complete document, including all of its pieces. Splitting UTF-8
// before base64 keeps every encoded row below Application Data's 192 KiB record ceiling.
const pieceBytes = 128 * 1024;
type Piece = { count: number; data: string };
type Key = { kind: 'entry' | 'piece'; id: string };

const namespace = (area: SyncArea) => 'sync_' + area.replaceAll('-', '_');

// The Web dispatcher only needs a high-water mark, including for a cleared area.
// Companion libraries remain private to their own first-party enrollment.
export async function readSyncHeads(db: Db, owner: Owner) {
  const rows = await nativeSourceQuery(db, headQuery, {
    route: owner.route,
    account_id: owner.id,
    apps: syncAreas.map(namespace),
  });
  const byName = new Map(rows.map((row) => [row.app, row] as const));
  return syncAreas.flatMap((area) => {
    const row = byName.get(namespace(area));
    return row ? [{ area, generation: row.generation, sequence: row.change_no }] : [];
  });
}

function installed(area: SyncArea) {
  const maxPieces = syncLimits.bytes / pieceBytes;

  const store = createApplicationDataStore<Key['kind'], Piece>({
    name: namespace(area),
    isKey(input): input is Key {
      if (!input || typeof input !== 'object' || !('id' in input) || !('kind' in input)) return false;
      if (input.kind === 'entry') return isSyncId(input.id);
      return input.kind === 'piece' && typeof input.id === 'string' && /^[a-zA-Z0-9_-]{1,96}\.[1-7]$/.test(input.id);
    },
    isValue(kind, input): input is Piece {
      if (
        !input ||
        typeof input !== 'object' ||
        Object.keys(input).length !== 2 ||
        !('count' in input) ||
        typeof input.count !== 'number' ||
        !Number.isInteger(input.count) ||
        !('data' in input) ||
        typeof input.data !== 'string' ||
        !input.data.length ||
        input.data.length > 174764
      )
        return false;
      return kind === 'entry' ? input.count > 0 && input.count <= maxPieces : input.count === 0;
    },
  });
  return { ...store, area };
}
const areas = new Map<SyncArea, ReturnType<typeof installed>>();
export function syncStore(area: string) {
  if (!isSyncArea(area)) throw new ProblemError('invalid_request');
  const store = areas.get(area) ?? installed(area);
  areas.set(area, store);
  return store;
}

type Store = ReturnType<typeof installed>;
type Db = Parameters<Store['readRecord']>[0];
type Row = Awaited<ReturnType<Store['readRecord']>>;
const pieceKey = (id: string, index: number) => ({ kind: 'piece', id: id + '.' + index }) as const;

export async function readDocuments(db: Db, tokens: KeyRing, owner: Owner, store: Store, query: { cursor?: string }) {
  const page = await store.pageRecords(db, tokens, owner, 'list', { ...query, limit: 32 });
  const items: { id: string; revision: number; value: string | null }[] = [];
  for (const row of page.items) {
    if (row.kind !== 'entry') continue;
    const { id, revision } = row;
    const value = row.value === null ? null : await assemble(db, store, owner, row);
    if (store.area === 'video-positions' && !(await validVideoPositionChange(owner.id, id, value)))
      throw new ProblemError('dependency_unavailable');
    items.push({ id, revision, value });
  }
  return { ...page, items };
}

async function assemble(db: Db, store: Store, owner: Owner, row: Row) {
  if (!row.value) throw new ProblemError('dependency_unavailable');
  const parts = [Buffer.from(row.value.data, 'base64')];
  for (let index = 1; index < row.value.count; index++) {
    const next = await store.readRecord(db, owner, pieceKey(row.id, index));
    if (!next.value) throw new ProblemError('dependency_unavailable');
    parts.push(Buffer.from(next.value.data, 'base64'));
  }
  const document = Buffer.concat(parts).toString('utf8');
  if (!syncDocumentBytes(document)) throw new ProblemError('dependency_unavailable');
  return document;
}

export async function changeDocuments(
  tx: CommandTransaction,
  tokens: KeyRing,
  owner: Owner,
  store: Store,
  input: SyncMutation,
) {
  if (input.operation === 'clear') {
    const result = await store.mutateRecords(tx, tokens, owner, input);
    return { generation: result.generation };
  }
  const { generation, changes } = input;
  if (new Set(changes.map((row) => row.id)).size !== changes.length) throw new ProblemError('invalid_request');
  let bytes = 0;
  for (const { id, value } of changes) {
    if (store.area === 'video-positions' && !(await validVideoPositionChange(owner.id, id, value)))
      throw new ProblemError('invalid_request');
    if (value === null) continue;
    const size = syncDocumentBytes(value);
    if (!size) throw new ProblemError('invalid_request');
    bytes += size;
  }
  if (bytes > syncLimits.bytes) throw new ProblemError('content_too_large');
  for (const { id, value, expectedRevision } of changes) {
    const key = { kind: 'entry', id } as const;
    const before = await store.readRecord(tx, owner, key);
    if (before.generation !== generation || before.revision !== expectedRevision) throw new ProblemError('conflict');
    const episode =
      value === null && before.value
        ? (
            await registerTrash(tx, {
              route: owner.route,
              ownerId: owner.id,
              kind: 'application_record',
              id: crypto.randomUUID(),
              parentId: namespace(store.area),
            })
          ).deletionId
        : undefined;
    const data = value === null ? null : Buffer.from(value);
    const count = data ? Math.ceil(data.length / pieceBytes) : 0;
    const chunk = (index: number) =>
      data && index < count
        ? {
            count: index === 0 ? count : 0,
            data: data.subarray(index * pieceBytes, (index + 1) * pieceBytes).toString('base64'),
          }
        : null;
    // The head CAS takes the namespace lock for this transaction. A shorter replacement
    // must also remove the old tail. Never expose a partial document or a partial batch.
    await store.mutateRecords(
      tx,
      tokens,
      owner,
      {
        operation: 'write',
        key,
        generation,
        expectedRevision,
        value: chunk(0),
      },
      episode,
    );
    for (let index = 1; index < Math.max(count, before.value?.count ?? 0); index++) {
      const part = pieceKey(id, index);
      const prior = await store.readRecord(tx, owner, part);
      await store.mutateRecords(
        tx,
        tokens,
        owner,
        {
          operation: 'write',
          key: part,
          generation,
          expectedRevision: prior.revision,
          value: chunk(index),
        },
        episode,
      );
    }
  }
  return { generation };
}
