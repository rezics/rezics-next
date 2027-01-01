import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { useOperation } from '../../kernel/exposure';
import { browserObservation } from '../../reader/lifetime/index';
import { useSession } from '../../session/query';
import { noticesChanged } from './device';

export function WishPolling({ locale }: { locale: string }) {
  const session = useSession();
  const store = browserObservation(useQueryClient());
  const current = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const observation = current.state === 'signed-in' ? current.observation : undefined;
  const enabled = useOperation('library_label.list');
  const viewer = session.state === 'signed-in' ? session.subject : undefined;
  const csrf = session.csrfToken;
  useEffect(() => {
    if (!enabled || !viewer || !csrf || observation?.subject !== viewer || !globalThis.indexedDB) return;
    const controller = new AbortController();
    const signal = controller.signal;
    const retire = store.subscribe(() => {
      const now = store.getSnapshot();
      if (now.state !== 'signed-in' || now.observation !== observation) controller.abort();
    });
    let busy = false;
    async function poll() {
      if (!viewer || !csrf || busy || signal.aborted || document.hidden) return;
      busy = true;
      try {
        const { checkDue } = await import('./observe');
        await checkDue({ viewer, csrf, locale }, signal);
      } catch {
        // IndexedDB can be disabled. The alert manager reports storage failures on direct use.
      } finally {
        busy = false;
      }
    }
    void poll();
    const interval = window.setInterval(poll, 30_000);
    document.addEventListener('visibilitychange', poll);
    window.addEventListener(noticesChanged, poll);
    return () => {
      controller.abort();
      retire();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', poll);
      window.removeEventListener(noticesChanged, poll);
    };
  }, [viewer, csrf, enabled, observation, locale, store]);
  return null;
}
