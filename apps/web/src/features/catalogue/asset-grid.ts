export const sheetUnits = {
  'rezics:spriteColumns': '1',
  'rezics:spriteRows': '1',
  'rezics:pixelWidth': 'https://rezics.com/vocab/pixel',
  'rezics:pixelHeight': 'https://rezics.com/vocab/pixel',
} as const;
export type SheetProperty = keyof typeof sheetUnits;

export function tightCellSize(width: number, height: number, columns: number, rows: number) {
  if (![columns, rows, width, height].every((n) => Number.isSafeInteger(n) && n > 0)) return;
  if (width % columns || height % rows) return;
  return { cellWidth: width / columns, cellHeight: height / rows };
}
