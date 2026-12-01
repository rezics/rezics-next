import { Database } from 'bun:sqlite';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import type { FileHandle } from 'node:fs/promises';
import { RecordBindings } from './record-bindings.ts';
import {
  closeExistingImporterState,
  openExistingImporterState,
  ResumeStateError,
} from '../ops/recovery/resume-state.ts';
import { RunStore, type Run, type SourceProjection } from './run-store.ts';
import { evaluateAdmission, insertSourceDestination, type SourceDestinationRefusal } from './source-destination.ts';

type Ownership = { pid: number; birth: string; capability: string };
export type ImportOwnership = Readonly<{ source: string; capability: string }>;
export type ImportOperation = Readonly<{ ownership: ImportOwnership; release(): void }>;
export type ImportProcessIdentity = Readonly<{ pid: number; birth: string }>;
export type ImportSessionOptions = {
  instrumentDatabase?: (database: Database) => Database;
  create?: boolean;
  existing?: boolean;
  descriptor?: FileHandle;
  /** Host-bound process birth identity for this attempt; defaults to the live /proc reading. */
  processIdentity?: ImportProcessIdentity;
};
export type ActiveGenerationPeek = Readonly<{
  run: Run;
  status: 'staging' | 'ready' | 'finalizing' | 'unsupported';
  skipped: number;
}>;

// Linux start time is a process birth identity, including across PID reuse. A boot
// identity also prevents an old database owner from matching after a host reboot.
function processIdentity(pid: number): { birth: string; live: boolean } {
  const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
  const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  const start = fields[19];
  if (!start || !/^[0-9]+$/.test(start)) throw new Error('Process birth identity unavailable');
  return {
    birth: `${readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim()}:${start}`,
    live: !['Z', 'X', 'x'].includes(fields[0]!),
  };
}

function wellFormedOwner(owner: { pid: number; birth: string }): boolean {
  return (
    Number.isInteger(owner.pid) &&
    owner.pid > 0 &&
    typeof owner.birth === 'string' &&
    /^[0-9a-f-]+:[0-9]+$/i.test(owner.birth)
  );
}

/** Linux /proc birth+boot identity. Unverifiable evidence is busy; this is not an ownership rotation. */
export function importOwnerAvailability(
  owner: Readonly<{ pid: number; birth: string }>,
): 'live' | 'stale' | 'uninspectable' {
  if (!wellFormedOwner(owner)) return 'uninspectable';
  try {
    const identity = processIdentity(owner.pid);
    if (identity.live && identity.birth === owner.birth) return 'live';
    return 'stale';
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 'stale';
    return 'uninspectable';
  }
}

export function importOwnerIsBusy(owner: Readonly<{ pid: number; birth: string }>): boolean {
  return importOwnerAvailability(owner) !== 'stale';
}

/** Bind once at the CLI host; nested coordinators reuse this attempt identity. */
export function readImportProcessIdentity(pid = process.pid): ImportProcessIdentity {
  return { pid, birth: processIdentity(pid).birth };
}

/** Missing owner table means no live holder; declaration must not create it while refusing. */
export function readImportOwner(database: Database, source: string): { pid: number; birth: string } | null {
  const table = database
    .query("SELECT 1 AS found FROM sqlite_schema WHERE type='table' AND name='import_owners'")
    .get() as { found: number } | null;
  if (!table) return null;
  const row = database.prepare('SELECT pid,birth FROM import_owners WHERE source=?').get(source) as {
    pid: number;
    birth: string;
  } | null;
  return row ? { pid: row.pid, birth: row.birth } : null;
}

/** Same-file, exact-source ownership protects RunStore's capability rotation. */
export class ImportSession {
  readonly store: RunStore<SourceProjection>;
  readonly bindings: RecordBindings;
  private readonly pid: number;
  private readonly identity: string;
  private readonly held = new Map<string, ImportOwnership>();
  private readonly operations = new Map<string, ImportOperation>();
  private readonly coordinators = new Set<() => void>();
  private readonly descriptor: FileHandle | undefined;
  private closed = false;

  constructor(path: string | Database, options: ImportSessionOptions = {}) {
    const bound = options.processIdentity ?? readImportProcessIdentity();
    if (!wellFormedOwner(bound)) throw new Error('Process birth identity unavailable');
    this.pid = bound.pid;
    this.identity = bound.birth;
    if ((options.create === false || options.existing) && typeof path === 'string') {
      if (!existsSync(path) || !statSync(path).isFile())
        throw new Error('No importer state database exists at the given path.');
    }
    this.store = new RunStore<SourceProjection>(path, {
      ...(options.instrumentDatabase ? { instrumentDatabase: options.instrumentDatabase } : {}),
      projectionMode: 'source-record',
      ...(options.create === false ? { create: false } : {}),
      ...(options.existing ? { existing: true } : {}),
    });
    this.descriptor = options.descriptor;
    try {
      this.bindings = new RecordBindings(this.store.database);
      this.store.database.exec(`CREATE TABLE IF NOT EXISTS import_owners (
        source TEXT PRIMARY KEY, pid INTEGER NOT NULL, birth TEXT NOT NULL,
        capability TEXT NOT NULL) WITHOUT ROWID`);
    } catch (error) {
      this.store.close();
      throw error;
    }
  }

  /** Writable existing-state factory; a missing path does not create a database. */
  static async openExisting(path: string, options: ImportSessionOptions = {}): Promise<ImportSession> {
    const opened = await openExistingImporterState(path);
    try {
      return new ImportSession(opened.database, {
        ...options,
        existing: true,
        descriptor: opened.descriptor,
      });
    } catch (error) {
      await closeExistingImporterState(opened);
      throw error instanceof ResumeStateError
        ? error
        : new ResumeStateError('unavailable', 'Importer state is damaged or unavailable.');
    }
  }

  /**
   * Existing-state handle for destination declaration. Admits a retained file and does not
   * construct RunStore or RecordBindings, so ordinary run and binding migrations cannot run.
   */
  static async openDestinationDeclaration(
    path: string,
    options: Pick<ImportSessionOptions, 'instrumentDatabase'> = {},
  ): Promise<{ database: Database; close(): void }> {
    const opened = await openExistingImporterState(path);
    try {
      const database = options.instrumentDatabase?.(opened.database) ?? opened.database;
      return {
        database,
        close() {
          try {
            database.close();
          } catch {
            // The caller may already have closed this handle.
          }
          void opened.descriptor.close().catch(() => {});
        },
      };
    } catch (error) {
      await closeExistingImporterState(opened);
      throw error instanceof ResumeStateError
        ? error
        : new ResumeStateError('unavailable', 'Importer state is damaged or unavailable.');
    }
  }

  heldOwnership(source: string): ImportOwnership | undefined {
    return this.held.get(source);
  }

  /** Close the session after the last attached coordinator has drained its work. */
  attachCoordinator(): () => void {
    if (this.closed) throw new Error('Import session is closed');
    const detach = () => {
      if (this.coordinators.delete(detach) && !this.coordinators.size) this.close();
    };
    this.coordinators.add(detach);
    return detach;
  }

  /** A preadmitted owner stays held by its caller after the operation returns. */
  beginOperation(
    source: string,
    destination?: { origin: string; recordFirstUse: boolean },
  ): ImportOperation | 'busy' | SourceDestinationRefusal {
    if (this.operations.has(source)) return 'busy';
    const existing = this.held.get(source);
    const ownership =
      existing ?? (destination ? this.admit(source, destination.origin, destination) : this.acquire(source));
    if (ownership === 'busy' || 'kind' in ownership) return ownership;
    if (existing) {
      if (destination) {
        const db = this.store.database;
        const refusal = db
          .transaction(() => {
            this.check(existing);
            const decision = evaluateAdmission(db, source, destination.origin);
            if (decision === 'first-use') {
              if (destination.recordFirstUse) insertSourceDestination(db, source, destination.origin, 'first-use');
            } else if (decision !== 'match') return decision;
          })
          .immediate();
        if (refusal) return refusal;
      } else this.check(existing);
    }

    const operation: ImportOperation = {
      ownership,
      release: () => {
        if (this.operations.get(source) !== operation) return;
        this.operations.delete(source);
        if (!existing) this.release(ownership);
      },
    };
    this.operations.set(source, operation);
    return operation;
  }

  acquire(source: string): ImportOwnership | 'busy' {
    if (this.closed) throw new Error('Import session is closed');
    if (!/^[a-z][a-z0-9_-]{0,31}$/.test(source)) throw new TypeError('Invalid import source');
    if (this.held.has(source)) return 'busy';
    const db = this.store.database;
    const ownership = db
      .transaction(() => {
        const prior = db
          .prepare('SELECT pid,birth,capability FROM import_owners WHERE source=?')
          .get(source) as Ownership | null;
        if (prior && importOwnerIsBusy(prior)) return 'busy' as const;
        const capability = randomBytes(24).toString('hex');
        db.prepare(`INSERT INTO import_owners(source,pid,birth,capability) VALUES(?,?,?,?)
        ON CONFLICT(source) DO UPDATE SET pid=excluded.pid,birth=excluded.birth,capability=excluded.capability`).run(
          source,
          this.pid,
          this.identity,
          capability,
        );
        return { source, capability };
      })
      .immediate();
    if (ownership !== 'busy') this.held.set(source, ownership);
    return ownership;
  }

  /**
   * Bind or recheck one exact source destination under the same-source owner lock.
   * Mismatch and unbound legacy history leave the owner row, staging and baseline unchanged.
   */
  admit(
    source: string,
    origin: string,
    options: { recordFirstUse?: boolean } = {},
  ): ImportOwnership | 'busy' | SourceDestinationRefusal {
    if (this.closed) throw new Error('Import session is closed');
    if (!/^[a-z][a-z0-9_-]{0,31}$/.test(source)) throw new TypeError('Invalid import source');
    if (this.held.has(source)) return 'busy';
    const db = this.store.database;
    const ownership = db
      .transaction(() => {
        const decision = evaluateAdmission(db, source, origin);
        if (decision !== 'first-use' && decision !== 'match') return decision;
        const prior = db
          .prepare('SELECT pid,birth,capability FROM import_owners WHERE source=?')
          .get(source) as Ownership | null;
        if (prior && importOwnerIsBusy(prior)) return 'busy' as const;
        const capability = randomBytes(24).toString('hex');
        db.prepare(`INSERT INTO import_owners(source,pid,birth,capability) VALUES(?,?,?,?)
        ON CONFLICT(source) DO UPDATE SET pid=excluded.pid,birth=excluded.birth,capability=excluded.capability`).run(
          source,
          this.pid,
          this.identity,
          capability,
        );
        if (decision === 'first-use' && options.recordFirstUse !== false)
          insertSourceDestination(db, source, origin, 'first-use');
        return { source, capability };
      })
      .immediate();
    if (ownership === 'busy') return 'busy';
    if ('kind' in ownership) return ownership;
    this.held.set(source, ownership);
    return ownership;
  }

  /** Only the holder may obtain and rotate the durable run's previous lease. */
  reopen(holder: ImportOwnership | ImportOperation): Run | null {
    const ownership = this.checkAvailable(holder);
    const active = this.store.activeRun(ownership.source);
    return active ? this.store.reopen(active) : null;
  }

  /** Status under this owner; never rotates a staging generation's lease. */
  peekActive(ownership: ImportOwnership): ActiveGenerationPeek | null {
    this.check(ownership);
    const active = this.store.peekActive(ownership.source);
    if (!active) return null;
    const status =
      active.status === 'staging' || active.status === 'ready' || active.status === 'finalizing'
        ? active.status
        : 'unsupported';
    return { run: active.run, status, skipped: active.skipped };
  }

  private check(ownership: ImportOwnership): void {
    if (this.closed || this.held.get(ownership.source) !== ownership) throw new Error('Stale import ownership');
    const row = this.store.database
      .prepare('SELECT capability FROM import_owners WHERE source=?')
      .get(ownership.source) as { capability: string } | null;
    if (row?.capability !== ownership.capability) throw new Error('Stale import ownership');
  }

  private checkAvailable(holder: ImportOwnership | ImportOperation): ImportOwnership {
    const ownership = 'ownership' in holder ? holder.ownership : holder;
    if ((this.operations.get(ownership.source) ?? ownership) !== holder)
      throw new Error('Import ownership is unavailable to this operation');
    this.check(ownership);
    return ownership;
  }

  /** Check a direct caller's mutation capability inside a later SQLite transaction. */
  assertHeld(ownership: ImportOwnership): void {
    this.checkAvailable(ownership);
  }

  readOwner(source: string): { pid: number; birth: string } | null {
    if (!/^[a-z][a-z0-9_-]{0,31}$/.test(source)) throw new TypeError('Invalid import source');
    return readImportOwner(this.store.database, source);
  }

  release(ownership: ImportOwnership): void {
    this.checkAvailable(ownership);
    this.store.database
      .prepare('DELETE FROM import_owners WHERE source=? AND capability=?')
      .run(ownership.source, ownership.capability);
    this.held.delete(ownership.source);
  }

  close(): void {
    if (this.closed) return;
    if (this.operations.size) throw new Error('Import session has active operations');
    for (const ownership of this.held.values()) this.release(ownership);
    this.bindings.close();
    this.store.close();
    this.closed = true;
    void this.descriptor?.close().catch(() => {});
  }
}
