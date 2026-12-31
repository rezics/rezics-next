import { GLOBAL, QUESTION } from './question-ids';
import type { RatingQuestion } from './question-contract';

export type WorkRatingAssignments = { press?: Record<string, unknown>; questions?: Record<string, unknown> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function workRealmId(value: unknown): string | null {
  return typeof value === 'string' && uuid.test(value) && value !== GLOBAL ? value : null;
}

export function workRatingAssignments(raw: string | undefined): WorkRatingAssignments {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

/** The composer defaults to this question. The work comparison always requests the standard question too. */
export function primaryWorkQuestion(assignments: WorkRatingAssignments, realmId: string): string | null {
  const assigned = assignments.questions?.[realmId];
  if (assigned === undefined) return QUESTION;
  return typeof assigned === 'string' && uuid.test(assigned) ? assigned : null;
}

/** Realm authoring uses literal integer units, even for a scale that resembles the standard one. */
export function activeRealmQuestion(question: RatingQuestion, realmId: string, grain: 'work' | 'release') {
  const { min, max, displayStep } = question.scale;
  return (
    question.id !== QUESTION &&
    question.grain === grain &&
    (grain !== 'release' || question.meaning !== undefined) &&
    question.realmId === realmId &&
    !!question.label.trim() &&
    (question.meaning === undefined || (typeof question.meaning === 'string' && !!question.meaning.trim())) &&
    question.lifecycle?.state === 'active' &&
    Number.isSafeInteger(question.lifecycle.revision) &&
    question.lifecycle.revision > 0 &&
    min >= 0 &&
    max <= 20 &&
    min < max &&
    displayStep > 0 &&
    [min, max, displayStep].every(Number.isSafeInteger) &&
    (max - min) % displayStep === 0
  );
}

export function activeWorkQuestion(question: RatingQuestion, realmId: string) {
  return activeRealmQuestion(question, realmId, 'work');
}

const releaseRatingTypes = ['bf:Instance', 'rezics:SoftwareRelease', 'wd:Q20631656', 'rezics:GameEdition'] as const;
export type ReleaseRatingType = (typeof releaseRatingTypes)[number];

export function releaseRatingType(type: unknown): type is ReleaseRatingType {
  return releaseRatingTypes.some((candidate) => candidate === type);
}
