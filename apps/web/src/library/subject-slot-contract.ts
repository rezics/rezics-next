import type { LibraryStateChoice, LibraryStateRole } from './profiles';
import type {
  LibraryEntryStateRead,
  LibraryEntryStateWrite,
  LibraryRestoreReceipt,
  LibraryRestoreResult,
} from './shelf/entries-read';
import type { ChooserCollectionRow, ExactPublicCount, PublicCollectionRow } from './subject-collection-journey/model';
import type { SubjectLabel } from './subject-label-results';
import type { SubjectLibraryReadProvenance } from './subject-slot';

export type SubjectSlotEntry = {
  subjectId: string;
  audience?: 'private' | 'public';
  state: LibraryEntryStateRead;
  revision: number;
  updatedAt?: string;
  incarnationId?: string | null | undefined;
};

export type SubjectLibrarySlotResult =
  | 'added'
  | 'saved'
  | 'cleared'
  | 'collection-full'
  | 'destination-changed'
  | 'conflict'
  | 'closed'
  | 'unsupported_library_profile'
  | 'unavailable'
  | 'dynamic'
  | 'label-capacity'
  | 'label-restore-stale'
  | 'label-restore-expired'
  | 'label-restore-occupied'
  | 'label-restore-capacity'
  | 'label-removed';
export type SubjectLabelUndo = { labelId: string; assignmentId: string; revision: number };

type SubjectStateChoice = LibraryStateChoice & { role?: LibraryStateRole };
export type SubjectLibrarySlotData = {
  provenance?: SubjectLibraryReadProvenance;
  session: 'signed-in' | 'signed-out' | 'unavailable';
  csrfToken: string | null;
  labelCreateKey?: string;
  labelAssignKey?: string;
  labelUndoKey?: string;
  labelRemoveKeys?: Record<string, string>;
  entryAvailable: boolean;
  entry: SubjectSlotEntry | null;
  stateOptions?: SubjectStateChoice[];
  entryStateLabel?: string;
  publicCollections: PublicCollectionRow[] | null;
  publicCollectionsNext: string | null;
  publicCollectionsCount?: ExactPublicCount;
  collectionsLoaded: boolean;
  collections: ChooserCollectionRow[] | null;
  collectionsNext?: string | null;
  labels: SubjectLabel[] | null;
  labelUndo?: SubjectLabelUndo;
  labelResult?: SubjectLibrarySlotResult;
  result?: SubjectLibrarySlotResult;
  undo?: LibraryRestoreReceipt;
  restore?: LibraryRestoreResult;
};

export type SubjectLabelDocument = { data: SubjectLibrarySlotData; admitted: readonly string[] };

export type SubjectLibraryMutation = {
  subjectId: string;
  intent: 'entry' | 'member';
  expectedReader?: string;
  expectedCredential?: string;
  action?: 'save' | 'clear';
  exactSubject?: true;
  audience?: 'private' | 'public';
  state?: LibraryEntryStateWrite;
  revision?: number;
  incarnationId?: string | null;
  collectionId?: string;
  expectedVisibility?: NonNullable<ChooserCollectionRow['visibility']>;
  idempotencyKey: string;
};
export type SubjectLibraryMutationResponse = {
  result: SubjectLibrarySlotResult;
  addedMemberId?: string;
  entry?: SubjectSlotEntry | null;
  undo?: Omit<LibraryRestoreReceipt, 'subjectId'>;
};
