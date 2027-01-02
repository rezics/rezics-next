import { libraryEntryStateWrite, type LibraryChangeInput, type PersonalLibraryEntry } from './entries-read';
import type { LibraryStateChoice } from '../profiles';
import type { ShelfWorkContext } from './shelf-work-context/context';
import type { SubjectLabelMutationInput } from '../subject-labels.ts';

export const shelfSelectionLimit = 100;
export type ShelfStateIntent = LibraryChangeInput & { revision: number };
export type ShelfSelectionCandidate = Pick<PersonalLibraryEntry, 'subjectId' | 'stateOptions'> & {
  subject: { id: string; type?: string } | null;
};
export type ShelfRemovalIdentity = Pick<PersonalLibraryEntry, 'subjectId' | 'revision' | 'incarnationId' | 'removeKey'>;

/** A label command retains its original input and the entry identity, independently of entry-state keys. */
export type ShelfLabelIntent = {
  input: Extract<SubjectLabelMutationInput, { intent: 'assign' | 'unassign' | 'restore' }>;
  operationId: string;
  labelName: string;
  entry: Pick<PersonalLibraryEntry, 'subjectId' | 'revision' | 'incarnationId' | 'changeKey' | 'removeKey'>;
};
export type ShelfLabelOutcome = {
  subjectId: string;
  title: string;
  context?: ShelfWorkContext | null | undefined;
  undo?: ShelfLabelIntent;
  currentLabelName?: string;
  status:
    | 'restored'
    | 'present'
    | 'assigned'
    | 'removed'
    | 'unchanged'
    | 'invalid'
    | 'conflicted'
    | 'failed'
    | 'unknown'
    | 'not-attempted';
  reason?:
    | 'capacity'
    | 'closed'
    | 'signed-out'
    | 'unavailable'
    | 'restore-stale'
    | 'restore-occupied'
    | 'restore-expired'
    | 'restore-capacity';
};

export function matchesShelfLabelIntent(
  entry: ShelfLabelIntent['entry'],
  intent: Pick<ShelfLabelIntent, 'input' | 'entry'>,
): boolean {
  return (
    entry.subjectId === intent.input.subjectId &&
    entry.subjectId === intent.entry.subjectId &&
    entry.revision === intent.entry.revision &&
    entry.incarnationId === intent.entry.incarnationId &&
    entry.changeKey === intent.entry.changeKey &&
    entry.removeKey === intent.entry.removeKey
  );
}

/** A removal review is bound to the exact loaded entry, including a recreated incarnation. */
export function shelfRemovalSelectionSignature(entries: readonly ShelfRemovalIdentity[]): string {
  return JSON.stringify(
    entries.map(({ subjectId, revision, incarnationId, removeKey }) => [
      subjectId,
      revision,
      incarnationId ?? null,
      removeKey,
    ]),
  );
}

export function selectableEntry(entry: ShelfSelectionCandidate): boolean {
  return entry.subject !== null && !!entry.stateOptions?.some((option) => libraryEntryStateWrite(option.id));
}

// Different media may use different verbs for the same declared ID and role.
export function commonShelfStates(entries: readonly ShelfSelectionCandidate[]): LibraryStateChoice[] {
  if (!entries.length || entries.some((entry) => !selectableEntry(entry))) return [];
  const mixed = entries.some((entry) => entry.subject?.type !== entries[0]!.subject?.type);
  return (entries[0]!.stateOptions ?? []).flatMap((choice, index, choices) => {
    if (!libraryEntryStateWrite(choice.id) || choices.findIndex((option) => option.id === choice.id) !== index)
      return [];
    const shared = choice.sharedLabel;
    let exact = true;
    let compatible = mixed && !!shared;
    for (const entry of entries) {
      const matches = entry.stateOptions?.filter((option) => option.id === choice.id);
      if (!matches?.length) return [];
      for (const { label, sharedLabel } of matches) {
        if (label.text !== choice.label.text || label.lang !== choice.label.lang) exact = false;
        if (!shared || !sharedLabel || sharedLabel.text !== shared.text || sharedLabel.lang !== shared.lang)
          compatible = false;
      }
    }
    if (exact) return [choice];
    return compatible && shared ? [{ id: choice.id, label: shared }] : [];
  });
}

export function shelfStateIntent(entry: PersonalLibraryEntry, state: string): ShelfStateIntent | undefined {
  const writable = libraryEntryStateWrite(state);
  // Immediate shelf edits must never save a public status. The full editor reviews that change.
  if (
    entry.audience !== 'private' ||
    !writable ||
    !selectableEntry(entry) ||
    !entry.stateOptions?.some((option) => option.id === writable)
  )
    return undefined;
  return {
    subjectId: entry.subjectId,
    state: writable,
    revision: entry.revision,
    ...(entry.incarnationId === undefined ? {} : { incarnationId: entry.incarnationId }),
    idempotencyKey: entry.changeKey,
  };
}

/** A retained unknown command belongs only to the exact row from which it was captured. */
export function matchesShelfIntent(entry: PersonalLibraryEntry, intent: ShelfStateIntent): boolean {
  return (
    entry.subjectId === intent.subjectId &&
    entry.revision === intent.revision &&
    entry.incarnationId === intent.incarnationId &&
    entry.changeKey === intent.idempotencyKey
  );
}
