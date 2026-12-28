import type { ReactNode } from 'react';
import { canSaveCounts, stageCountEstimate } from './book-counts';
import type { EditorRead } from './statement-editor-contract';
import type { FactDraft, FactsCurrent } from './subject-facts';

export type CountSuggestion = {
  draft: FactDraft;
  verify: (current: FactsCurrent) => Promise<boolean>;
  note: ReactNode;
  stale: ReactNode;
};

/** Stage a comparison for the chosen entry. The reader retains the live opening and verifies it before submission. */
export function stageOpeningCount(read: EditorRead, id: string, type: string, property: string, amount: number) {
  if (!read.ok || read.public.subject.id !== id || read.public.subject.type !== type || !canSaveCounts(read))
    return null;
  return stageCountEstimate(read, property, amount);
}
