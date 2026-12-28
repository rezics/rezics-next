import { deliveryHints, scope, syncAllowed } from '@rezics/account-sync/core';
import { syncAreas, type SyncArea } from '@rezics/operations/account-sync';
import { registerDispatcher, runSelection, signedIn } from './controller';
import { loadSelection } from './registry';
import { readHeads } from './remote';

export function watchAccount(owner: string, signal: AbortSignal) {
  let timer: number | undefined;
  let busy = false;
  let pending = false;
  const visible = () =>
    !signal.aborted && document.visibilityState === 'visible' && navigator.onLine !== false && signedIn(owner);
  const key = (area: SyncArea) => scope({ owner, area });
  const enabled = (area: SyncArea) => syncAllowed(key(area));
  const check = async () => {
    if (!visible() || !syncAreas.some(enabled)) return;
    const heads = await readHeads(owner, signal);
    if (!heads || !visible()) return;
    const hints = await deliveryHints(owner);
    if (!visible()) return;
    const seen = new Map<SyncArea, string>();
    const areas = syncAreas.filter(enabled);
    const run = async (area: SyncArea) => {
      if (!visible() || !enabled(area)) return;
      const name = key(area);
      const edit = localStorage.getItem(name + ':edit');
      const head = heads.get(area);
      const hint = hints[area];
      if (head === undefined && !edit && !hint?.pending) return;
      const observed = JSON.stringify([head, edit, hint?.pending]);
      if (observed === hint?.seen) return;
      const adapter = await loadSelection(owner, area);
      if (!visible() || !enabled(area) || adapter?.owner !== owner || adapter.area !== area) return;
      const complete = await runSelection(adapter);
      // A racing edit changes the next observation, even after this pass completed.
      if (complete && !signal.aborted && signedIn(owner) && enabled(area)) seen.set(area, observed);
    };
    const worker = async () => {
      while (areas.length && visible()) {
        const area = areas.shift();
        if (area)
          await run(area).catch(() => {
            /* A broken library cannot starve the other products. */
          });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (seen.size && !signal.aborted && signedIn(owner)) await deliveryHints(owner, { seen });
  };
  async function tick() {
    if (busy) {
      pending = true;
      return;
    }
    if (!visible()) return;
    busy = true;
    try {
      // Non-blocking requests cannot also take a signal. check() verifies the session before any read.
      if (navigator.locks)
        await navigator.locks.request('rezics:dispatch:' + owner, { ifAvailable: true }, async (lock) => {
          if (lock) await check();
        });
      else await check();
    } catch {
      // A transient access or connection failure never changes the saved selection.
    } finally {
      busy = false;
      if (visible() && syncAreas.some(enabled)) schedule(pending ? 500 : 60000);
      pending = false;
    }
  }
  function schedule(delay: number) {
    window.clearTimeout(timer);
    if (busy) pending = true;
    else if (visible()) timer = window.setTimeout(() => void tick(), delay);
  }
  const wake = () => schedule(450);
  const changed = (event: StorageEvent) => {
    if (!event.key || syncAreas.some((area) => event.key === key(area) || event.key === key(area) + ':edit')) wake();
  };
  const stop = registerDispatcher(owner, wake);
  window.addEventListener('focus', wake, { signal });
  window.addEventListener('online', wake, { signal });
  window.addEventListener('storage', changed, { signal });
  document.addEventListener('visibilitychange', wake, { signal });
  signal.addEventListener(
    'abort',
    () => {
      window.clearTimeout(timer);
      stop();
    },
    { once: true },
  );
  schedule(1000);
}
