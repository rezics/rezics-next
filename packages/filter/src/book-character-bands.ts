import { FilterError, parseFilter, type DecimalFilterRange, type FilterDocument } from './filter.ts';

/** The upper label starts the next band. Native whole-character bounds are inclusive. */
const intervals = {
  'under-100k': { lte: '99999' },
  '100k-200k': { gte: '100000', lte: '199999' },
  '200k-500k': { gte: '200000', lte: '499999' },
  '500k-1m': { gte: '500000', lte: '999999' },
  '1m-plus': { gte: '1000000' },
};

export type BookCharacterBand = keyof typeof intervals;
export const BOOK_CHARACTER_BANDS = Object.freeze(Object.keys(intervals) as BookCharacterBand[]);

export function isBookCharacterBand(value: unknown): value is BookCharacterBand {
  return typeof value === 'string' && Object.hasOwn(intervals, value);
}

export function bookCharacterRange(band: BookCharacterBand): DecimalFilterRange {
  return { type: 'quantity', unit: '1', ...intervals[band] };
}

/** Empty removes the constraint. All five still require a recorded count. */
export function bookCharacterFilter(bands: readonly BookCharacterBand[]): FilterDocument | undefined {
  if (!bands.every(isBookCharacterBand)) throw new FilterError('invalid_request', '', 'invalid_format');
  const choices = BOOK_CHARACTER_BANDS.filter((band) => bands.includes(band)).map((band) => ({
    statement: { property: 'rezics:characterCount', range: bookCharacterRange(band) },
  }));
  return choices.length > 1 ? { or: choices } : choices[0];
}

function recognizedBands(filter: FilterDocument): BookCharacterBand[] | undefined {
  const choices = 'or' in filter ? filter.or : [filter];
  if (choices.length > BOOK_CHARACTER_BANDS.length || ('or' in filter && choices.length < 2)) return;
  const bands = new Set<BookCharacterBand>();
  for (const choice of choices) {
    if (!('statement' in choice)) return;
    const field = choice.statement;
    if (field.property !== 'rezics:characterCount' || field.qualifiers || !('range' in field)) return;
    const { range } = field;
    if (range.type !== 'quantity' || range.unit !== '1') return;
    const band = BOOK_CHARACTER_BANDS.find((key) => {
      const { gte, lte } = bookCharacterRange(key);
      return range.gte === gte && range.lte === lte;
    });
    if (!band || bands.has(band)) return;
    bands.add(band);
  }
  return BOOK_CHARACTER_BANDS.filter((band) => bands.has(band));
}

function parsed(value: unknown) {
  if (!value || typeof value !== 'object') return;
  try {
    return parseFilter(value);
  } catch (error) {
    if (!(error instanceof FilterError)) throw error;
  }
}

/** Inspect only a complete leaf or its flat alternatives. Leave authored groups intact. */
export function readBookCharacterBands(value: unknown): BookCharacterBand[] | undefined {
  const filter = parsed(value);
  return filter && recognizedBands(filter);
}

/** This recognizes the filter alone. The host must still admit the complete request and its source. */
export function readBookCharacterSearch(value: unknown): BookCharacterBand[] | undefined {
  const filter = parsed(value);
  if (!filter || !('and' in filter) || filter.and.length !== 2) return;
  const [first, second] = filter.and;
  const [type, group] = first && 'type' in first ? [first, second] : [second, first];
  if (!type || !('type' in type) || type.type.in.length !== 1 || type.type.in[0] !== 'schema:Book') return;
  return group && recognizedBands(group);
}
