import { canonicalQuantityDecimal, compareDecimals } from '@rezics/filter';

function pointQuantityDecimal(amount: string, content: Readonly<Record<string, unknown>>): string | undefined {
  const decimal = canonicalQuantityDecimal(amount);
  if (decimal === undefined) return undefined;
  for (const key of ['lowerBound', 'upperBound'] as const) {
    const bound = content[key];
    if (bound !== undefined && canonicalQuantityDecimal(bound) !== decimal) return undefined;
  }
  return decimal;
}

export function isPointQuantity(amount: string, content: Readonly<Record<string, unknown>>): boolean {
  return pointQuantityDecimal(amount, content) !== undefined;
}

export function searchQuantityFacet(amount: string, unit: string, content: Readonly<Record<string, unknown>>) {
  const decimal = pointQuantityDecimal(amount, content);
  if (decimal === undefined) return { kind: 'quantity-unproven' as const, unit };
  const value = Number(decimal);
  const numberText = String(value);
  const indexedAmount =
    Number.isFinite(value) &&
    (!Number.isInteger(value) || Number.isSafeInteger(value)) &&
    (decimal === numberText || compareDecimals(decimal, numberText) === 0)
      ? value
      : undefined;
  return { kind: 'quantity' as const, amount: decimal, unit, ...(indexedAmount !== undefined && { indexedAmount }) };
}
