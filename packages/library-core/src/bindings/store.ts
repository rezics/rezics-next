import type {
  BindingAssociation,
  BindingEdit,
  BindingLocation,
  BindingOutcome,
  LibraryPreview,
  LibraryRef,
  LibraryResource,
  LibraryTarget,
} from '@rezics/library-contract';
import { isLibraryId, maxComponentDepth } from '@rezics/library-contract';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync, type SQLOutputValue, type StatementSync } from 'node:sqlite';
import { locationKey, locationOf, type Observation } from './locations.ts';

export type Destination = {
  owner: string;
  ref: Required<LibraryRef>;
  resource: LibraryResource;
  target: LibraryTarget;
};

export type Binding = {
  id: string;
  resource: string;
  target: string;
  revision: number;
  signature: string;
  location: BindingLocation;
  identity: string;
  generation: string;
  preferred: boolean;
};

export type Reviewed = {
  edit: BindingEdit;
  owner: string;
  target: LibraryTarget;
  location: BindingLocation;
  observation?: Observation;
};

export function signature(target: LibraryTarget) {
  return JSON.stringify([target.kind, target.repositoryId, target.relativePath, target.url]);
}

export const pageSize = 24;

export type RepositoryPosition = { path: string; resourceId: string; depth: number };

function decode(row: Record<string, SQLOutputValue>): Binding {
  return {
    id: String(row.id),
    resource: String(row.resource),
    target: String(row.target),
    revision: Number(row.revision),
    preferred: row.preferred === 1,
    location: JSON.parse(String(row.location)),
    signature: String(row.signature),
    identity: String(row.identity),
    generation: String(row.generation),
  };
}

export class BindingStore {
  private readonly db: DatabaseSync;
  private readonly shelfLinks: StatementSync;
  private readonly targetLinks: StatementSync;

  constructor(private readonly dataDir: string) {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(join(dataDir, 'library-bindings.sqlite'));
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS versions (owner TEXT PRIMARY KEY, version INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS bindings (
        owner TEXT NOT NULL, id TEXT PRIMARY KEY, resource TEXT NOT NULL, target TEXT NOT NULL,
        role TEXT NOT NULL, signature TEXT NOT NULL, revision INTEGER NOT NULL, preferred INTEGER NOT NULL,
        address TEXT NOT NULL, location TEXT NOT NULL, identity TEXT NOT NULL, generation TEXT NOT NULL,
        UNIQUE (owner, resource, target, address)
      ) STRICT;
      CREATE UNIQUE INDEX IF NOT EXISTS favorite ON bindings(owner,resource,target) WHERE preferred=1;
      CREATE INDEX IF NOT EXISTS forward ON bindings(owner,resource,target,id);
      CREATE INDEX IF NOT EXISTS shelf_links ON bindings(owner,resource,target,preferred DESC);
      CREATE INDEX IF NOT EXISTS reverse_lookup ON bindings(owner,address,id);
      CREATE INDEX IF NOT EXISTS repository_at ON bindings(owner,address,resource) WHERE role='repository';
      CREATE INDEX IF NOT EXISTS recovery ON bindings(owner,resource,target,identity);
      CREATE TABLE IF NOT EXISTS children (
        binding TEXT NOT NULL, part TEXT NOT NULL, generation TEXT NOT NULL, identity TEXT NOT NULL,
        PRIMARY KEY (binding,part)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS retired (binding TEXT PRIMARY KEY) STRICT;
    `);
    // One index seek per current target (at most 64). A large history for one target
    // cannot hide the others or cause a scan. Device paths stay out of this summary.
    this.targetLinks = this.db.prepare(`
      SELECT ids.value AS target,
        (SELECT signature FROM bindings INDEXED BY shelf_links
         WHERE owner=? AND resource=? AND target=ids.value ORDER BY preferred DESC LIMIT 1) AS signature
      FROM json_each(?) AS ids
    `);
    this.shelfLinks = this.db.prepare(`
      SELECT id, signature, location, preferred FROM bindings INDEXED BY shelf_links
      WHERE owner=? AND resource=? AND target=? ORDER BY preferred DESC LIMIT 2
    `);
  }

  close() {
    this.db.close();
  }

  version(owner: string) {
    return Number(this.db.prepare('SELECT version FROM versions WHERE owner=?').get(owner)?.version ?? 0);
  }

  byId(owner: string, id: string) {
    const row = this.db.prepare('SELECT * FROM bindings WHERE owner=? AND id=?').get(owner, id);
    return row && decode(row);
  }

  directLinks(owner: string, item: LibraryResource): string[] {
    const signatures = new Map(
      item.targets.filter((t) => t.kind !== 'link' && t.kind !== 'roblox').map((t) => [t.id, signature(t)]),
    );
    if (!signatures.size) return [];
    const rows = this.targetLinks.all(owner, item.id, JSON.stringify([...signatures.keys()]));
    return rows.flatMap((row) =>
      typeof row.target === 'string' && row.signature === signatures.get(row.target) ? [row.target] : [],
    );
  }

  // The preferred row wins even beyond the first list page. Two ordinary rows rule out a unique choice.
  preview(owner: string, resourceId: string, target: LibraryTarget): LibraryPreview {
    if (target.repositoryId) return { status: 'review' };
    const [first, second] = this.shelfLinks.all(owner, resourceId, target.id);
    if (!first) return { status: 'unbound' };
    if (first.signature !== signature(target) || !isLibraryId(first.id)) return { status: 'review' };
    if (second && first.preferred !== 1) return { status: 'ambiguous' };
    try {
      const location = locationOf(JSON.parse(String(first.location)), this.dataDir);
      if (location.kind === (target.kind === 'repository' ? 'folder' : target.kind))
        return { status: 'linked', bindingId: first.id, location };
    } catch {
      // A malformed private location cannot supply a hint.
    }
    return { status: 'review' };
  }

  preferred({ owner, ref }: Destination) {
    const row = this.db
      .prepare('SELECT * FROM bindings WHERE owner=? AND resource=? AND target=? AND preferred=1')
      .get(owner, ref.resourceId, ref.targetId);
    return row && decode(row);
  }

  forTarget({ owner, ref }: Destination, after: string) {
    return this.db
      .prepare(`SELECT * FROM bindings WHERE owner=? AND resource=? AND target=? AND id>?
      ORDER BY id LIMIT ?`)
      .all(owner, ref.resourceId, ref.targetId, after, pageSize + 1)
      .map(decode);
  }

  at(owner: string, resource: string, target: string, location: BindingLocation) {
    const row = this.db
      .prepare('SELECT * FROM bindings WHERE owner=? AND resource=? AND target=? AND address=?')
      .get(owner, resource, target, locationKey(location));
    return row && decode(row);
  }

  reverse(owner: string, location: BindingLocation, after: string) {
    return this.db
      .prepare('SELECT * FROM bindings WHERE owner=? AND address=? AND id>? ORDER BY id LIMIT ?')
      .all(owner, locationKey(location), after, pageSize + 1)
      .map(decode);
  }

  repositoryAt(owner: string, path: string, resource: string) {
    const address = locationKey({ kind: 'folder', path });
    return !!this.db
      .prepare("SELECT 1 FROM bindings WHERE owner=? AND address=? AND role='repository' AND resource=? LIMIT 1")
      .get(owner, address, resource);
  }

  nextRepository(owner: string, path: string, previous?: RepositoryPosition): RepositoryPosition | undefined {
    const first = this.db.prepare(`
      SELECT resource FROM bindings WHERE owner=? AND address=? AND role='repository' AND resource>?
      ORDER BY resource LIMIT 1
    `);
    let parent = previous?.path ?? dirname(path);
    let after = previous?.resourceId ?? '';
    for (let depth = previous?.depth ?? 1; depth <= maxComponentDepth && parent !== dirname(parent); depth++) {
      const row = first.get(owner, locationKey({ kind: 'folder', path: parent }), after);
      if (row) return { path: parent, resourceId: String(row.resource), depth };
      parent = dirname(parent);
      after = '';
    }
  }

  recognized({ owner, ref }: Destination, identity: string) {
    return !!this.db
      .prepare('SELECT 1 FROM bindings WHERE owner=? AND resource=? AND target=? AND identity=? LIMIT 1')
      .get(owner, ref.resourceId, ref.targetId, identity);
  }

  association({ owner, ref, target }: Destination, location: BindingLocation, identity: string): BindingAssociation {
    const here = this.at(owner, ref.resourceId, ref.targetId, location);
    const matches = here
      ? [here]
      : this.db
          .prepare('SELECT * FROM bindings WHERE owner=? AND resource=? AND target=? AND identity=? LIMIT 2')
          .all(owner, ref.resourceId, ref.targetId, identity)
          .map(decode);
    if (matches.length > 1) return { state: 'multiple' };
    const saved = matches[0];
    if (!saved) return { state: 'new' };
    const state =
      saved.identity !== identity
        ? 'replaced'
        : saved.signature !== signature(target)
          ? 'changed'
          : here
            ? 'linked'
            : 'moved';
    return { state, ref, id: saved.id, revision: saved.revision, location: saved.location };
  }

  // First verified use records the child itself. A preference edit preserves that evidence.
  // A reviewed replacement gets a new generation without rewriting every child.
  verifyChild(binding: Binding, relativePath: string, identity: string) {
    const part = createHash('sha256').update(relativePath).digest('hex');
    const previous = this.db
      .prepare('SELECT generation,identity FROM children WHERE binding=? AND part=?')
      .get(binding.id, part);
    if (previous?.generation === binding.generation) return previous.identity === identity;
    this.db
      .prepare(`INSERT INTO children(binding,part,generation,identity)
      SELECT id,?,generation,? FROM bindings WHERE id=? AND generation=?
      ON CONFLICT(binding,part) DO UPDATE SET generation=excluded.generation,identity=excluded.identity
      WHERE children.generation<>excluded.generation`)
      .run(part, identity, binding.id, binding.generation);
    return !!this.db
      .prepare('SELECT 1 FROM children WHERE binding=? AND part=? AND generation=? AND identity=?')
      .get(binding.id, part, binding.generation, identity);
  }

  private cleanup() {
    const binding = this.db.prepare('SELECT binding FROM retired ORDER BY rowid LIMIT 1').get()?.binding;
    if (typeof binding !== 'string') return;
    const result = this.db
      .prepare(`DELETE FROM children WHERE rowid IN
      (SELECT rowid FROM children WHERE binding=? LIMIT 128)`)
      .run(binding);
    if (Number(result.changes) < 128) this.db.prepare('DELETE FROM retired WHERE binding=?').run(binding);
  }

  private save({ owner, target, edit, location, observation }: Reviewed): BindingOutcome {
    const resource = edit.ref.resourceId;
    const old = edit.action === 'bind' ? undefined : this.byId(owner, edit.id);
    if (
      edit.action !== 'bind' &&
      (!old || old.resource !== resource || old.target !== target.id || old.revision !== edit.revision)
    )
      return { status: 'stale' };
    if (edit.action === 'remove') {
      this.db.prepare('DELETE FROM bindings WHERE owner=? AND id=?').run(owner, edit.id);
      this.db.prepare('INSERT INTO retired(binding) VALUES (?)').run(edit.id);
      return { status: 'removed', id: edit.id };
    }
    const conflicting = this.at(owner, resource, target.id, location);
    if (conflicting && conflicting.id !== old?.id) return { status: 'stale' };
    const id = old?.id ?? randomUUID();
    const prefer = edit.action === 'prefer' || (edit.action === 'bind' ? edit.preferred : old?.preferred);
    if (prefer) {
      this.db
        .prepare(`UPDATE bindings SET preferred=0,revision=revision+1
        WHERE owner=? AND resource=? AND target=? AND preferred=1 AND id<>?`)
        .run(owner, resource, target.id, id);
    }
    if (edit.action === 'prefer') {
      this.db.prepare('UPDATE bindings SET preferred=1,revision=revision+1 WHERE owner=? AND id=?').run(owner, id);
    } else if (edit.action === 'replace') {
      this.db
        .prepare(`UPDATE bindings SET revision=revision+1,signature=?,address=?,location=?,identity=?,generation=?
        WHERE owner=? AND id=?`)
        .run(
          signature(target),
          locationKey(location),
          JSON.stringify(location),
          observation!.identity,
          randomUUID(),
          owner,
          id,
        );
    } else {
      this.db
        .prepare(`INSERT INTO bindings
        (owner,id,resource,target,role,signature,revision,preferred,address,location,identity,generation)
        VALUES (?,?,?,?,?,?,1,?,?,?,?,?)`)
        .run(
          owner,
          id,
          resource,
          target.id,
          target.kind,
          signature(target),
          Number(!!prefer),
          locationKey(location),
          JSON.stringify(location),
          observation!.identity,
          randomUUID(),
        );
    }
    return { status: 'saved', id };
  }

  // No await between checking competing writes and committing the reviewed items.
  commit(items: Reviewed[], versions: Map<string, number>, results: (BindingOutcome | undefined)[]) {
    this.db.exec('BEGIN IMMEDIATE');
    const changed = new Set<string>();
    try {
      const outcomes = items.map((item, index) => {
        if (results[index]) return results[index]!;
        if (this.version(item.owner) !== versions.get(item.owner)) return { status: 'stale' } as const;
        const outcome = this.save(item);
        if (outcome.status === 'saved' || outcome.status === 'removed') changed.add(item.owner);
        return outcome;
      });
      for (const owner of changed) {
        this.db
          .prepare(`INSERT INTO versions(owner,version) VALUES(?,1)
          ON CONFLICT(owner) DO UPDATE SET version=version+1`)
          .run(owner);
      }
      this.cleanup();
      this.db.exec('COMMIT');
      for (const owner of changed) versions.set(owner, versions.get(owner)! + 1);
      return outcomes;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}
