import { quantityDecimalFromInput } from '@rezics/filter';
import { sheetUnits, tightCellSize, type SheetProperty } from './asset-grid';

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
