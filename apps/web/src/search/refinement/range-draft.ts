import { compareDecimals, quantityDecimalFromInput, type FilterRange } from '@rezics/filter';
import type { RefinementProperty } from './model';

export type CharacterScale = 'characters' | 'wan';

export type RangeDraft = {
  lower: string;
  upper: string;
  unit: string;
  /** Presentation of both character fields while editing. The quantity unit remains 1. */
  characterScale?: CharacterScale;
  invalid: boolean;
  removed?: boolean;
};

/** One character is 0.0001 万字. Shift digits without floating point or rounding. */
export function inTenThousands(digits: string) {
  const padded = digits.padStart(5, '0');
  const fraction = padded.slice(-4).replace(/0+$/, '');
  return padded.slice(0, -4) + (fraction ? '.' + fraction : '');
}

export function normalizeCountDigits(text: string) {
  return text.replace(/[０-９．]/gu, (digit) => digit.normalize('NFKC'));
}

function characterAmount(text: string, scale: CharacterScale) {
  const normalized = normalizeCountDigits(text.trim());
  const suffix = /\s*[万萬]\s*字?$/u;
  if (scale === 'characters' && !suffix.test(normalized))
    return /^\d+$/.test(normalized) ? quantityDecimalFromInput(normalized) : undefined;
  const amount = normalized.replace(suffix, '');
  if (!/^(?:\d+|\d*\.\d{1,4})$/.test(amount)) return undefined;
  const [whole, fraction = ''] = amount.split('.');
  return quantityDecimalFromInput(whole + fraction.padEnd(4, '0'));
}

export function characterBounds(draft: RangeDraft) {
  const scale = draft.characterScale ?? 'characters';
  const lower = characterAmount(draft.lower, scale);
  const upper = characterAmount(draft.upper, scale);
  const invalidLower = draft.lower !== '' && lower === undefined;
  const invalidUpper = draft.upper !== '' && upper === undefined;
  const reversed = lower !== undefined && upper !== undefined && compareDecimals(lower, upper) === 1;
  return { lower, upper, invalidLower, invalidUpper, reversed };
}

/** Never relabel a partial entry as an amount in another scale. */
export function changeCharacterScale(draft: RangeDraft, scale: CharacterScale): RangeDraft {
  const { lower, upper, invalidLower, invalidUpper, reversed } = characterBounds(draft);
  if (invalidLower || invalidUpper) return { ...draft, invalid: true };
  const display = (digits?: string) => (digits === undefined ? '' : scale === 'wan' ? inTenThousands(digits) : digits);
  return { ...draft, lower: display(lower), upper: display(upper), characterScale: scale, invalid: reversed };
}

/** Keep released Book integer ranges on their native indexed path. */
export function quantityRange(
  property: string,
  unit: string,
  lowerText: string | undefined,
  upperText: string | undefined,
): Exclude<FilterRange, { type: 'time' }> {
  const gte = lowerText === undefined ? undefined : (quantityDecimalFromInput(lowerText) ?? lowerText);
  const lte = upperText === undefined ? undefined : (quantityDecimalFromInput(upperText) ?? upperText);
  const lower = gte === undefined ? undefined : Number(gte);
  const upper = lte === undefined ? undefined : Number(lte);
  if (
    property === 'schema:wordCount' &&
    unit === '1' &&
    (gte === undefined || (Number.isSafeInteger(lower) && String(lower) === gte)) &&
    (lte === undefined || (Number.isSafeInteger(upper) && String(upper) === lte))
  )
    return { unit, ...(lower !== undefined && { gte: lower }), ...(upper !== undefined && { lte: upper }) };
  return { type: 'quantity', unit, ...(gte !== undefined && { gte }), ...(lte !== undefined && { lte }) };
}

/** The parent Apply and standalone range action use the same bound and exact-unit admission. */
export function rangeFromDraft(
  draft: RangeDraft,
  definition: Pick<RefinementProperty, 'property' | 'datatype' | 'units'>,
): FilterRange | undefined {
  if (draft.lower === '' && draft.upper === '') return undefined;
  if (definition.datatype !== 'time') {
    if (!draft.unit || !definition.units.includes(draft.unit)) return undefined;
    if (
      definition.property === 'rezics:characterCount' &&
      draft.unit === '1' &&
      (draft.characterScale || /[万萬]/u.test(draft.lower + draft.upper))
    ) {
      const { lower, upper, invalidLower, invalidUpper, reversed } = characterBounds(draft);
      if (invalidLower || invalidUpper || reversed) return undefined;
      return quantityRange(definition.property, draft.unit, lower, upper);
    }
    const gte = quantityDecimalFromInput(draft.lower);
    const lte = quantityDecimalFromInput(draft.upper);
    if ((draft.lower && gte === undefined) || (draft.upper && lte === undefined)) return undefined;
    if (gte !== undefined && lte !== undefined && compareDecimals(gte, lte) === 1) return undefined;
    return quantityRange(definition.property, draft.unit, gte, lte);
  }
  const gte = draft.lower === '' ? undefined : Number(draft.lower);
  const lte = draft.upper === '' ? undefined : Number(draft.upper);
  if (
    [gte, lte].some((value) => value !== undefined && !Number.isSafeInteger(value)) ||
    (gte !== undefined && lte !== undefined && gte > lte)
  )
    return undefined;
  return {
    ...(gte !== undefined ? { gte } : {}),
    ...(lte !== undefined ? { lte } : {}),
  };
}

export type RangeDraftState = {
  key: string;
  properties: Record<string, RangeDraft>;
};

export function createRangeDraftState(key: string): RangeDraftState {
  return { key, properties: {} };
}

export function getRangeDraft(
  state: RangeDraftState,
  key: string,
  property: string,
  committed: RangeDraft,
): RangeDraft {
  return state.key === key ? (state.properties[property] ?? committed) : committed;
}

export function updateRangeDraft(
  state: RangeDraftState,
  key: string,
  property: string,
  draft: RangeDraft,
): RangeDraftState {
  if (state.key !== key) return state;
  return { ...state, properties: { ...state.properties, [property]: draft } };
}
