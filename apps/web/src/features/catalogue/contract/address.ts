export const catalogueUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function classificationHandoffSearch(input: Record<string, unknown>): string | undefined {
  return typeof input.classificationHandoff === 'string' && catalogueUuid.test(input.classificationHandoff)
    ? input.classificationHandoff
    : undefined;
}
