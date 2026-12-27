import { documentText, documentTextWithoutSpoilers, type DocumentSnapshot } from '@rezics/document';
import { hostedImportLimits } from '../studio/hosted-import-archive';
import { admitMemoBody, readMemoText } from './memo-import-text';

export type VisitorMemoSelection = {
  draft: DocumentSnapshot;
  revealSpoilers: boolean;
  current: () => boolean;
};
export type VisitorMemoCopy =
  | { state: 'copy-only'; text: string }
  | { state: 'ready'; text: string; bytes: Uint8Array<ArrayBuffer>; filename: string; mediaType: string };

export type VisitorMemoExport = VisitorMemoCopy | { state: 'cancelled' | 'invalid' | 'concealed' };

/** The trusted host supplies one approved snapshot and revokes it on edit or departure. */
export async function prepareVisitorMemoExport(
  select: (signal: AbortSignal) => VisitorMemoSelection | null | Promise<VisitorMemoSelection | null>,
  signal: AbortSignal,
): Promise<VisitorMemoExport> {
  if (signal.aborted) return { state: 'cancelled' };
  try {
    const choice = await select(signal);
    if (!choice || signal.aborted || !choice.current()) return { state: 'cancelled' };
    if (choice.draft.profile !== 'text') return { state: 'invalid' };
    const text = documentText(choice.draft);
    if (!text.trim()) return { state: 'invalid' };
    if (choice.revealSpoilers !== true && documentTextWithoutSpoilers(choice.draft) !== text)
      return { state: 'concealed' };

    // Give a pending edit or departure a chance to revoke the selection before import.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    if (signal.aborted || !choice.current()) return { state: 'cancelled' };
    return prepareCopy(text);
  } catch {
    return { state: signal.aborted ? 'cancelled' : 'invalid' };
  }
}

function prepareCopy(text: string): VisitorMemoCopy {
  try {
    if (text.length <= hostedImportLimits.sourceBytes) {
      const bytes = new TextEncoder().encode(text);
      const body = readMemoText(bytes);
      if (body && admitMemoBody(body, 0).text === text) {
        const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
        return { state: 'ready', text, bytes, filename: `note-${stamp}Z.txt`, mediaType: 'text/plain;charset=utf-8' };
      }
    }
  } catch {
    // A rejected import still leaves the reviewed original available for manual copy.
  }
  return { state: 'copy-only', text };
}
