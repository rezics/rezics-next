import type { PoolClient } from 'pg';
import { shareAccount } from '../access/account-share.ts';
import type { CommandTransaction } from '../command/command.ts';
import { nativeSourceQuery, nativeQueryValues } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { seal, unseal, type KeyRing } from '../tokens/seal.ts';
import { applicationDataLimits as limits } from './contract.ts';
import namespaceRead from './namespace-read.sql';
import namespaceLock from './namespace-lock.sql';
import namespaceClear from './namespace-clear.sql';
import recordRead from './record-read.sql';
import recordTrash from './record-trash.sql';
import { registerTrash } from '../command/trash.ts';
import recordList from './record-list.sql';
import recordWrite from './record-write.sql';

type Db = Pick<PoolClient, 'query'>;
export type Owner = { route: number; id: string };
type Row = { kind: string; id: string; revision: number; value: unknown };
type Position = { generation: number; after: number; high: number; mode: 'list' | 'export' };

type Key<K> = { kind: K; id: string };
type StoredRecord<K, V> = Key<K> & { value: V | null; revision: number; generation: number };
export type Mutation<K, V> =
  | { operation: 'clear'; cursor: string }
  | { operation: 'write'; key: Key<K>; value: V | null; expectedRevision: number; generation: number };

/** Installed by the owning product, never chosen by an untrusted application or request body. */
export function createApplicationDataStore<K extends string, V>({
  name,
  isKey,
  isValue,
  reserveBytes,
}: {
  name: string;
  isKey(input: unknown): input is Key<K>;
  isValue(kind: K, input: unknown): input is V;
  /** An installed product can charge for bounded growth needed to reopen an existing record. */
  reserveBytes?(value: V): number;
}) {
  if (!/^[a-z][a-z_]{0,31}$/u.test(name)) throw new TypeError('Invalid application namespace.');

  function scope(owner: Owner) {
    return { route: owner.route, account_id: owner.id, app: name };
  }

  async function current(db: Db, owner: Owner) {
    const row = await nativeSourceQuery(db, namespaceRead, scope(owner));
    return row ?? { generation: 0, change_no: '0', record_count: 0, used_bytes: 0 };
  }

  function present(row: Row, generation: number): StoredRecord<K, V> {
    const key = { kind: row.kind, id: row.id };
    const { value, revision } = row;
    if (!isKey(key)) throw new ProblemError('dependency_unavailable');
    if (value !== null && !isValue(key.kind, value)) throw new ProblemError('dependency_unavailable');
    return { ...key, value, revision, generation };
  }

  function point(db: Db, owner: Owner, key: Key<K>) {
    return nativeSourceQuery(db, recordRead, { ...scope(owner), kind: key.kind, id: key.id });
  }

  async function readRecord(db: Db, owner: Owner, key: Key<K>): Promise<StoredRecord<K, V>> {
    if (!isKey(key)) throw new ProblemError('invalid_request');
    const { generation } = await current(db, owner);
    const row = await point(db, owner, key);
    return row ? present(row, generation) : { ...key, generation, revision: 0, value: null };
  }

  function cursorScope(owner: Owner) {
    return JSON.stringify(['application-data.v1', owner.id, name]);
  }

  function decode(keys: KeyRing, owner: Owner, cursor: string): Position {
    const position = unseal(keys, cursorScope(owner), cursor) as Position | undefined;
    if (
      !position ||
      !['list', 'export'].includes(position.mode) ||
      ![position.generation, position.after, position.high].every((n) => Number.isSafeInteger(n) && n >= 0) ||
      position.after > position.high
    )
      throw new ProblemError('invalid_cursor');
    return position;
  }

  /** Only the newest state of a key is needed. A changed key moves forward in the index. */
  async function pageRecords(
    db: Db,
    keys: KeyRing,
    owner: Owner,
    mode: Position['mode'],
    query: { cursor?: string; limit?: number },
  ) {
    const previous = query.cursor === undefined ? undefined : decode(keys, owner, query.cursor);
    if (previous && previous.mode !== mode) throw new ProblemError('invalid_cursor');
    const { generation, change_no } = await current(db, owner);
    const high = Number(change_no);
    if (
      previous &&
      (previous.generation !== generation || previous.high > high || (mode === 'export' && previous.high !== high))
    )
      throw new ProblemError('stale_cursor');

    const limit = query.limit ?? 20;
    if (!Number.isInteger(limit) || limit < 1 || limit > limits.page) throw new ProblemError('invalid_request');
    const rows = await nativeSourceQuery(db, recordList, {
      ...scope(owner),
      after: previous?.after ?? 0,
      limit: limit + 1,
    });
    const hasMore = rows.length > limit;
    const after = hasMore ? Number(rows[limit - 1]!.change_no) : high;
    return {
      items: rows.slice(0, limit).map((row) => present(row, generation)),
      cursor: seal(keys, cursorScope(owner), { generation, after, high, mode }),
      hasMore,
      generation,
    };
  }

  /** Hold the account through commit. The namespace lock orders the change index and quota counters.
   * Each write still compares only its own record revision and the last full clear. */
  async function mutateRecords(
    tx: CommandTransaction,
    keys: KeyRing,
    owner: Owner,
    input: Mutation<K, V>,
    documentEpisode?: string,
  ) {
    if (
      input.operation === 'write' &&
      (!isKey(input.key) ||
        (input.value !== null && !isValue(input.key.kind, input.value)) ||
        !Number.isInteger(input.expectedRevision) ||
        input.expectedRevision < 0 ||
        input.expectedRevision >= 2147483647)
    )
      throw new ProblemError('invalid_request');
    await shareAccount(tx, owner.id);
    const scopeKeys = scope(owner);
    const state = await nativeSourceQuery(tx, namespaceLock, scopeKeys);
    if (!state) throw new ProblemError('dependency_unavailable');
    if (input.operation === 'clear') {
      const reviewed = decode(keys, owner, input.cursor);
      if (
        reviewed.after !== reviewed.high ||
        reviewed.high !== Number(state.change_no) ||
        reviewed.generation !== state.generation ||
        state.generation >= 2147483647
      )
        throw new ProblemError('conflict');
      const item = state.record_count
        ? await registerTrash(tx, {
            route: owner.route,
            ownerId: owner.id,
            kind: 'application_area',
            id: name,
            parentId: name,
          })
        : null;
      await nativeSourceQuery(tx, namespaceClear, { ...scopeKeys, episode: item?.deletionId ?? crypto.randomUUID() });
      return { generation: state.generation + 1, revision: 0 };
    }

    if (input.generation !== state.generation || Number(state.change_no) >= Number.MAX_SAFE_INTEGER)
      throw new ProblemError('conflict');
    const row = await point(tx, owner, input.key);
    if ((row?.revision ?? 0) !== input.expectedRevision) throw new ProblemError('conflict');
    if (row) present(row, state.generation);
    const encoded = input.value === null ? null : JSON.stringify(input.value);
    const reserve = input.value === null ? 0 : (reserveBytes?.(input.value) ?? 0);
    if (!Number.isSafeInteger(reserve) || reserve < 0) throw new ProblemError('dependency_unavailable');
    const bytes = encoded === null ? 0 : Buffer.byteLength(encoded) + reserve;
    const count = state.record_count + (row ? 0 : 1);
    const used = state.used_bytes + bytes - (row?.bytes ?? 0);
    if (count > limits.records || used > limits.bytes || bytes > limits.recordBytes)
      throw new ProblemError('content_too_large');

    // A null write still publishes the normal revision tombstone. Keep a complete private
    // document under one episode, including every piece of a multi-row sync entry.
    let episode: string | null = null;
    if (input.value === null && row?.value != null && (input.key.kind !== 'piece' || documentEpisode)) {
      episode =
        documentEpisode ??
        (
          await registerTrash(tx, {
            route: owner.route,
            ownerId: owner.id,
            kind: 'application_record',
            id: crypto.randomUUID(),
            parentId: name,
          })
        ).deletionId;
      const retained = await tx.query(
        recordTrash.sql,
        nativeQueryValues(recordTrash, { ...scopeKeys, kind: input.key.kind, id: input.key.id, episode }),
      );
      if (retained.rowCount !== 1) throw new ProblemError('conflict');
    }
    const revision = input.expectedRevision + 1;
    await nativeSourceQuery(tx, recordWrite, {
      ...scopeKeys,
      kind: input.key.kind,
      id: input.key.id,
      revision,
      value: encoded,
      episode,
      record_count: count,
      used_bytes: used,
      bytes,
    });
    // Never duplicate a journal, record identifier or device selection into durable command history.
    return { generation: state.generation, revision };
  }

  return { commandKind: 'application_data.' + name, readRecord, pageRecords, mutateRecords };
}
