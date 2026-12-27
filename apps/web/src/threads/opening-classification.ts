import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';

export type OpeningClassification = { policyRevision: number; choices: string[] };
const key = /^[0-9a-f]{8}-[0-9a-f]{4}-[47-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Carry the reviewed command exactly. Only the native publication can authorize a policy or value. */
export function openingClassification(input: object, publishing: boolean) {
  if (!('classification' in input)) return {};
  const selection = input.classification;
  if (
    !publishing ||
    ('placeId' in input && input.placeId === PAGE_GLOBAL_CONTEXT) ||
    !selection ||
    typeof selection !== 'object' ||
    Object.keys(selection).length !== 2 ||
    !('policyRevision' in selection) ||
    typeof selection.policyRevision !== 'number' ||
    !Number.isInteger(selection.policyRevision) ||
    selection.policyRevision < 0 ||
    selection.policyRevision > 2147483647 ||
    !('choices' in selection) ||
    !Array.isArray(selection.choices) ||
    selection.choices.length > 32 ||
    new Set(selection.choices).size !== selection.choices.length ||
    !Array.from(selection.choices).every((value) => typeof value === 'string' && key.test(value))
  )
    throw new Error('Invalid opening classification');
  return { classification: { policyRevision: selection.policyRevision, choices: [...selection.choices] as string[] } };
}
