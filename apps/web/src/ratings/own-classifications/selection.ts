import type { ClassificationKey } from './types';

export const OWN_CLASSIFICATIONS_PATH = '/library/classification-assessments';

export function classificationPair(key: ClassificationKey): string {
  return `${key.subjectId}:${key.associationId}`;
}

export function classificationSelection(key: ClassificationKey) {
  return { selectedSubjectId: key.subjectId, selectedAssociationId: key.associationId };
}
