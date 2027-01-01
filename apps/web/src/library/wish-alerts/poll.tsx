import { useEffect } from 'react';
import { useWorkspaceAdmission } from '../../session/reader';
import { noticesChanged } from './device';

const operations = ['library_label.list', 'subject.search', 'subject.facets'] as const;

export function WishPolling({ locale }: { locale: string }) {
  const { store, value } = useWorkspaceAdmission(operations);
  const viewer = value.subject;
  const csrf = store.headers(viewer)?.['x-csrf-token'];
  useEffect(() => {
    if (!value.allowed[0] || !viewer || !csrf || !value.observation || !globalThis.indexedDB) return;
    const advanced = value.allowed[1] === true && value.allowed[2] === true;
    const current = () => store.read() === value && store.headers(viewer)?.['x-csrf-token'] === csrf;
    let active: AbortController | undefined;
    const retire = store.watch(() => {
      if (!current()) active?.abort();
    });
    async function poll() {
      if (document.hidden || !current()) {
        active?.abort();
        return;
      }
      if (!viewer || !csrf || (active && !active.signal.aborted)) return;
      const controller = new AbortController();
      active = controller;
      try {
        const { checkDue } = await import('./observe');
        await checkDue({ viewer, csrf, locale }, controller.signal, advanced, current);
      } catch {
        // IndexedDB can be disabled. The alert manager reports storage failures on direct use.
      } finally {
        if (active === controller) active = undefined;
      }
    }
    void poll();
    const interval = window.setInterval(poll, 30_000);
    document.addEventListener('visibilitychange', poll);
    window.addEventListener(noticesChanged, poll);
    return () => {
      active?.abort();
      retire();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', poll);
      window.removeEventListener(noticesChanged, poll);
    };
  }, [viewer, csrf, value, locale, store]);
  return null;
}
