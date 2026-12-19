import type { Batch, Commit, Directory, Profile } from './protocol';
import type { Platform, Snapshot } from './ports';

export type Replica = {
  directory: Directory;
  // Local-only edits share the same operation identities on first publish.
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
  replicas: Replica[];
  unsent?: { directory: Directory; batches: Batch[] }[];
  server?: string;
  account?: string;
  ticket?: { ciphertext: string; box: string };
  lastSync?: string;
  previousKey?: string;
};
export const fresh = (): Disk => ({ version: 1, device: crypto.randomUUID(), replicas: [] });

// Keep only the cursor and queue order in the manifest. The byte cost of appending a small
// operation is independent of previously synced attachments. A page may contain hidden commits,
// so a committed record's sequence is stable but need not be contiguous.
type Header = Omit<Disk, 'replicas' | 'unsent'> & {
  stamp: string;
  replicas: (Omit<Replica, 'commits' | 'pending'> & { count: number; pending: string[] })[];
  unsent: { directory: Directory; batches: string[] }[];
};
type Blocks = Map<string, Batch>;
const committed = (vault: string, seq: number) => 'c/' + vault + '/commit/' + seq;
const queued = (vault: string, id: string) => 'c/' + vault + '/pending/' + id;
const isolated = (vault: string, id: string) => 'c/' + vault + '/isolated/' + id;
function snapshot(disk: Disk, prior: Blocks) {
  const blocks: Blocks = new Map();
  const records: Snapshot['records'] = [];
  function add(key: string, batch: Batch) {
    if (blocks.has(key)) throw Error('Duplicate local operation.');
    blocks.set(key, batch);
    if (prior.get(key) !== batch) records.push([key, JSON.stringify(batch)]);
    return batch.id;
  }
  const replicas = disk.replicas.map(({ commits, pending, ...r }) => {
    const vault = r.directory.id;
    for (const c of commits) add(committed(vault, c.seq), c);
    return { ...r, count: commits.length, pending: pending.map((b) => add(queued(vault, b.id), b)) };
  });
  const unsent = (disk.unsent ?? []).map(({ directory, batches }) => ({
    directory,
    batches: batches.map((b) => add(isolated(directory.id, b.id), b)),
  }));
  const header: Header = { ...disk, replicas, unsent, stamp: crypto.randomUUID() };
  const remove = Array.from(prior.keys()).filter((key) => !blocks.has(key));
  return { blocks, patch: { manifest: JSON.stringify(header), records }, remove };
}

function decode(raw: Snapshot) {
  const { stamp, replicas, unsent, ...header } = JSON.parse(raw.manifest) as Header;
  const invalid = () => Error('Incomplete local vault. Preserve this copy and recover from a backup.');
  if (header.version !== 1 || !stamp) throw invalid();
  const blocks: Blocks = new Map();
  const groups = new Map<string, Commit[]>();
  for (const [key, json] of raw.records) {
    const batch = JSON.parse(json) as Batch | Commit;
    if (blocks.has(key)) throw invalid();
    blocks.set(key, batch);
    if ('seq' in batch) {
      const vault = key.split('/')[1];
      if (!vault || !Number.isSafeInteger(batch.seq) || key !== committed(vault, batch.seq)) throw invalid();
      const rows = groups.get(vault) ?? [];
      rows.push(batch);
      groups.set(vault, rows);
    }
  }
  const outstanding = new Set(blocks.keys());
  function take(key: string, id: string) {
    const b = blocks.get(key);
    if (!b || b.id !== id || !outstanding.delete(key)) throw invalid();
    return b;
  }
  const disk: Disk = {
    ...header,
    replicas: replicas.map(({ count, pending, ...r }) => {
      const vault = r.directory.id;
      const commits = (groups.get(vault) ?? []).sort((a, b) => a.seq - b.seq);
      if (count !== commits.length) throw invalid();
      for (const c of commits) {
        if (c.seq <= 0 || c.seq > r.cursor || !outstanding.delete(committed(vault, c.seq))) throw invalid();
      }
      return { ...r, commits, pending: pending.map((id) => take(queued(vault, id), id)) };
    }),
    unsent: unsent.map(({ directory, batches }) => ({
      directory,
      batches: batches.map((id) => take(isolated(directory.id, id), id)),
    })),
  };
  if (outstanding.size) throw invalid();
  return { disk, blocks };
}

export class ExternalChange extends Error {
  constructor() {
    super('Vault changed in another window. Review the latest version and try again.');
  }
}

export class Store {
  #manifest: string | null = null;
  #blocks: Blocks = new Map();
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
    const { disk, blocks } = raw ? decode(raw) : { disk: fresh(), blocks: new Map<string, Batch>() };
    this.#blocks = blocks;
    this.#manifest = raw?.manifest ?? null;
    this.state = disk;
    return true;
  }
  load() {
    return this.serial(() => this.refresh());
  }
  put(previous: Disk, next: Disk) {
    return this.serial(async () => {
      if (this.state !== previous) throw Error('Vault changed. Review the latest version and try again.');
      const { patch, blocks, remove } = snapshot(next, this.#blocks);
      if (!(await this.host.swap(this.#manifest, patch, remove))) {
        await this.refresh();
        throw new ExternalChange();
      }
      this.#manifest = patch.manifest;
      this.#blocks = blocks;
      this.state = next;
    });
  }
}
