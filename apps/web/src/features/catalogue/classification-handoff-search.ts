export const classificationHandoffUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Recognize the route token without reading the tab's stored draft. */
export function classificationHandoffSearch(input: Record<string, unknown>): string | undefined {
  return typeof input.classificationHandoff === 'string' && classificationHandoffUuid.test(input.classificationHandoff)
    ? input.classificationHandoff
    : undefined;
}
