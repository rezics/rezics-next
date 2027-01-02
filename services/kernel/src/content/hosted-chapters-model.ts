import type { ContentReadDependencies } from './reads.ts';

export type HostedDependencies = ContentReadDependencies;
export type HostedCommandContext = Readonly<{ idempotencyKey: string; deadline: number; requestId: string }>;
/** The outline records an exact source revision. It never owns the bytes. */
export type HostedChapterLanguages = Readonly<{
  /** First binding in this uninterrupted lifetime of the occurrence. */
  draftStart: string;
  version: string;
  defaultLanguage: string | null;
  namespaceId?: string;
}>;
export type HostedPostTarget = Readonly<{
  threadId: string;
  postId: string;
  revisionId: string;
  sha256: string;
}>;
export type HostedDocumentTarget = Readonly<{
  catalogueId: string;
  documentId: string;
  revisionId: string;
  sha256: string;
}>;
export type HostedChapterTarget = HostedPostTarget | HostedDocumentTarget;
export type HostedChapterRole = 'main' | 'bonus';
type PlacementBase = Readonly<{
  occurrenceId: string;
  parentId: string | null;
  position: number;
  title: string;
}>;
export type HostedPlacement = PlacementBase &
  (
    | Readonly<{ kind: 'part'; target?: never }>
    | Readonly<{
        kind: 'chapter';
        target: HostedChapterTarget;
        chapterRole?: HostedChapterRole;
        bodyLanguages?: HostedChapterLanguages;
      }>
  );
export type OrderedHostedPlacement = HostedPlacement & Readonly<{ ordinal: number }>;
export type HostedStructureInput = Readonly<{ placements: readonly HostedPlacement[] }>;
export type HostedCreateInput = HostedStructureInput & Readonly<{ postId: string; threadId: string }>;
export type HostedReviseInput = HostedStructureInput & Readonly<{ expectedRevisionId: string }>;
/** One bounded root chapter append against an exact structure head. */
export type HostedRootAppendInput = Readonly<{
  expectedRevisionId: string;
  occurrenceId: string;
  title: string;
  target: HostedChapterTarget;
  chapterRole?: HostedChapterRole;
}>;
/** Insert one new stable occurrence at a parent/before anchor on the expected draft. */
export type HostedDraftPointInsertInput = Readonly<{
  expectedRevisionId: string;
  occurrenceId: string;
  parentId: string | null;
  beforeOccurrenceId: string | null;
  title: string;
  placement:
    | Readonly<{ kind: 'part' }>
    | Readonly<{ kind: 'chapter'; target: HostedChapterTarget; chapterRole?: HostedChapterRole }>;
}>;
/** Remove one occurrence and its stored subtree from the expected draft. */
export type HostedDraftPointRemoveInput = Readonly<{
  expectedRevisionId: string;
  occurrenceId: string;
}>;
/** Change one existing point's title and pin its explicit exact target state. Parts use null. */
export type HostedDraftPointUpdateInput = Readonly<{
  expectedRevisionId: string;
  occurrenceId: string;
  title: string;
  target: HostedChapterTarget | null;
  chapterRole?: HostedChapterRole | null;
}>;
export type HostedPublishInput = Readonly<{
  gamebookEntryId?: string;
  expectedRevisionId: string;
  expectedPublicationId: string | null;
  occurrenceIds: readonly string[];
}>;
export type HostedCommandValue = Readonly<{
  catalogueId: string;
  revisionId: string;
}>;
export type HostedRevisionView = Readonly<{
  catalogueId: string;
  revisionId: string;
  kind: 'structure' | 'publication';
  sourceRevisionId: string | null;
}>;
export type HostedOccurrenceView = Readonly<{
  occurrenceId: string;
  parentId: string | null;
  position: number;
}> &
  (
    | Readonly<{ availability: 'unavailable'; kind: 'part' | 'chapter' }>
    | Readonly<{ availability: 'available'; kind: 'part'; title: string; target: null }>
    | Readonly<{
        availability: 'available';
        kind: 'chapter';
        title: string;
        target: HostedChapterTarget;
        selectedLanguage?: string | null;
        /** Only the private author outline returns the occurrence's serial role. */
        chapterRole?: HostedChapterRole;
      }>
  );
export type HostedReadSelection = Readonly<{
  revisionId?: string;
  kind?: 'structure' | 'publication';
  language?: string;
  preferredLanguages?: string;
}>;
/** Same-home retains its original identity; all-homes states whether the native
 * locator census and this author's outstanding source projections are complete. */
export type HostedOwnerInventoryScope = Readonly<{
  kind: 'same-home' | 'all-homes';
  route: number;
  crossHome: 'unavailable' | 'partial' | 'complete';
}>;
export type HostedOwnerInventoryInput = Readonly<{
  scope?: 'same-home' | 'all-homes';
  limit?: number;
  cursor?: string;
}>;
type HostedOwnerAddress = Readonly<{
  catalogueId: string;
  createdAt: string;
  headRevisionId: string;
  publicationId: string | null;
}>;
export type HostedOwnerInventoryEntry = HostedOwnerAddress &
  (
    | Readonly<{
        threadId: string;
        postRevisionId: string;
        postVisibility: 'draft' | 'published' | 'protected';
        /** Only opening Posts have a Thread title. */
        title?: string;
      }>
    | Readonly<{
        threadId: null;
        documentRevisionId: string;
        publishedRevisionId?: string;
        openingChanged?: boolean;
        visibility: 'draft' | 'published';
        title: string;
      }>
  );
export type HostedOwnerInventoryView = Readonly<{
  scope: HostedOwnerInventoryScope;
  viewer: Readonly<{ accountId: string; authnEpoch: number }>;
  items: readonly HostedOwnerInventoryEntry[];
  nextCursor: string | null;
}>;
export class HostedOwnerInventoryUnavailableError extends Error {
  constructor() {
    super('Cross-home hosted catalogue inventory is unavailable');
    this.name = 'HostedOwnerInventoryUnavailableError';
  }
}
export type HostedChildrenInput = HostedReadSelection &
  Readonly<{
    parentId?: string;
    around?: string;
    outlineWindow?: '1' | 'last';
    limit?: number;
    cursor?: string;
  }>;
export type HostedNavigationInput = HostedReadSelection &
  Readonly<{
    occurrenceId: string;
    direction: 'previous' | 'next';
    limit?: number;
    cursor?: string;
  }>;
export type HostedChapterWindowInput = Readonly<{
  revisionId: string;
  around?: string;
  fromChapter?: number;
  throughChapter?: number;
  search?: string;
}>;
export type HostedPageView = HostedRevisionView &
  Readonly<{
    items: readonly HostedOccurrenceView[];
    originChapter?: number;
    previousCursor?: string | null;
    nextCursor: string | null;
  }>;
export type HostedByline = Readonly<{ subjectId?: string; label: string }>;
export type HostedResolutionView = HostedRevisionView &
  Readonly<{
    occurrence: HostedOccurrenceView;
    document: Readonly<{
      encoding: 'base64';
      canonicalBytes: string;
      sha256: string;
      /** Public attribution key. For a pen name this is the credited Subject, never its manager. */
      authorId: string;
      byline?: HostedByline;
      licence: string;
      subjectIds?: string[];
    }> | null;
  }>;
export class InvalidHostedCursorError extends Error {
  constructor() {
    super('Invalid hosted catalogue cursor');
    this.name = 'InvalidHostedCursorError';
  }
}
export class InvalidHostedStructureError extends Error {
  constructor(message = 'Invalid hosted structure') {
    super(message);
    this.name = 'InvalidHostedStructureError';
  }
}
