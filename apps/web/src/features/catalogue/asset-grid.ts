import { quantityDecimalFromInput } from '@rezics/filter';

export const sheetUnits = {
  'rezics:spriteColumns': '1',
  'rezics:spriteRows': '1',
  'rezics:pixelWidth': 'https://rezics.com/vocab/pixel',
  'rezics:pixelHeight': 'https://rezics.com/vocab/pixel',
} as const;
export type SheetProperty = keyof typeof sheetUnits;

/** Only exact whole cells can be estimated. The catalogue does not say whether padding is present. */
export function dividedSheet(read: (property: SheetProperty, unit: string) => string | undefined) {
  const amount = (property: SheetProperty) => {
    const decimal = quantityDecimalFromInput(read(property, sheetUnits[property]) ?? '');
    return decimal && /^\d+$/.test(decimal) ? Number(decimal) : NaN;
  };
  const columns = amount('rezics:spriteColumns');
  const rows = amount('rezics:spriteRows');
  const width = amount('rezics:pixelWidth');
  const height = amount('rezics:pixelHeight');
  const cell = tightCellSize(width, height, columns, rows);
  if (cell) return { columns, rows, width, height, ...cell };
}

export function tightCellSize(width: number, height: number, columns: number, rows: number) {
  if (![columns, rows, width, height].every((n) => Number.isSafeInteger(n) && n > 0)) return;
  if (width % columns || height % rows) return;
  return { cellWidth: width / columns, cellHeight: height / rows };
}
