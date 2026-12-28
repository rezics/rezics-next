import { createContext } from 'react';
import type { ExportArtifact, ExportFileDelivery } from '../private-export/contract';
import type { ExportVisit } from '../private-export/visit';
import { passageNotebookText, type PassageNotebook } from './model';
import type { PassageNotebookRequest } from './server';

type Read = { number: number; cursor: string | null };
type Part = { visit: AbortSignal; number: number; count: number; file: ExportArtifact; nextCursor: string | null };
export type NotebookDownloadTarget = Read | Part;
export type NotebookDownloadState =
  | { kind: 'initial' | 'stale' | 'denied' }
  | { kind: 'unavailable'; read: Read }
  | { kind: 'offered' | 'save-failed'; part: Part };

export type NotebookDownloadPort = {
  read: (
    data: Extract<PassageNotebookRequest, { kind: 'download' }>,
    current: () => boolean,
    signal: AbortSignal,
  ) => Promise<
    | { kind: 'download'; notebook: PassageNotebook; nextCursor: string | null }
    | { kind: 'unavailable' | 'denied' | 'stale' }
  >;
  deliver: ExportFileDelivery;
};

export const PassageNotebookDownloadContext = createContext<NotebookDownloadPort | null>(null);

/** A failed read keeps its exact seek. A missed browser offer reuses just this file's bytes. */
export async function downloadNotebook(
  visit: ExportVisit,
  target: NotebookDownloadTarget,
  port: NotebookDownloadPort,
): Promise<NotebookDownloadState> {
  if (!visit.current() || visit.controller.signal.aborted) return { kind: 'denied' };
  let part: Part;
  if ('file' in target) {
    if (target.visit !== visit.controller.signal) return { kind: 'denied' };
    part = target;
  } else {
    const { number, cursor } = target;
    try {
      const result = await port.read(
        { kind: 'download', expectedReader: visit.subject, expectedCredential: visit.csrfToken, cursor },
        visit.current,
        visit.controller.signal,
      );
      if (!visit.current() || result.kind === 'denied') return { kind: 'denied' };
      if (result.kind === 'stale') return { kind: 'stale' };
      if (result.kind !== 'download') return { kind: 'unavailable', read: target };
      const { notebook, nextCursor } = result;
      if (notebook.sourceAccountId !== visit.subject) return { kind: 'denied' };
      const suffix = number === 1 && nextCursor === null ? '' : `-${String(number).padStart(3, '0')}`;
      part = {
        visit: visit.controller.signal,
        number,
        count: notebook.rows.length,
        nextCursor,
        file: {
          bytes: new TextEncoder().encode(passageNotebookText(notebook)),
          filename: `rezics-passage-notebook${suffix}.json`,
          mediaType: 'application/json',
        },
      };
    } catch {
      return { kind: 'unavailable', read: target };
    }
  }
  try {
    if (await port.deliver(part.file)) return { kind: 'offered', part };
  } catch {
    // A thrown browser delivery has the same recovery as a refused save.
  }
  return { kind: 'save-failed', part };
}
