import type { Database, SAHPoolUtil } from '@sqlite.org/sqlite-wasm';

export type StorageRequest =
  | { action: 'initialize' }
  | { action: 'read'; key: string }
  | { action: 'swap'; key: string; expected: string | null; value: string | null };

const file = '/vault.sqlite3';
let pool: SAHPoolUtil | undefined;

function apply(db: Database, request: StorageRequest) {
  db.exec('PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;');
  if (request.action === 'initialize') {
    db.exec('CREATE TABLE IF NOT EXISTS vault_records (slot TEXT PRIMARY KEY NOT NULL, record TEXT NOT NULL) STRICT');
    return true;
  }
  const { key } = request;
  if (request.action === 'read') {
    return db.selectValue('SELECT record FROM vault_records WHERE slot = ?', [key]) ?? null;
  }
  const { expected, value } = request;
  if (expected === null && value === null) {
    return !db.selectValue('SELECT 1 FROM vault_records WHERE slot = ?', [key]);
  }
  if (expected === null) {
    db.exec('INSERT INTO vault_records (slot,record) VALUES (?,?) ON CONFLICT(slot) DO NOTHING', {
      bind: [key, value],
    });
  } else if (value === null) {
    db.exec('DELETE FROM vault_records WHERE slot = ? AND record = ?', { bind: [key, expected] });
  } else {
    db.exec('UPDATE vault_records SET record = ? WHERE slot = ? AND record = ?', { bind: [value, key, expected] });
  }
  return db.changes() === 1;
}

async function supported() {
  if (!navigator.locks || !navigator.storage?.getDirectory || !('FileSystemSyncAccessHandle' in globalThis))
    return false;
  try {
    await navigator.storage.getDirectory();
    return true;
  } catch (error) {
    if (error instanceof DOMException && ['SecurityError', 'NotAllowedError', 'NotSupportedError'].includes(error.name))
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
