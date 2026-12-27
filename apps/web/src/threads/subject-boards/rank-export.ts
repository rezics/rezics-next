import { isSubjectBoard, type SubjectBoard } from '@rezics/document';
import { boardFile, boardFileLimit } from './rank-file';
import { readSavedBoard } from './rank-storage';

export type RankSelection = Readonly<{ id: string; version: string; format: 'editable' | 'template' }>;
type RankSnapshot = Readonly<{ id: string; version: string; board: SubjectBoard }>;
export type RankExportHost = {
  isCurrent: (selection: RankSelection) => boolean;
  readSelected: (id: string, current: () => boolean) => RankSnapshot | null | Promise<RankSnapshot | null>;
};

export type RankExport =
  | { kind: 'ready'; selection: RankSelection; file: ReturnType<typeof boardFile> }
  | { kind: 'changed' | 'unavailable' | 'invalid' };

/** The host owns the review and reader. Check the grant on both sides of the selected read. */
export async function exportSelectedRank(reviewed: RankSelection, host: RankExportHost): Promise<RankExport> {
  if (!reviewed) return { kind: 'invalid' };
  const { id, version, format } = reviewed;
  if (
    typeof id !== 'string' ||
    !id.trim() ||
    typeof version !== 'string' ||
    !version.trim() ||
    (format !== 'editable' && format !== 'template')
  )
    return { kind: 'invalid' };

  const selection = Object.freeze({ id, version, format });
  const current = () => host.isCurrent(selection) === true;
  try {
    if (!current()) return { kind: 'unavailable' };
    const row = await host.readSelected(id, current);
    if (!row || !current()) return { kind: 'unavailable' };
    if (row.id !== id || row.version !== version) return { kind: 'changed' };
    if (!isSubjectBoard(row.board)) return { kind: 'invalid' };
    const file = boardFile(row.board, format === 'template');
    if (new TextEncoder().encode(file.content).byteLength > boardFileLimit) return { kind: 'invalid' };
    return { kind: 'ready', selection, file };
  } catch {
    return { kind: 'unavailable' };
  }
}

/** Browser hosts can bind the same review to Rank's versioned device store. */
export function exportSavedRank(reviewed: RankSelection, isCurrent: RankExportHost['isCurrent']) {
  return exportSelectedRank(reviewed, { isCurrent, readSelected: readSavedBoard });
}
