import { createHash, createHmac } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  isLibraryId,
  isLibraryQuery,
  isLibraryResource,
  isLibraryWrite,
  matchesLibraryQuery,
  type LibraryReader,
  type LibraryResource,
  type LibraryWrite,
} from '@rezics/library-contract';

type LocalLibrary = LibraryReader & { close(): void };

/** The host chooses the OS profile. Each profile contains a single local scope. */
export function createLocalLibrary(dataDir: string): LocalLibrary {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(dataDir, 'resources.sqlite'));
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS resources (id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT) STRICT;
      CREATE INDEX IF NOT EXISTS live_ids ON resources(id) WHERE data IS NOT NULL;
      CREATE INDEX IF NOT EXISTS live_kinds ON resources(kind, id) WHERE data IS NOT NULL;

      CREATE TABLE IF NOT EXISTS targets (
        resource_id TEXT NOT NULL, target_id TEXT NOT NULL, repository_id TEXT,
        PRIMARY KEY (resource_id, target_id)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS component_sources ON targets(repository_id, resource_id) WHERE repository_id IS NOT NULL;

      CREATE TABLE IF NOT EXISTS receipts (
        command_id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, revision INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS generation (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1), nonce TEXT NOT NULL
      ) STRICT;
      INSERT OR IGNORE INTO generation VALUES (1, hex(randomblob(32)));
    `);
    return reader(db);
  } catch (error) {
    db.close();
    throw error;
  }
}

function transaction<T>(db: DatabaseSync, begin: 'BEGIN' | 'BEGIN IMMEDIATE', work: () => T): T {
  db.exec(begin);
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function decode(row: Record<string, unknown>): LibraryResource {
  if (typeof row.data === 'string') {
    try {
      const value: unknown = JSON.parse(row.data);
      if (isLibraryResource(value) && value.id === row.id && value.kind === row.kind) return value;
    } catch {
      // A parse error may include part of a private definition.
    }
  }
  throw new Error('The local Library resource cannot be read.');
}

// Object key order can change across transports. Preserve array order and retain no old drafts in receipts.
function fingerprint(change: LibraryWrite): string {
  const json = JSON.stringify(change, (_key, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, value[key]]),
        )
      : value,
  );
  return createHash('sha256').update(json).digest('hex');
}

function reader(db: DatabaseSync): LocalLibrary {
  const byId = db.prepare('SELECT id, kind, data FROM resources WHERE id = ?');
  const live = db.prepare(`
    SELECT id, kind, data FROM resources INDEXED BY live_ids
    WHERE data IS NOT NULL AND id > ? ORDER BY id LIMIT ?
  `);
  const byKind = db.prepare(`
    SELECT id, kind, data FROM resources INDEXED BY live_kinds
    WHERE data IS NOT NULL AND kind = ? AND id > ? ORDER BY id LIMIT ?
  `);
  const byRepository = db.prepare(`
    SELECT r.id, r.kind, r.data FROM (
      SELECT DISTINCT resource_id FROM targets INDEXED BY component_sources
      WHERE repository_id = ? AND resource_id > ? ORDER BY resource_id LIMIT ?
    ) AS refs CROSS JOIN resources AS r ON r.id = refs.resource_id
    ORDER BY refs.resource_id
  `);
  const generation = db.prepare('SELECT nonce FROM generation WHERE singleton = 1');
  const receipt = db.prepare('SELECT fingerprint, revision FROM receipts WHERE command_id = ?');
  const repository = db.prepare("SELECT 1 FROM resources WHERE id = ? AND kind = 'repository' AND data IS NOT NULL");
  const inUse = db.prepare('SELECT 1 FROM targets WHERE repository_id = ? LIMIT 1');
  const reserve = db.prepare('INSERT INTO targets VALUES (?, ?, ?) ON CONFLICT DO NOTHING');
  const detach = db.prepare('UPDATE targets SET repository_id = NULL WHERE resource_id = ? AND target_id = ?');
  const publish = db.prepare(`
    INSERT INTO resources VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data
  `);
  const retire = db.prepare('UPDATE resources SET data = NULL WHERE id = ?');
  const record = db.prepare('INSERT INTO receipts VALUES (?, ?, ?)');

  return {
    close: () => db.close(),
    async get(scope, id) {
      if (scope !== 'local' || !isLibraryId(id)) throw new Error('Select a local Library resource.');
      const row = byId.get(id);
      return !row || row.data === null ? null : decode(row);
    },
    async find(query) {
      if (!isLibraryQuery(query) || query.scope !== 'local') throw new Error('Invalid local Library search.');
      return transaction(db, 'BEGIN', () => {
        const { cursor, kind, repositoryId, limit = 24 } = query;
        const nonce = generation.get()?.nonce;
        if (typeof nonce !== 'string') throw new Error('The local Library index is unavailable.');
        const continuation = (id: string) =>
          id +
          createHmac('sha256', nonce)
            .update(JSON.stringify([kind, repositoryId, query.query, limit, id]))
            .digest('base64url');
        const after = cursor?.slice(0, 36) ?? '';
        if (cursor !== undefined && (!isLibraryId(after) || cursor !== continuation(after)))
          throw new Error('Stale or invalid Library cursor. Restart the search.');

        // Resume after the last examined ID even if every candidate was filtered out.
        const rows = repositoryId
          ? byRepository.all(repositoryId, after, limit + 1)
          : kind
            ? byKind.all(kind, after, limit + 1)
            : live.all(after, limit + 1);
        const examined = rows.slice(0, limit).map(decode);
        const next = rows.length > limit ? continuation(examined[limit - 1]!.id) : null;
        return { items: examined.filter((item) => matchesLibraryQuery(item, query)), next };
      });
    },
    async save(change) {
      if (!isLibraryWrite(change) || change.scope !== 'local') throw new Error('Invalid local Library change.');
      const { id, draft, commandId, expectedRevision } = change;
      const hash = fingerprint(change);
      return transaction(db, 'BEGIN IMMEDIATE', () => {
        const previous = receipt.get(commandId);
        if (previous) {
          if (previous.fingerprint !== hash || typeof previous.revision !== 'number')
            throw new Error('This command ID was used for a different Library change.');
          return { id, revision: previous.revision };
        }

        const row = byId.get(id);
        if (row?.data === null) throw new Error('This Library resource ID is retired.');
        const current = row && decode(row);
        const revision = expectedRevision + 1;
        if ((current?.revision ?? 0) !== expectedRevision || (!current && !draft) || !Number.isSafeInteger(revision))
          throw new Error('The Library resource has changed. Read it again before saving.');
        if (draft && current && draft.kind !== current.kind) throw new Error('Resource kind cannot change.');
        if (!draft && inUse.get(id)) throw new Error('Remove the components using this repository first.');

        const removed = new Map(current?.targets.map((target) => [target.id, target]));
        for (const target of draft?.targets ?? []) {
          const old = removed.get(target.id);
          if (old && (old.kind !== target.kind || old.repositoryId !== target.repositoryId))
            throw new Error('Use a new target ID to change kind or repository.');
          const root = target.repositoryId;
          if (root && (root === id || !repository.get(root)))
            throw new Error('Select an existing repository in this Library.');
          if (!old && !reserve.run(id, target.id, root ?? null).changes)
            throw new Error('This Library target ID is retired.');
          removed.delete(target.id);
        }

        // Keep the ID reserved forever. Only the live dependency disappears.
        for (const target of removed.values()) {
          if (target.repositoryId) detach.run(id, target.id);
        }
        if (draft) publish.run(id, draft.kind, JSON.stringify({ ...draft, id, revision }));
        else retire.run(id);
        record.run(commandId, hash, revision);
        db.exec('UPDATE generation SET nonce = hex(randomblob(32)) WHERE singleton = 1');
        return { id, revision };
      });
    },
  };
}
