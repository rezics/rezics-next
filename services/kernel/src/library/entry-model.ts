import type { CopyConditionFacts } from './copy-condition.ts';
import type { CopyPurchase } from './contract/index.ts';

export type EntryAudience = 'private' | 'public';
export type EntryState = string;
export type CopyStatus = string;

/** Database projection for one account's entry on a subject. */
export type EntryRow = {
  route: number;
  accountId: string;
  subjectId: string;
  requestedSubjectId: string | null;
  incarnationId: string | null;
  state: string;
  audience?: EntryAudience;
  revision: number;
  createdAt: string;
  updatedAt: string;
  transactionId: string;
};

/** Private view of one library entry. State changes only through a revision compare-and-swap. */
export type Entry = Omit<EntryRow, 'route' | 'state' | 'incarnationId'> & {
  state: EntryState;
  incarnationId?: string | null;
};

export type EntryDraft = {
  accountId: string;
  subjectId: string;
  requestedSubjectId: string | null;
  state: EntryState;
  audience?: EntryAudience;
};

export type EntryPage = {
  after: { updatedAt: string; subjectId: string } | null;
  state: EntryState | null;
  limit: number;
};

/** Database projection for one holding. Subject is not unique: one edition may have many copies. */
export type CopyRow = {
  route: number;
  copyId: string;
  kind: string;
  accountId: string;
  subjectId: string;
  status: string;
  platformId?: string | null;
  externalItemId?: string | null;
  platformAccount?: string | null;
  location: string | null;
  source: string | null;
  /** The owner's answer for this exact copy. A source or acquisition date supplies no answer. */
  purchase: CopyPurchase;
  acquiredOn: string | null;
  disposedOn: string | null;
  note: string | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
  transactionId: string;
};

/** Private view of one copy. `id` is the copy id. */
export type Copy = Omit<CopyRow, 'route' | 'copyId' | 'status'> & {
  id: string;
  status: CopyStatus;
  conditionFacts?: CopyConditionFacts;
};

export type CopyDraft = {
  id: string;
  accountId: string;
  subjectId: string;
  status: CopyStatus;
  platformId?: string | null;
  externalItemId?: string | null;
  platformAccount?: string | null;
  location: string | null;
  source: string | null;
  purchase: CopyPurchase;
  acquiredOn: string | null;
  disposedOn: string | null;
  note: string | null;
  conditionFacts?: CopyConditionFacts;
};

export type CopyChanges = Omit<CopyDraft, 'id' | 'accountId' | 'subjectId'>;

export type CopyPage = {
  after: { createdAt: string; copyId: string } | null;
  limit: number;
};

export const MAX_LIBRARY_PAGE_SIZE = 100;

/** Original ordinary deletion receipt; replay never extends this deadline. */
export type EntryDeletion = { deletionId: string; revision: number; restoreUntil: string };
