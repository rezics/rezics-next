import type { QuestionGrain } from './question-authoring.ts';

export type RatingQuestionView = {
  id: string;
  revision: number;
  label: string;
  grain: QuestionGrain;
  scale: { min: number; max: number; displayStep: number };
  realmId?: string;
  meaning?: string;
  canonicalLabel?: string;
  labelRevision?: number;
  lifecycle?: { state: 'active' | 'retired'; revision: number };
};

/** Realm definitions add explicit provenance and meaning. Only realmId selects a Realm. */
export function ratingQuestionView(row: {
  id: string;
  revision: number;
  label: string;
  grain: string;
  minimumUnits: number;
  maximumUnits: number;
  stepUnits: number;
  realmId?: string | null;
  meaning?: string | null;
  presentationLabel?: string | null;
  labelRevision?: number | null;
  lifecycleState?: string | null;
  lifecycleRevision?: number | null;
}): RatingQuestionView {
  const grain = row.grain;
  if (grain !== 'work' && grain !== 'release' && grain !== 'episode' && grain !== 'character')
    throw new Error('Unknown rating question grain');
  const lifecycleState = row.lifecycleState ?? 'active';
  if (lifecycleState !== 'active' && lifecycleState !== 'retired')
    throw new Error('Unknown rating question lifecycle state');
  return {
    id: row.id,
    revision: row.revision,
    label: row.presentationLabel ?? row.label,
    grain,
    scale: { min: row.minimumUnits, max: row.maximumUnits, displayStep: row.stepUnits },
    ...(row.realmId == null
      ? {}
      : {
          realmId: row.realmId,
          meaning: row.meaning!,
          canonicalLabel: row.label,
          labelRevision: row.labelRevision ?? 1,
          lifecycle: {
            state: lifecycleState,
            revision: row.lifecycleRevision ?? 1,
          },
        }),
  };
}

/** Display labels can change without changing the measurement. */
export function ratingQuestionIdentity(question: {
  revision: number;
  grain: string;
  minimumUnits: number;
  maximumUnits: number;
  stepUnits: number;
}): string {
  return JSON.stringify([
    question.revision,
    question.grain,
    question.minimumUnits,
    question.maximumUnits,
    question.stepUnits,
  ]);
}
