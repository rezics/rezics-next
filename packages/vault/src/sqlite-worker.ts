import type { Database, SAHPoolUtil } from '@sqlite.org/sqlite-wasm';
import { bounds, type Query } from './records';

export type StorageRequest = { action: 'initialize' } | Query;

const file = '/vault.sqlite3';
let pool: SAHPoolUtil | undefined;
let scope: string | undefined;
class StaleRead extends Error {}

function apply(db: Database, request: StorageRequest) {
  db.exec('PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;');
  if (request.action === 'initialize') {
    db.exec('CREATE TABLE IF NOT EXISTS vault_records (slot TEXT PRIMARY KEY NOT NULL, record TEXT NOT NULL) STRICT');
    return true;
  }
  return db.transaction(request.action === 'swap' ? 'IMMEDIATE' : 'DEFERRED', () => {
    const current = db.selectValue("SELECT record FROM vault_records WHERE slot = 'manifest'") ?? null;
    if (current === null && db.selectValue('SELECT 1 FROM vault_records LIMIT 1'))
      throw Error('Missing local vault manifest.');
    if (request.action === 'manifest') return current;
    if (current !== request.expected) {
      if (request.action === 'swap') return false;
      throw new StaleRead();
    }
    if (request.action === 'count') {
      if (!request.prefix) return db.selectValue('SELECT count(*) - 1 FROM vault_records');
      const { lower, upper } = bounds(request.prefix);
      return db.selectValue('SELECT count(*) FROM vault_records WHERE slot >= ? AND slot < ?', [lower, upper]);
    }
    if (request.action === 'get') {
      const rows = [];
      const select = db.prepare('SELECT record FROM vault_records WHERE slot = ?');
      try {
        for (const key of request.keys) {
          if (select.bind([key]).step()) rows.push([key, select.get(0)]);
          select.reset();
        }
        return rows;
      } finally {
        select.finalize();
      }
    }
    if (request.action === 'scan') {
      const { lower, upper, exclusive } = bounds(request.prefix, request.after, request.reverse);
      return db.selectArrays(
        `SELECT slot, ${request.keysOnly ? "''" : 'record'} FROM vault_records
         WHERE slot ${exclusive ? '>' : '>='} ? AND slot < ? ORDER BY slot ${request.reverse ? 'DESC' : 'ASC'} LIMIT ?`,
        [lower, upper, request.limit],
      );
    }
    for (const prefix of request.clearPrefixes) {
      if (!prefix) {
        db.exec('DELETE FROM vault_records');
        break;
      }
      const { lower, upper } = bounds(prefix);
      db.exec('DELETE FROM vault_records WHERE slot >= ? AND slot < ?', { bind: [lower, upper] });
    }
    if (request.remove.length) {
      const del = db.prepare('DELETE FROM vault_records WHERE slot = ?');
      try {
        for (const key of request.remove) del.bind([key]).stepReset();
      } finally {
        del.finalize();
      }
    }
    const put = db.prepare(
      'INSERT INTO vault_records (slot, record) VALUES (?, ?) ON CONFLICT(slot) DO UPDATE SET record = excluded.record',
    );
    try {
      for (const pair of request.next.records) put.bind(pair).stepReset();
      put.bind(['manifest', request.next.manifest]).stepReset();
    } finally {
      put.finalize();
    }
    return true;
  });
}

async function supported() {
  if (!navigator.locks || !navigator.storage?.getDirectory || !('FileSystemSyncAccessHandle' in globalThis))
    return false;
  try {
    await navigator.storage.getDirectory();
    return true;
  } catch (error) {
    // An ephemeral WebKit profile exposes OPFS but rejects its root with UnknownError.
    // Only an unbound profile probes here. A bound SQLite read or write must still fail.
    if (
      error instanceof DOMException &&
      ['SecurityError', 'NotAllowedError', 'NotSupportedError', 'UnknownError'].includes(error.name)
    )
      return false;
    throw error;
  }
}

async function execute(request: StorageRequest, name: string) {
  if (scope !== undefined && scope !== name) throw Error('The active profile changed.');
  scope = name;
  if (request.action === 'initialize' && !(await supported())) return false;
  // The SQLite pool owns exclusive OPFS handles. Do not hold them while a tab is idle.
  return navigator.locks.request('rezics-vault-sqlite' + name, async () => {
    if (!pool) {
      const { default: init } = await import('@sqlite.org/sqlite-wasm');
      const sqlite = await init();
      pool = await sqlite.installOpfsSAHPoolVfs({ directory: '.rezics-vault' + name, preserveOnInitFailure: true });
    } else {
      await pool.unpauseVfs();
    }
    try {
      if (request.action !== 'initialize' && !pool.getFileNames().includes(file)) {
        throw new Error('The local Vault database is missing.');
      }
      const db = new pool.OpfsSAHPoolDb(file);
      try {
        return apply(db, request);
      } finally {
        db.close();
      }
    } finally {
      pool.pauseVfs();
    }
  });
}

globalThis.onmessage = async ({
  data,
}: MessageEvent<{ id: number; request: { query: StorageRequest; name: string } }>) => {
  const { id, request } = data;
  try {
    globalThis.postMessage({ id, result: await execute(request.query, request.name) });
  } catch (error) {
    globalThis.postMessage({
      id,
      error:
        error instanceof StaleRead
          ? 'Vault changed during the read.'
          : 'Cannot access the local Vault database. Check browser storage and free space.',
    });
  }
};
