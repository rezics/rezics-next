import type { Batch, Commit, Directory, Emergency, Page, Profile } from './protocol';
import type { Persistence, Snapshot } from './ports';
import { identifier } from './content';
import type { ObjectStore } from './objects';

// A position counts delivered batches, never server sequence numbers. Gaps are private history.
export type Log = { key: string; length: number };
export const log = (): Log => ({ key: crypto.randomUUID(), length: 0 });
export const root = (l: Log) => 'c/l/' + l.key + '/';
export const position = (n: number) => String(n).padStart(16, '0');
export type Replica = {
  directory: Directory;
  published: boolean;
  publishing?: boolean;
  cursor: number;
  commits: Log;
  pending: Log;
};
export type Disk = {
  version: 3;
  // Local-only records survive a revoked sync device. Import and removal
  // allocate a new copy ID, independent of the session-bearing device ID.
  copyId: string;
  profile?: Profile;
  archivePassword?: string;
  device: string;
  profileName?: string;
  // Public key pinned on the creating installation. Never restored from a server directory.
  organizationKey?: string;
  siteExceptions?: string;
  siteBlock?: import('./client').State['siteBlock'];
  deviceLock?: import('./device-lock').DeviceLock;
  trust?: { id: string; protected: string; server: string; deviceUnlock: boolean };
  delegation?: string;
  replicas: Replica[];
  unsent?: { directory: Directory; batches: Log }[];
  server?: string;
  account?: string;
  emergency?: Emergency[];
  ticket?: { ciphertext: string; box: string };
  lastSync?: string;
  passwordChange?: { base: string; review?: string; syncedDeviceOnly?: boolean };
};
export const fresh = (): Disk => ({
  version: 3,
  copyId: crypto.randomUUID(),
  device: crypto.randomUUID(),
  replicas: [],
});
export type Download = { directory: Directory; base: number; cursor: number; commits: Log };
type Header = {
  stamp: string;
  disk: Disk;
  incoming: Download[];
  retired: Download[];
  staging: string[];
  chunks: number;
};
export type Rows = Snapshot['records'];
export type LocalCodes = { rows?: Rows; remove?: string[] };
export type Append = { log: Log; batches: Batch[]; index?: { rows: Rows; remove: string[] } };
export class ExternalChange extends Error {
  constructor() {
    super('Vault changed in another window. Review the latest version and try again.');
  }
}
export const incomplete = () => Error('Incomplete local vault. Preserve this copy and recover from a backup.');

function logs({ disk, incoming, retired }: Header) {
  return [
    ...disk.replicas.flatMap((r) => [r.commits, r.pending]),
    ...(disk.unsent ?? []).map((g) => g.batches),
    ...incoming.map((p) => p.commits),
    ...retired.map((p) => p.commits),
  ];
}

function objectReferences(l: Log, batch: Batch, at: string) {
  const keys: string[] = [];
  for (const version of new Set(batch.revisions.map((rev) => rev.fileVersion))) {
    if (!version) continue;
    if (!identifier(version)) throw incomplete();
    keys.push(root(l) + 'o/' + version + '/' + at);
  }
  return keys;
}

function records(l: Log, batches: Batch[]): Rows {
  const prefix = root(l);
  const rows: Rows = [];
  let n = l.length;
  for (const b of batches) {
    if (!identifier(b.id)) throw incomplete();
    rows.push([prefix + 'b/' + position(++n), JSON.stringify(b)], [prefix + 'q/' + b.id, String(n)]);
    // Keep the earlier reference even while an incoming suffix is invisible.
    for (const key of objectReferences(l, b, position(n))) rows.push([key, String(n)]);
  }
  return rows;
}

// A reader is bound to a visible snapshot. Background downloads can extend an invisible
// suffix but never change a reader's length. A competing promotion invalidates the reader.
export class Reader {
  constructor(
    readonly store: Store,
    readonly disk: Disk,
  ) {}
  get manifest() {
    return this.store.expected(this.disk);
  }
  async rows(keys: string[]) {
    const result = new Map<string, string>();
    for (let i = 0; i < keys.length; i += 128) {
      for (const [k, v] of await this.store.host.get(this.manifest, keys.slice(i, i + 128))) result.set(k, v);
    }
    return result;
  }
  async get(key: string) {
    return (await this.rows([key])).get(key);
  }
  async json<T>(key: string): Promise<T | undefined> {
    const value = await this.get(key);
    return value === undefined ? undefined : JSON.parse(value);
  }
  async *scan(
    prefix: string,
    after = '',
    reverse = false,
    keysOnly = false,
    size = 64,
  ): AsyncGenerator<[string, string]> {
    for (;;) {
      const page = await this.store.host.scan(this.manifest, prefix, after, size, reverse, keysOnly);
      yield* page;
      if (page.length < size) return;
      after = page.at(-1)![0];
    }
  }
  async *batches<T extends Batch = Batch>(l: Log, from = 0): AsyncGenerator<T> {
    if (from >= l.length) return;
    const prefix = root(l) + 'b/';
    for await (const [key, value] of this.scan(prefix, prefix + position(from))) {
      if (key !== prefix + position(++from)) throw incomplete();
      yield JSON.parse(value) as T;
      if (from === l.length) return;
    }
    throw incomplete();
  }
  async batch(l: Log, n: number) {
    if (n < 1 || n > l.length) throw incomplete();
    const b = await this.json<Commit | Batch>(root(l) + 'b/' + position(n));
    if (!b) throw incomplete();
    return b;
  }
  async contains(l: Log, id: string) {
    const n = Number(await this.get(root(l) + 'q/' + id));
    return n > 0 && n <= l.length;
  }
  get objects(): ObjectStore {
    return { get: (key) => this.get(key), put: (key, value) => this.store.chunk(this.disk, key, value) };
  }
  // Only use fresh (unpublished) logs for streaming work. A promotion switches
  // the entire result into visibility in the same CAS as the cursor and queue.
  async append(l: Log, batches: Batch[]) {
    if (!batches.length) return;
    await this.store.stage(this.disk, l, records(l, batches));
    l.length += batches.length;
  }
}

export class Store {
  #manifest: string | null = null;
  #header: Header = { stamp: crypto.randomUUID(), disk: fresh(), incoming: [], retired: [], staging: [], chunks: 0 };
  #tail = Promise.resolve();
  state = this.#header.disk;
  constructor(readonly host: Persistence) {}
  private serial<T>(work: () => Promise<T>) {
    const next = this.#tail.then(work);
    this.#tail = next.then(
      () => {},
      () => {},
    );
    return next;
  }
  expected(source: Disk) {
    if (source !== this.state || !this.#manifest) throw new ExternalChange();
    return this.#manifest;
  }
  reader(source = this.state) {
    return new Reader(this, source);
  }
  private async refresh() {
    const raw = await this.host.manifest();
    if (raw === this.#manifest) return false;
    const header: Header = raw
      ? JSON.parse(raw)
      : { stamp: crypto.randomUUID(), disk: fresh(), incoming: [], retired: [], staging: [], chunks: 0 };
    if (
      !header.stamp ||
      header.disk?.version !== 3 ||
      !identifier(header.disk.copyId) ||
      !identifier(header.disk.device)
    )
      throw incomplete();
    const sizes = new Map<string, number>();
    for (const l of logs(header)) {
      if (!identifier(l.key) || !Number.isSafeInteger(l.length) || l.length < 0) throw incomplete();
      sizes.set(l.key, Math.max(sizes.get(l.key) ?? 0, l.length));
    }
    for (const [key, length] of sizes) {
      const prefix = root({ key, length });
      if (
        (await this.host.count(raw!, prefix + 'b/')) !== length ||
        (await this.host.count(raw!, prefix + 'q/')) !== length
      )
        throw incomplete();
    }
    if (raw && (await this.host.count(raw, 'c/o/')) !== header.chunks) throw incomplete();
    const changed = header.stamp !== this.#header.stamp;
    this.#manifest = raw;
    this.#header = header;
    if (changed) this.state = header.disk;
    return changed;
  }
  load() {
    return this.serial(() => this.refresh());
  }
  get resuming() {
    return !!this.#header.incoming.length;
  }
  resume(id: string) {
    return this.#header.incoming.find((p) => p.directory.id === id);
  }
  private async write(header: Header, rows: Rows, remove: string[] = [], clear: string[] = []) {
    const manifest = JSON.stringify(header);
    if (!(await this.host.swap(this.#manifest, { manifest, records: rows }, remove, clear))) return false;
    this.#manifest = manifest;
    this.#header = header;
    return true;
  }
  // Cache updates never publish user data. Atomic pages include their verified-through position.
  cache(source: Disk, rows: Rows, remove: string[] = [], clear: string[] = []) {
    return this.serial(async () => {
      this.expected(source);
      if (!(await this.write(this.#header, rows, remove, clear))) throw new ExternalChange();
    });
  }
  stage(source: Disk, l: Log, rows: Rows) {
    return this.serial(async () => {
      if (this.state !== source) throw new ExternalChange();
      const h = this.#header;
      if (logs(h).some((other) => other.key === l.key)) throw incomplete();
      const staging = h.staging.includes(l.key) ? h.staging : [...h.staging, l.key];
      if (!(await this.write({ ...h, staging }, rows))) throw new ExternalChange();
    });
  }
  chunk(source: Disk, key: string, value: string) {
    return this.serial(async () => {
      if (this.state !== source || !key.startsWith('c/o/')) throw new ExternalChange();
      const [, , vault, revision] = key.split('/');
      if (!identifier(vault) || !identifier(revision)) throw incomplete();
      const current = this.#manifest && (await this.reader().get(key));
      if (current) {
        if (current !== value) throw incomplete();
        return;
      }
      if (
        !(await this.write({ ...this.#header, chunks: this.#header.chunks + 1 }, [
          [key, value],
          ['c/tmp/' + vault + '/' + revision, '1'],
        ]))
      )
        throw new ExternalChange();
    });
  }
  checkpoint(source: Disk, r: Replica, page: Page) {
    return this.serial(async () => {
      this.expected(source);
      const directory = { ...r.directory };
      const old = this.resume(directory.id);
      const live = source.replicas.find((v) => v.directory.id === directory.id);
      const base = live?.directory.epoch === directory.epoch ? live.cursor : 0;
      if (r.cursor !== (old?.directory.epoch === directory.epoch ? old.cursor : base)) throw new ExternalChange();
      const commits = { ...r.commits, length: r.commits.length + page.commits.length };
      const part = { directory, base, cursor: page.next, commits };
      const incoming = [...this.#header.incoming.filter((p) => p.directory.id !== directory.id), part];
      // A retired prefix can share its log with an older live cursor. Keep its physical
      // extent known until the next promotion so a crash cannot make it look like a gap.
      const retired = [...this.#header.retired];
      if (old && old.commits.key !== commits.key) retired.push(old);
      const header = { ...this.#header, incoming, retired };
      if (!(await this.write(header, records(r.commits, page.commits)))) throw new ExternalChange();
      r.commits = commits;
      r.cursor = page.next;
    });
  }
  // A promoted or retained reference wins over an outgoing log. This includes
  // acknowledgements, interrupted downloads and independently recoverable edits.
  private async collect(old: Header, next: Header, rows: Rows, clear: string[], remove: string[]) {
    const reader = this.reader();
    const references = (header: Header) => {
      const refs = new Map<string, { vault: string; log: Log }>();
      function add(vault: string, log: Log) {
        if ((refs.get(log.key)?.log.length ?? -1) < log.length) refs.set(log.key, { vault, log });
      }
      for (const r of header.disk.replicas) {
        add(r.directory.id, r.commits);
        add(r.directory.id, r.pending);
      }
      for (const g of header.disk.unsent ?? []) add(g.directory.id, g.batches);
      for (const part of [...header.incoming, ...header.retired]) add(part.directory.id, part.commits);
      return refs;
    };
    const keep = references(next);
    const added = new Map<string, number>();
    for (const [key, ordinal] of rows) {
      if (!key.includes('/o/')) continue;
      const prefix = key.slice(0, key.lastIndexOf('/') + 1);
      added.set(prefix, Math.min(added.get(prefix) ?? Infinity, Number(ordinal)));
    }
    const seen = new Set<string>();
    const consider = async (vault: string, revision: string) => {
      const key = 'c/o/' + vault + '/' + revision + '/';
      if (seen.has(key)) return;
      seen.add(key);
      for (const ref of keep.values()) {
        if (ref.vault !== vault) continue;
        const k = root(ref.log) + 'o/' + revision + '/';
        if ((added.get(k) ?? Infinity) <= ref.log.length) return;
        const [first] = await this.host.scan(reader.manifest, k, '', 1);
        const n = Number(first?.[1]);
        if (n > 0 && n <= ref.log.length) return;
      }
      next.chunks -= await this.host.count(reader.manifest, key);
      clear.push(key);
    };
    for (const { log, vault } of references(old).values()) {
      const retained = keep.get(log.key)?.log.length ?? 0;
      if (retained >= log.length) continue;
      for await (const [key, ordinal] of reader.scan(root(log) + 'o/')) {
        if (Number(ordinal) > retained) await consider(vault, key.split('/').at(-2)!);
      }
    }
    for await (const [key] of reader.scan('c/tmp/')) {
      const [, , vault, revision] = key.split('/');
      await consider(vault!, revision!);
      remove.push(key);
    }
  }
  put(previous: Disk, next: Disk, synced = false, append?: Append | Append[], codes?: LocalCodes) {
    return this.serial(async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (this.state !== previous) throw new ExternalChange();
        // Cleanup uses snapshot reads before the final CAS. Refresh an older
        // manifest first so a lost broadcast still reports the winning edit.
        if (
          (this.#header.chunks || this.#header.incoming.length || this.#header.retired.length) &&
          (await this.refresh())
        )
          throw new ExternalChange();
        const h = this.#header;
        const incoming =
          !synced &&
          next.server &&
          next.server === previous.server &&
          next.account === previous.account &&
          next.device === previous.device &&
          next.profile?.id === previous.profile?.id
            ? h.incoming
            : [];
        const header: Header = {
          stamp: crypto.randomUUID(),
          disk: next,
          incoming,
          staging: [],
          retired: [],
          chunks: h.chunks,
        };
        const keep = new Map(logs(header).map((l) => [l.key, l]));
        const clear: string[] = [],
          remove: string[] = [];
        const appends = append ? [append].flat() : [];
        const rows = appends.flatMap((a) => records(a.log, a.batches));
        // These are canonical installation records, outside both log namespaces.
        if (codes?.rows) rows.push(...codes.rows);
        if (codes?.remove) remove.push(...codes.remove);
        const retained = new Set([...next.replicas, ...(next.unsent ?? [])].map((r) => r.directory.id));
        for (const { directory } of [...previous.replicas, ...(previous.unsent ?? [])])
          if (!retained.has(directory.id)) clear.push('c/t/' + directory.id + '/');
        for (const a of appends)
          if (a.index) {
            rows.push(...a.index.rows);
            remove.push(...a.index.remove);
          }
        if (!next.profile && previous.profile) {
          clear.push('');
          header.chunks = 0;
        } else {
          for (const key of new Set([...logs(h).map((l) => l.key), ...h.staging])) {
            if (!keep.has(key)) clear.push(root({ key, length: 0 }));
          }
          // An abandoned same-epoch download may share its prefix with a live log.
          for (const part of [...h.incoming, ...h.retired]) {
            const l = keep.get(part.commits.key);
            if (!l || l.length >= part.commits.length) continue;
            for await (const [k, v] of this.reader().scan(root(l) + 'b/', root(l) + 'b/' + position(l.length))) {
              const b = JSON.parse(v) as Batch;
              remove.push(k, root(l) + 'q/' + b.id, ...objectReferences(l, b, k.slice(k.lastIndexOf('/') + 1)));
            }
          }
        }
        if (header.chunks) await this.collect(h, header, rows, clear, remove);
        if (await this.write(header, rows, remove, clear)) {
          this.state = next;
          return;
        }
        if (await this.refresh()) throw new ExternalChange();
      }
      throw new ExternalChange();
    });
  }
}
