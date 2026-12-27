import type { DocumentSnapshot } from '@rezics/document';

export const memoPortableVersion = 'rezics-memos-v1';
export const memoPortableLimit = 10;
export const memoPortableBytes = 8 * 1024 * 1024;

/** A private copy of one saved head. Subject slots and their resolved previews never travel. */
export type PortableMemo = {
  memoId: string;
  revisionId: string;
  versionId: string;
  createdAt: string;
  originalCapturedAt?: string;
  savedAt: string;
  pinned: boolean;
  tags: string[];
  body: DocumentSnapshot;
};

export type PortableMemos = { version: typeof memoPortableVersion; memos: PortableMemo[] };
