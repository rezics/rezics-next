import { syncAreas, type SyncArea } from '@rezics/operations/account-sync';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { browserSessionOwner, cachedBrowserSession } from '../reader/lifetime/index';
import { websiteTransport } from './remote';
import type { SyncAdapter } from './types';
import {
  ResetRequired,
  SyncAccessError,
  SyncCapacityError,
  SyncRace,
  type Decision,
  scope,
  setSyncEnabled,
  syncAllowed,
  deliveryHints,
  journal,
  clearRemote,
  reconcile,
  type SyncState,
} from '@rezics/account-sync/core';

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
const dispatchers = new Map<string, () => void>();
export function registerDispatcher(owner: string, schedule: () => void) {
  dispatchers.set(owner, schedule);
  return () => {
    if (dispatchers.get(owner) === schedule) dispatchers.delete(owner);
  };
}

const disabled = () => false;
const idle = () => off;
export function signedIn(owner: string) {
  const { client } = browserSessionOwner.getSnapshot();
  if (!client) return false;
  const session = cachedBrowserSession(client);
  return session.state === 'signed-in' && session.subject === owner;
}

// Settings can start every selected area together. Leave room for ordinary navigation
// and let waiting areas take turns before the next pass of a busy feature.
let running = 0;
const waiting: (() => void)[] = [];
async function withSlot(run: () => Promise<void>) {
  if (running < 3) running++;
  else await new Promise<void>((resolve) => waiting.push(resolve));
  try {
    await run();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

type Command = { use: 'clear'; cursor: string } | Decision;
class Controller {
  readonly key: string;
  readonly views = new Map<() => void, SyncAdapter>();
  state = off;
  #request: AbortController | undefined;
  #timer: number | undefined;
  #again = false;
  #command: Command | undefined;
  #failures = 0;
  #changedHere = false;
  #last: SyncAdapter | undefined;
  #releaseTimer: number | undefined;
  readonly #stopSession: () => void;
  constructor(
    readonly owner: string,
    area: SyncArea,
  ) {
    this.key = scope({ owner, area });
    this.#stopSession = browserSessionOwner.subscribe(() => {
      if (!signedIn(owner)) {
        this.cancel();
        this.publish(off);
        if (!this.views.size) this.dispose();
      } else this.wake();
    });
    window.addEventListener('focus', this.check);
    window.addEventListener('online', this.check);
    window.addEventListener('storage', this.onStorage);
    document.addEventListener('visibilitychange', this.check);
    if (syncAllowed(this.key)) {
      this.state = { enabled: true, status: 'working', conflicts: [] };
      this.wake();
    }
  }
  publish(next: SyncState) {
    this.state = next;
    notify();
  }
  attach(refresh: () => void, adapter: SyncAdapter) {
    window.clearTimeout(this.#releaseTimer);
    this.#last = undefined;
    this.views.set(refresh, adapter);
  }
  detach(refresh: () => void, adapter: SyncAdapter) {
    this.views.delete(refresh);
    if (this.views.size) return;
    // Closing a dialog immediately after Save must not cancel the only pending upload.
    // Keep the account fence, drop the view callback and bound the remaining lifetime.
    if ((this.#changedHere || this.#request) && signedIn(this.owner) && syncAllowed(this.key)) {
      this.#last = adapter;
      this.#releaseTimer = window.setTimeout(() => this.dispose(), 30000);
      if (!this.#request) this.wake();
    } else this.dispose();
  }
  localChange() {
    if (!syncAllowed(this.key)) return;
    this.#changedHere = true;
    if (this.state.status === 'current') this.publish({ enabled: true, status: 'working', conflicts: [] });
    this.wake();
  }
  dispose() {
    this.#stopSession();
    this.#last = undefined;
    window.clearTimeout(this.#releaseTimer);
    window.removeEventListener('focus', this.check);
    this.cancel();
    window.removeEventListener('online', this.check);
    window.removeEventListener('storage', this.onStorage);
    document.removeEventListener('visibilitychange', this.check);
    active.delete(this.key);
    notify();
  }
  cancel() {
    window.clearTimeout(this.#timer);
    this.#request?.abort();
    this.#request = undefined;
    this.#again = false;
    this.#command = undefined;
  }
  onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === this.key) {
      this.cancel();
      if (syncAllowed(this.key)) this.wake();
      else this.publish(off);
    } else if (event.key === this.key + ':changed' && syncAllowed(this.key) && signedIn(this.owner)) {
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
      setSyncEnabled(this.key, value);
    } catch {
      this.publish({ ...off, status: 'error' });
      return;
    }
    this.publish(value ? { enabled: true, status: 'working', conflicts: [] } : off);
    if (value) {
      this.wake();
      // Pausing every category stops periodic checks. This tab gets no storage event for its own resume.
      dispatchers.get(this.owner)?.();
    }
  }
  check = () => {
    if (!dispatchers.has(this.owner)) this.wake();
  };
  wake = () => {
    if (!syncAllowed(this.key)) return;
    if (this.#request) {
      this.#again = true;
      return;
    }
    window.clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => void this.run(), 30);
  };
  async run(choice?: Command) {
    if (!syncAllowed(this.key) || !signedIn(this.owner)) return;
    if (this.#request) {
      // A background refresh leaves the review visible. Recheck this exact choice
      // against the next read instead of discarding a click during the refresh.
      if (choice) this.#command = choice;
      return;
    }
    window.clearTimeout(this.#timer);
    const adapter = this.views.values().next().value ?? this.#last;
    if (!adapter) return;
    const request = new AbortController();
    this.#request = request;
    const signal = request.signal;
    let completed = false;
    let changed = false;
    let urgent = false;
    let reviewed: string | undefined;
    const full = choice?.use === 'clear' && this.state.status === 'capacity' && choice.cursor === this.state.cursor;
    const apply = () => {
      changed = true;
    };
    const execute = async () => {
      signal.throwIfAborted();
      if (!signedIn(this.owner) || !syncAllowed(this.key)) return;
      if (choice?.use === 'clear') {
        await clearRemote(adapter, websiteTransport(adapter), choice.cursor, signal, full);
        if (!signal.aborted) this.enable(false);
        return;
      }
      const result = await reconcile(
        adapter,
        websiteTransport(adapter),
        signal,
        apply,
        (cursor) => {
          reviewed = cursor;
        },
        choice,
      );
      if (signal.aborted || !signedIn(this.owner)) return;
      completed = !this.#again && !result.wrote && !result.conflicts.length;
      this.#failures = 0;
      if (!this.#again) this.#changedHere = false;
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
      if (choice || (this.state.status !== 'current' && this.state.status !== 'conflict'))
        this.publish({ enabled: true, status: 'working', conflicts: [] });
      await withSlot(async () => {
        signal.throwIfAborted();
        if (navigator.locks) await navigator.locks.request(this.key, { signal }, execute);
        else await execute();
      });
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ResetRequired) {
        // Pause before forgetting the previous generation. An interrupted reset must never
        // make an old device appear to be starting its first upload.
        try {
          setSyncEnabled(this.key, false);
          const history = await journal(this.key, signal);
          await journal(this.key, signal, { stamp: history.stamp, rows: new Map() });
          if (!signal.aborted) this.publish({ ...off, status: 'reset' });
        } catch {
          if (!signal.aborted) this.publish({ ...off, status: 'error' });
        }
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
      this.publish({
        enabled: syncAllowed(this.key),
        status,
        conflicts: [],
        ...(status === 'capacity' && reviewed ? { cursor: reviewed } : {}),
      });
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
        const command = this.#command;
        this.#command = undefined;
        if (command) void this.run(command);
        else if (!this.views.size && !this.#changedHere && !again) this.dispose();
        else if (again) this.wake();
        else if (
          !dispatchers.has(this.owner) &&
          document.visibilityState === 'visible' &&
          this.state.status !== 'denied'
        ) {
          this.#timer = window.setTimeout(() => {
            if (document.visibilityState === 'visible') this.wake();
          }, 60_000);
        }
      }
    }
    return completed;
  }
}

// Background and mounted editors share the same queue, lock and session fence. An
// active editor keeps its own refresh callback and continues to own its adapter.
export async function runSelection(adapter: SyncAdapter) {
  const key = scope(adapter);
  const current = active.get(key);
  if (current) return current.run();
  if (!signedIn(adapter.owner) || !syncAllowed(key)) return false;
  const controller = new Controller(adapter.owner, adapter.area);
  active.set(key, controller);
  const temporary = () => {};
  controller.attach(temporary, adapter);
  try {
    return await controller.run();
  } finally {
    if (active.get(key) === controller) controller.detach(temporary, adapter);
  }
}

export function syncChanged(owner: string, area: SyncArea) {
  if (!owner) return;
  const key = scope({ owner, area });
  // The transaction can commit after sign-out. Keep the hint with its original owner.
  try {
    localStorage.setItem(key + ':edit', crypto.randomUUID());
  } catch {
    // IndexedDB has a separate quota. Keep a committed offline edit discoverable
    // when the last available Web Storage space went to the product itself.
    void deliveryHints(owner, { pending: area })
      .then(() => {
        if (signedIn(owner) && syncAllowed(key)) dispatchers.get(owner)?.();
      })
      .catch(() => {
        // An open product can still reconcile if neither store can keep the hint.
      });
  }
  if (!signedIn(owner) || !syncAllowed(key)) return;
  const controller = active.get(key);
  if (controller) controller.localChange();
  else dispatchers.get(owner)?.();
  try {
    localStorage.setItem(key + ':changed', crypto.randomUUID());
  } catch {
    // Other tabs refresh on focus.
  }
}

export function useSyncEnabled(owner: string | null | undefined, area: SyncArea) {
  const key = owner ? scope({ owner, area }) : '';
  return useSyncExternalStore(observeSelection, () => syncAllowed(key), disabled);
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
    current.attach(refresh, adapter);
    notify();
    return () => current.detach(refresh, adapter);
  }, [adapter, key]);
  return {
    ...state,
    enable: (value: boolean) => active.get(key)?.enable(value),
    run: (choice?: Command) => active.get(key)?.run(choice),
  };
}

export function requestSelection(owner: string, area: SyncArea) {
  const controller = active.get(scope({ owner, area }));
  if (controller) void controller.run();
}

export function useSyncedCount(owner: string, areas: readonly SyncArea[]) {
  return useSyncExternalStore(
    subscribe,
    () => areas.filter((area) => active.get(scope({ owner, area }))?.state.status === 'current').length,
    () => 0,
  );
}

function enabledKey(owner: string) {
  return syncAreas.map((area) => (syncAllowed(scope({ owner, area })) ? '1' : '0')).join('');
}
export function useDeviceSelection(owner: string) {
  const current = useSyncExternalStore(
    observeSelection,
    () => enabledKey(owner),
    () => ''.padEnd(syncAreas.length, '0'),
  );
  const save = (before: string, next: ReadonlySet<SyncArea>) => {
    if (!signedIn(owner) || before !== enabledKey(owner)) return false;
    try {
      for (const [i, area] of syncAreas.entries()) {
        if ((before[i] === '1') === next.has(area)) continue;
        const key = scope({ owner, area });
        const manager = active.get(key);
        if (manager) manager.enable(next.has(area));
        else setSyncEnabled(key, next.has(area));
        if (syncAllowed(key) !== next.has(area)) return false;
      }
      return true;
    } catch {
      return false;
    } finally {
      dispatchers.get(owner)?.();
      notify();
    }
  };
  return { current, save };
}
function observeSelection(listener: () => void) {
  const stop = subscribe(listener);
  window.addEventListener('storage', listener);
  return () => {
    stop();
    window.removeEventListener('storage', listener);
  };
}
