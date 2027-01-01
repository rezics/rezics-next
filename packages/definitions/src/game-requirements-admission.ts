import type { Violation } from './validate.ts';

const device = 'rezics:gameDeviceTest';
const access = 'rezics:gameAccessStage';
const tiers = new Set([
  device,
  access,
  'rezics:gameMinimumSystemRequirements',
  'rezics:gameRecommendedSystemRequirements',
]);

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
  if (property !== access && !qualifiers.length) add(`${pointer}/qualifiers`, 'required');
  qualifiers.forEach((raw, index) => {
    const part = record(raw);
    const id = record(part?.property)?.id;
    if (typeof id !== 'string') return;
    if (seen.has(id)) add(`${pointer}/qualifiers/${index}/property/id`, 'out_of_range');
    seen.add(id);
    if (!concrete(part)) add(`${pointer}/qualifiers/${index}/value`, 'required');
  });
  if (property === access) {
    const stage = record(statement.value)?.content;
    if (stage === 'playtest') {
      if (!seen.has('schema:endDate') || !seen.has('rezics:gameEligibility')) add(`${pointer}/qualifiers`, 'required');
      if (seen.has('rezics:gameApplicationUrl') && !seen.has('rezics:gameApplicationsThrough'))
        add(`${pointer}/qualifiers`, 'required');
    } else if (seen.has('rezics:gameApplicationUrl') || seen.has('rezics:gameApplicationsThrough')) {
      add(`${pointer}/qualifiers`, 'out_of_range');
    }
  }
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
