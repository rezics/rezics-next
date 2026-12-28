import type { ReadingChoicePage, ReadingSelection, ReadingTaste } from '@rezics/client/reading-choice';
import type { SourceCapabilities } from './source';

export type ChoiceStart = 'shelf' | 'next' | 'catalogue';
export type PickWindow =
  | { kind: 'page'; page: ReadingChoicePage }
  | { kind: 'retry'; after: number }
  | { kind: 'unavailable' };
export type AddChoice = { subjectId: string; revision: number; idempotencyKey: string };
export type ChoicePort = {
  viewer: string | null;
  capabilities: SourceCapabilities;
  current: () => boolean;
  load: (selection: ReadingSelection, signal: AbortSignal) => Promise<PickWindow>;
  taste?: (year: number, signal: AbortSignal) => Promise<ReadingTaste>;
  readQueue?: (signal: AbortSignal) => Promise<number | null>;
  add?: (choice: AddChoice) => Promise<'saved' | 'changed' | 'unknown'>;
};
