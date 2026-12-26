import { compareDecimals, quantityDecimalFromInput, type FilterRange } from '@rezics/filter';
import type { RefinementProperty } from './model';

export type RangeDraft = {
  lower: string;
  upper: string;
  unit: string;
  invalid: boolean;
  removed?: boolean;
};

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
    // A pasted Chinese character count such as 100 万字 is an exact magnitude in unit 1.
    const bound = (text: string) =>
      quantityDecimalFromInput(
        definition.property === 'rezics:characterCount' && draft.unit === '1'
          ? text.replace(/^([0-9]+)\s*[万萬]\s*字?$/u, '$1e4')
          : text,
      );
    const gte = bound(draft.lower);
    const lte = bound(draft.upper);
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
