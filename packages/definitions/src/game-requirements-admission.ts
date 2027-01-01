import type { Violation } from './validate.ts';

const device = 'rezics:gameDeviceTest';
const tiers = new Set([device, 'rezics:gameMinimumSystemRequirements', 'rezics:gameRecommendedSystemRequirements']);

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function concrete(snak: Record<string, unknown> | undefined) {
  const value = record(snak?.value);
  return value?.type === 'value' && Object.hasOwn(value, 'content');
}

/** Additional tuple rules shared by initial facts and proposals. Generic admission checks datatypes and targets. */
export function checkGameRequirement(
  property: string,
  statement: Record<string, unknown>,
  pointer: string,
  add: (pointer: string, code: Violation['code']) => void,
) {
  if (!tiers.has(property)) return;
  if (!concrete(statement)) add(`${pointer}/value`, 'required');
  const qualifiers = Array.isArray(statement.qualifiers) ? statement.qualifiers : [];
  const seen = new Set<string>();
  if (!qualifiers.length) add(`${pointer}/qualifiers`, 'required');
  qualifiers.forEach((raw, index) => {
    const part = record(raw);
    const id = record(part?.property)?.id;
    if (typeof id !== 'string') return;
    if (seen.has(id)) add(`${pointer}/qualifiers/${index}/property/id`, 'out_of_range');
    seen.add(id);
    if (!concrete(part)) add(`${pointer}/qualifiers/${index}/value`, 'required');
  });
  if (
    property === device &&
    [
      'rezics:gameDeviceName',
      'rezics:gameTestSource',
      'rezics:gameTestResult',
      'schema:softwareVersion',
      'rezics:gameRequirementOperatingSystem',
      'rezics:gameRequirementGraphics',
      'rezics:gameController',
      'schema:datePublished',
      'schema:endDate',
    ].some((id) => !seen.has(id))
  )
    add(`${pointer}/qualifiers`, 'required');
  if (
    !Array.isArray(statement.references) ||
    !statement.references.some((reference) => {
      const parts = record(reference)?.parts;
      return Array.isArray(parts) && parts.some((part) => concrete(record(part)));
    })
  )
    add(`${pointer}/references`, 'required');
}
