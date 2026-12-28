import { isSyncId, syncDocumentBytes, syncLimits, type SyncChange } from '@rezics/operations/account-sync';
import { journal, scope, setSyncEnabled } from './journal';
import {
  ResetRequired,
  SyncCapacityError,
  SyncRace,
  type Collision,
  type Decision,
  type Journal,
  type LocalChange,
  type Row,
  type SyncAdapter,
  type SyncTransport,
} from './types';

function measure(value: string | null) {
  if (value === null) return 0;
  const bytes = syncDocumentBytes(value);
  if (!bytes) throw new SyncCapacityError();
  return bytes;
}

// No inferred deletes from incomplete pages. Every deleted key has a revision of its own.
// A generation change is an explicit erase on another device, not a request to repopulate.
async function receive(transport: SyncTransport, history: Journal, signal: AbortSignal) {
  let cursor = history.cursor;
  for (let i = 0; i < 132; i++) {
    const page = await transport.read(cursor, signal);
    if (!page) {
      // Expired continuations can restart. Preserve the generation to detect a cleared account.
      if (i !== 0) throw new SyncRace();
      cursor = undefined;
      continue;
    }
    if (history.generation !== undefined && history.generation !== page.generation) throw new ResetRequired();
    history.generation = page.generation;
    for (const item of page.items) {
      const old = history.rows.get(item.id);
      if (old && (item.revision < old.revision || (item.revision === old.revision && item.value !== old.value)))
        throw new SyncRace();
      const row: Row = { ...old, ...item };
      // If a save reached the server but its reply never made it back, the next local edit
      // descends from that save. Do not manufacture a conflict or issue a duplicate change.
      const pending = history.pending?.changes.find((c) => c.id === row.id);
      if (pending && row.revision === pending.expectedRevision + 1 && pending.value === row.value) row.base = row.value;
      history.rows.set(row.id, row);
    }
    if (history.rows.size > syncLimits.entries) throw new SyncCapacityError();
    if (!page.hasMore) {
      history.cursor = page.cursor;
      return;
    }
    if (page.cursor === cursor) throw new SyncRace();
    cursor = page.cursor;
  }
  throw new SyncRace();
}

function decision(adapter: SyncAdapter, row: Row, local: string | null, choice?: Decision) {
  if (local === row.value) return local;
  if (choice?.id === row.id) {
    if (choice.revision !== row.revision || choice.local !== local || choice.remote !== row.value) throw new SyncRace();
    return choice.use === 'local' ? local : row.value;
  }
  if (!row.revision) return local;
  if (row.base === undefined) {
    // Two previously independent libraries, or a surviving copy of a removed item.
    if (local === null) return row.value;
    return row.value === null ? undefined : adapter.merge?.(row.id, null, local, row.value);
  }
  if (local === row.base) return row.value;
  if (row.value === row.base) return local;
  return adapter.merge?.(row.id, row.base, local, row.value);
}

export async function reconcile(
  adapter: SyncAdapter,
  transport: SyncTransport,
  signal: AbortSignal,
  applied: () => void,
  reviewed: (cursor: string | undefined) => void,
  choice?: Decision,
) {
  const key = scope(adapter);
  const history = await journal(key, signal);
  await receive(transport, history, signal);
  const { generation, cursor } = history;
  if (generation === undefined || !cursor) throw new SyncRace();
  // Even when a device cannot accept another record, a completed remote read
  // can authorize a deliberate clear. An earlier accepted batch invalidates it.
  reviewed(cursor);
  const local = await adapter.read(signal);
  signal.throwIfAborted();
  if (local.size > syncLimits.entries) throw new SyncCapacityError();
  for (const [id, value] of local) {
    if (!isSyncId(id) || !value) throw new Error('Incomplete local record');
    measure(value);
    if (!history.rows.has(id)) history.rows.set(id, { id, revision: 0, value: null });
  }
  if (history.rows.size > syncLimits.entries) throw new SyncCapacityError();
  const changes: SyncChange[] = [];
  const conflicts: Collision[] = [];
  const inbound: LocalChange[] = [];
  for (const row of history.rows.values()) {
    const prior = local.get(row.id) ?? null;
    const next = decision(adapter, row, prior, choice);
    if (next === undefined) {
      conflicts.push({ id: row.id, local: prior, remote: row.value, revision: row.revision });
      continue;
    }
    if (next !== prior) inbound.push({ id: row.id, prior, next });
    if (next !== row.value) changes.push({ id: row.id, expectedRevision: row.revision, value: next });
    else if (next === prior) row.base = next;
  }
  // Free space before additions, including when rotating a full set of eight reading lists.
  inbound.sort((a, b) => Number(a.next !== null) - Number(b.next !== null));
  let changed = false;
  try {
    if (adapter.applyBatch && inbound.length) {
      signal.throwIfAborted();
      if (!(await adapter.applyBatch(inbound, signal))) throw new SyncRace();
      changed = true;
    }
    for (const { id, prior, next } of inbound) {
      if (!adapter.applyBatch) {
        signal.throwIfAborted();
        if (!(await adapter.apply(id, prior, next, signal))) throw new SyncRace();
        changed = true;
      }
      const row = history.rows.get(id)!;
      if (next === row.value) row.base = next;
    }
  } finally {
    if (changed) applied();
  }
  const save = async () => {
    history.stamp = (await journal(key, signal, history)).stamp;
  };
  // Persist the exact batch before transport. The next pass reuses its identity only while
  // both the local operands and the server preconditions are unchanged.
  changes.sort((a, b) => Number(a.value !== null) - Number(b.value !== null));
  let start = 0;
  while (start < changes.length) {
    let bytes = 0;
    const batch: SyncChange[] = [];
    while (start < changes.length && batch.length < syncLimits.batch) {
      const next = changes[start]!;
      bytes += measure(next.value);
      if (bytes > syncLimits.bytes) break;
      batch.push(next);
      start++;
    }
    if (!history.pending || JSON.stringify(history.pending.changes) !== JSON.stringify(batch))
      history.pending = { key: crypto.randomUUID(), changes: batch };
    await save();
    signal.throwIfAborted();
    await transport.write({ operation: 'save', generation, changes: batch }, history.pending.key, signal);
    reviewed(undefined);
    for (const { id, expectedRevision, value } of batch)
      history.rows.set(id, { id, revision: expectedRevision + 1, value, base: value });
    delete history.pending;
  }
  delete history.pending;
  await save();
  return { conflicts, cursor: changes.length ? undefined : cursor, changed, wrote: !!changes.length };
}

export async function clearRemote(
  adapter: SyncAdapter,
  transport: SyncTransport,
  cursor: string,
  signal: AbortSignal,
  full: boolean,
) {
  const key = scope(adapter);
  const history = await journal(key, signal);
  // A full local store may have no room to save the reviewed journal. In both
  // cases Kernel checks the signed cursor against the latest complete account set.
  if (!full && (history.cursor !== cursor || history.pending)) throw new SyncRace();
  await transport.write({ operation: 'clear', cursor }, crypto.randomUUID(), signal);
  // A close between forgetting the generation and pausing could refill the account.
  setSyncEnabled(key, false);
  await journal(key, signal, { stamp: history.stamp, rows: new Map() });
}
