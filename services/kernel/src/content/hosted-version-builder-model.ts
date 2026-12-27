import type { HostedChapterTarget } from './hosted-chapters-model.ts';
import type {
  VersionedOutlineSequenceReadWriteSet,
  VersionedOutlineSequenceWork,
} from './versioned-outline-sequence.ts';

export const HOSTED_VERSION_BUILDER_PAGE_MAX = 20;

export type HostedVersionBuilderAncestor = Readonly<{
  occurrenceId: string;
  childSiblingRootId: string | null;
  nextChildPosition: number;
}>;

/** Sequence roots and the active source path across publication pages. */
export type HostedVersionBuilderSequenceState = Readonly<{
  rootSiblingRootId: string | null;
  preorderRootId: string | null;
  chapterRootId: string | null;
  rootNextPosition: number;
  activeAncestors: readonly HostedVersionBuilderAncestor[];
}>;

type HostedVersionBuilderSequenceEntryBase<Address> = Readonly<{
  address: Address;
  occurrenceId: string;
  parentId: string | null;
  position: number;
  ordinal: number;
}>;

/** Source-specific addresses are carried through the shared outline application untouched. */
export type HostedVersionBuilderSequenceItem<Address> = HostedVersionBuilderSequenceEntryBase<Address> &
  (
    | Readonly<{ availability: 'unavailable'; kind: 'part' }>
    | Readonly<{ availability: 'available'; kind: 'part'; title: string }>
    | Readonly<{ availability: 'unavailable'; kind: 'chapter' }>
    | Readonly<{ availability: 'available'; kind: 'chapter'; title: string; target: HostedChapterTarget }>
  );

export type HostedVersionBuilderSequencePointFact<Address> = Readonly<{
  sourceOrdinal: number;
  address: Address;
  occurrenceId: string;
  parentId: string | null;
  position: number;
  kind: 'part' | 'chapter';
  title: string | null;
  target: HostedChapterTarget | null;
}>;

export type HostedVersionBuilderSiblingRootChange = Readonly<{
  parentId: string | null;
  rootId: string;
  nextPosition: number;
}>;

export type HostedVersionBuilderIndexes = Readonly<{
  siblings: VersionedOutlineSequenceReadWriteSet<string>;
  preorder: VersionedOutlineSequenceReadWriteSet<string>;
  chapters: VersionedOutlineSequenceReadWriteSet<string>;
}>;

export type HostedVersionBuilderLogicalWork = Readonly<{
  siblings: VersionedOutlineSequenceWork;
  preorder: VersionedOutlineSequenceWork;
  chapters: VersionedOutlineSequenceWork;
  pointFactsWritten: number;
  siblingRootsChanged: number;
}>;

export type HostedVersionBuilderSequenceApplication<Address> = Readonly<{
  state: HostedVersionBuilderSequenceState;
  pointFacts: readonly HostedVersionBuilderSequencePointFact<Address>[];
  siblingRootChanges: readonly HostedVersionBuilderSiblingRootChange[];
  logicalWork: HostedVersionBuilderLogicalWork;
}>;

type HostedVersionBuilderErrorCode = 'invalid-page' | 'invalid-tree';

export class HostedVersionBuilderError extends Error {
  constructor(
    readonly code: HostedVersionBuilderErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'HostedVersionBuilderError';
  }
}
