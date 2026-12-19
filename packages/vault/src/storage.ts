import type { Batch, Commit, Directory, Profile } from './protocol';
import type { Platform } from './ports';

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
export const slot = 'vault-v1';

export class Store {
  #raw: string | null = null;
  state = fresh();
  constructor(readonly host: Platform) {}
  async load() {
    const raw = await this.host.read(slot);
    if (raw === this.#raw) return false;
    const next = raw === null ? fresh() : (JSON.parse(raw) as Disk);
    if (next.version !== 1) throw Error('This copy needs a newer version of Vault.');
    this.#raw = raw;
    this.state = next;
    return true;
  }
  // An older tab or a background pull must never drop a newer local edit.
  async put(previous: Disk, next: Disk) {
    if (this.state !== previous) throw Error('Vault changed. Review the latest version and try again.');
    const raw = JSON.stringify(next);
    if (!(await this.host.swap(slot, this.#raw, raw))) {
      await this.load();
      throw Error('Vault changed in another window. Review the latest version and try again.');
    }
    this.#raw = raw;
    this.state = next;
  }
}
