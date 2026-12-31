import type { OpeningClassification } from '../threads/publication-scope';
import type { DocumentSnapshot } from '@rezics/document';
import type { RichTextEditorProps } from '@rezics/editor';
import type { ComponentProps } from 'react';
import type { DocumentBody } from '../document-body';

/** View contracts, not native routes. The caller supplies current private admission on every operation. */
export type ExactDocument = Readonly<{
  postId: string;
  revisionId: string;
  sha256: string;
}>;
/** Book reviews preserve the manuscript's owning catalogue. Only Posts use the discussion editor. */
export type BookDocument =
  | ExactDocument
  | Readonly<{ catalogueId: string; documentId: string; revisionId: string; sha256: string }>;

export function sameBookSource(left: BookDocument, right: BookDocument): boolean {
  return 'documentId' in left
    ? 'documentId' in right && left.catalogueId === right.catalogueId && left.documentId === right.documentId
    : 'postId' in right && left.postId === right.postId;
}

export function sameBookDocument(left: BookDocument, right: BookDocument): boolean {
  return sameBookSource(left, right) && left.revisionId === right.revisionId && left.sha256 === right.sha256;
}

/** Native metadata projection. Post revisions carry no historical title. */
export type StudioRevisionHeader = Readonly<{
  exact: ExactDocument;
  savedAt: string;
}>;
export type StudioRevision = StudioRevisionHeader &
  Readonly<{
    title: string;
    body: DocumentSnapshot;
    mediaIds: readonly string[];
  }>;
export type StudioDocument = Readonly<{
  postId: string;
  title: string;
  destination?: Readonly<{ boardId: string; label: string }>;
  revisionId: string;
  updatedAt: string;
  state: 'draft' | 'published' | 'protected' | 'taken_down';
  openable?: boolean;
}>;
export type StudioSelection = Readonly<{
  revision: StudioRevision;
  visibility?: 'draft' | 'published' | 'protected' | 'taken_down';
  /** Exact native authoring context for account-owned discussion drafts. */
  native?: Readonly<{
    threadId: string;
    boardId: string;
    licence: string;
    subjectIds: readonly string[];
  }>;
  permissions: Readonly<{ edit: boolean; publish: boolean }>;
}>;
/** Stable visit identities. Translated progress and feedback must never control editor or command lifetimes. */
export type StudioOperation =
  | 'open'
  | 'create'
  | 'native-create'
  | 'save'
  | 'documents'
  | 'versions'
  | 'revision'
  | 'reapply-block'
  | 'organize'
  | 'review'
  | 'withdraw-review'
  | 'publish'
  | 'withdraw'
  | 'publications';
export type StudioFeedback =
  | 'discarded'
  | 'created'
  | 'native-created'
  | 'saved'
  | 'saved-newer'
  | 'restored'
  | 'organized'
  | 'published'
  | 'article-published'
  | 'withdrawn';
export type StudioFailure = Readonly<{
  recheckClassification?: true;
  kind: 'denied' | 'unavailable' | 'stale' | 'block-stale' | 'withdrawn' | 'invalid' | 'uncertain';
  /** Confirmed absence on a read, distinct from an interrupted request. */
  notFound?: true;
  /** A known Book receipt that no longer matches the owner's current release. */
  replacedPublicationId?: string;
  gamebook?: import('./gamebook-release').GamebookProblem;
  /** Safe, user-facing native explanation; never an exception or transport response. */
  message: string;
}>;
export type StudioResult<T> = { ok: true; value: T } | { ok: false; error: StudioFailure };
export type StudioPage<T> = Readonly<{ items: readonly T[]; nextCursor: string | null }>;

/** Sibling order is array order. Part occurrences have no source and contain no duplicate body storage. */
export type BookPlacement = Readonly<{
  occurrenceId: string;
  parentOccurrenceId: string | null;
  title: string;
  defaultLanguage?: string;
  chapterRole?: 'main' | 'bonus';
  target: { kind: 'part' } | { kind: 'chapter'; document: BookDocument };
}>;
export type BookStructure = Readonly<{
  catalogueId: string;
  revision: string;
  placements: readonly BookPlacement[];
  limits: Readonly<{ maxDepth: number; maxPlacements: number }>;
  canOrganize: boolean;
}>;
export type BookStructureChange =
  | {
      kind: 'insert';
      parentOccurrenceId: string | null;
      beforeOccurrenceId: string | null;
      title: string;
      target: BookPlacement['target'];
    }
  | { kind: 'move'; occurrenceId: string; parentOccurrenceId: string | null; beforeOccurrenceId: string | null }
  | { kind: 'rename'; occurrenceId: string; title: string }
  | { kind: 'pin'; occurrenceId: string; document: BookDocument }
  | {
      kind: 'bind-language';
      occurrenceId: string;
      language: string;
      title: string;
      document: BookDocument;
      makeDefault: boolean;
    }
  | { kind: 'remove-language'; occurrenceId: string; language: string }
  /** Remove only this occurrence subtree; never erase Posts or mutate previous manifests. */
  | { kind: 'remove'; occurrenceId: string };

export type StudioProfile =
  | Readonly<{ kind: 'book'; structure: BookStructure | null; manuscript?: 'draft' | 'published' }>
  | Readonly<{ kind: 'articles'; seriesTitle: string | null }>;
export type PublicationTarget =
  | Readonly<{
      kind: 'book';
      catalogueId: string;
      structureRevision: string;
      gamebookEntryId?: string;
      /** Explicit selection only. The native review includes required ancestors in the frozen TOC. */
      chapters: readonly { occurrenceId: string; document: BookDocument }[];
    }>
  | Readonly<{ kind: 'article'; document: ExactDocument }>;
export type PublicationRecord = Readonly<{
  publicationId: string;
  gamebookEntryId?: string;
  revision: string;
  /** The hosted API currently omits publication timestamps. */
  publishedAt: string | null;
  state: 'published' | 'withdrawn';
  entries: readonly { occurrenceId: string | null; title: string; document: BookDocument; bodyLanguage?: string }[];
  /** Present only after account article publication has been acknowledged and read back. */
  readbackSelection?: StudioSelection;
}>;
export type ArticleReviewSnapshot = Readonly<{
  realm?: {id:string; accountId:string};
  boardId: string;
  licence: string;
  subjectIds: readonly string[];
  mediaIds: readonly string[];
  body: DocumentSnapshot;
}>;
/** Display context from the same withdrawal review. Never sent with the publication command. */
export type WithdrawalOpening = Readonly<{ publishedTitle: string | null; draftTitle: string }>;
export type PublicationReview = Readonly<{
  /** Opaque native review binding; never interpreted as a grant by the view. */
  reviewId: string;
  /** Article review is local acknowledgement of the exact saved revision; Books retain native hosted review. */
  authority?: 'hosted' | 'local';
  articleSnapshot?: ArticleReviewSnapshot;
  target: PublicationTarget;
  /** Explicit author withdrawal of this admitted current release; never inferred from an empty selection. */
  withdrawal?: Readonly<{ publicationId: string; revision: string; opening?: WithdrawalOpening }>;
  /** The admitted release observed while preparing a hosted Book review. */
  currentRelease?: PublicationRecord | null;
  expectedPublicationRevision: string | null;
  expiresAt: string;
  /** Frozen selected book outline, including ancestor parts; articles carry no synthetic TOC. */
  bookOutline: Omit<BookStructure, 'canOrganize'> | null;
  entries: readonly { occurrenceId: string | null; title: string; document: BookDocument }[];
  notices: readonly string[];
}>;
export type DraftSave = Readonly<{
  projectId: string;
  postId: string;
  expectedRevisionId: string;
  title: string;
  body: DocumentSnapshot;
  mediaIds: readonly string[];
  idempotencyKey: string;
  native?: Readonly<{
    boardId: string;
    licence: string;
    subjectIds: readonly string[];
    visibility: 'draft';
  }>;
}>;
export type DraftBlockReapply = Readonly<{
  projectId: string;
  base: ExactDocument;
  source: ExactDocument;
  blockId: string;
  threadId: string;
  title: string;
  idempotencyKey: string;
}>;
export type NativeDraftCreate = Readonly<{
  placeId: string;
  title: string;
  body: DocumentSnapshot;
  licence: string;
  subjectIds: readonly string[];
  mediaIds: readonly string[];
}>;
export type StudioInput = Readonly<{
  /** Replace on account, authorization epoch, project or route visit replacement. */
  visitKey: string;
  projectId: string;
  title: string;
  profile: StudioProfile;
  documents: StudioPage<StudioDocument>;
  /** An account draft link can resume at an opaque position with no known page number. */
  documentCursor?: string;
  /** A current Post selection admitted by the owning private reader. */
  initialSelection?: StudioSelection;
  publications: StudioPage<PublicationRecord>;
  canCreateDraft: boolean;
  /** Render native account creation operands and account inventory recovery. */
  nativeDrafts?: boolean;
  canPublish: boolean;
  /** Admitted current Book release, independent of paged publication history. */
  currentBookPublication?: PublicationRecord | null;
  /** The catalogue opening was admitted as published by the native owner reader. */
  canWithdrawBook?: boolean;
  /** A missing native publication flow must not render an empty history as an admitted result. */
  publicationUnavailableReason?: string;
}>;

/** All methods recheck current native authority; mutations use exact preconditions and replay-safe keys.
 * Save always writes a private draft revision, including when the Post already has a published version.
 * Hosted Book publish atomically freezes the reviewed TOC and exact bodies; it never publishes unselected drafts.
 * The mounted route/generated-operation adapter is deliberately supplied by the consumer.
 */
export interface StudioPort {
  isCurrent(): boolean;
  /** Only the exact never-published Hosted Book opening admits catalogue Subject editing. */
  canEditBookCatalogueSubjects?(postId: string): boolean;
  /** The account of the current native visit for device-local draft preferences. */
  draftDeviceAccount?(): string | null;
  documents(
    input: { projectId: string; cursor: string | null },
    signal: AbortSignal,
  ): Promise<StudioResult<StudioPage<StudioDocument>>>;
  open(input: { projectId: string; postId: string }, signal: AbortSignal): Promise<StudioResult<StudioSelection>>;
  /** Read the authorized head for comparison without replacing the active document or its write baseline. */
  readCurrentDraft?(
    input: { projectId: string; postId: string; threadId: string | null; deviceRecovery?: true },
    signal: AbortSignal,
  ): Promise<StudioResult<StudioSelection>>;
  createDraft(
    input: { projectId: string; title: string; idempotencyKey: string },
    signal: AbortSignal,
  ): Promise<StudioResult<StudioSelection>>;
  createNativeDraft?(
    input: NativeDraftCreate & { idempotencyKey: string },
    signal: AbortSignal,
  ): Promise<StudioResult<StudioSelection>>;
  saveDraft(input: DraftSave, signal: AbortSignal): Promise<StudioResult<StudioSelection>>;
  reapplyDraftBlock?(input: DraftBlockReapply, signal: AbortSignal): Promise<StudioResult<StudioSelection>>;
  versions(
    input: { projectId: string; postId: string; cursor: string | null },
    signal: AbortSignal,
  ): Promise<StudioResult<StudioPage<StudioRevisionHeader>>>;
  revision(
    input: { projectId: string; document: ExactDocument },
    signal: AbortSignal,
  ): Promise<StudioResult<StudioRevision>>;
  reviewPublication(
    input: { projectId: string; target: PublicationTarget },
    signal: AbortSignal,
  ): Promise<StudioResult<PublicationReview>>;
  reviewWithdrawal?(
    input: { projectId: string; catalogueId: string; structureRevision: string; expectedPublicationId: string },
    signal: AbortSignal,
  ): Promise<StudioResult<PublicationReview>>;
  publish(
    input: { projectId: string; review: PublicationReview; idempotencyKey: string; classification?: OpeningClassification },
    signal: AbortSignal,
  ): Promise<StudioResult<PublicationRecord>>;
  publications(
    input: { projectId: string; cursor: string | null },
    signal: AbortSignal,
  ): Promise<StudioResult<StudioPage<PublicationRecord>>>;
}
/** A saved alternative can be absent from both the canonical outline and the current Post picker. */
export type BookConsentSource =
  | ExactDocument
  | Readonly<{
      catalogueId: string;
      revisionId: string;
      occurrenceId: string;
      language: string;
      title: string;
      target: import('./hosted-contract').HostedPostTarget;
    }>;
export interface BookOrganizerPort {
  canBindChapterLanguage?(): boolean;
  createSourceConsent?(
    source: BookConsentSource,
    signal: AbortSignal,
  ): Promise<StudioResult<import('./hosted-source-consent').HostedSourceConsentVisit>>;
  /** Return a fresh complete bounded structure; reject stale structure revisions atomically. */
  change(
    input: { catalogueId: string; expectedRevision: string; change: BookStructureChange; idempotencyKey: string },
    signal: AbortSignal,
  ): Promise<StudioResult<BookStructure>>;
}

export type StudioPresentation = Readonly<{
  /** Bind media and mention presentation to this document's current native admission. */
  editor?: (
    document: ExactDocument,
  ) => Pick<
    RichTextEditorProps,
    | 'labels'
    | 'upload'
    | 'lookupMention'
    | 'renderUpload'
    | 'renderImage'
    | 'renderMedia'
    | 'mediaVisitKey'
    | 'lang'
    | 'dir'
  >;
  reader?: (
    document: ExactDocument,
  ) => Pick<ComponentProps<typeof DocumentBody>, 'renderImage' | 'mentions' | 'labels' | 'locale'>;
}>;
export function sameExact(a: ExactDocument, b: ExactDocument): boolean {
  return a.postId === b.postId && a.revisionId === b.revisionId && a.sha256 === b.sha256;
}
