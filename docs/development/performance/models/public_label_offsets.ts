import { chooseLabel } from '../../../../packages/definitions/src/language.ts';

/** The caller supplies a complete, bounded set of public names and labels at one revision. */
export type PublicLabelOffsets = {
  readonly offsets: Readonly<Record<string, number>>;
  readonly original: string | null;
};

const encoder = new TextEncoder();

function fitsField(offsets: Readonly<Record<string, number>>, original: string | null): boolean {
  const field = ',"public_labels":' + JSON.stringify({ offsets, original });
  return encoder.encode(field).length <= 128;
}

/** A null result sends an unsupported shape to the exact stock reader. */
export function packPublicLabels(
  names: readonly (string | undefined)[],
  labels: Readonly<Record<string, string>>,
  original: string | null,
): PublicLabelOffsets | null {
  if (names.length > 16 || (original !== null && original.length > 128)) return null;
  const pairs: [string, number][] = [];
  for (const tag in labels) {
    if (!Object.hasOwn(labels, tag)) continue;
    if (pairs.length === 8 || tag.length > 128) return null;
    const value = labels[tag];
    if (typeof value !== 'string') return null;
    const index = names.indexOf(value);
    if (index < 0) return null;
    pairs.push([tag, index]);
  }
  const offsets = Object.fromEntries(pairs);
  return fitsField(offsets, original) ? { offsets, original } : null;
}

/** An undefined result requests fallback. A null result proves the selected label is empty. */
export function selectPublicLabel(
  factor: PublicLabelOffsets,
  names: readonly (string | undefined)[],
  preferences: readonly string[],
): { language: string; value: string } | null | undefined {
  if (!factor || names.length > 16) return undefined;
  if (!factor.offsets || typeof factor.offsets !== 'object' || Array.isArray(factor.offsets)) {
    return undefined;
  }
  if (factor.original !== null && (typeof factor.original !== 'string' || factor.original.length > 128)) return undefined;
  const pairs: [string, string][] = [];
  for (const tag in factor.offsets) {
    if (!Object.hasOwn(factor.offsets, tag)) continue;
    const index = factor.offsets[tag];
    if (pairs.length === 8 || tag.length > 128) return undefined;
    if (typeof index !== 'number' || !Number.isSafeInteger(index) || index < 0 || index >= names.length) {
      return undefined;
    }
    const value = names[index];
    if (typeof value !== 'string') return undefined;
    pairs.push([tag, value]);
  }
  if (!fitsField(factor.offsets, factor.original)) return undefined;
  return chooseLabel(Object.fromEntries(pairs), preferences, factor.original);
}
