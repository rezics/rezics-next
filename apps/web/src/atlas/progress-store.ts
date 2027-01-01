import { isExploration, type Exploration, type ExplorationRun } from '@rezics/document/atlas';
import { accepted, reconcile, removeRun, runKey, sameExploration, type Baseline, type Journal } from './progress-model';

export type Cloud = {
  read: () => Promise<{ version: string; writable: boolean; exploration: Exploration } | null>;
  write: (expectedVersion: string, exploration: Exploration | null) => Promise<'saved' | 'conflict' | 'error'>;
  generation: (version: string) => number;
};
export type Review = Baseline & { version: string; writable: boolean; book: Journal };
type Phase = 'idle' | 'busy' | 'synced' | 'failed' | 'changed' | 'conflict' | 'reset' | 'quota' | 'readonly';
type Device = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type State = { book: Journal; phase: Phase; storage: 'device' | 'tab' | 'memory' };

export function emptyJournal(): Journal {
  return { local: { runs: [] }, selected: [], base: null, auto: false };
}

export function storageKey(account: string | null) {
  return 'rezics:exploration:' + JSON.stringify(account);
}

function decode(raw: string | null, account: string | null): Journal | null {
  if (!raw) return emptyJournal();
  try {
    const { owner, local, selected, base, auto } = JSON.parse(raw);
    if (
      owner !== account ||
      !isExploration(local) ||
      !Array.isArray(selected) ||
      selected.length > local.runs.length ||
      !selected.every(
        (pair) =>
          Array.isArray(pair) &&
          pair.length === 2 &&
          local.runs.some((run) => run.atlasId === pair[0] && run.id === pair[1]),
      ) ||
      typeof auto !== 'boolean' ||
      (auto && (!account || !base)) ||
      (base !== null &&
        (!account || !Number.isSafeInteger(base.generation) || base.generation < 0 || !isExploration(base.exploration)))
    )
      return null;
    return { local, selected, base, auto };
  } catch {
    return null;
  }
}

/** One active browser Account. Repeated embeds share a selector, an edit stream and one cloud request. */
export class ProgressStore {
  private key: string;
  private raw: string | null = null;
  private state: State;
  private active = 0;
  private writing = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private discards = new Set<(run?: string) => void>();
  private listeners = new Set<() => void>();
  private clients = new Set<Cloud>();
  private readonly device: Device | null;

  constructor(
    readonly account: string | null,
    private storage: Device | null,
  ) {
    this.device = storage;
    this.key = storageKey(account);
    this.state = { book: emptyJournal(), phase: 'idle', storage: !storage ? 'memory' : account ? 'device' : 'tab' };
    this.reload();
  }

  snapshot = () => this.state;

  subscribe = (listen: () => void) => {
    this.listeners.add(listen);
    return () => {
      this.listeners.delete(listen);
    };
  };

  // Only lifecycle signals cross readers. Unsubmitted text never enters this store.
  onDiscardNotes(listener: (run?: string) => void) {
    this.discards.add(listener);
    return () => {
      this.discards.delete(listener);
    };
  }

  deleteRun(previous: Journal, run: ExplorationRun) {
    if (this.edit(previous, removeRun(previous, run))) {
      for (const discard of this.discards) discard(runKey(run));
    }
  }

  private publish(state: State) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }

  private reload() {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(this.key);
      if (this.raw === raw) return;
      const book = decode(raw, this.account);
      if (book) {
        this.active++;
        this.writing = false;
        this.raw = raw;
        if (raw === null) for (const discard of this.discards) discard();
        this.publish({ ...this.state, book, phase: 'idle' });
        return;
      }
    } catch {
      // Blocked, corrupt or inaccessible storage must never grant permission to upload.
    }
    this.active++;
    this.writing = false;
    this.storage = null;
    this.publish({ phase: 'idle', storage: 'memory', book: { ...this.state.book, auto: false } });
  }

  private current() {
    const book = this.state.book;
    if (this.storage) this.reload();
    return book === this.state.book;
  }

  private save(book: Journal, phase: Phase) {
    if (this.storage) {
      try {
        // Losing a write receipt or closing the tab mid-write must require another review.
        const raw = JSON.stringify({ owner: this.account, ...book, auto: book.auto && !this.writing });
        if (raw !== this.raw) this.storage.setItem(this.key, raw);
        this.raw = raw;
      } catch {
        this.storage = null;
        this.publish({ book: { ...book, auto: false }, storage: 'memory', phase });
        return;
      }
    }
    this.publish({ ...this.state, book, phase });
  }

  edit(previous: Journal, next: Journal) {
    if (!this.current() || previous !== this.state.book) {
      this.publish({ ...this.state, phase: 'changed' });
      return false;
    }
    if (!isExploration(next.local)) {
      this.publish({ ...this.state, phase: 'quota' });
      return false;
    }
    this.save(next, this.state.phase === 'busy' ? 'busy' : 'idle');
    if (previous.local !== next.local) this.schedule();
    return true;
  }

  private onStorage = (event: StorageEvent) => {
    if (event.key === this.key || event.key === null) this.reload();
  };

  private schedule = () => {
    clearTimeout(this.timer);
    if (this.state.book.auto && this.clients.size && this.state.phase !== 'busy') {
      this.timer = setTimeout(() => void this.sync(), 750);
    }
  };

  connect(cloud: Cloud) {
    this.clients.add(cloud);
    if (this.clients.size === 1 && typeof window !== 'undefined') {
      this.reload();
      window.addEventListener('storage', this.onStorage);
      window.addEventListener('online', this.schedule);
      window.addEventListener('focus', this.schedule);
      this.schedule();
    }
    return () => {
      this.clients.delete(cloud);
      if (this.clients.size) return;
      clearTimeout(this.timer);
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', this.onStorage);
        window.removeEventListener('online', this.schedule);
        window.removeEventListener('focus', this.schedule);
      }
      this.active++;
      const interrupted = this.writing;
      this.writing = false;
      if (this.state.phase === 'busy') {
        if (interrupted) this.pause('failed');
        else this.publish({ ...this.state, phase: 'idle' });
      }
    };
  }

  pause(phase: Phase = 'idle') {
    this.active++;
    this.writing = false;
    clearTimeout(this.timer);
    if (this.current()) this.save({ ...this.state.book, auto: false }, phase);
  }

  clearDevice(previous: Journal) {
    if (!this.current() || this.state.book !== previous) return this.pause('changed');
    this.active++;
    this.writing = false;
    clearTimeout(this.timer);
    try {
      this.device?.removeItem(this.key);
      this.storage = this.device;
      this.raw = null;
      const storage = !this.storage ? 'memory' : this.account ? 'device' : 'tab';
      for (const discard of this.discards) discard();
      this.publish({ storage, book: emptyJournal(), phase: 'idle' });
    } catch {
      this.pause('failed');
    }
  }

  private client() {
    return this.clients.values().next().value;
  }

  async review(): Promise<Review | null> {
    const cloud = this.client();
    if (!this.account || !cloud || this.writing || this.state.phase === 'busy' || !this.current()) return null;
    const book = this.state.book;
    const ticket = ++this.active;
    this.publish({ ...this.state, phase: 'busy' });
    try {
      const remote = await cloud.read();
      if (ticket !== this.active || !this.current()) return null;
      if (this.state.book !== book) {
        this.publish({ ...this.state, phase: 'changed' });
        this.schedule();
        return null;
      }
      if (remote && isExploration(remote.exploration)) {
        const generation = cloud.generation(remote.version);
        if (Number.isSafeInteger(generation) && generation >= 0) {
          this.publish({ ...this.state, phase: 'idle' });
          return { ...remote, generation, book };
        }
      }
    } catch {
      // Keep the last confirmed base and all local edits on a failed read.
    }
    if (ticket === this.active) this.pause('failed');
    return null;
  }

  async sync() {
    if (!this.state.book.auto) return;
    const review = await this.review();
    if (!review || !review.book.auto || this.state.book !== review.book) return;
    const result = reconcile(review.book, review, new Map());
    if (!result) return this.pause('reset');
    if (result.conflicts.length) return this.pause('conflict');
    if (!result.merged.runs.length && review.exploration.runs.length) return this.pause('reset');
    await this.apply(review, result.merged, true);
  }

  // Only the panel that explicitly reviewed the copies may redisplay them after a stale decision.
  private conflict(fresh?: Review) {
    this.pause('conflict');
    const { book, phase } = this.state;
    if (phase !== 'conflict') return;
    return { book, current: fresh?.book.local === book.local ? { ...fresh, book } : undefined };
  }

  /** Only the reviewed revision can be written. A successful receipt is followed by a current read. */
  async apply(review: Review, value: Exploration, enable: boolean, clear = false) {
    const cloud = this.client();
    if (!this.account || !cloud || this.writing || this.state.phase === 'busy') return;
    if (!this.current() || review.book !== this.state.book) return this.pause('changed');
    if (!isExploration(value)) return this.pause('quota');
    const write = clear || !sameExploration(value, review.exploration);
    if ((write || enable) && !review.writable) return this.pause('readonly');
    if (!write) {
      // A reader may have spent time reviewing a pull. Check that this copy is still current.
      if (!review.book.auto) {
        const fresh = await this.review();
        if (!fresh) return;
        if (fresh.book !== review.book || fresh.version !== review.version) return this.conflict(fresh);
        if (enable && !fresh.writable) return this.pause('readonly');
      }
      const next = accepted(review.book, { generation: review.generation, exploration: review.exploration });
      this.save({ ...next, auto: enable }, 'synced');
      return;
    }

    const ticket = ++this.active;
    this.writing = true;
    this.save(review.book, 'busy');
    try {
      const outcome = await cloud.write(review.version, value.runs.length && !clear ? value : null);
      if (ticket !== this.active || !this.current()) return;
      if (outcome === 'conflict') return this.conflict();
      if (outcome !== 'saved') return this.pause('failed');
      const confirmed = await cloud.read();
      if (ticket !== this.active || !this.current()) return;
      if (!confirmed || !isExploration(confirmed.exploration) || !sameExploration(confirmed.exploration, value))
        return this.pause('failed');
      const generation = cloud.generation(confirmed.version);
      if (generation !== review.generation + (value.runs.length ? 0 : 1)) return this.pause('failed');
      this.writing = false;
      const book = this.state.book;
      if (book.local !== review.book.local) {
        // Apply edits made during the write against the exact local copy that the reader approved.
        this.save(
          { ...book, auto: false, base: { generation: review.generation, exploration: review.book.local } },
          'changed',
        );
      } else {
        const next = accepted(book, { generation, exploration: confirmed.exploration });
        if (clear) for (const discard of this.discards) discard();
        this.save({ ...next, auto: enable && !clear }, 'synced');
      }
    } catch {
      if (ticket === this.active) this.pause('failed');
    }
  }
}
