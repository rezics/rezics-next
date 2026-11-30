import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useMemo, useSyncExternalStore } from 'react';
import { useLibraryApplication } from '../application';

export type ExportVisit = {
  subject: string;
  csrfToken: string;
  controller: AbortController;
  current: (signal?: AbortSignal) => boolean;
  retire: () => void;
};

type ObservedExportVisit = ExportVisit & { key: string };

/** Retire the export on the first owner or admission replacement, including a batched A/B/A switch. */
export function useExportVisit(): ObservedExportVisit | null {
  const application = useLibraryApplication();
  const client = useContext(QueryClientContext);
  const store = useMemo(() => {
    const observer = application.recoveryObservation(client);
    let identity: object | null = null;
    let visit: ObservedExportVisit | null = null;
    const read = () => {
      const next = observer.read();
      if (next.identity === identity) return visit;
      visit?.retire();
      identity = next.identity;
      visit = null;
      if (next.initializing || !next.subject || !next.csrfToken) return null;
      const controller = new AbortController();
      const current: ObservedExportVisit = {
        key: crypto.randomUUID(),
        controller,
        subject: next.subject,
        csrfToken: next.csrfToken,
        retire: () => controller.abort(),
        current: (signal) => !controller.signal.aborted && signal?.aborted !== true && read() === current,
      };
      visit = current;
      return visit;
    };
    return {
      read,
      subscribe: (notify: () => void) =>
        observer.subscribe(() => {
          read();
          notify();
        }),
    };
  }, [application, client]);
  return useSyncExternalStore(store.subscribe, store.read, () => null);
}
