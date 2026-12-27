import {
  boardDefinition,
  isSubjectBoard,
  subjectExtension,
  mapDefinition,
  type SubjectMap,
  subjectDefinition,
  type BoardLayoutKind,
  type SubjectBoard,
  type SubjectPreview,
} from '@rezics/document';
import { atlasDefinition, type AtlasReference } from '@rezics/document/atlas';
import { atlasBlock } from '../../atlas/embed-model';
import type { DocumentExtensionInput } from '@rezics/editor';
import { m } from '../../paraglide/messages.js';
import { classifySubjectInput } from '../../subject/pasted-reference';
import { resetBoard } from './layout-model';

export function boardNames(): Record<BoardLayoutKind, string> {
  return {
    tier: m.board_layout_tiers(),
    ranking: m.board_layout_ranked(),
    matrix: m.board_layout_matrix(),
    grid: m.board_layout_grid(),
  };
}

export function subjectInput(payload: SubjectPreview): DocumentExtensionInput {
  return {
    inline: true,
    definition: subjectDefinition,
    version: '1',
    payload,
    fallback: payload.label?.trim() || m.home_card_kind_subject(),
  };
}

export function pastedSubject(text: string) {
  const input = text.trim();
  if (!input.includes('/')) return null;
  const lookup = classifySubjectInput(input, location.origin);
  return lookup.kind === 'exact' ? subjectInput({ subjectId: lookup.subjectId }) : null;
}

export function boardInput(payload: SubjectBoard): DocumentExtensionInput {
  return {
    inline: false,
    definition: boardDefinition,
    version: '1',
    payload,
    fallback: payload.title.trim() || boardNames()[payload.kind],
  };
}

export function mapInput(payload: SubjectMap): DocumentExtensionInput {
  return { inline: false, definition: mapDefinition, version: '1', payload, fallback: payload.title };
}

export function atlasInput(payload: AtlasReference): DocumentExtensionInput {
  return { inline: false, definition: atlasDefinition, version: '1', payload, fallback: m.atlas_embed_title() };
}

export function readAtlasInput(input: DocumentExtensionInput) {
  return atlasBlock({ type: input.inline ? 'extensionInline' : 'extensionBlock', attrs: input });
}

export function readInput(input: DocumentExtensionInput) {
  return subjectExtension({ type: input.inline ? 'extensionInline' : 'extensionBlock', attrs: input });
}

/** A new author must supply their own Post media. Catalogue choices remain references, never copied pixels. */
export function reuseBoard(board: SubjectBoard, blank: boolean): SubjectBoard {
  const start = blank ? resetBoard(board) : board;
  return {
    ...start,
    items: start.items.map((item) => {
      if (!item.style?.upload) return item;
      const { upload, ...style } = item.style;
      return { ...item, style };
    }),
  };
}

export function downloadTemplate(board: SubjectBoard) {
  downloadBoardFile(board, true);
}

/** Both files use the board extension contract. Only an explicit full board carries notes and placements. */
export function downloadBoardFile(board: SubjectBoard, blank = false) {
  const documentData = boardInput(reuseBoard(board, blank));
  const url = URL.createObjectURL(new Blob([JSON.stringify(documentData)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = blank
    ? 'template.rezics-board.json'
    : (board.title
        .trim()
        .slice(0, 64)
        .replace(/[^\p{L}\p{N} ._-]/gu, '_') || 'rank') + '.rezics-board.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function importBoardFile(file: File): Promise<SubjectBoard> {
  // Even 200 escaped Unicode notes and all the cell labels fit within one portable file.
  if (file.size > 1024 * 1024) throw new Error('Board exceeds size limit');
  const data: unknown = JSON.parse(await file.text());
  if (
    !data ||
    typeof data !== 'object' ||
    !('payload' in data) ||
    !('definition' in data) ||
    data.definition !== boardDefinition ||
    !('version' in data) ||
    data.version !== '1' ||
    !isSubjectBoard(data.payload)
  )
    throw new Error('Invalid template');
  return reuseBoard(data.payload, false);
}
