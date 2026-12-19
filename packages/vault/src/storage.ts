import type { Batch, Commit, Directory, Emergency, Page, Profile } from './protocol';
import type { Platform, Snapshot } from './ports';

export type Replica = {
  directory: Directory;
  published: boolean;
  publishing?: boolean;
  cursor: number;
  commits: Commit[];
  pending: Batch[];
};
export type Disk = {
  version: 1;
  profile?: Profile;
  device: string;
  // Bound to this installation. Never included in portable archives.
  trust?: { id: string; protected: string; server: string };
  delegation?: string;
  replicas: Replica[];
  unsent?: { directory: Directory; batches: Batch[] }[];
  server?: string;
  account?: string;
  emergency?: Emergency[];
  ticket?: { ciphertext: string; box: string };
  lastSync?: string;
  // Fingerprints only. Keeping a previous password wrapper here would also keep
  // the old password usable against a new export made before the next sync.
  passwordChange?: { base: string; review?: string };
};
export const fresh = (): Disk => ({ version: 1, device: crypto.randomUUID(), replicas: [] });

// A downloaded prefix is never a readable replica. It has no local queue and is absent
// from Disk so neither projection nor portable exports can mistake it for complete history.
export type Download = { directory: Directory; base: number; cursor: number; commits: Commit[] };
export type Checkpoints = {
  resume(vault: string): Download | undefined;
  append(directory: Directory, after: number, page: Page): Promise<void>;
};
type Header = Omit<Disk, 'replicas' | 'unsent'> & {
  stamp: string;
  replicas: (Omit<Replica, 'commits' | 'pending'> & { count: number; pending: string[] })[];
  unsent: { directory: Directory; batches: string[] }[];
  alternate?: string[];
  incoming?: (Omit<Download, 'commits'> & { count: number })[];
};
type Blocks = Map<string, Batch>;
type Local = { blocks: Blocks; alternate: Set<string>; incoming: Map<string, Download> };
const empty = (): Local => ({ blocks: new Map(), alternate: new Set(), incoming: new Map() });
const committed = (vault: string, alternate: boolean, seq: number) =>
  'c/' + vault + (alternate ? '/reload/' : '/commit/') + seq;
const queued = (vault: string, id: string) => 'c/' + vault + '/pending/' + id;
const isolated = (vault: string, id: string) => 'c/' + vault + '/isolated/' + id;

// Incoming pages use the active rows above the visible cursor. An access change can replace
// any earlier row, so rescan into the other slot and switch slots in one manifest transaction.
function slot(local: Local, disk: Disk, d: Directory) {
  const live = disk.replicas.find((r) => r.directory.id === d.id);
  const rescan = !!live && live.directory.epoch !== d.epoch;
  return local.alternate.has(d.id) !== rescan;
}
function info({ commits, ...rest }: Download) {
  return { ...rest, count: commits.length };
}

function snapshot(previous: Disk, disk: Disk, prior: Local, synced: boolean) {
  const local = empty();
  const { blocks, alternate, incoming } = local;
  const records: Snapshot['records'] = [];
  function add(key: string, batch: Batch) {
    if (blocks.has(key)) throw Error('Duplicate local operation.');
    blocks.set(key, batch);
    if (prior.blocks.get(key) !== batch) records.push([key, JSON.stringify(batch)]);
    return batch.id;
  }
  const replicas = disk.replicas.map(({ commits, pending, ...r }) => {
    const vault = r.directory.id;
    const alt = slot(prior, previous, r.directory);
    if (alt) alternate.add(vault);
    for (const c of commits) add(committed(vault, alt, c.seq), c);
    return { ...r, count: commits.length, pending: pending.map((b) => add(queued(vault, b.id), b)) };
  });
  const unsent = (disk.unsent ?? []).map(({ directory, batches }) => ({
    directory,
    batches: batches.map((b) => add(isolated(directory.id, b.id), b)),
  }));
  if (
    !synced &&
    disk.server &&
    disk.server === previous.server &&
    disk.account === previous.account &&
    disk.device === previous.device &&
    disk.profile?.id === previous.profile?.id
  ) {
    for (const [id, part] of prior.incoming) {
      incoming.set(id, part);
      const alt = slot(local, disk, part.directory);
      for (const c of part.commits) add(committed(id, alt, c.seq), c);
    }
  }
  const header: Header = {
    ...disk,
    replicas,
    unsent,
    stamp: crypto.randomUUID(),
    alternate: [...alternate],
    incoming: Array.from(incoming.values(), info),
  };
  const remove = Array.from(prior.blocks.keys()).filter((key) => !blocks.has(key));
  return { local, patch: { manifest: JSON.stringify(header), records }, remove };
}

function decode(raw: Snapshot) {
  const { stamp, replicas, unsent, alternate = [], incoming = [], ...header } = JSON.parse(raw.manifest) as Header;
  const invalid = () => Error('Incomplete local vault. Preserve this copy and recover from a backup.');
  if (header.version !== 1 || !stamp) throw invalid();
  const local = empty();
  local.alternate = new Set(alternate);
  const { blocks } = local;
  const groups = new Map<string, Commit[]>();
  for (const [key, json] of raw.records) {
    const batch = JSON.parse(json) as Batch | Commit;
    if (blocks.has(key)) throw invalid();
    blocks.set(key, batch);
    if ('seq' in batch) {
      const [, vault, kind] = key.split('/');
      if (!vault || !Number.isSafeInteger(batch.seq) || key !== committed(vault, kind === 'reload', batch.seq))
        throw invalid();
      const slotKey = committed(vault, kind === 'reload', 0);
      const rows = groups.get(slotKey) ?? [];
      rows.push(batch);
      groups.set(slotKey, rows);
    }
  }
  const outstanding = new Set(blocks.keys());
  function take(key: string, id: string) {
    const b = blocks.get(key);
    if (!b || b.id !== id || !outstanding.delete(key)) throw invalid();
    return b;
  }
  function range(vault: string, alt: boolean, from: number, to: number, count: number) {
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || from > to) throw invalid();
    const commits = (groups.get(committed(vault, alt, 0)) ?? [])
      .filter((c) => c.seq > from && c.seq <= to)
      .sort((a, b) => a.seq - b.seq);
    if (commits.length !== count) throw invalid();
    for (const c of commits) take(committed(vault, alt, c.seq), c.id);
    return commits;
  }
  const disk: Disk = {
    ...header,
    replicas: replicas.map(({ count, pending, ...r }) => {
      const vault = r.directory.id;
      const commits = range(vault, local.alternate.has(vault), 0, r.cursor, count);
      return { ...r, commits, pending: pending.map((id) => take(queued(vault, id), id)) };
    }),
    unsent: unsent.map(({ directory, batches }) => ({
      directory,
      batches: batches.map((id) => take(isolated(directory.id, id), id)),
    })),
  };
  for (const { directory, base, cursor, count } of incoming) {
    const live = disk.replicas.find((r) => r.directory.id === directory.id);
    if (local.incoming.has(directory.id) || base !== (live?.directory.epoch === directory.epoch ? live.cursor : 0))
      throw invalid();
    const commits = range(directory.id, slot(local, disk, directory), base, cursor, count);
    local.incoming.set(directory.id, { directory, base, cursor, commits });
  }
  if (outstanding.size) throw invalid();
  return { disk, local };
}

export class ExternalChange extends Error {
  constructor() {
    super('Vault changed in another window. Review the latest version and try again.');
  }
}

export class Store {
  #manifest: string | null = null;
  #local = empty();
  #tail = Promise.resolve();
  state = fresh();
  constructor(readonly host: Pick<Platform, 'read' | 'swap'>) {}
  private serial<T>(work: () => Promise<T>) {
    const next = this.#tail.then(work);
    this.#tail = next.then(
      () => {},
      () => {},
    );
    return next;
  }
  private async refresh() {
    const raw = await this.host.read();
    if ((raw?.manifest ?? null) === this.#manifest) return false;
    const { disk, local } = raw ? decode(raw) : { disk: fresh(), local: empty() };
    const prefixOnly = this.#manifest && raw && JSON.parse(this.#manifest).stamp === JSON.parse(raw.manifest).stamp;
    this.#local = local;
    this.#manifest = raw?.manifest ?? null;
    if (prefixOnly) return false;
    this.state = disk;
    return true;
  }
  load() {
    return this.serial(() => this.refresh());
  }
  get resuming() {
    return this.#local.incoming.size > 0;
  }
  checkpoints(source: Disk): Checkpoints {
    return {
      resume: (id) => this.#local.incoming.get(id),
      append: (directory, after, page) =>
        this.serial(async () => {
          if (source !== this.state || !this.#manifest) return;
          const { id, epoch } = directory;
          const local = this.#local;
          const old = local.incoming.get(id);
          const same = old?.directory.epoch === epoch;
          const live = source.replicas.find((r) => r.directory.id === id);
          const base = live?.directory.epoch === epoch ? live.cursor : 0;
          if (after !== (same ? old.cursor : base)) return;
          const alt = slot(local, source, directory);
          const records: Snapshot['records'] = page.commits.map((c) => [committed(id, alt, c.seq), JSON.stringify(c)]);
          const remove =
            old && !same ? old.commits.map((c) => committed(id, slot(local, source, old.directory), c.seq)) : [];
          const header = JSON.parse(this.#manifest) as Header;
          const part = { directory: { ...directory }, base, cursor: page.next, commits: same ? old.commits : [] };
          header.incoming = [
            ...(header.incoming ?? []).filter((p) => p.directory.id !== id),
            { ...info(part), count: part.commits.length + page.commits.length },
          ];
          const manifest = JSON.stringify(header);
          // Losing an optional checkpoint race is harmless. The final publish still checks the
          // visible snapshot and cannot override a local edit or another tab's promotion.
          if (!(await this.host.swap(this.#manifest, { manifest, records }, remove))) return;
          for (const key of remove) local.blocks.delete(key);
          for (const commit of page.commits) {
            local.blocks.set(committed(id, alt, commit.seq), commit);
            part.commits.push(commit);
          }
          local.incoming.set(id, part);
          this.#manifest = manifest;
        }),
    };
  }
  put(previous: Disk, next: Disk, synced = false) {
    return this.serial(async () => {
      if (this.state !== previous) throw Error('Vault changed. Review the latest version and try again.');
      for (let attempt = 0; attempt < 2; attempt++) {
        const { patch, local, remove } = snapshot(previous, next, this.#local, synced);
        if (await this.host.swap(this.#manifest, patch, remove)) {
          this.#manifest = patch.manifest;
          this.#local = local;
          this.state = next;
          return;
        }
        if (await this.refresh()) throw new ExternalChange();
      }
      throw new ExternalChange();
    });
  }
}
