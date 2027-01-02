import { Database, constants as sqlite } from 'bun:sqlite';
import { closeSync, constants, lstatSync, openSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import type { ContinuityStore } from './agent/continuity-checkpoint.ts';
import type { ReaderSyncStore } from './agent/reader-sync-checkpoint.ts';
import type { PersonalSessionStore } from './personal-agent.ts';

const readerId = 0x525a5244; // RZRD
const continuityId = 0x525a4354; // RZCT
const personalSessionId = 0x525a4153; // RZAS
const activityId = 0x525a414c; // RZAL
const collectionReviewId = 0x525a4c52; // RZLR
const watchId = 0x525a5754; // RZWT
const outcomeBytes = 16 * 1024;
type ReaderStore = ReaderSyncStore & { close(): void };
type TaskStore = ContinuityStore & { close(): void };

function protect<T>(action: () => T): T {
  try {
    return action();
  } catch {
    // SQLite, the filesystem and JSON serialization can expose host paths or private data.
    throw new Error('Reader checkpoint unavailable.');
  }
}

/** Owner-only location for local approvals and checkpoints. Reject linked and writable ancestors. */
export function privateParent(path: string) {
  const uid = process.geteuid?.();
  if (uid === undefined || !isAbsolute(path) || resolve(path) !== path) throw new Error();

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

  return uid;
}

function inspect(path: string, paged: boolean) {
  if (/-(?:journal|wal|shm)$/u.test(path)) throw new Error();
  const uid = privateParent(path);
  function file(name: string) {
    const info = lstatSync(name, { throwIfNoEntry: false });
    if (
      info &&
      (!info.isFile() ||
        info.uid !== uid ||
        info.nlink !== 1 ||
        (info.mode & 0o777) !== 0o600 ||
        (!paged && info.size > 512 * 1024))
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
  return openCheckpoint(path, readerId, (store) => store);
}

export function openPersonalSessionStore(path: string): PersonalSessionStore & { close(): void } {
  return openCheckpoint(path, personalSessionId, (store) => store);
}

export function openAgentActivityStore(path: string): ReaderStore {
  return openCheckpoint(path, activityId, (store) => store);
}

export function openCollectionReviewStore(path: string): ReaderStore {
  return openCheckpoint(path, collectionReviewId, (store) => store);
}

export function openWatchStore(path: string): ReaderStore {
  return openCheckpoint(path, watchId, (store) => store);
}

function openCheckpoint<T>(
  path: string,
  applicationId: number,
  bind: (store: ReaderStore, db: Database, current: () => void) => T,
) {
  const paged = applicationId === continuityId;
  const maxBytes =
    applicationId === watchId || applicationId === collectionReviewId ? 128 * 1024 : paged ? 64 * 1024 : 16 * 1024;
  return protect(() => {
    if (!inspect(path, paged)) {
      try {
        closeSync(
          openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600),
        );
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
    }
    const file = inspect(path, paged);
    if (!file) throw new Error();
    const current = () => {
      const now = inspect(path, paged);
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
        if (paged)
          db.run(`CREATE TABLE review_page (
            page INTEGER PRIMARY KEY CHECK (page BETWEEN 1 AND 9007199254740991),
            payload TEXT NOT NULL CHECK (length(CAST(payload AS BLOB)) <= ${outcomeBytes})
          ) STRICT`);
      }).immediate();
      const read = db.query<{ version: number; payload: string }, []>(
        'SELECT version, payload FROM reader_checkpoint WHERE id = 1',
      );
      const update = db.query<void, [string, number]>(
        'UPDATE reader_checkpoint SET payload = ?, version = version + 1 WHERE id = 1 AND version = ?',
      );
      const store: ReaderStore = {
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
      return bind(store, db, current);
    } catch (error) {
      db.close();
      throw error;
    }
  });
}

/** The complete reviewed page and the next position become visible in the same commit. */
export function openContinuityStore(path: string) {
  return openCheckpoint<TaskStore>(path, continuityId, (store, db, current) => {
    const insert = db.query<void, [number, string]>('INSERT INTO review_page(page, payload) VALUES (?, ?)');
    const read = db.query<{ payload: string }, [number]>('SELECT payload FROM review_page WHERE page = ?');
    const remove = db.query<void, []>(
      'DELETE FROM review_page WHERE page IN (SELECT page FROM review_page ORDER BY page LIMIT 16)',
    );
    const remaining = db.query<{ page: number }, []>('SELECT page FROM review_page ORDER BY page LIMIT 1');
    const expired = new Error();
    function outsideTransaction<T>(action: () => T) {
      return protect(() => {
        // A host approval callback must never inspect or mutate the uncommitted task.
        if (db.inTransaction) throw new Error();
        return action();
      });
    }
    return {
      close: () => outsideTransaction(store.close),
      load: () => outsideTransaction(store.load),
      commit(version, value, isCurrent, page) {
        return outsideTransaction(() => {
          current();
          const payload = page && JSON.stringify(page.outcomes);
          if (page && (!Number.isSafeInteger(page.page) || !payload || Buffer.byteLength(payload) > outcomeBytes))
            throw new Error();
          try {
            // Wait for readers and writers up front, then check approval after both writes.
            return db
              .transaction(() => {
                if (!store.save(version, value)) return false;
                if (page && payload) insert.run(page.page, payload);
                if (isCurrent() !== true) throw expired;
                return true;
              })
              .exclusive();
          } catch (error) {
            if (error === expired) return false;
            throw error;
          }
        });
      },
      page(page: number): unknown {
        return outsideTransaction(() => {
          current();
          const row = read.get(page);
          if (!row || Buffer.byteLength(row.payload) > outcomeBytes) throw new Error();
          return JSON.parse(row.payload);
        });
      },
      purge(version: number) {
        return outsideTransaction(() => {
          current();
          return db
            .transaction(() => {
              if (store.load().version !== version) throw new Error();
              remove.run();
              return remaining.get() === null;
            })
            .immediate();
        });
      },
    };
  });
}
