import { createContext, useContext } from 'react';
import type { ExportPort } from './contract';
import type { ExportVisit } from './visit';

export const LibraryExportPortContext = createContext<ExportPort | null>(null);

/** Importing the transport may outlive the visit. Never borrow a replacement account's credential. */
export function useLibraryExportPort(visit: ExportVisit): ExportPort {
  const override = useContext(LibraryExportPortContext);
  if (override) return override;
  const headers = { 'X-CSRF-Token': visit.csrfToken };
  return {
    async create(command) {
      const { createLibraryExport } = await import('./server');
      if (!visit.current()) return { kind: 'denied' };
      return createLibraryExport({ data: command, headers });
    },
    async status(command) {
      const { readLibraryExport } = await import('./server');
      if (!visit.current()) return { kind: 'denied' };
      return readLibraryExport({ data: command });
    },
    async page(command) {
      const { readLibraryExportPage } = await import('./server');
      if (!visit.current()) return { kind: 'denied' };
      return readLibraryExportPage({ data: command });
    },
    async cancel(command) {
      const { cancelLibraryExport } = await import('./server');
      if (!visit.current()) return { kind: 'denied' };
      return cancelLibraryExport({ data: command, headers });
    },
  };
}
