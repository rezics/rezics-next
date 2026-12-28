import type { TableAccount, TableIntent, TableSummary } from '../table-account';
import { defaultView, writeTable } from './records';
import { LibraryError, type Entry, type TableLibrary } from './project-library';

function entry(row: TableSummary): Entry {
  return {
    id: row.tableId,
    version: row.versionId,
    name: row.name,
    updated: Date.parse(row.savedAt),
    count: row.rowCount,
  };
}

function fail(state: string): never {
  switch (state) {
    case 'not-found':
      throw new LibraryError('removed');
    case 'conflict':
      throw new LibraryError('changed');
    case 'uncertain':
      throw new LibraryError('uncertain');
    case 'denied':
    case 'retired':
      throw new LibraryError('denied');
    default:
      throw new LibraryError('unavailable');
  }
}

export function accountTables(access: TableAccount): TableLibrary {
  function check(signal: AbortSignal) {
    signal.throwIfAborted();
    if (!access.current()) throw new LibraryError('denied');
  }

  async function write(intent: TableIntent, signal: AbortSignal) {
    check(signal);
    if (!access.can(intent.kind)) throw new LibraryError('denied');
    // Retry only an indeterminate delivery, with the same body, expected version and operation ID.
    const send = () => access.write(intent).catch(() => ({ state: 'uncertain' as const }));
    let result = await send();
    check(signal);
    if (result.state === 'uncertain') {
      result = await send();
      check(signal);
    }
    if (result.state !== 'saved') return fail(result.state);
    return { id: result.tableId, version: result.versionId };
  }

  return {
    can: (action) => access.current() && access.can(action),
    async list(signal, cursor) {
      check(signal);
      const result = await access.list(cursor);
      check(signal);
      if (result.state !== 'page') return fail(result.state);
      return { items: result.items.map(entry), nextCursor: result.nextCursor };
    },
    async open(item, signal) {
      check(signal);
      const result = await access.read(item.id);
      check(signal);
      if (result.state !== 'ready') return fail(result.state);
      const { table, summary } = result;
      if (summary.tableId !== item.id) throw new LibraryError('changed');
      return { entry: entry(summary), table, view: table.views?.[0]?.view ?? defaultView, page: 1 };
    },
    async save(name, snapshot, signal, previous) {
      const { table } = snapshot;
      writeTable(table, true);
      const idempotencyKey = crypto.randomUUID();
      const identity = await write(
        previous
          ? {
              kind: 'revise',
              tableId: previous.entry.id,
              expectedVersionId: previous.entry.version,
              idempotencyKey,
              table,
            }
          : { kind: 'create', name, idempotencyKey, table },
        signal,
      );
      return { ...snapshot, entry: { ...identity, name, count: table.rows.length, updated: Date.now() } };
    },
    async rename(item, name, signal) {
      const identity = await write(
        {
          kind: 'rename',
          tableId: item.id,
          expectedVersionId: item.version,
          name,
          idempotencyKey: crypto.randomUUID(),
        },
        signal,
      );
      return { ...item, ...identity, name };
    },
    async remove(item, signal) {
      await write(
        { kind: 'delete', tableId: item.id, expectedVersionId: item.version, idempotencyKey: crypto.randomUUID() },
        signal,
      );
    },
  };
}
