import type { Database, SAHPoolUtil } from '@sqlite.org/sqlite-wasm';
import type { Snapshot } from './ports';

export type StorageRequest =
  | { action: 'initialize' }
  | { action: 'read' }
  | { action: 'swap'; expected: string | null; next: Snapshot; remove: string[] };

const file = '/vault.sqlite3';
let pool: SAHPoolUtil | undefined;

function apply(db: Database, request: StorageRequest) {
  db.exec('PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;');
  if (request.action === 'initialize') {
    db.exec('CREATE TABLE IF NOT EXISTS vault_records (slot TEXT PRIMARY KEY NOT NULL, record TEXT NOT NULL) STRICT');
    return true;
  }
  if (request.action === 'read') {
    // A single SELECT reads the manifest and all its blocks from the same snapshot.
    return db.selectArrays('SELECT slot, record FROM vault_records');
  }
  const { expected, next, remove } = request;
  return db.transaction('IMMEDIATE', () => {
    const current = db.selectValue("SELECT record FROM vault_records WHERE slot = 'manifest'") ?? null;
    if (current !== expected) return false;
    if (remove.length) {
      const del = db.prepare('DELETE FROM vault_records WHERE slot = ?');
      try {
        for (const key of remove) del.bind([key]).stepReset();
      } finally {
        del.finalize();
      }
    }
    const put = db.prepare(
      'INSERT INTO vault_records (slot, record) VALUES (?, ?) ON CONFLICT(slot) DO UPDATE SET record = excluded.record',
    );
    try {
      for (const pair of next.records) put.bind(pair).stepReset();
      put.bind(['manifest', next.manifest]).stepReset();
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

async function execute(request: StorageRequest) {
  if (request.action === 'initialize' && !(await supported())) return false;
  // The SQLite pool owns exclusive OPFS handles. Do not hold them while a tab is idle.
  return navigator.locks.request('rezics-vault-sqlite', async () => {
    if (!pool) {
      const { default: init } = await import('@sqlite.org/sqlite-wasm');
      const sqlite = await init();
      pool = await sqlite.installOpfsSAHPoolVfs({ directory: '.rezics-vault', preserveOnInitFailure: true });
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

globalThis.onmessage = async ({ data }: MessageEvent<{ id: number; request: StorageRequest }>) => {
  const { id, request } = data;
  try {
    globalThis.postMessage({ id, result: await execute(request) });
  } catch {
    globalThis.postMessage({
      id,
      error: 'Cannot access the local Vault database. Check browser storage and free space.',
    });
  }
};
