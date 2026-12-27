import { boardDefinition, type SubjectBoard } from '@rezics/document';
import { resetBoard } from './layout-model';

export const boardFileLimit = 1024 * 1024;
export const boardFileVersion = '1';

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

export function boardEnvelope(payload: SubjectBoard, layoutName: string) {
  return {
    inline: false,
    definition: boardDefinition,
    version: boardFileVersion,
    payload,
    fallback: payload.title.trim() || layoutName,
  };
}

export function boardFile(board: SubjectBoard, blank: boolean, layoutName: string = board.kind) {
  const data = boardEnvelope(reuseBoard(board, blank), layoutName);
  const name = blank
    ? 'template.rezics-board.json'
    : (board.title
        .trim()
        .slice(0, 64)
        .replace(/[^\p{L}\p{N} ._-]/gu, '_') || 'rank') + '.rezics-board.json';
  return { name, type: 'application/json' as const, content: JSON.stringify(data) };
}
