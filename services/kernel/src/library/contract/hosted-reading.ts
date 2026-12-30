/** Owner-private hosted Book checkpoint vocabulary. Library stores exact addresses;
 * Content supplies current disclosure without transferring document bytes to list pages. */

export type HostedReadingDocumentPosition = Readonly<{
  blockId: string;
  offset: number;
}>;

type HostedTargetSelector = (
  | Readonly<{ targetDocumentId: string; targetPostId?: never }>
  | Readonly<{ targetPostId: string; targetDocumentId?: never }>
) &
  Readonly<{ targetRevisionId: string; targetSha256: string }>;

export type HostedChapterAddress = HostedTargetSelector &
  Readonly<{
    catalogueId: string;
    publicationRevisionId: string;
    occurrenceId: string;
    bodyLanguage?: string;
  }>;

/** Project the chapter explicitly. A narrower type alone would still forward private fields at runtime. */
export function hostedChapterAddress(source: HostedChapterAddress): HostedChapterAddress {
  if (Object.hasOwn(source, 'targetDocumentId') === Object.hasOwn(source, 'targetPostId'))
    throw new TypeError('Expected one chapter source');
  return {
    catalogueId: source.catalogueId,
    publicationRevisionId: source.publicationRevisionId,
    occurrenceId: source.occurrenceId,
    ...(source.bodyLanguage === undefined ? {} : { bodyLanguage: source.bodyLanguage }),
    ...('targetDocumentId' in source
      ? { targetDocumentId: source.targetDocumentId }
      : { targetPostId: source.targetPostId }),
    targetRevisionId: source.targetRevisionId,
    targetSha256: source.targetSha256,
  };
}

// Reject a whole checkpoint or save command even when passed through a structurally compatible variable.
type ChapterRequest = HostedChapterAddress & Readonly<{ documentPosition?: never; expectedRevision?: never }>;
type HostedChapterSelection = ChapterRequest & Readonly<{ subjectId: string }>;

export type HostedReadingAddress = HostedChapterAddress &
  Readonly<{ documentPosition: HostedReadingDocumentPosition | null }>;

/** Save selection binds the exact Subject that the owner selected the catalogue for.
 * Subject identity is admission context and is not part of the stored address. */
export type HostedReadingSelection = HostedReadingAddress & Readonly<{ subjectId: string }>;

/** Immutable chapter source of an explicit Progress session. It carries no reading position. */
export type HostedProgressSource = HostedChapterAddress;

export type HostedReadingChapterTarget =
  | Readonly<{ catalogueId: string; documentId: string; revisionId: string; sha256: string }>
  | Readonly<{ threadId: string; postId: string; revisionId: string; sha256: string }>;

/** Compare immutable coordinates, keeping publication and source namespaces distinct. */
export function sameHostedChapter(left: HostedChapterAddress, right: HostedChapterAddress): boolean {
  return (
    left.catalogueId === right.catalogueId &&
    left.publicationRevisionId === right.publicationRevisionId &&
    left.occurrenceId === right.occurrenceId &&
    left.bodyLanguage === right.bodyLanguage &&
    left.targetRevisionId === right.targetRevisionId &&
    left.targetSha256 === right.targetSha256 &&
    ('targetDocumentId' in left
      ? !('targetPostId' in left) && !('targetPostId' in right) && left.targetDocumentId === right.targetDocumentId
      : !('targetDocumentId' in right) && left.targetPostId === right.targetPostId)
  );
}

/** A manuscript chapter must be a child of this Book, even if another Book shares its route. */
export function matchesHostedReadingTarget(address: HostedChapterAddress, target: HostedReadingChapterTarget): boolean {
  if (target.revisionId !== address.targetRevisionId || target.sha256 !== address.targetSha256) return false;
  if ('targetDocumentId' in address)
    return (
      !('targetPostId' in address) &&
      'documentId' in target &&
      !('threadId' in target) &&
      !('postId' in target) &&
      target.catalogueId === address.catalogueId &&
      target.documentId !== address.catalogueId &&
      target.documentId === address.targetDocumentId
    );
  return (
    'postId' in target &&
    !('catalogueId' in target) &&
    !('documentId' in target) &&
    typeof target.threadId === 'string' &&
    target.postId === address.targetPostId
  );
}

export type HostedReadingDocument = Readonly<{
  encoding: 'base64';
  canonicalBytes: string;
  sha256: string;
  authorId: string;
  byline?: Readonly<{ subjectId?: string; label: string }>;
  licence: string;
}>;

export type HostedReadingMetadata =
  | Readonly<{
      availability: 'available';
      occurrenceId: string;
      parentId: string | null;
      position: number;
      kind: 'chapter';
      title: string;
      bodyLanguage?: string;
      target: HostedReadingChapterTarget;
    }>
  | Readonly<{
      availability: 'unavailable';
      occurrenceId: string;
      kind: 'chapter' | 'part' | 'unknown';
    }>;

export type HostedReadingResume =
  | (Extract<HostedReadingMetadata, { availability: 'available' }> & Readonly<{ document: HostedReadingDocument }>)
  | Extract<HostedReadingMetadata, { availability: 'unavailable' }>;

export type HostedReadingValidation =
  | Readonly<{ ok: true; address: HostedChapterAddress }>
  | Readonly<{ ok: false; reason: 'not_found' | 'invalid_selection' | 'unavailable' }>;

export type HostedCurrentChapter = HostedTargetSelector &
  Readonly<{
    occurrenceId: string;
    releaseRevisionId: string;
    title: string;
    language: string | null;
  }>;

/** Content validates save selections, projects exact current metadata for owner pages,
 * and rechecks current Access before exact resume. Private facts grant no read access. */
export type HostedReadingPort = Readonly<{
  /** Resolve a current publication by Subject, catalogue and occurrence, without reading chapter bytes. */
  readCurrentChapter?(
    actor: unknown,
    reference: Readonly<{
      subjectId: string;
      catalogueId: string;
      occurrenceId: string;
      languages?: readonly string[];
    }>,
    deadline: number,
  ): Promise<HostedCurrentChapter | null>;
  validateSelection(
    actor: unknown,
    selection: HostedChapterSelection,
    deadline: number,
  ): Promise<HostedReadingValidation>;
  validateMetadataSelection?(
    actor: unknown,
    selection: HostedChapterSelection,
    deadline: number,
  ): Promise<HostedReadingValidation>;
  readMetadata(actor: unknown, address: ChapterRequest, deadline: number): Promise<HostedReadingMetadata>;
  resolveExact(actor: unknown, address: ChapterRequest, deadline: number): Promise<HostedReadingResume>;
}>;

export type HostedReadingSavedView = Readonly<{
  state: 'saved';
  subjectId: string;
  revision: string;
  address: HostedReadingAddress;
  resume: HostedReadingResume;
}>;

/** '0' before the first save. A cleared checkpoint retains the revision of its clear. */
export type HostedReadingNoneView = Readonly<{ state: 'none'; subjectId: string; revision: string }>;

export type HostedReadingView = HostedReadingSavedView | HostedReadingNoneView;

export type HostedReadingSavedMetadataView = Readonly<{
  state: 'saved';
  subjectId: string;
  revision: string;
  address: HostedReadingAddress;
  metadata: HostedReadingMetadata;
}>;

export type HostedReadingMetadataView = HostedReadingSavedMetadataView | HostedReadingNoneView;

export type HostedReadingListQuery = Readonly<{
  limit?: number;
  cursor?: string;
}>;

export type HostedReadingCheckpoint = Readonly<{
  subjectId: string;
  revision: string;
  address: HostedReadingAddress;
  activityAt: string;
  metadata: HostedReadingMetadata;
}>;

export type HostedReadingListView = Readonly<{
  items: readonly HostedReadingCheckpoint[];
  nextCursor: string | null;
}>;

export type HostedReadingSaveInput = HostedReadingSelection & Readonly<{ expectedRevision: string }>;

export type HostedReadingClearInput = Readonly<{
  subjectId: string;
  expectedRevision: string;
}>;

export type HostedReadingSaveResult = Readonly<{
  subjectId: string;
  revision: string;
  address: HostedReadingAddress;
}>;

export type HostedReadingClearResult = Readonly<{
  subjectId: string;
  cleared: true;
}>;

export const HOSTED_READING_LIST_LIMIT = 20;
export const HOSTED_READING_POSITION_BLOCK_MAX = 128;
export const HOSTED_READING_POSITION_OFFSET_MAX = 2 * 1024 * 1024;
export const HOSTED_READING_CHANGED_EVENT = 'com.rezics.library.hosted-reading.changed.v1';
