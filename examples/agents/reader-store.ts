import { Database, constants as sqlite } from 'bun:sqlite';
import { closeSync, constants, lstatSync, openSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';

const maxBytes = 16 * 1024;
const applicationId = 0x525a5244; // RZRD

type ReaderStore = {
  load(): { version: number; value: unknown };
  save(version: number, value: unknown): boolean;
  close(): void;
};

function protect<T>(action: () => T): T {
  try {
    return action();
  } catch {
    // SQLite, the filesystem and JSON serialization can expose host paths or private data.
    throw new Error('Reader checkpoint unavailable.');
  }
}

function inspect(path: string) {
  const uid = process.geteuid?.();
  if (uid === undefined || !isAbsolute(path) || resolve(path) !== path || /-(?:journal|wal|shm)$/u.test(path))
    throw new Error();

  // A sticky system temp directory can hold a private directory, but never the file itself.
  const system = lstatSync('/').uid;
  const parent = dirname(path);
  let directory = '';
  for (const part of parent.slice(1).split('/')) {
    directory += '/' + part;
    const info = lstatSync(directory);
    if (!info.isDirectory() || (info.uid !== uid && info.uid !== system)) throw new Error();
    if (directory === parent) {
      if (info.uid !== uid || (info.mode & 0o777) !== 0o700) throw new Error();
    } else if (info.mode & 0o022 && !(info.mode & 0o1000)) throw new Error();
  }

  function file(name: string) {
    const info = lstatSync(name, { throwIfNoEntry: false });
    if (
      info &&
      (!info.isFile() ||
        info.uid !== uid ||
        info.nlink !== 1 ||
        (info.mode & 0o777) !== 0o600 ||
        info.size > 512 * 1024)
    )
      throw new Error();
    return info;
  }
  const main = file(path);
  // Only the rollback journal is needed for crash recovery. Never adopt a WAL database.
  if ((file(path + '-journal') && !main) || file(path + '-wal') || file(path + '-shm')) throw new Error();
  return main;
}

/** A dedicated path selected by the trusted host, never a path from the reader or an agent tool call. */
export function openReaderStore(path: string): ReaderStore {
  return protect<ReaderStore>(() => {
    if (!inspect(path)) {
      try {
        closeSync(
          openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600),
        );
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
    }
    const file = inspect(path);
    if (!file) throw new Error();
    const current = () => {
      const now = inspect(path);
      if (!now || now.dev !== file.dev || now.ino !== file.ino) throw new Error();
    };
    const db = new Database(path, sqlite.SQLITE_OPEN_READWRITE | sqlite.SQLITE_OPEN_NOFOLLOW);
    try {
      current();
      db.run(
        'PRAGMA busy_timeout = 2000; PRAGMA trusted_schema = OFF; PRAGMA synchronous = FULL; PRAGMA secure_delete = ON',
      );
      db.transaction(() => {
        const id = db.query<{ application_id: number }, []>('PRAGMA application_id').get()?.application_id;
        if (id === applicationId) return;
        if (id !== 0 || file.size !== 0) throw new Error();
        db.run(`
          PRAGMA application_id = ${applicationId};
          CREATE TABLE reader_checkpoint (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            version INTEGER NOT NULL CHECK (version BETWEEN 0 AND 9007199254740991),
            payload TEXT NOT NULL CHECK (length(CAST(payload AS BLOB)) <= ${maxBytes})
          ) STRICT;
          INSERT INTO reader_checkpoint VALUES (1, 0, 'null');
        `);
      }).immediate();
      const read = db.query<{ version: number; payload: string }, []>(
        'SELECT version, payload FROM reader_checkpoint WHERE id = 1',
      );
      const update = db.query<void, [string, number]>(
        'UPDATE reader_checkpoint SET payload = ?, version = version + 1 WHERE id = 1 AND version = ?',
      );
      return {
        load: () =>
          protect(() => {
            current();
            const row = read.get();
            if (
              !row ||
              !Number.isSafeInteger(row.version) ||
              row.version < 0 ||
              typeof row.payload !== 'string' ||
              Buffer.byteLength(row.payload) > maxBytes
            )
              throw new Error();
            return { version: row.version, value: JSON.parse(row.payload) as unknown };
          }),
        save: (version, value) =>
          protect(() => {
            if (!Number.isSafeInteger(version) || version < 0) return false;
            const payload = JSON.stringify(value);
            if (payload === undefined || Buffer.byteLength(payload) > maxBytes) throw new Error();
            current();
            return update.run(payload, version).changes === 1;
          }),
        close: () => protect(() => db.close()),
      };
    } catch (error) {
      db.close();
      throw error;
    }
  });
}
