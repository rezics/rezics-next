import { draftTextEdits, type Side } from './chapter-edits';
import { firstCursorPage, type CursorPage } from '../search/visited-pages';
import type { OpeningClassification } from '../threads/publication-scope';
import { checkDocument, normalizeDocument, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import { editionDocumentDigest } from '../content-editions/edition-model';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { workspaceFailureMessage, workspaceFeedbackMessage, workspaceOperationMessage } from './workspace-language';
import type { DeviceDraft } from './device-draft';
import { bookChapterOccurrences, bookPublicationTarget, bookTocIndex, bookTocRows } from './book-toc';
import {
  sameExact,
  sameBookDocument,
  type BookConsentSource,
  type BookOrganizerPort,
  type BookStructure,
  type BookStructureChange,
  type DraftBlockReapply,
  type DraftSave,
  type ExactDocument,
  type PublicationRecord,
  type PublicationReview,
  type PublicationTarget,
  type StudioDocument,
  type StudioFailure,
  type StudioOperation,
  type StudioFeedback,
  type StudioInput,
  type StudioPage,
  type StudioPort,
  type StudioResult,
  type StudioRevision,
  type StudioRevisionHeader,
  type StudioSelection,
  type NativeDraftCreate,
} from './contract';

import {
  admitVersionAddress,
  initialVersionNavigation,
  versionAddress,
  type VersionMovement,
  type VersionNavigation,
} from './version-navigation';

export type VersionSummary = StudioRevisionHeader;
export type WorkingDocument = Readonly<{
  source: StudioSelection;
  title: string;
  body: DocumentSnapshot;
  dirty: boolean;
  conflicted: boolean;
  snapshotPending: boolean;
  invalid: boolean;
  uploading: boolean;
  editorGeneration: number;
}>;
/** Scalar consent binding; never retain a second working or historical body for review. */
export type VersionCopyReview = Readonly<{ version: ExactDocument; workingSequence: number }>;
export type StudioState = Readonly<{
  documents: StudioPage<StudioDocument>;
  documentPages: readonly CursorPage[];
  publicationPages: readonly CursorPage[];
  publications: StudioPage<PublicationRecord>;
  currentBookPublication: PublicationRecord | null;
  structure: BookStructure | null;
  selectedOccurrences: ReadonlySet<string>;
  gamebookEntryId: string | null;
  selected: WorkingDocument | null;
  versions: StudioPage<VersionSummary> | null;
  versionNavigation: VersionNavigation;
  versionLocale: Locale;
  versionCopyReview: VersionCopyReview | null;
  historical: StudioRevision | null;
  inspectedVersion: ExactDocument | null;
  review: PublicationReview | null;
  published: PublicationRecord | null;
  /** Presentation only; use operation for behavior. */
  busy: string | null;
  operation: StudioOperation | null;
  result: StudioFeedback | null;
  issue: (StudioFailure & { withdrawalChanged?: true }) | null;
  message: string;
  failedDocumentPages: CursorPage[] | null;
  deviceNativeBlocked: boolean;
  deviceAutosaveSuspended: boolean;
}>;
const failure = (kind: StudioFailure['kind']): StudioFailure => ({ kind, message: workspaceFailureMessage(kind) });
const subjectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function sameSubjects(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

function sameTarget(a: PublicationTarget, b: PublicationTarget): boolean {
  if (a.kind === 'article') return b.kind === 'article' && sameExact(a.document, b.document);
  return (
    b.kind === 'book' &&
    a.catalogueId === b.catalogueId &&
    a.structureRevision === b.structureRevision &&
    a.gamebookEntryId === b.gamebookEntryId &&
    a.chapters.length === b.chapters.length &&
    a.chapters.every((chapter, index) => {
      const other = b.chapters[index];
      return other?.occurrenceId === chapter.occurrenceId && sameBookDocument(chapter.document, other.document);
    })
  );
}
function reviewMatches(review: PublicationReview, target: PublicationTarget, source: BookStructure | null): boolean {
  if (!sameTarget(review.target, target)) return false;
  if (review.withdrawal)
    return (
      target.kind === 'book' &&
      review.authority === 'hosted' &&
      Boolean(review.reviewId) &&
      review.withdrawal.publicationId === review.expectedPublicationRevision &&
      review.withdrawal.revision === review.expectedPublicationRevision &&
      Number.isFinite(Date.parse(review.expiresAt)) &&
      target.chapters.length === 0 &&
      review.entries.length === 0 &&
      review.bookOutline?.placements.length === 0 &&
      review.bookOutline.catalogueId === target.catalogueId &&
      review.bookOutline.revision === target.structureRevision &&
      source?.revision === target.structureRevision
    );
  if (target.kind === 'book' && target.chapters.length === 0) return false;
  if (target.kind === 'article' && review.authority === 'local')
    return (
      review.reviewId === '' &&
      review.bookOutline === null &&
      !!review.articleSnapshot?.boardId &&
      !!review.articleSnapshot.licence &&
      review.entries.length === 1 &&
      review.entries[0]?.occurrenceId === null &&
      'postId' in review.entries[0].document &&
      sameExact(review.entries[0].document, target.document)
    );
  if (!review.reviewId || !Number.isFinite(Date.parse(review.expiresAt)) || review.authority === 'local') return false;
  if (target.kind === 'article')
    return (
      review.bookOutline === null &&
      review.entries.length === 1 &&
      review.entries[0]?.occurrenceId === null &&
      'postId' in review.entries[0].document &&
      sameExact(review.entries[0].document, target.document)
    );
  const outline = review.bookOutline;
  if (!outline || outline.catalogueId !== target.catalogueId || outline.revision !== target.structureRevision)
    return false;
  let rows: ReturnType<typeof bookTocRows>;
  try {
    rows = bookTocRows({ ...outline, canOrganize: false });
  } catch {
    return false;
  }
  const chapters = rows.filter((row) => row.placement.target.kind === 'chapter');
  if (
    chapters.length !== target.chapters.length ||
    !chapters.every((row, index) => {
      const chapter = target.chapters[index];
      return (
        chapter?.occurrenceId === row.placement.occurrenceId &&
        row.placement.target.kind === 'chapter' &&
        sameBookDocument(chapter.document, row.placement.target.document)
      );
    })
  )
    return false;
  if (!source || source.revision !== target.structureRevision || source.catalogueId !== target.catalogueId)
    return false;
  const sourceRows = bookTocRows(source);
  const selectedIds = new Set(target.chapters.map((chapter) => chapter.occurrenceId));
  const includedIds = new Set(selectedIds);
  sourceRows.forEach((row) => {
    if (selectedIds.has(row.placement.occurrenceId)) row.ancestors.forEach((id) => includedIds.add(id));
  });
  const expectedRows = sourceRows.filter((row) => includedIds.has(row.placement.occurrenceId));
  if (
    expectedRows.length !== rows.length ||
    !expectedRows.every((row, index) => {
      const actual = rows[index]?.placement;
      return (
        actual?.occurrenceId === row.placement.occurrenceId &&
        actual.parentOccurrenceId === row.placement.parentOccurrenceId &&
        actual.title === row.placement.title &&
        actual.target.kind === row.placement.target.kind
      );
    })
  )
    return false;
  // Ancestor parts are present only when they lead to at least one selected chapter.
  if (
    rows.some(
      (row) =>
        row.placement.target.kind === 'part' &&
        !chapters.some((chapter) => chapter.ancestors.includes(row.placement.occurrenceId)),
    )
  )
    return false;
  return (
    review.entries.length === target.chapters.length &&
    target.chapters.every((chapter, index) => {
      const entry = review.entries[index];
      return entry?.occurrenceId === chapter.occurrenceId && sameBookDocument(entry.document, chapter.document);
    })
  );
}
async function validRevision(revision: StudioRevision, exact?: ExactDocument): Promise<boolean> {
  return Boolean(
    revision.exact.postId &&
    revision.exact.revisionId &&
    /^[a-f0-9]{64}$/.test(revision.exact.sha256) &&
    (!exact || sameExact(revision.exact, exact)) &&
    checkDocument(revision.body) &&
    (await editionDocumentDigest(revision.body)) === revision.exact.sha256,
  );
}
function workingBody(source: StudioSelection, body: DocumentSnapshot): DocumentSnapshot {
  // Native revisions use the rich editor profile. Keep the exact saved snapshot in source.
  return source.permissions.edit && source.native && body.profile === 'text'
    ? normalizeDocument({ ...body, profile: 'blocks' })
    : body;
}

/** Only independent text and title changes may share a reviewed draft save. */
function sameDraftContext(left: StudioSelection, right: StudioSelection) {
  return (
    (!left.visibility || left.visibility === 'draft') &&
    left.visibility === right.visibility &&
    left.permissions.edit &&
    right.permissions.edit &&
    left.revision.exact.postId === right.revision.exact.postId &&
    left.native?.threadId === right.native?.threadId &&
    left.native?.boardId === right.native?.boardId &&
    left.native?.licence === right.native?.licence &&
    sameSubjects(left.native?.subjectIds ?? [], right.native?.subjectIds ?? []) &&
    sameSubjects(left.revision.mediaIds, right.revision.mediaIds)
  );
}
export function compareDraftEdits(selected: WorkingDocument, latest: StudioSelection) {
  const { source, snapshotPending, invalid, uploading } = selected;
  if (!selected.conflicted || snapshotPending || invalid || uploading || !sameDraftContext(source, latest)) return null;
  const prose = (head: StudioSelection) => ({
    title: head.revision.title,
    body: workingBody(head, head.revision.body),
  });
  return draftTextEdits(prose(source), selected, prose(latest));
}

function working(source: StudioSelection, generation = 0): WorkingDocument {
  return {
    source,
    body: workingBody(source, source.revision.body),
    title: source.revision.title,
    dirty: false,
    conflicted: false,
    snapshotPending: false,
    invalid: false,
    uploading: false,
    editorGeneration: generation,
  };
}
function summary(selection: StudioSelection, state: StudioDocument['state'] = 'draft'): StudioDocument {
  return {
    postId: selection.revision.exact.postId,
    revisionId: selection.revision.exact.revisionId,
    title: selection.revision.title,
    updatedAt: selection.revision.savedAt,
    state: selection.visibility ?? state,
  };
}

/** One mounted private visit. Document bytes live only here and in the existing editor, never a second store. */
export class StudioController {
  private state: StudioState;
  private listeners = new Set<() => void>();
  private request: AbortController | null = null;
  private connected = false;
  private editorSequence = 0;
  private workingSequence = 0;
  private saveAttempt: DraftSave | null = null;
  private deviceCurrent: StudioSelection | null = null;
  private deviceSaveFence: ((signal: AbortSignal) => Promise<boolean>) | null = null;
  private reapplyAttempt: DraftBlockReapply | null = null;
  private createAttempt: { projectId: string; title: string; idempotencyKey: string } | null = null;
  private nativeCreateAttempt: (NativeDraftCreate & { projectId: string; idempotencyKey: string }) | null = null;
  private organizeAttempt: Parameters<BookOrganizerPort['change']>[0] | null = null;
  private publishAttempt: {
    command: Parameters<StudioPort['publish']>[0];
    recheck: (() => Promise<boolean>) | undefined;
  } | null = null;

  constructor(
    readonly input: StudioInput,
    readonly port: StudioPort,
    private readonly bookPort?: BookOrganizerPort,
    private readonly boundedBookCandidates = false,
  ) {
    this.state = {
      documents: input.documents,
      documentPages: firstCursorPage(input.documentCursor),
      publicationPages: firstCursorPage(),
      publications: input.publications,
      currentBookPublication: input.currentBookPublication ?? null,
      structure: input.profile.kind === 'book' ? input.profile.structure : null,
      selectedOccurrences: new Set(),
      gamebookEntryId: input.currentBookPublication?.gamebookEntryId ?? null,
      selected: input.initialSelection ? working(input.initialSelection) : null,
      versions: null,
      versionNavigation: initialVersionNavigation(),
      versionLocale: getLocale(),
      versionCopyReview: null,
      historical: null,
      inspectedVersion: null,
      review: null,
      published: null,
      busy: null,
      operation: null,
      result: null,
      issue: null,
      message: '',
      failedDocumentPages: null,
      deviceNativeBlocked: false,
      deviceAutosaveSuspended: false,
    };
  }
  snapshot = (): StudioState => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  connect = (): (() => void) => {
    this.connected = true;
    return () => {
      this.connected = false;
      this.request?.abort();
      this.request = null;
      this.patch({
        busy: null,
        operation: null,
        review: null,
        historical: null,
        inspectedVersion: null,
        versionCopyReview: null,
        versions: null,
        versionNavigation: initialVersionNavigation(),
      });
    };
  };
  current = (): boolean => this.connected && this.port.isCurrent();
  isEditorCurrent = (postId: string, generation: number): boolean =>
    this.current() &&
    this.state.selected?.source.revision.exact.postId === postId &&
    this.state.selected.editorGeneration === generation;
  private patch(patch: Partial<StudioState>) {
    if ('selected' in patch && patch.selected !== this.state.selected) this.workingSequence++;
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }
  private complete(result: StudioFeedback, patch: Partial<StudioState> = {}) {
    this.patch({ ...patch, result, message: workspaceFeedbackMessage(result) });
  }
  private canMutate() {
    return this.current() && !this.state.operation && !this.hasUnresolvedCommand();
  }
  hasUnresolvedCommand = (): boolean =>
    Boolean(
      this.saveAttempt ||
      this.reapplyAttempt ||
      this.createAttempt ||
      this.nativeCreateAttempt ||
      this.organizeAttempt ||
      this.publishAttempt,
    );
  pendingLanguageChange = () => {
    const change = this.organizeAttempt?.change;
    return change?.kind === 'bind-language' || change?.kind === 'remove-language' ? change : null;
  };
  hasPendingDraftBlock = (): boolean => this.reapplyAttempt !== null;
  canOrganize = (): boolean => Boolean(this.bookPort && this.state.structure?.canOrganize);
  canBindChapterLanguage = (): boolean => this.canOrganize() && this.bookPort?.canBindChapterLanguage?.() === true;
  createBookSourceConsent = (source: BookConsentSource, signal: AbortSignal) =>
    this.current() && this.bookPort?.createSourceConsent
      ? this.bookPort.createSourceConsent(source, signal)
      : Promise.resolve({ ok: false as const, error: failure('unavailable') });
  private async run<T>(
    operation: StudioOperation,
    action: (signal: AbortSignal) => Promise<StudioResult<T>>,
    apply: (value: T) => void,
    mutation = false,
    handleRefusal?: (error: StudioFailure) => Promise<boolean>,
  ): Promise<boolean> {
    if (!this.current() || this.state.operation) return false;
    const request = new AbortController();
    const versionLocale = operation === 'versions' || operation === 'revision' ? this.state.versionLocale : null;
    const current = () => {
      if (!this.current() || request.signal.aborted || this.request !== request) return false;
      if (versionLocale === null) return true;
      const locale = getLocale();
      if (locale === versionLocale) return true;
      this.retainVersionLocale(locale);
      return false;
    };
    this.request = request;
    this.patch({
      operation,
      busy: workspaceOperationMessage(operation),
      issue: null,
      result: null,
      message: '',
      failedDocumentPages: null,
    });
    try {
      const result = await action(request.signal);
      if (!current()) return false;
      if (!result.ok) {
        if (handleRefusal && ((await handleRefusal(result.error)) || !current())) return false;
        const selected = this.state.selected;
        this.patch({
          issue:
            result.error.kind === 'stale' &&
            (operation === 'withdraw-review' || operation === 'withdraw') &&
            this.input.profile.kind === 'book' &&
            this.input.profile.manuscript === 'published'
              ? { ...result.error, withdrawalChanged: true }
              : result.error,
          ...(operation === 'save' && result.error.kind === 'stale' && selected && this.port.readCurrentDraft
            ? { selected: { ...selected, conflicted: true } }
            : {}),
        });
        return false;
      }
      apply(result.value);
      return true;
    } catch {
      if (current()) this.patch({ issue: failure(mutation ? 'uncertain' : 'unavailable') });
      return false;
    } finally {
      if (this.request === request) {
        this.request = null;
        if (this.connected) this.patch({ busy: null, operation: null });
      }
    }
  }
  private updateSummary(selection: StudioSelection): StudioPage<StudioDocument> {
    const prior = this.state.documents.items.find((row) => row.postId === selection.revision.exact.postId);
    const row = {
      ...summary(selection, prior?.state ?? 'draft'),
      ...(prior?.destination && selection.native?.boardId === prior.destination.boardId
        ? { destination: prior.destination }
        : {}),
    };
    return {
      ...this.state.documents,
      items: this.retainedBookDocuments(
        prior
          ? this.state.documents.items.map((entry) => (entry.postId === row.postId ? row : entry))
          : [row, ...this.state.documents.items].slice(0, this.input.nativeDrafts ? 20 : undefined),
        row.postId,
      ),
    };
  }
  private retainedBookDocuments(
    items: readonly StudioDocument[],
    selectedPost: string | null,
    structure = this.state.structure,
  ): readonly StudioDocument[] {
    if (!this.boundedBookCandidates || !structure) return items;
    const retained = new Set([selectedPost]);
    if (this.input.profile.kind === 'book' && !this.input.profile.manuscript) retained.add(this.input.projectId);
    for (const placement of structure.placements)
      if (placement.target.kind === 'chapter' && 'postId' in placement.target.document)
        retained.add(placement.target.document.postId);
    return items.filter((row) => retained.has(row.postId));
  }
  private edit(patch: Partial<WorkingDocument>) {
    if (!this.current() || !this.state.selected?.source.permissions.edit || this.publishAttempt) return;
    this.patch({ selected: { ...this.state.selected, ...patch }, review: null, published: null });
  }
  changeTitle = (title: string) => this.edit({ title, dirty: true });
  snapshotPending = () => this.edit({ snapshotPending: true, dirty: true });
  snapshotError = () => this.edit({ snapshotPending: false, invalid: true, dirty: true });
  changeBody = (body: DocumentSnapshot) => this.edit({ body, snapshotPending: false, invalid: false, dirty: true });
  uploadState = (uploading: boolean) => this.edit({ uploading });

  /** Read the native head independently of both the working editor and its original read receipt. */
  async readDeviceDraftHead(postId: string, signal: AbortSignal): Promise<StudioResult<StudioSelection>> {
    const selected = this.state.selected;
    if (!this.current() || signal.aborted || selected?.source.revision.exact.postId !== postId)
      return { ok: false, error: failure('denied') };
    const threadId = selected.source.native?.threadId ?? null;
    const result = this.port.readCurrentDraft
      ? await this.port.readCurrentDraft(
          { projectId: this.input.projectId, postId, threadId, deviceRecovery: true },
          signal,
        )
      : await this.port.open({ projectId: this.input.projectId, postId }, signal);
    if (signal.aborted || !this.current() || this.state.selected?.source.revision.exact.postId !== postId)
      return { ok: false, error: failure('denied') };
    if (!result.ok) return result;
    const latest = result.value;
    if (
      latest.visibility !== 'draft' ||
      !latest.permissions.edit ||
      latest.revision.exact.postId !== postId ||
      (latest.native?.threadId ?? null) !== threadId
    )
      return { ok: false, error: failure('denied') };
    if (!(await validRevision(latest.revision))) return { ok: false, error: failure('invalid') };
    return result;
  }

  restoreDeviceDraft(draft: DeviceDraft, current: StudioSelection): boolean {
    const live = this.state.selected;
    if (
      !this.canMutate() ||
      !live?.source.permissions.edit ||
      live.dirty ||
      live.snapshotPending ||
      live.uploading ||
      live.source.revision.exact.postId !== current.revision.exact.postId ||
      draft.base.exact.postId !== current.revision.exact.postId
    )
      return false;
    this.deviceCurrent = current;
    const source = { ...current, revision: draft.base };
    this.patch({
      selected: {
        ...working(source, ++this.editorSequence),
        title: draft.local.title,
        body: workingBody(source, draft.local.body),
        dirty: true,
        conflicted: !sameExact(draft.base.exact, current.revision.exact),
      },
      documents: this.updateSummary(current),
      review: null,
    });
    return true;
  }

  observeDeviceDraftHead(current: StudioSelection) {
    const live = this.state.selected;
    if (!this.current() || !live || live.source.revision.exact.postId !== current.revision.exact.postId) return;
    this.deviceCurrent = current;
    if (sameExact(live.source.revision.exact, current.revision.exact)) return;
    if (live.dirty || this.saveAttempt) {
      // An exact replay may still settle an in-flight save. Keep its frozen intent independently.
      if (!this.saveAttempt) this.patch({ selected: { ...live, conflicted: true }, review: null });
      return;
    }
    this.patch({
      selected: working(current, ++this.editorSequence),
      documents: this.updateSummary(current),
      review: null,
    });
  }

  bindDeviceSaveFence(fence: (signal: AbortSignal) => Promise<boolean>) {
    this.deviceSaveFence = fence;
    this.patch({ deviceAutosaveSuspended: true });
    return () => {
      if (this.deviceSaveFence !== fence) return;
      this.deviceSaveFence = null;
      this.patch({ deviceAutosaveSuspended: false });
    };
  }

  setDeviceNativeBlocked(blocked: boolean) {
    if (blocked !== this.state.deviceNativeBlocked) this.patch({ deviceNativeBlocked: blocked, review: null });
  }

  retireDeviceSelection(postId: string) {
    if (this.state.selected?.source.revision.exact.postId !== postId) return;
    this.request?.abort();
    this.saveAttempt = null;
    this.deviceCurrent = null;
    this.patch({ selected: null, historical: null, review: null });
  }

  open = async (postId: string): Promise<boolean> => {
    if (
      !this.canMutate() ||
      this.state.selected?.dirty ||
      this.state.selected?.uploading ||
      this.state.selected?.snapshotPending
    )
      return false;
    this.deviceCurrent = null;
    // Never leave an old readable body beneath a new selection or a refused read.
    this.patch({
      selected: null,
      versionCopyReview: null,
      historical: null,
      inspectedVersion: null,
      versions: null,
      versionNavigation: initialVersionNavigation(),
      review: null,
    });
    return this.run<StudioSelection>(
      'open',
      async (signal) => {
        const result = await this.port.open({ projectId: this.input.projectId, postId }, signal);
        if (!result.ok) return result;
        if (result.value.revision.exact.postId !== postId || !(await validRevision(result.value.revision)))
          return { ok: false, error: failure('invalid') };
        return result;
      },
      (selection) =>
        this.patch({ selected: working(selection, ++this.editorSequence), documents: this.updateSummary(selection) }),
    );
  };
  discard = () => {
    if (!this.canMutate() || !this.state.selected || this.state.selected.uploading) return;
    const selected = this.state.selected;
    const current =
      this.deviceCurrent?.revision.exact.postId === selected.source.revision.exact.postId ? this.deviceCurrent : null;
    this.deviceCurrent = null;
    this.complete('discarded', {
      selected: working(current ?? selected.source, ++this.editorSequence),
      ...(current ? { documents: this.updateSummary(current) } : {}),
      issue: null,
      review: null,
    });
  };
  readConflictHead = async (signal: AbortSignal, fresh = false): Promise<StudioResult<StudioSelection>> => {
    const selected = this.state.selected;
    if (signal.aborted || !this.current() || !selected?.conflicted) return { ok: false, error: failure('unavailable') };
    if (!fresh && this.deviceCurrent && !sameExact(selected.source.revision.exact, this.deviceCurrent.revision.exact))
      return { ok: true, value: this.deviceCurrent };
    if (!this.port.readCurrentDraft) return { ok: false, error: failure('unavailable') };
    const source = selected.source;
    const { postId, revisionId } = source.revision.exact;
    const threadId = source.native?.threadId ?? null;
    const current = () =>
      !signal.aborted &&
      this.isEditorCurrent(postId, selected.editorGeneration) &&
      this.state.selected?.source === source &&
      this.state.selected.conflicted;
    try {
      const result = await this.port.readCurrentDraft({ projectId: this.input.projectId, postId, threadId }, signal);
      if (!current()) return { ok: false, error: failure('unavailable') };
      if (!result.ok) return result;
      const latest = result.value;
      if (
        !latest.permissions.edit ||
        (latest.native?.threadId ?? null) !== threadId ||
        latest.revision.exact.postId !== postId ||
        latest.revision.exact.revisionId === revisionId ||
        !(await validRevision(latest.revision))
      )
        return { ok: false, error: failure('unavailable') };
      if (!current()) return { ok: false, error: failure('unavailable') };
      return { ok: true, value: latest };
    } catch {
      return { ok: false, error: failure('unavailable') };
    }
  };
  /** Identical writing needs neither a second save nor a replacement editor. */
  acceptMatchingDraft = (latest: StudioSelection) => {
    const selected = this.state.selected;
    if (
      !this.canMutate() ||
      !selected?.conflicted ||
      selected.snapshotPending ||
      selected.invalid ||
      selected.uploading ||
      this.state.deviceNativeBlocked ||
      !sameDraftContext(selected.source, latest) ||
      latest.revision.title !== selected.title ||
      serializeDocument(workingBody(latest, latest.revision.body)) !== serializeDocument(selected.body)
    )
      return false;
    this.deviceCurrent = null;
    this.patch({
      selected: { ...selected, source: latest, dirty: false, conflicted: false },
      documents: this.updateSummary(latest),
      issue: null,
      review: null,
      result: null,
      message: '',
      versions: null,
      versionCopyReview: null,
      historical: null,
      inspectedVersion: null,
      versionNavigation: initialVersionNavigation(),
    });
    return true;
  };
  /** Only the author's reviewed decision may replace different writing. */
  resolveConflict = async (
    selected: WorkingDocument,
    inspected: StudioSelection,
    choices: ReadonlyMap<number, Side> | 'discard',
    signal: AbortSignal,
  ): Promise<StudioSelection | 'unavailable' | undefined> => {
    const allowed = () =>
      !signal.aborted &&
      this.canMutate() &&
      this.state.selected === selected &&
      selected.conflicted &&
      !selected.uploading &&
      !selected.snapshotPending &&
      !this.state.deviceNativeBlocked;
    if (!allowed()) return;
    const result = await this.readConflictHead(signal, true);
    if (!allowed()) return;
    if (!result.ok) return 'unavailable';
    const head = result.value;
    if (
      !sameExact(head.revision.exact, inspected.revision.exact) ||
      head.revision.title !== inspected.revision.title ||
      !sameDraftContext(inspected, head)
    )
      return head;
    const changes = choices === 'discard' ? null : compareDraftEdits(selected, head)?.combine(choices);
    if (choices !== 'discard' && !changes) return 'unavailable';
    this.deviceCurrent = null;
    const draft = working(head, ++this.editorSequence);
    const save =
      changes && (draft.title !== changes.title || serializeDocument(draft.body) !== serializeDocument(changes.body));
    this.patch({
      selected: save ? { ...draft, ...changes, dirty: true } : draft,
      documents: this.updateSummary(head),
      issue: null,
      review: null,
      result: null,
      message: '',
      versions: null,
      versionCopyReview: null,
      historical: null,
      inspectedVersion: null,
      versionNavigation: initialVersionNavigation(),
    });
    if (save) await this.saveWorkingDraft();
  };
  createDraft = async (title: string): Promise<boolean> => {
    if (
      !this.current() ||
      this.state.operation ||
      !this.input.canCreateDraft ||
      this.state.selected?.dirty ||
      this.state.selected?.uploading ||
      (this.hasUnresolvedCommand() && !this.createAttempt)
    )
      return false;
    if (!this.createAttempt) {
      if (!title.trim()) return false;
      this.createAttempt = {
        projectId: this.input.projectId,
        title: title.trim(),
        idempotencyKey: crypto.randomUUID(),
      };
    }
    const attempt = this.createAttempt;
    return this.run<StudioSelection>(
      'create',
      async (signal) => {
        const result = await this.port.createDraft(attempt, signal);
        if (!result.ok) {
          if (result.error.kind !== 'uncertain' && result.error.kind !== 'unavailable') this.createAttempt = null;
          return result;
        }
        if (!(await validRevision(result.value.revision))) return { ok: false, error: failure('uncertain') };
        return result;
      },
      (selection) => {
        this.createAttempt = null;
        this.complete('created', {
          selected: working(selection, ++this.editorSequence),
          documents: this.updateSummary(selection),
          versions: null,
          versionNavigation: initialVersionNavigation(),
          historical: null,
          inspectedVersion: null,
          versionCopyReview: null,
          review: null,
        });
      },
      true,
    );
  };
  canEditBookCatalogueSubjects = (): boolean => {
    const source = this.state.selected?.source;
    return (
      source?.visibility === 'draft' &&
      source.permissions.edit &&
      !!source.native &&
      this.port.canEditBookCatalogueSubjects?.(source.revision.exact.postId) === true
    );
  };

  saveBookCatalogueSubjects = async (subjectIds: readonly string[]): Promise<boolean> => {
    const native = this.state.selected?.source.native;
    if (
      !native ||
      !this.canEditBookCatalogueSubjects() ||
      !this.canMutate() ||
      this.state.deviceNativeBlocked ||
      this.state.deviceAutosaveSuspended ||
      subjectIds.length > 128 ||
      new Set(subjectIds).size !== subjectIds.length ||
      !subjectIds.every((id) => subjectId.test(id))
    )
      return false;
    return sameSubjects(subjectIds, native.subjectIds) || this.saveWorkingDraft(subjectIds);
  };

  save = (): Promise<boolean> => this.saveWorkingDraft();

  private async saveWorkingDraft(bookSubjectIds?: readonly string[]): Promise<boolean> {
    const selected = this.state.selected;
    if (
      !this.current() ||
      this.state.operation ||
      !selected?.source.permissions.edit ||
      this.state.deviceNativeBlocked ||
      selected.conflicted ||
      (this.hasUnresolvedCommand() && !this.saveAttempt)
    )
      return false;
    const retrying = this.saveAttempt !== null;
    if (!this.saveAttempt) {
      if (selected.snapshotPending || selected.invalid || selected.uploading || !selected.title.trim()) return false;
      if (!selected.dirty && bookSubjectIds === undefined) return true;
      this.saveAttempt = {
        projectId: this.input.projectId,
        postId: selected.source.revision.exact.postId,
        expectedRevisionId: selected.source.revision.exact.revisionId,
        title: selected.dirty ? selected.title.trim() : selected.source.revision.title,
        body: selected.dirty ? selected.body : selected.source.revision.body,
        mediaIds: selected.dirty ? this.documentMediaIds(selected.body) : selected.source.revision.mediaIds,
        idempotencyKey: crypto.randomUUID(),
        ...(selected.source.native
          ? {
              native: {
                boardId: selected.source.native.boardId,
                licence: selected.source.native.licence,
                subjectIds: [...(bookSubjectIds ?? selected.source.native.subjectIds)],
                visibility: 'draft' as const,
              },
            }
          : {}),
      };
    }
    const attempt = this.saveAttempt;
    const savedSubjects = attempt.native?.subjectIds;
    const subjectChange =
      savedSubjects !== undefined && !sameSubjects(savedSubjects, selected.source.native?.subjectIds ?? []);
    const metadataOnly = subjectChange && attempt.body === selected.source.revision.body;
    return this.run<StudioSelection>(
      'save',
      async (signal) => {
        const admitted = !this.deviceSaveFence || (await this.deviceSaveFence(signal));
        if (!admitted || signal.aborted || !this.current() || this.state.deviceNativeBlocked) {
          // A fresh intent stopped by the fence has never reached the native writer.
          if (!retrying && this.saveAttempt === attempt) {
            this.saveAttempt = null;
            if (this.deviceCurrent) this.observeDeviceDraftHead(this.deviceCurrent);
          }
          return { ok: false, error: failure('unavailable') };
        }
        const result = await this.port.saveDraft(attempt, signal);
        if (!result.ok) {
          if (result.error.kind !== 'uncertain' && result.error.kind !== 'unavailable') this.saveAttempt = null;
          return result;
        }
        const revision = result.value.revision;
        if (
          revision.exact.postId !== attempt.postId ||
          revision.title !== attempt.title ||
          !(await validRevision(revision)) ||
          serializeDocument(revision.body) !== serializeDocument(attempt.body) ||
          (subjectChange && (!result.value.native || !sameSubjects(savedSubjects, result.value.native.subjectIds)))
        )
          return { ok: false, error: failure('uncertain') };
        return result;
      },
      (selection) => {
        this.saveAttempt = null;
        this.deviceCurrent = null;
        const live = this.state.selected!;
        const newer =
          live.snapshotPending ||
          live.invalid ||
          (metadataOnly && attempt.title === selected.source.revision.title ? live.title : live.title.trim()) !==
            attempt.title ||
          serializeDocument(live.body) !==
            serializeDocument(metadataOnly ? workingBody(selected.source, attempt.body) : attempt.body);
        this.complete(newer ? 'saved-newer' : 'saved', {
          selected: {
            ...live,
            source: selection,
            dirty: newer,
            ...(!newer
              ? { title: selection.revision.title, body: metadataOnly ? live.body : selection.revision.body }
              : {}),
          },
          documents: this.updateSummary(selection),
          review: null,
        });
      },
      true,
    );
  }
  documentMediaIds(body: DocumentSnapshot): readonly string[] {
    const ids = new Set<string>();
    const visit = (node: DocumentSnapshot['doc']) => {
      if (node.type === 'image' && typeof node.attrs?.src === 'string') ids.add(node.attrs.src);
      node.content?.forEach(visit);
    };
    visit(body.doc);
    return [...ids];
  }
  loadDocuments = async (pages: CursorPage[]): Promise<boolean> => {
    if (!this.current() || this.state.operation || this.hasUnresolvedCommand() || !pages.length) return false;
    const cursor = pages.at(-1)?.cursor ?? null;
    const loaded = await this.run(
      'documents',
      (signal) => this.port.documents({ projectId: this.input.projectId, cursor }, signal),
      (documents) => this.patch({ documents, documentPages: pages }),
    );
    if (!loaded && this.current() && this.state.issue && !this.state.operation)
      this.patch({ failedDocumentPages: pages });
    return loaded;
  };
  createNativeDraft = async (input: NativeDraftCreate): Promise<boolean> => {
    if (
      !this.current() ||
      this.state.operation ||
      !this.input.canCreateDraft ||
      !this.input.nativeDrafts ||
      !this.port.createNativeDraft ||
      this.state.selected?.dirty ||
      this.state.selected?.uploading ||
      (this.hasUnresolvedCommand() && !this.nativeCreateAttempt)
    )
      return false;
    if (!this.nativeCreateAttempt) {
      if (!input.placeId.trim() || !input.title.trim() || !input.licence.trim() || !checkDocument(input.body))
        return false;
      this.nativeCreateAttempt = {
        projectId: this.input.projectId,
        ...structuredClone(input),
        placeId: input.placeId.trim(),
        title: input.title.trim(),
        licence: input.licence.trim(),
        subjectIds: [...input.subjectIds],
        mediaIds: [...input.mediaIds],
        idempotencyKey: crypto.randomUUID(),
      };
    }
    const attempt = this.nativeCreateAttempt;
    return this.run<StudioSelection>(
      'native-create',
      async (signal) => {
        const result = await this.port.createNativeDraft!(attempt, signal);
        if (!result.ok) {
          if (result.error.kind !== 'uncertain' && result.error.kind !== 'unavailable') this.nativeCreateAttempt = null;
          return result;
        }
        if (
          result.value.visibility !== 'draft' ||
          !result.value.native ||
          !result.value.permissions.edit ||
          !(await validRevision(result.value.revision)) ||
          serializeDocument(result.value.revision.body) !== serializeDocument(attempt.body)
        )
          return { ok: false, error: failure('uncertain') };
        return result;
      },
      (selection) => {
        this.nativeCreateAttempt = null;
        this.complete('native-created', {
          selected: working(selection, ++this.editorSequence),
          documents: this.updateSummary(selection),
          versions: null,
          versionNavigation: initialVersionNavigation(),
          historical: null,
          inspectedVersion: null,
          versionCopyReview: null,
          review: null,
        });
      },
      true,
    );
  };
  /** Locale/admission owners replace their binding; this only retires local version browsing. */
  retainVersionLocale = (locale: Locale) => {
    if (locale === this.state.versionLocale) return;
    this.retireVersions(locale);
  };
  retireVersions = (locale = this.state.versionLocale) => {
    const reading = this.state.operation === 'versions' || this.state.operation === 'revision';
    if (reading) {
      this.request?.abort();
      this.request = null;
    }
    this.patch({
      ...(reading ? { busy: null, operation: null } : {}),
      versions: null,
      versionNavigation: initialVersionNavigation(),
      versionLocale: locale,
      historical: null,
      inspectedVersion: null,
      versionCopyReview: null,
    });
  };
  navigateVersions = async (movement: VersionMovement | 'retry'): Promise<boolean> => {
    this.retainVersionLocale(getLocale());
    const postId = this.state.selected?.source.revision.exact.postId;
    if (!postId || !this.canMutate()) return false;
    const navigation = this.state.versionNavigation;
    const address = versionAddress(navigation, movement, this.state.versions?.nextCursor ?? null);
    if (!address) return false;
    this.patch({ versionNavigation: { ...navigation, staged: address } });
    return this.run<StudioPage<VersionSummary>>(
      'versions',
      (signal) => this.port.versions({ projectId: this.input.projectId, postId, cursor: address.cursor }, signal),
      (versions) =>
        this.patch({
          versions,
          versionNavigation: admitVersionAddress(navigation, address),
          historical: null,
          inspectedVersion: null,
          versionCopyReview: null,
        }),
    );
  };
  inspectVersion = async (document: ExactDocument): Promise<boolean> => {
    this.retainVersionLocale(getLocale());
    if (!this.canMutate() || document.postId !== this.state.selected?.source.revision.exact.postId) return false;
    this.patch({ historical: null, inspectedVersion: document });
    return this.run<StudioRevision>(
      'revision',
      async (signal) => {
        const result = await this.port.revision({ projectId: this.input.projectId, document }, signal);
        if (result.ok && !(await validRevision(result.value, document)))
          return { ok: false, error: failure('invalid') };
        return result;
      },
      (historical) => this.patch({ historical }),
    );
  };
  reapplyVersionBlock = async (change: Pick<DraftBlockReapply, 'base' | 'source' | 'blockId'>): Promise<boolean> => {
    const { selected, historical } = this.state;
    const native = selected?.source.native;
    if (
      !this.canMutate() ||
      !this.port.reapplyDraftBlock ||
      !historical ||
      !selected?.source.permissions.edit ||
      selected.source.visibility !== 'draft' ||
      !native ||
      selected.dirty ||
      selected.conflicted ||
      selected.invalid ||
      selected.snapshotPending ||
      selected.uploading ||
      !change.blockId ||
      change.blockId.length > 256 ||
      change.base.postId !== change.source.postId ||
      sameExact(change.base, change.source) ||
      !sameExact(change.base, selected.source.revision.exact) ||
      !sameExact(change.source, historical.exact)
    )
      return false;
    this.reapplyAttempt = {
      ...change,
      projectId: this.input.projectId,
      threadId: native.threadId,
      title: selected.source.revision.title,
      idempotencyKey: crypto.randomUUID(),
    };
    return this.sendBlockReapply();
  };
  private sendBlockReapply = async (): Promise<boolean> => {
    const attempt = this.reapplyAttempt;
    const reapply = this.port.reapplyDraftBlock?.bind(this.port);
    if (!attempt || !reapply) return false;
    return this.run<StudioSelection>(
      'reapply-block',
      async (signal) => {
        const result = await reapply(attempt, signal);
        if (!result.ok) {
          if (result.error.kind !== 'uncertain') this.reapplyAttempt = null;
          return result;
        }
        const { revision, native, visibility, permissions } = result.value;
        if (
          revision.exact.postId !== attempt.base.postId ||
          revision.exact.revisionId === attempt.base.revisionId ||
          native?.threadId !== attempt.threadId ||
          visibility !== 'draft' ||
          !permissions.edit ||
          !(await validRevision(revision))
        )
          return { ok: false, error: failure('uncertain') };
        return result;
      },
      (selection) => {
        this.reapplyAttempt = null;
        const live = this.state.selected!;
        const newer = live.dirty || live.invalid || live.snapshotPending || live.uploading;
        // Retain an intervening edit on its original base so a later save cannot replace newer saved siblings.
        this.complete(newer ? 'saved-newer' : 'saved', {
          selected: newer ? { ...live, conflicted: true } : working(selection, ++this.editorSequence),
          documents: this.updateSummary(selection),
          versionCopyReview: null,
          review: null,
        });
      },
      true,
    );
  };
  isVersionCopyReviewCurrent = (review = this.state.versionCopyReview): boolean =>
    Boolean(
      review &&
      this.state.versionLocale === getLocale() &&
      review === this.state.versionCopyReview &&
      this.state.historical &&
      sameExact(review.version, this.state.historical.exact) &&
      review.workingSequence === this.workingSequence,
    );
  reviewVersionCopy = (): boolean => {
    const { selected, historical } = this.state;
    if (
      !this.canMutate() ||
      !historical ||
      !selected?.source.permissions.edit ||
      selected.snapshotPending ||
      selected.uploading
    )
      return false;
    this.patch({ versionCopyReview: { version: historical.exact, workingSequence: this.workingSequence } });
    return true;
  };
  cancelVersionCopy = () => this.patch({ versionCopyReview: null });
  restoreVersion = (review = this.state.versionCopyReview): boolean => {
    const { historical, selected } = this.state;
    if (
      !this.canMutate() ||
      !this.isVersionCopyReviewCurrent(review) ||
      !historical ||
      !selected?.source.permissions.edit ||
      selected.snapshotPending ||
      selected.uploading
    )
      return false;
    this.edit({
      title: historical.title,
      body: workingBody(selected.source, historical.body),
      dirty: true,
      invalid: false,
      snapshotPending: false,
      editorGeneration: ++this.editorSequence,
    });
    this.complete('restored', { versionCopyReview: null });
    return true;
  };
  toggleOccurrence = (occurrenceId: string, checked: boolean) => {
    const placement = this.state.structure?.placements.find((row) => row.occurrenceId === occurrenceId);
    if (placement?.target.kind !== 'chapter') return;
    this.selectBookChapters(occurrenceId, checked);
  };
  selectBookChapters = (occurrenceId: string | null, checked: boolean) => {
    if (!this.canMutate() || !this.input.canPublish || !this.state.structure) return;
    const chapters = bookChapterOccurrences(bookTocIndex(this.state.structure), occurrenceId);
    let next: Set<string> | null = null;
    for (const id of chapters) {
      if (this.state.selectedOccurrences.has(id) === checked) continue;
      next ??= new Set(this.state.selectedOccurrences);
      if (checked) next.add(id);
      else next.delete(id);
    }
    if (next)
      this.patch({
        selectedOccurrences: next,
        review: null,
        published: null,
        ...(this.state.issue?.gamebook ? { issue: null } : {}),
      });
  };
  setGamebookEntry = (gamebookEntryId: string | null) => {
    if (!this.canMutate() || !this.input.canPublish || !this.state.structure) return;
    if (gamebookEntryId && !this.state.selectedOccurrences.has(gamebookEntryId)) return;
    this.patch({
      gamebookEntryId,
      review: null,
      published: null,
      ...(this.state.issue?.gamebook ? { issue: null } : {}),
    });
  };
  organize = async (change: BookStructureChange): Promise<boolean> => {
    const structure = this.state.structure;
    const bookPort = this.bookPort;
    if (
      !structure ||
      !bookPort ||
      !structure.canOrganize ||
      !this.current() ||
      this.state.operation ||
      (this.hasUnresolvedCommand() && !this.organizeAttempt)
    )
      return false;
    if (!this.organizeAttempt)
      this.organizeAttempt = {
        catalogueId: structure.catalogueId,
        expectedRevision: structure.revision,
        change,
        idempotencyKey: crypto.randomUUID(),
      };
    const attempt = this.organizeAttempt;
    return this.run<BookStructure>(
      'organize',
      async (signal) => {
        const result = await bookPort.change(attempt, signal);
        if (!result.ok) {
          if (result.error.kind !== 'uncertain' && result.error.kind !== 'unavailable') this.organizeAttempt = null;
          return result;
        }
        if (result.value.catalogueId !== attempt.catalogueId) return { ok: false, error: failure('uncertain') };
        bookTocRows(result.value);
        return result;
      },
      (next) => {
        this.organizeAttempt = null;
        const chapterIds = new Set(
          next.placements.filter((row) => row.target.kind === 'chapter').map((row) => row.occurrenceId),
        );
        this.complete('organized', {
          structure: next,
          documents: {
            ...this.state.documents,
            items: this.retainedBookDocuments(
              this.state.documents.items,
              this.state.selected?.source.revision.exact.postId ?? null,
              next,
            ),
          },
          review: null,
          published: null,
          selectedOccurrences: new Set([...this.state.selectedOccurrences].filter((id) => chapterIds.has(id))),
        });
      },
      true,
    );
  };
  publicationTarget = (): PublicationTarget | null => {
    if (this.state.structure) {
      const { structure, selectedOccurrences, gamebookEntryId } = this.state;
      return bookPublicationTarget(structure, selectedOccurrences, gamebookEntryId ?? undefined);
    }
    const selected = this.state.selected;
    return selected && selected.source.permissions.publish
      ? { kind: 'article', document: selected.source.revision.exact }
      : null;
  };
  canWithdrawBook = (): boolean =>
    Boolean(
      this.input.canPublish &&
      this.input.canWithdrawBook &&
      this.port.reviewWithdrawal &&
      this.state.structure &&
      this.state.currentBookPublication?.state === 'published',
    );
  private withdrawalTarget = (): PublicationTarget | null => {
    const structure = this.state.structure;
    return this.canWithdrawBook() && structure
      ? { kind: 'book', catalogueId: structure.catalogueId, structureRevision: structure.revision, chapters: [] }
      : null;
  };
  reviewPublication = () => this.prepareReview(false);
  reviewWithdrawal = () => this.prepareReview(true);
  private prepareReview = async (withdrawal: boolean): Promise<boolean> => {
    const selected = this.state.selected;
    if (
      !this.canMutate() ||
      !this.input.canPublish ||
      selected?.dirty ||
      selected?.snapshotPending ||
      selected?.invalid ||
      selected?.uploading
    )
      return false;
    const target = withdrawal ? this.withdrawalTarget() : this.publicationTarget();
    const release = this.state.currentBookPublication;
    if (!target || (withdrawal && !release)) return false;
    this.patch({ review: null, published: null });
    const prepared = await this.run<PublicationReview>(
      withdrawal ? 'withdraw-review' : 'review',
      async (signal) => {
        const result =
          withdrawal && target.kind === 'book' && release && this.port.reviewWithdrawal
            ? await this.port.reviewWithdrawal(
                {
                  projectId: this.input.projectId,
                  catalogueId: target.catalogueId,
                  structureRevision: target.structureRevision,
                  expectedPublicationId: release.publicationId,
                },
                signal,
              )
            : await this.port.reviewPublication({ projectId: this.input.projectId, target }, signal);
        if (
          result.ok &&
          (Boolean(result.value.withdrawal) !== withdrawal ||
            (withdrawal && result.value.expectedPublicationRevision !== release?.publicationId) ||
            (result.value.currentRelease !== undefined &&
              (target.kind !== 'book' ||
                (result.value.currentRelease?.revision ?? null) !== result.value.expectedPublicationRevision)) ||
            !reviewMatches(result.value, target, this.state.structure) ||
            (result.value.authority !== 'local' && Date.parse(result.value.expiresAt) <= Date.now()))
        )
          return { ok: false, error: failure('invalid') };
        return result;
      },
      (review) => {
        const current = withdrawal ? this.withdrawalTarget() : this.publicationTarget();
        if (current && sameTarget(current, target) && !this.state.selected?.dirty)
          this.patch({
            review,
            ...(review.currentRelease !== undefined ? { currentBookPublication: review.currentRelease } : {}),
          });
      },
    );
    return prepared && this.state.review !== null;
  };
  cancelReview = () => {
    if (!this.canMutate()) return;
    this.patch({ review: null });
  };
  publish = async (classification?: OpeningClassification, recheck?: () => Promise<boolean>): Promise<boolean> => {
    if (
      !this.current() ||
      this.state.operation ||
      !this.input.canPublish ||
      (this.hasUnresolvedCommand() && !this.publishAttempt)
    )
      return false;
    const replay = !!this.publishAttempt;
    if (!this.publishAttempt) {
      const { review, selected } = this.state;
      const target = review?.withdrawal ? this.withdrawalTarget() : this.publicationTarget();
      if (
        !review ||
        !target ||
        !sameTarget(target, review.target) ||
        selected?.dirty ||
        selected?.snapshotPending ||
        selected?.uploading ||
        selected?.invalid ||
        (review.authority !== 'local' && Date.parse(review.expiresAt) <= Date.now())
      ) {
        this.patch({
          review: null,
          issue: { kind: 'stale', message: workspaceFeedbackMessage('review-required') },
        });
        return false;
      }
      if (
        classification &&
        (review.authority !== 'local' || review.target.kind !== 'article' || !review.articleSnapshot?.realm)
      )
        return false;
      this.publishAttempt = {
        command: {
          projectId: this.input.projectId,
          review,
          idempotencyKey: crypto.randomUUID(),
          ...(classification ? { classification: structuredClone(classification) } : {}),
        },
        recheck,
      };
    }
    const { command: attempt, recheck: recheckOriginal } = this.publishAttempt;
    return this.run<PublicationRecord>(
      attempt.review.withdrawal ? 'withdraw' : 'publish',
      async (signal) => {
        const result = await this.port.publish(attempt, signal);
        // Authorization may fail before Kernel reaches an existing publication receipt.
        if (!result.ok && replay && attempt.review.articleSnapshot?.realm)
          return { ok: false, error: failure('uncertain') };
        if (!result.ok) return result;
        const entries = result.value.entries;
        const localTarget =
          attempt.review.authority === 'local' && attempt.review.target.kind === 'article'
            ? attempt.review.target.document
            : null;
        const validLocalReadback = localTarget
          ? entries.length === 1 &&
            entries[0]?.occurrenceId === null &&
            entries[0]?.title === attempt.review.entries[0]?.title &&
            'postId' in entries[0].document &&
            entries[0].document.postId === localTarget.postId &&
            !!result.value.readbackSelection &&
            result.value.readbackSelection.visibility === 'published' &&
            sameExact(entries[0].document, result.value.readbackSelection.revision.exact) &&
            (await validRevision(result.value.readbackSelection.revision))
          : entries.length === attempt.review.entries.length &&
            entries.every((entry, index) => {
              const reviewed = attempt.review.entries[index];
              return (
                reviewed?.occurrenceId === entry.occurrenceId &&
                reviewed.title === entry.title &&
                sameBookDocument(entry.document, reviewed.document)
              );
            });
        if (
          result.value.state !== (attempt.review.withdrawal ? 'withdrawn' : 'published') ||
          (attempt.review.target.kind === 'book' &&
            result.value.gamebookEntryId !== attempt.review.target.gamebookEntryId) ||
          !validLocalReadback
        )
          return { ok: false, error: failure('uncertain') };
        return result;
      },
      (published) => {
        this.publishAttempt = null;
        // A Book release does not change the visibility of a reused discussion draft.
        const publishedPost = attempt.review.target.kind === 'article' ? attempt.review.target.document.postId : null;
        this.complete(
          attempt.review.withdrawal
            ? 'withdrawn'
            : attempt.review.authority === 'local'
              ? 'article-published'
              : 'published',
          {
            ...(published.readbackSelection && this.state.selected
              ? { selected: { ...this.state.selected, source: published.readbackSelection, dirty: false } }
              : {}),
            published,
            ...(attempt.review.target.kind === 'book' ? { currentBookPublication: published } : {}),
            ...(attempt.review.withdrawal ? { selectedOccurrences: new Set<string>(), gamebookEntryId: null } : {}),
            review: null,
            documents: {
              ...this.state.documents,
              items: this.state.documents.items.map((row) =>
                row.postId === publishedPost ? { ...row, state: 'published' } : row,
              ),
            },
            publications: {
              ...this.state.publications,
              items: [
                published,
                ...this.state.publications.items.filter(
                  (row) => row.publicationId !== published.publicationId || row.revision !== published.revision,
                ),
              ],
            },
          },
        );
      },
      true,
      async (error) => {
        if (error.kind === 'uncertain' || error.kind === 'unavailable') return false;
        // The form owns a confirmed filing change. Keep the frozen article, retire its consent and key.
        const refreshed = error.recheckClassification && attempt.classification && (await recheckOriginal?.());
        if (!this.current()) return true;
        this.publishAttempt = null;
        if (refreshed) return true;
        this.patch({
          review: null,
          ...(error.replacedPublicationId ? { currentBookPublication: null } : {}),
        });
        return false;
      },
    );
  };
  loadPublications = async (pages: CursorPage[]): Promise<boolean> => {
    if (this.hasUnresolvedCommand() || !pages.length) return false;
    const cursor = pages.at(-1)?.cursor ?? null;
    return this.run(
      'publications',
      (signal) => this.port.publications({ projectId: this.input.projectId, cursor }, signal),
      (publications) => this.patch({ publications, publicationPages: pages }),
    );
  };
  retry = async () => {
    if (this.saveAttempt) return this.save();
    if (this.reapplyAttempt) return this.sendBlockReapply();
    if (this.createAttempt) return this.createDraft(this.createAttempt.title);
    if (this.nativeCreateAttempt) return this.createNativeDraft(this.nativeCreateAttempt);
    if (this.state.failedDocumentPages) return this.loadDocuments(this.state.failedDocumentPages);
    if (this.organizeAttempt) return this.organize(this.organizeAttempt.change);
    if (this.publishAttempt) return this.publish();
    return false;
  };
}
