const referenceId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Edition and original image references accept UUID versions 1–8. Native returns also require lowercase. */
export function isEditionReferenceId(value: string): boolean {
  return referenceId.test(value);
}
