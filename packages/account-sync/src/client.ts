import { accountIdentity, companionTransport, SignInRequired } from './bridge';
import { companionOrigins } from './identity';
import { type Product, shelf } from './shelf';
import {
  type Collision,
  type Decision,
  type SyncAdapter,
  type SyncStatus,
  journal,
  reconcile,
  clearRemote,
  scope,
  ResetRequired,
  SyncAccessError,
  SyncCapacityError,
  SyncRace,
} from './core';

type Command = Decision | { use: 'clear'; cursor: string; full: boolean };
type Snapshot = {
  owner: string | null;
  ready: boolean;
  enabled: boolean;
  status: SyncStatus | 'checking';
  items: ReadonlyMap<string, string>;
  conflicts?: Collision[];
  cursor?: string | undefined;
};
export type Companion = Snapshot & {
  save(id: string, previous: string | null, next: string | null): Promise<boolean>;
  connect(): void;
  disconnect(): void;
  sync(): void;
  enable(enabled: boolean): void;
  review?(choice: Command): void;
  describe?: Product['describe'];
};
const empty: Snapshot = { owner: null, ready: false, enabled: false, status: 'off', items: new Map() };

export class CompanionClient {
  #state = empty;
  #listeners = new Set<() => void>();
  #adapter: SyncAdapter | undefined;
  #life: AbortController | undefined;
  #task: AbortController | undefined;
  #timer: number | undefined;
  #pending = false;
  #command: Command | undefined;
  #waitingUntil = 0;
  #failures = 0;
  readonly #link: string;
  constructor(readonly product: Product) {
    this.#link = 'rezics:companion:' + product.area + ':' + product.origin;
  }
  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };
  snapshot = () => this.#state;
  #show(next: Partial<Snapshot>) {
    this.#state = { ...this.#state, ...next };
    this.#listeners.forEach((fn) => fn());
  }
  #stop() {
    this.#task?.abort();
    this.#task = undefined;
    this.#pending = false;
    this.#command = undefined;
    window.clearTimeout(this.#timer);
  }
  #hide(status: Snapshot['status'] = 'off') {
    this.#stop();
    this.#waitingUntil = 0;
    this.#adapter = undefined;
    this.#state = empty;
    this.#show({ status });
  }
  #allowed = () =>
    typeof chrome !== 'undefined' &&
    !!chrome.runtime?.id &&
    chrome.extension?.inIncognitoContext !== true &&
    location.origin === companionOrigins[this.product.area] &&
    !!chrome.permissions;
  #permission() {
    const url = new URL(this.product.origin);
    return { origins: [url.protocol + '//' + url.hostname + '/*'] };
  }
  #linked() {
    try {
      return localStorage.getItem(this.#link);
    } catch {
      return null;
    }
  }
  #wake = () => {
    if (document.visibilityState === 'visible' && (this.#linked() || this.#waitingUntil)) void this.#run();
  };
  #storage = (event: StorageEvent) => {
    if (event.key === this.#link || !event.key) {
      this.#hide();
      this.#wake();
    } else if (this.#adapter) {
      const key = scope(this.#adapter);
      if (event.key === key) {
        this.#stop();
        this.#wake();
      } else if (event.key === key + ':changed') void this.#reload(this.#adapter);
    }
  };
  #permissionRemoved = () => {
    const life = this.#life;
    void chrome.permissions.contains(this.#permission()).then((ok) => {
      if (!ok && life && !life.signal.aborted) this.disconnect();
    });
  };
  mount = () => {
    if (!this.#allowed()) return;
    this.#life = new AbortController();
    window.addEventListener('storage', this.#storage);
    window.addEventListener('online', this.#wake);
    window.addEventListener('focus', this.#wake);
    document.addEventListener('visibilitychange', this.#wake);
    chrome.permissions.onRemoved.addListener(this.#permissionRemoved);
    this.#wake();
    return () => {
      window.removeEventListener('storage', this.#storage);
      window.removeEventListener('online', this.#wake);
      window.removeEventListener('focus', this.#wake);
      document.removeEventListener('visibilitychange', this.#wake);
      chrome.permissions.onRemoved.removeListener(this.#permissionRemoved);
      this.#life?.abort();
      this.#life = undefined;
      this.#hide();
    };
  };
  connect = async () => {
    const life = this.#life;
    if (!life || !this.#allowed()) return this.#show({ status: 'denied' });
    this.#hide('checking');
    try {
      const allowed = await chrome.permissions.request(this.#permission());
      if (life.signal.aborted || this.#state.status !== 'checking') return;
      if (!allowed) return this.#hide('denied');
      await this.#run(true);
    } catch {
      if (!life.signal.aborted) this.#hide('denied');
    }
  };
  disconnect = () => {
    this.#hide();
    try {
      localStorage.removeItem(this.#link);
    } catch {
      this.#show({ status: 'error' });
    }
  };
  enable = (enabled: boolean) => {
    const adapter = this.#adapter;
    if (!adapter || this.#linked() !== adapter.owner) return;
    try {
      localStorage.setItem(scope(adapter), enabled ? 'enabled' : 'paused');
      this.#stop();
      this.#show({ enabled, status: enabled ? 'working' : 'off', conflicts: [], cursor: undefined });
      this.#wake();
    } catch {
      this.#show({ status: 'error' });
    }
  };
  sync = () => {
    void this.#run();
  };
  review = (command: Command) => {
    if (!this.#state.enabled || !this.#adapter) return;
    this.#command = command;
    this.#show({ status: 'working', conflicts: [], cursor: undefined });
    this.sync();
  };
  async #reload(adapter: SyncAdapter, broadcast = false) {
    const life = this.#life;
    if (!life || adapter !== this.#adapter) return;
    try {
      const items = await adapter.read(life.signal);
      if (adapter !== this.#adapter || this.#linked() !== adapter.owner) return;
      this.#show({ items });
      if (broadcast) localStorage.setItem(scope(adapter) + ':changed', crypto.randomUUID());
    } catch {
      if (adapter === this.#adapter) this.#show({ status: 'error' });
    }
  }
  async save(owner: string | null, id: string, previous: string | null, next: string | null) {
    const adapter = this.#adapter;
    const signal = this.#life?.signal;
    if (!signal || !adapter || !owner || owner !== adapter.owner || this.#linked() !== owner) return false;
    try {
      await adapter.apply(id, previous, next, signal);
      if (adapter !== this.#adapter) return false;
      await this.#reload(adapter, true);
      if (this.#state.enabled && adapter === this.#adapter) {
        this.#show({ status: 'working', conflicts: [], cursor: undefined });
        if (this.#task) this.#pending = true;
        else this.#schedule(350);
      }
      return true;
    } catch (error) {
      if (this.#adapter === adapter) {
        await this.#reload(adapter);
        if (!(error instanceof SyncRace))
          this.#show({ status: error instanceof SyncCapacityError ? 'capacity' : 'error' });
      }
      return false;
    }
  }
  #schedule(delay: number) {
    window.clearTimeout(this.#timer);
    this.#timer = window.setTimeout(this.sync, delay);
  }
  async #run(explicit = false) {
    if (!this.#life) return;
    if (this.#task) {
      this.#pending = true;
      return;
    }
    const linked = this.#linked();
    if (!explicit && !linked && !this.#waitingUntil) return;
    const task = new AbortController();
    this.#task = task;
    const signal = task.signal;
    window.clearTimeout(this.#timer);
    let reviewed: string | undefined;
    let changed = false;
    let follow = false;
    const command = this.#command;
    this.#command = undefined;
    try {
      if (!this.#adapter) this.#show({ status: 'checking' });
      if (!(await chrome.permissions.contains(this.#permission()))) {
        if (!signal.aborted) this.disconnect();
        return;
      }
      signal.throwIfAborted();
      const identity = await accountIdentity(this.product.origin, signal);
      signal.throwIfAborted();
      if (linked !== this.#linked() || (linked && identity.owner !== linked)) {
        if (linked === this.#linked()) this.disconnect();
        else this.#hide();
        return;
      }
      this.#waitingUntil = 0;
      const adapter = this.#adapter ?? shelf(this.product, identity.owner);
      const key = scope(adapter);
      const enabled = localStorage.getItem(key) !== 'paused';
      if (!this.#adapter) {
        const items = await adapter.read(signal);
        signal.throwIfAborted();
        if (linked !== this.#linked()) return;
        localStorage.setItem(this.#link, adapter.owner);
        this.#adapter = adapter;
        this.#show({ ready: true, owner: adapter.owner, enabled, items, status: enabled ? 'working' : 'off' });
      } else if (this.#state.enabled !== enabled)
        this.#show({ enabled, status: enabled ? 'working' : 'off', conflicts: [], cursor: undefined });
      if (!enabled) return;
      const transport = companionTransport(this.product.origin, identity);
      await navigator.locks.request(key, { signal }, async () => {
        signal.throwIfAborted();
        if (localStorage.getItem(key) === 'paused' || adapter.owner !== this.#linked()) return;
        if (command?.use === 'clear') {
          await clearRemote(adapter, transport, command.cursor, signal, command.full);
          if (!signal.aborted) this.#show({ enabled: false, status: 'off', cursor: undefined, conflicts: [] });
          return;
        }
        const result = await reconcile(
          adapter,
          transport,
          signal,
          () => {
            changed = true;
          },
          (cursor) => {
            reviewed = cursor;
          },
          command,
        );
        signal.throwIfAborted();
        this.#failures = 0;
        follow = result.wrote;
        this.#show({
          status: result.conflicts.length ? 'conflict' : 'current',
          conflicts: result.conflicts,
          cursor: result.cursor,
        });
      });
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof SignInRequired) {
        if (explicit) {
          this.#waitingUntil = Date.now() + 120000;
          void chrome.tabs
            .create({ url: this.product.origin + '/auth/sign-in?return_to=%2Fen%2Fsettings%23account' })
            .catch(() => {
              if (!signal.aborted) this.#hide('error');
            });
        } else if (this.#waitingUntil && Date.now() >= this.#waitingUntil) {
          this.#hide('denied');
        } else if (!this.#waitingUntil) this.disconnect();
      } else if (error instanceof ResetRequired && this.#adapter) {
        try {
          const key = scope(this.#adapter);
          localStorage.setItem(key, 'paused');
          const history = await journal(key, signal);
          await journal(key, signal, { stamp: history.stamp, rows: new Map() });
          if (!signal.aborted) this.#show({ enabled: false, status: 'reset', conflicts: [], cursor: undefined });
        } catch {
          if (!signal.aborted) this.#show({ status: 'error' });
        }
      } else {
        follow = error instanceof SyncRace && ++this.#failures <= 2;
        const status =
          error instanceof SyncAccessError
            ? 'denied'
            : error instanceof SyncCapacityError
              ? 'capacity'
              : navigator.onLine === false || error instanceof TypeError
                ? 'offline'
                : 'error';
        this.#show({ status, conflicts: [], cursor: status === 'capacity' ? reviewed : undefined });
      }
    } finally {
      if (changed && this.#adapter && !signal.aborted) await this.#reload(this.#adapter, true);
      if (this.#task === task) {
        this.#task = undefined;
        if (follow || this.#pending || this.#command) this.#schedule(200);
        else if (this.#waitingUntil && Date.now() < this.#waitingUntil) this.#schedule(3000);
        else if (document.visibilityState === 'visible' && this.#linked()) this.#schedule(60000);
        this.#pending = false;
      }
    }
  }
}
