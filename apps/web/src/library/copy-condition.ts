import {
  COPY_CONDITION_VALUES,
  type CopyConditionDisplay,
  type CopyConditionPatch,
  type CopyConditionValue,
} from '@rezics/client';
import { m } from '../paraglide/messages.js';

export const COPY_CONDITION_CLEAR = '__clear__';
export type CopyConditionDraft = { mediaCondition: string; packagingCondition: string };

const labels: Record<CopyConditionValue, () => string> = {
  unknown: () => m.library_copy_condition_unknown(),
  mint: () => m.library_copy_condition_mint(),
  near_mint: () => m.library_copy_condition_near_mint(),
  very_good_plus: () => m.library_copy_condition_very_good_plus(),
  very_good: () => m.library_copy_condition_very_good(),
  good: () => m.library_copy_condition_good(),
  fair: () => m.library_copy_condition_fair(),
  poor: () => m.library_copy_condition_poor(),
};

export function copyConditionChoices(values: readonly CopyConditionValue[] = COPY_CONDITION_VALUES) {
  return values.map((id) => ({ id, label: labels[id]() }));
}

export function copyConditionDisplayText(display: CopyConditionDisplay | undefined): string {
  if (!display || display.state === 'not_recorded') return m.library_copy_condition_not_recorded();
  if (display.state === 'unavailable') return m.library_copy_condition_unavailable();
  if (display.state === 'cleared') return m.library_copy_condition_cleared();
  return labels[display.id]();
}

export function copyConditionDraftOf(display: CopyConditionDisplay | undefined): string {
  if (!display || display.state === 'not_recorded' || display.state === 'unavailable') return '';
  if (display.state === 'cleared') return COPY_CONDITION_CLEAR;
  return display.id;
}

export function copyConditionOperand(value: string): CopyConditionValue | null | undefined {
  if (value === '') return undefined;
  if (value === COPY_CONDITION_CLEAR) return null;
  return COPY_CONDITION_VALUES.includes(value as CopyConditionValue) ? (value as CopyConditionValue) : undefined;
}

export function kindAdmitsCondition(condition: unknown): boolean {
  return condition === 'physical-v1';
}

/** An untouched observation keeps its original vocabulary and accepting release. */
export function copyConditionChanges(
  draft: CopyConditionDraft,
  baseline: CopyConditionDraft,
  editable: boolean,
): CopyConditionPatch {
  if (!editable) return {};
  const changed = (field: keyof CopyConditionDraft) =>
    draft[field] === baseline[field] ? undefined : copyConditionOperand(draft[field]);
  const mediaCondition = changed('mediaCondition');
  const packagingCondition = changed('packagingCondition');
  return {
    ...(mediaCondition === undefined ? {} : { mediaCondition }),
    ...(packagingCondition === undefined ? {} : { packagingCondition }),
  };
}

export function copyConditionWritten(
  previous: CopyConditionDisplay | undefined,
  value: CopyConditionValue | null | undefined,
): CopyConditionDisplay | undefined {
  if (value === undefined) return previous;
  if (value === null) return { state: 'cleared' };
  return { state: 'recorded', id: value, label: labels[value]() };
}
