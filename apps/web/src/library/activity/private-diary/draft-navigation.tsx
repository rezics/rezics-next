import type { JournalDraft } from '@rezics/progress';
import type { ReactNode } from 'react';
import {
  PublicationNoteDraftNavigation,
  usePublicationNoteDraftNavigation,
} from '../../publication-note-draft-navigation';

const journalFields = ['reflection', 'startDate', 'finishDate', 'assessment'] as const;
const viewingFields = ['finishDate', 'startDate', 'reflection', 'assessment'] as const;

export function journalEditorFields(viewing: boolean) {
  return viewing ? viewingFields : journalFields;
}

/** A deliberate Clear, empty reflection or incomplete date still counts, even before validation. */
export function selectedJournalFields(draft: JournalDraft, viewing = false) {
  return journalEditorFields(viewing).filter((field) => draft[field].kind !== 'untouched');
}

/** Reuse the Progress page's decision; isolated occurrence callers get the same boundary. */
export function PrivateJournalDraftNavigation({ children }: { children: ReactNode }) {
  return <PublicationNoteDraftNavigation messages="progress">{children}</PublicationNoteDraftNavigation>;
}

export function usePrivateJournalDraftNavigation(options: {
  identity: object;
  isCurrent: () => boolean;
  draft: JournalDraft;
  command: 'pending' | 'uncertain' | 'acknowledged' | null;
  discard: () => void;
}) {
  const dirty = selectedJournalFields(options.draft).length > 0;
  const state = () => ({
    active: options.isCurrent(),
    dirty: dirty || options.command !== null,
    locked: options.command === 'pending',
    journal: dirty || options.command ? (options.command ?? ('draft' as const)) : undefined,
  });
  usePublicationNoteDraftNavigation({
    identity: options.identity,
    state: state(),
    getState: state,
    // This callback owns only the caller's unsent fields. It never settles a native command.
    discard: options.discard,
  });
}
