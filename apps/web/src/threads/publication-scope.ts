export type PublicationScope = { placeId: string };
export type SubjectPublicationScope = PublicationScope & { subjectId: string };
export type OpeningClassification = { policyRevision: number; choices: string[] };

export const discussionSubjectLimit = 128;

const scopeId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export function isPublicationScopeId(value: unknown): value is string {
  return typeof value === 'string' && scopeId.test(value);
}
