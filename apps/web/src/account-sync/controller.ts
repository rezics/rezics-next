import type { SyncArea } from '@rezics/operations/account-sync';
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { browserSessionOwner, cachedBrowserSession } from '../reader/lifetime/index';
import { journal, scope } from './journal';
import { clearRemote, reconcile } from './reconcile';
import {
  ResetRequired,
  SyncAccessError,
  SyncCapacityError,
  SyncRace,
  type Decision,
  type SyncAdapter,
  type SyncState,
} from './types';

const off: SyncState = { enabled: false, status: 'off', conflicts: [] };
const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};
const notify = () => listeners.forEach((fn) => fn());
const active = new Map<string, Controller>();
const disabled = () => false;
const idle = () => off;
function optedIn(key: string) {
  try {
    return !!key && localStorage.getItem(key) === 'enabled';
  } catch {
    return false;
  }
}
function signedIn(owner: string) {
  const { client } = browserSessionOwner.getSnapshot();
  if (!client) return false;
  const session = cachedBrowserSession(client);
  return session.state === 'signed-in' && session.subject === owner;
}

type Command = { use: 'clear'; cursor: string } | Decision;
class Controller {
  readonly key: string;
  readonly views = new Map<() => void, SyncAdapter>();
  state = off;
  #request: AbortController | undefined;
  #timer: number | undefined;
  #again = false;
  #failures = 0;
  constructor(
    readonly owner: string,
    area: SyncArea,
  ) {
    this.key = scope({ owner, area });
    window.addEventListener('online', this.wake);
    window.addEventListener('storage', this.onStorage);
    document.addEventListener('visibilitychange', this.wake);
    if (optedIn(this.key)) this.wake();
  }
  publish(next: SyncState) {
    this.state = next;
    notify();
  }
  dispose() {
    this.cancel();
    window.removeEventListener('online', this.wake);
    window.removeEventListener('storage', this.onStorage);
    document.removeEventListener('visibilitychange', this.wake);
    active.delete(this.key);
    notify();
  }
  cancel() {
    window.clearTimeout(this.#timer);
    this.#request?.abort();
    this.#request = undefined;
    this.#again = false;
  }
  onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === this.key) {
      this.cancel();
      if (optedIn(this.key)) this.wake();
      else this.publish(off);
    } else if (event.key === this.key + ':changed' && optedIn(this.key) && signedIn(this.owner)) {
      this.refresh();
      this.wake();
    }
  };
  refresh() {
    for (const fn of this.views.keys()) fn();
  }
  enable(value: boolean) {
    this.cancel();
    try {
      if (value) localStorage.setItem(this.key, 'enabled');
      else localStorage.removeItem(this.key);
    } catch {
      this.publish({ ...off, status: 'error' });
      return;
    }
    this.publish(value ? { enabled: true, status: 'working', conflicts: [] } : off);
    if (value) this.wake();
  }
  wake = () => {
    if (!optedIn(this.key)) return;
    if (this.#request) {
      this.#again = true;
      return;
    }
    window.clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => void this.run(), 30);
  };
  async run(choice?: Command) {
    if (this.#request || !optedIn(this.key) || !signedIn(this.owner)) return;
    const adapter = this.views.values().next().value;
    if (!adapter) return;
    const request = new AbortController();
    this.#request = request;
    const signal = request.signal;
    let changed = false;
    let urgent = false;
    const apply = () => {
      changed = true;
    };
    const execute = async () => {
      signal.throwIfAborted();
      if (!signedIn(this.owner) || !optedIn(this.key)) return;
      if (choice?.use === 'clear') {
        await clearRemote(adapter, choice.cursor, signal);
        if (!signal.aborted) this.enable(false);
        return;
      }
      const result = await reconcile(adapter, signal, apply, choice);
      if (signal.aborted || !signedIn(this.owner)) return;
      this.#failures = 0;
      urgent = result.wrote;
      this.publish({
        enabled: true,
        status: result.conflicts.length ? 'conflict' : 'current',
        conflicts: result.conflicts,
        ...(result.cursor ? { cursor: result.cursor } : {}),
      });
    };
    try {
      if (navigator.onLine === false) {
        this.publish({ enabled: true, status: 'offline', conflicts: [] });
        return;
      }
      if (choice || this.state.status !== 'current') this.publish({ enabled: true, status: 'working', conflicts: [] });
      if (navigator.locks) await navigator.locks.request(this.key, { signal }, execute);
      else await execute();
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ResetRequired) {
        const history = await journal(this.key, signal);
        await journal(this.key, signal, { stamp: history.stamp, rows: new Map() });
        this.enable(false);
        this.publish({ ...off, status: 'reset' });
        return;
      }
      this.#failures++;
      urgent = error instanceof SyncRace && this.#failures <= 2;
      const status =
        error instanceof SyncAccessError
          ? 'denied'
          : error instanceof SyncCapacityError
            ? 'capacity'
            : navigator.onLine === false
              ? 'offline'
              : 'error';
      this.publish({ enabled: true, status, conflicts: [] });
    } finally {
      if (this.#request === request) {
        this.#request = undefined;
        const again = this.#again || urgent;
        this.#again = false;
        if (changed && signedIn(this.owner)) {
          this.refresh();
          try {
            localStorage.setItem(this.key + ':changed', crypto.randomUUID());
          } catch {
            /* Other tabs refresh on focus. */
          }
        }
        if (again) this.wake();
        else if (document.visibilityState === 'visible' && this.state.status !== 'denied') {
          this.#timer = window.setTimeout(() => {
            if (document.visibilityState === 'visible') this.wake();
          }, 60_000);
        }
      }
    }
  }
}

export function syncChanged(owner: string, area: SyncArea) {
  const key = scope({ owner, area });
  active.get(key)?.wake();
  if (optedIn(key) && signedIn(owner)) {
    try {
      localStorage.setItem(key + ':changed', crypto.randomUUID());
    } catch {
      /* Other tabs refresh on focus. */
    }
  }
}

export function useSyncEnabled(owner: string | null | undefined, area: SyncArea) {
  const key = owner ? scope({ owner, area }) : '';
  const observe = useCallback((listener: () => void) => {
    const stop = subscribe(listener);
    window.addEventListener('storage', listener);
    return () => {
      stop();
      window.removeEventListener('storage', listener);
    };
  }, []);
  return useSyncExternalStore(observe, () => optedIn(key), disabled);
}

export function useAccountSync(adapter: SyncAdapter | null, onApplied?: () => void) {
  const callback = useRef(onApplied);
  callback.current = onApplied;
  const key = adapter ? scope(adapter) : '';
  const state = useSyncExternalStore(subscribe, () => active.get(key)?.state ?? off, idle);
  useEffect(() => {
    if (!adapter) return;
    const current = active.get(key) ?? new Controller(adapter.owner, adapter.area);
    active.set(key, current);
    const refresh = () => callback.current?.();
    current.views.set(refresh, adapter);
    const stop = browserSessionOwner.subscribe(() => {
      if (!signedIn(adapter.owner)) {
        current.cancel();
        current.publish(off);
      } else current.wake();
    });
    notify();
    return () => {
      stop();
      current.views.delete(refresh);
      if (!current.views.size) current.dispose();
    };
  }, [adapter, key]);
  return {
    ...state,
    enable: (value: boolean) => active.get(key)?.enable(value),
    run: (choice?: Command) => active.get(key)?.run(choice),
  };
}
