import { insertHistoryScene } from './history-scene';
import type { SceneRange } from './chapter-scene';
import { chapterEdits, type Side } from './chapter-edits';
import { fromPlainText, hasDocumentContent, serializeDocument, type DocumentNode } from '@rezics/document';
import type { Locale } from '../paraglide/runtime.js';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import type { StudioFailure, StudioResult } from './contract';
import {
  sameHostedTarget,
  sameHostedViewer,
  type HostedBookNative,
  type HostedDocumentTarget,
  type HostedDraftPointNative,
  type HostedOwnedBook,
  type HostedOwnerViewer,
  type HostedRootAppendNative,
} from './hosted-contract';
import { hostedOccurrenceId } from './hosted-structure';
import type { EditableHostedChapter } from './hosted-draft-points';
import type { ManuscriptInput, ManuscriptNative, ManuscriptReceipt, ManuscriptView } from './manuscript-contract';

export type ManuscriptBinding = {
  viewer: HostedOwnerViewer;
  locale: Locale;
  csrfToken: string;
  source: HistoricalReaderSource;
};

export function manuscriptReaderCurrent({ viewer, source, csrfToken }: ManuscriptBinding) {
  const origin = source.read();
  const admitted = (now: typeof origin) =>
    now.healthy &&
    now.credentialMode === 'session' &&
    now.csrfReady &&
    now.state === 'signed-in' &&
    now.subject === viewer.accountId &&
    now.sourceId === origin.sourceId &&
    now.generation === origin.generation;
  return () => Boolean(csrfToken) && admitted(origin) && admitted(source.read());
}

export type ManuscriptPlacement = {
  sourceJump?: import('./narrata-source-address').StoryJump | undefined;
  translation?: boolean;
  language?: string | null | undefined;
  occurrenceId: string;
  title: string;
  target: HostedDocumentTarget;
  revisionId: string;
};
export type ManuscriptSelection =
  | { kind: 'create' }
  | { kind: 'opening'; catalogueId: string }
  | { kind: 'chapter'; catalogueId: string; documentId?: string; placement?: ManuscriptPlacement };

type Ports = {
  native: ManuscriptNative;
  books: Pick<HostedBookNative, 'readOwn'> & HostedRootAppendNative & HostedDraftPointNative;
  navigation?: {
    read: (
      data: { catalogueId: string; revisionId: string; occurrenceId: string; expectedViewer: HostedOwnerViewer },
      signal: AbortSignal,
    ) => Promise<EditableHostedChapter['item'] | null>;
    replace: (revision: string | null) => void;
  };
};
type Intent =
  | { kind: 'save'; body: ManuscriptInput; base: ManuscriptView | null; titleFromRevisionId?: string }
  | { kind: 'visibility'; base: ManuscriptView; visibility: 'published' | 'draft' }
  | { kind: 'append' | 'repin'; base: ManuscriptView; title: string; occurrenceId: string; expectedRevisionId: string };
type Command = Intent & { idempotencyKey: string };

export type OpeningReview = {
  kind: 'opening';
  action: 'publish' | 'withdraw' | 'discard';
  base: ManuscriptView;
  published: ManuscriptView | null;
  /** Withdrawal affects every release. This observed pointer is context only, never a write target. */
  releaseId?: string | null;
  idempotencyKey: string;
};

type Review = Extract<Command, { kind: 'append' | 'repin' }> | OpeningReview;

type EditorState = {
  phase:
    | 'opening'
    | 'editing'
    | 'copying'
    | 'preparing'
    | 'review'
    | 'sending'
    | 'uncertain'
    | 'confirming'
    | 'failed-read'
    | 'created'
    | 'placed'
    | 'ended';
  working: ManuscriptInput;
  snapshot: 'ready' | 'pending' | 'invalid';
  recovery: DocumentNode | null;
  dirty: boolean;
  outlineConflict?: 'changed' | 'detached';
  uploading: boolean;
  saved: ManuscriptView | null;
  copiedFrom: ManuscriptView | null;
  error: StudioFailure | null;
  review: Review | null;
  created: HostedOwnedBook | null;
  placed: { revisionId: string; title: string } | null;
  acknowledged: boolean;
  openingResult: OpeningReview['action'] | null;
};

const blank = (): ManuscriptInput => ({
  title: '',
  body: fromPlainText('', 'blocks'),
  licence: 'LicenseRef-rezics-terms',
  subjectIds: [],
});

export function validManuscriptTitle(title: string) {
  return Boolean(title.trim()) && [...title.trim()].length <= 256;
}

export function exactTarget({ catalogueId, documentId, revisionId, sha256 }: ManuscriptView): HostedDocumentTarget {
  return { catalogueId, documentId, revisionId, sha256 };
}

const unavailable: StudioFailure = { kind: 'unavailable', message: '' };
const stale: StudioFailure = { kind: 'stale', message: '' };

/** One editor owns one active request. Acknowledgement retires the write before any readback. */
export class ManuscriptEditorVisit {
  private state: EditorState = {
    phase: 'opening',
    working: blank(),
    snapshot: 'ready',
    recovery: null,
    uploading: false,
    dirty: false,
    saved: null,
    copiedFrom: null,
    error: null,
    review: null,
    created: null,
    placed: null,
    acknowledged: false,
    openingResult: null,
  };
  private readonly emptyBody = this.state.working.body;
  private readonly listeners = new Set<() => void>();
  private readonly request = new AbortController();
  readonly signal = this.request.signal;
  private readonly readerCurrent;
  private readonly address;
  private command: Command | null = null;
  private receipt: ManuscriptReceipt | null = null;
  // Only a confirmed root append can advance the draft without changing the placement under edit.
  private appendedHead: string | undefined;
  private placedOccurrence: string | undefined;
  /** The location, unlike the document ID, describes a particular use of a chapter. */
  returnPlacement() {
    if (this.state.outlineConflict) return null;
    const { placed } = this.state;
    if (placed && this.placedOccurrence) return { occurrenceId: this.placedOccurrence, revisionId: placed.revisionId };
    const placement = this.selection.kind === 'chapter' && this.selection.placement;
    if (!placement || placement.translation) return null;
    return { occurrenceId: placement.occurrenceId, revisionId: this.appendedHead ?? placement.revisionId };
  }
  get outlineAdvanced() {
    return this.appendedHead !== undefined || !!this.state.outlineConflict;
  }
  acceptAppend = (expected: string, revisionId: string) => {
    if (!this.isCurrent() || this.selection.kind !== 'chapter' || this.state.phase !== 'editing') return false;
    if (this.state.outlineConflict) return false;
    if ((this.appendedHead ?? this.selection.placement?.revisionId ?? expected) !== expected) return false;
    this.appendedHead = revisionId;
    void this.refreshNavigation(revisionId);
    return true;
  };
  private publishedRevisionId: string | undefined;
  private readonly unsubscribe: () => void;

  constructor(
    readonly selection: ManuscriptSelection,
    private readonly binding: ManuscriptBinding,
    private readonly ports: Ports,
    private readonly active: () => boolean,
  ) {
    this.readerCurrent = manuscriptReaderCurrent(binding);
    this.address = { expectedViewer: { ...binding.viewer }, locale: binding.locale };
    this.unsubscribe = binding.source.subscribe(() => {
      if (!this.isCurrent()) this.dispose();
    });
  }

  snapshot = () => this.state;
  /** A first save can identify the draft even if another device wins the race to read it back. */
  savedTarget = (): ManuscriptReceipt | null => (this.isCurrent() ? (this.receipt ?? this.state.saved) : null);
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  isCurrent = () => !this.request.signal.aborted && this.readerCurrent() && this.active();
  private update(patch: Partial<EditorState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
  dispose = () => {
    if (this.request.signal.aborted) return;
    this.unsubscribe();
    this.request.abort();
    this.command = null;
    this.receipt = null;
    this.update({
      phase: 'ended',
      saved: null,
      copiedFrom: null,
      working: blank(),
      recovery: null,
      review: null,
      created: null,
      dirty: false,
    });
  };
  private fail(error: StudioFailure) {
    if (error.kind === 'denied' || error.kind === 'withdrawn') return this.dispose();
    this.command = null;
    this.update({ error, phase: 'editing', review: null });
  }

  private async owner(catalogueId: string, signal = this.signal) {
    const viewer = this.address.expectedViewer;
    const result = await this.ports.books.readOwn(viewer.accountId, catalogueId, signal, viewer);
    if (!result.ok) return result;
    const { item, viewer: actual } = result.value;
    if (item.threadId !== null || item.catalogueId !== catalogueId || !sameHostedViewer(viewer, actual))
      return { ok: false as const, error: { kind: 'denied' as const, message: '' } };
    return result;
  }

  /** A receipt retires the old links immediately. It cannot supply the new placements. */
  private async refreshNavigation(revisionId: string, pin?: HostedDocumentTarget) {
    const { navigation } = this.ports;
    if (!navigation || this.selection.kind !== 'chapter' || !this.selection.placement) return;
    const { catalogueId, placement } = this.selection;
    navigation.replace(null);
    const current = () =>
      this.isCurrent() &&
      !this.state.outlineConflict &&
      (this.state.placed?.revisionId ?? this.appendedHead) === revisionId;
    try {
      const row = await navigation.read(
        { catalogueId, revisionId, occurrenceId: placement.occurrenceId, expectedViewer: this.address.expectedViewer },
        this.signal,
      );
      if (!current() || row?.occurrenceId !== placement.occurrenceId || (pin && !sameHostedTarget(row.target, pin)))
        return;
      const owner = await this.owner(catalogueId);
      if (current() && owner.ok && owner.value.item.headRevisionId === revisionId) navigation.replace(revisionId);
    } catch {
      // The write succeeded. Keep the receipt and the link to reopen the book even if the outline is unavailable.
    }
  }

  private async head(
    catalogueId: string,
    documentId: string,
    signal = this.signal,
  ): Promise<StudioResult<ManuscriptView>> {
    const result = await this.ports.native.readDocument({ ...this.address, catalogueId, documentId }, signal);
    if (!result.ok) return result;
    const view = result.value;
    if (
      view.catalogueId !== catalogueId ||
      view.documentId !== documentId ||
      view.authorId !== this.address.expectedViewer.accountId ||
      view.headRevisionId !== view.revisionId ||
      (catalogueId !== documentId && view.visibility !== 'draft')
    )
      return { ok: false, error: { kind: 'denied', message: '' } };
    return result;
  }

  open = async () => {
    if (!this.isCurrent() || this.state.phase !== 'opening') return;
    const selection = this.selection;
    if (selection.kind === 'chapter' && selection.placement && !selection.documentId) return this.dispose();
    if (selection.kind === 'create' || (selection.kind === 'chapter' && !selection.documentId)) {
      this.update({ phase: 'editing' });
      return;
    }
    const documentId = selection.kind === 'opening' ? selection.catalogueId : selection.documentId!;
    if (
      selection.kind === 'chapter' &&
      (documentId === selection.catalogueId ||
        (selection.placement &&
          (selection.placement.target.catalogueId !== selection.catalogueId ||
            selection.placement.target.documentId !== documentId)))
    )
      return this.dispose();
    await this.readSaved(selection.catalogueId, documentId);
  };

  private async readSaved(catalogueId: string, documentId: string) {
    const failed = (error: StudioFailure) => {
      if (error.kind === 'denied' || error.kind === 'withdrawn') return this.dispose();
      this.update({ phase: 'failed-read', error });
    };
    this.update({ phase: 'confirming', error: null });
    try {
      if (this.selection.kind === 'create') {
        const result = await this.owner(catalogueId);
        if (!this.isCurrent()) return;
        if (!result.ok) return failed(result.error);
        // A replay can acknowledge the original creation after a later edit or publication.
        const { item } = result.value;
        if (
          item.threadId !== null ||
          item.documentRevisionId !== this.receipt?.revisionId ||
          item.visibility !== 'draft'
        )
          return failed(stale);
        this.update({ phase: 'created', created: result.value });
        return;
      }
      const result = await this.head(catalogueId, documentId);
      if (!this.isCurrent()) return;
      if (!result.ok) return failed(result.error);
      if (
        this.receipt &&
        (!sameHostedTarget(result.value, this.receipt) ||
          result.value.publishedRevisionId !== this.publishedRevisionId ||
          result.value.visibility !== (this.publishedRevisionId ? 'published' : 'draft') ||
          ((this.state.openingResult === 'discard' || this.state.openingResult === 'publish') &&
            result.value.openingChanged !== false))
      )
        return failed(stale);
      const { title, body, licence, subjectIds } = result.value;
      this.update({
        phase: 'editing',
        saved: result.value,
        copiedFrom: null,
        working: {
          title,
          body,
          licence,
          subjectIds,
          ...(catalogueId === documentId ? { byline: result.value.byline ?? null } : {}),
        },
        dirty: false,
        snapshot: 'ready',
        acknowledged: Boolean(this.receipt),
      });
    } catch {
      if (this.isCurrent()) failed(unavailable);
    }
  }

  edit = (patch: Partial<ManuscriptInput>, snapshot = this.state.snapshot, recovery = this.state.recovery) => {
    if (!this.isCurrent() || this.state.phase !== 'editing') return;
    this.update({
      working: { ...this.state.working, ...patch },
      snapshot,
      recovery: snapshot === 'invalid' ? recovery : null,
      dirty: true,
      acknowledged: false,
      openingResult: null,
      error: this.state.error?.kind === 'stale' ? this.state.error : null,
    });
  };
  uploadState = (uploading: boolean) => {
    if (this.isCurrent() && this.state.phase === 'editing' && uploading !== this.state.uploading)
      this.update({ uploading });
  };
  observeHistoryHead = (head: ManuscriptView, revisionId: string) => {
    if (!this.isCurrent() || this.state.phase !== 'editing' || this.state.saved !== head) return;
    if (head.revisionId !== revisionId) this.fail(stale);
  };
  private reviewBase() {
    const { phase, saved, dirty, snapshot, uploading, error } = this.state;
    return this.isCurrent() &&
      phase === 'editing' &&
      !dirty &&
      !uploading &&
      snapshot === 'ready' &&
      error?.kind !== 'stale'
      ? saved
      : null;
  }

  canStartNextChapter = (state: EditorState) =>
    this.state === state &&
    this.selection.kind === 'chapter' &&
    !this.selection.documentId &&
    !this.selection.placement &&
    !state.error &&
    this.reviewBase() !== null;

  canCopyVersion = () => this.reviewBase() !== null;

  /** Recheck the inspected bytes and the current head. Save still targets the original editing baseline. */
  copyVersion = async (
    source: ManuscriptView,
    imagesAvailable: (view: ManuscriptView, signal: AbortSignal) => Promise<boolean>,
  ) => {
    const saved = this.reviewBase();
    if (
      !saved ||
      source.authorId !== this.address.expectedViewer.accountId ||
      source.catalogueId !== saved.catalogueId ||
      source.documentId !== saved.documentId ||
      source.visibility !== saved.visibility ||
      source.revisionId === saved.revisionId
    )
      return;
    if (source.headRevisionId !== saved.revisionId) return this.fail(stale);
    this.update({ phase: 'copying', error: null });
    const { signal } = this.request;
    try {
      const { catalogueId, documentId, revisionId } = source;
      const result = await this.ports.native.readDocument(
        { ...this.address, catalogueId, documentId, revisionId },
        signal,
      );
      if (!this.isCurrent()) return;
      if (!result.ok) return this.fail(result.error);
      const version = result.value;
      if (version.authorId !== source.authorId || !sameHostedTarget(version, source)) return this.dispose();
      if (version.headRevisionId !== saved.revisionId || version.visibility !== saved.visibility)
        return this.fail(stale);
      const ready = await imagesAvailable(version, signal);
      if (!this.isCurrent()) return;
      if (!ready) return this.fail(unavailable);
      const { title, body, licence, subjectIds } = version;
      this.update({
        phase: 'editing',
        working: structuredClone({
          title,
          body,
          licence,
          subjectIds,
          ...(catalogueId === documentId ? { byline: version.byline ?? null } : {}),
        }),
        copiedFrom: version,
        dirty: true,
        acknowledged: false,
        openingResult: null,
      });
    } catch {
      if (this.isCurrent()) this.fail(unavailable);
    }
  };

  /** History can add prose only to the exact, clean chapter whose gaps the writer reviewed. */
  insertScene = async (
    state: EditorState,
    source: ManuscriptView,
    range: SceneRange,
    gap: number,
    caller: AbortSignal,
  ) => {
    const saved = state.saved;
    const signal = AbortSignal.any([caller, this.signal]);
    const current = () => !signal.aborted && this.state === state && this.reviewBase() === saved;
    if (
      !saved ||
      !current() ||
      state.error ||
      state.copiedFrom ||
      this.selection.kind !== 'chapter' ||
      saved.catalogueId !== this.selection.catalogueId ||
      source.catalogueId !== saved.catalogueId ||
      source.documentId !== saved.documentId ||
      source.authorId !== this.address.expectedViewer.accountId ||
      source.visibility !== 'draft' ||
      saved.visibility !== 'draft' ||
      source.revisionId === saved.revisionId ||
      source.headRevisionId !== saved.revisionId ||
      saved.headRevisionId !== saved.revisionId
    )
      return;
    const { catalogueId, documentId, revisionId } = source;
    const reviewed = { ...range };
    const read = await this.ports.native.readDocument({ ...this.address, catalogueId, documentId, revisionId }, signal);
    if (!current()) return;
    if (!read.ok) {
      if (read.error.kind === 'denied' || read.error.kind === 'withdrawn') this.dispose();
      else if (read.error.kind === 'stale') this.fail(stale);
      return;
    }
    const fresh = read.value;
    if (fresh.authorId !== source.authorId || fresh.visibility !== 'draft' || !sameHostedTarget(fresh, source))
      return this.dispose();
    if (
      fresh.headRevisionId !== saved.revisionId ||
      fresh.title !== source.title ||
      serializeDocument(fresh.body) !== serializeDocument(source.body)
    )
      return this.fail(stale);
    const body = insertHistoryScene(state.working.body, fresh.body, reviewed, gap);
    if (!body) return 'limit' as const;
    // Reuse the owner, outline and live-head checks, retaining the ordinary conditional save.
    const receipt = await this.restoreChapter(state, { body, title: state.working.title }, signal);
    return receipt && { ...receipt, range: reviewed, gap, revisionId };
  };

  /** Revalidate this open draft only. A returned file never chooses a read or write address. */
  confirmChapter = async (state: EditorState, signal: AbortSignal) => {
    const active = () => this.isCurrent() && !signal.aborted && this.state === state;
    const { saved } = state;
    if (
      !active() ||
      this.selection.kind !== 'chapter' ||
      !saved ||
      state.phase !== 'editing' ||
      state.snapshot !== 'ready' ||
      state.uploading ||
      state.copiedFrom ||
      state.error
    )
      return false;
    const result = await this.head(saved.catalogueId, saved.documentId, AbortSignal.any([signal, this.signal]));
    if (!active()) return false;
    if (result.ok && sameHostedTarget(saved, result.value)) return true;
    if (result.ok || result.error.kind === 'stale') this.fail(stale);
    else if (result.error.kind === 'denied' || result.error.kind === 'withdrawn') this.dispose();
    return false;
  };

  canStartFromFile = () => {
    const { working, saved, phase, snapshot, uploading, error } = this.state;
    return (
      this.isCurrent() &&
      phase === 'editing' &&
      !saved &&
      !this.receipt &&
      !error &&
      !uploading &&
      snapshot === 'ready' &&
      working.body === this.emptyBody &&
      (this.selection.kind === 'create' || (this.selection.kind === 'chapter' && !this.selection.documentId))
    );
  };

  canStartScene = (state: EditorState) =>
    state === this.state &&
    !state.dirty &&
    this.selection.kind === 'chapter' &&
    !this.selection.placement &&
    this.canStartFromFile();

  /** Only an untouched new chapter can receive a scene. Read the selected save
   * first, then recheck ownership and the live head immediately before staging. */
  sceneSource = async (state: EditorState, target: HostedDocumentTarget, confirm: boolean, caller: AbortSignal) => {
    const { catalogueId, documentId, revisionId } = target;
    const signal = AbortSignal.any([caller, this.signal]);
    const current = () => !signal.aborted && this.canStartScene(state);
    if (
      !current() ||
      this.selection.kind !== 'chapter' ||
      this.selection.catalogueId !== catalogueId ||
      documentId === catalogueId
    )
      return null;
    if (confirm) {
      const owner = await this.owner(catalogueId, signal);
      if (!owner.ok || !current()) return null;
    }
    const result = confirm
      ? await this.head(catalogueId, documentId, signal)
      : await this.ports.native.readDocument({ ...this.address, catalogueId, documentId, revisionId }, signal);
    if (!current() || !result.ok) return null;
    const view = result.value;
    if (view.visibility !== 'draft' || view.authorId !== this.address.expectedViewer.accountId) return null;
    if (!sameHostedTarget(view, target) || view.headRevisionId !== revisionId) return 'changed' as const;
    return view.body;
  };

  startFromFile = (state: EditorState, draft: { body: ManuscriptInput['body']; title: string | null }) => {
    if (this.state !== state || !this.canStartFromFile() || (state.working.title && draft.title)) return;
    return this.stageWriting(state, draft.body, draft.title ?? state.working.title);
  };

  /** A backup supplies only writing. The open chapter owns every read and the next save's validator. */
  restoreChapter = async (
    state: EditorState,
    writing: Pick<ManuscriptInput, 'title' | 'body'>,
    signal: AbortSignal,
  ) => {
    const selection = this.selection;
    const current = () => !signal.aborted && this.isCurrent() && this.state === state;
    if (
      selection.kind !== 'chapter' ||
      !current() ||
      state.error ||
      state.phase !== 'editing' ||
      state.uploading ||
      state.snapshot !== 'ready' ||
      state.copiedFrom
    )
      return;
    const result = await this.owner(selection.catalogueId, AbortSignal.any([this.signal, signal]));
    if (!current()) return;
    if (!result.ok) {
      if (result.error.kind === 'denied' || result.error.kind === 'withdrawn') this.dispose();
      return;
    }
    if (
      !state.outlineConflict &&
      selection.placement &&
      (this.appendedHead ?? selection.placement.revisionId) !== result.value.item.headRevisionId
    )
      return;
    if (!state.saved) {
      if (!state.dirty && this.canStartFromFile()) return this.startFromFile(state, writing);
      return;
    }
    if (!(await this.confirmChapter(state, signal)) || !current()) return;
    return this.stageWriting(state, writing.body, writing.title);
  };

  stageChapter = (state: EditorState, body: ManuscriptInput['body']) =>
    this.stageWriting(state, body, state.working.title);

  private stageWriting(state: EditorState, body: ManuscriptInput['body'], title: string) {
    if (!this.isCurrent() || this.state !== state || state.phase !== 'editing') return;
    this.edit({ body, title }, 'ready');
    const staged = this.state;
    return {
      staged,
      undo: () => {
        if (this.isCurrent() && this.state === staged) this.update(state);
      },
    };
  }

  /** Discard only the obsolete placement. The private document still needs a fresh conflict review. */
  continuePrivately = (snapshot: EditorState) => {
    if (
      !this.isCurrent() ||
      this.state !== snapshot ||
      snapshot.outlineConflict !== 'changed' ||
      snapshot.phase !== 'editing' ||
      snapshot.error?.kind !== 'stale' ||
      !snapshot.dirty ||
      snapshot.uploading ||
      snapshot.snapshot !== 'ready'
    )
      return;
    this.update({ outlineConflict: 'detached' });
  };

  /** A failed conditional save never changes its baseline until the author reviews the new one. */
  readComparison = async (snapshot: EditorState, signal: AbortSignal) => {
    const { saved, outlineConflict } = snapshot;
    // Local typing can outlive the read. Reuse its result only for this unresolved baseline.
    const active = () =>
      this.isCurrent() &&
      !signal.aborted &&
      this.state.phase === 'editing' &&
      this.state.saved === saved &&
      this.state.error?.kind === 'stale' &&
      this.state.dirty &&
      this.state.outlineConflict === outlineConflict &&
      outlineConflict !== 'changed';
    if (!saved || this.state !== snapshot || !active() || snapshot.uploading || snapshot.snapshot !== 'ready')
      return null;
    const chapter = this.selection.kind === 'chapter' ? this.selection : null;
    const read = AbortSignal.any([signal, this.signal]);
    const checkOwner = async () => {
      const owner = await this.owner(saved.catalogueId, read).catch(() => null);
      if (!active()) return false;
      if (!owner?.ok) {
        if (owner && (owner.error.kind === 'denied' || owner.error.kind === 'withdrawn')) this.dispose();
        return false;
      }
      if (
        !snapshot.outlineConflict &&
        chapter?.placement &&
        (this.appendedHead ?? chapter.placement.revisionId) !== owner.value.item.headRevisionId
      ) {
        this.update({ outlineConflict: 'changed' });
        this.ports.navigation?.replace(null);
        return false;
      }
      return true;
    };
    if (chapter?.placement && !snapshot.outlineConflict && !(await checkOwner())) return null;
    const result = await this.head(saved.catalogueId, saved.documentId, read).catch(() => null);
    if (!active()) return null;
    if (!result?.ok) {
      if (result && (result.error.kind === 'denied' || result.error.kind === 'withdrawn')) this.dispose();
      return null;
    }
    const latest = result.value;
    // A missing title requires the separate erased-title review in a freshly opened editor.
    if ((latest.revisionId === saved.revisionId && !snapshot.outlineConflict) || !latest.title) return null;
    return (draft: EditorState) => {
      const matches = () => active() && this.state === draft && draft.snapshot === 'ready' && !draft.uploading;
      if (!matches()) return null;
      const plan = chapter && !draft.copiedFrom ? chapterEdits(saved, draft.working, latest) : null;
      const stage = async (working: ManuscriptInput) => {
        if (!matches() || this.command) return;
        if (chapter && (!(await checkOwner()) || !matches())) return;
        const fresh = await this.head(saved.catalogueId, saved.documentId, read).catch(() => null);
        if (!matches()) return;
        if (!fresh?.ok) {
          if (fresh && (fresh.error.kind === 'denied' || fresh.error.kind === 'withdrawn')) this.dispose();
          return;
        }
        if (
          !sameHostedTarget(latest, fresh.value) ||
          latest.title !== fresh.value.title ||
          latest.licence !== fresh.value.licence ||
          latest.visibility !== fresh.value.visibility ||
          latest.publishedRevisionId !== fresh.value.publishedRevisionId ||
          JSON.stringify(latest.byline) !== JSON.stringify(fresh.value.byline) ||
          JSON.stringify(latest.subjectIds) !== JSON.stringify(fresh.value.subjectIds)
        )
          return;
        const previous = this.receipt;
        this.receipt = null;
        this.update({ saved: latest, working, error: null, acknowledged: false, openingResult: null });
        const staged = this.state;
        return {
          staged,
          undo: () => {
            if (!this.isCurrent() || this.state !== staged) return;
            this.receipt = previous;
            this.update(draft);
          },
        };
      };
      return {
        latest,
        keepWorking: () => stage(draft.working),
        changes: plan?.changes,
        apply: (choices: ReadonlyMap<number, Side>) => {
          const combined = plan?.combine(choices);
          return combined ? stage(combined) : null;
        },
      };
    };
  };

  canRequestSave = () => {
    const { phase, dirty, working, snapshot, error } = this.state;
    return (
      phase === 'editing' &&
      !this.state.uploading &&
      dirty &&
      snapshot === 'ready' &&
      error?.kind !== 'stale' &&
      validManuscriptTitle(working.title) &&
      working.licence.length <= 128 &&
      working.subjectIds.length <= 128 &&
      hasDocumentContent(working.body)
    );
  };

  canSave = () => this.canRequestSave() && Boolean(this.state.working.licence.trim());

  save = async () => {
    if (!this.isCurrent() || !this.canSave()) return;
    const { working, saved } = this.state;
    const body = structuredClone({ ...working, title: working.title.trim(), licence: working.licence.trim() });
    const source = this.selection.kind === 'opening' ? this.state.copiedFrom : null;
    await this.send({
      kind: 'save',
      body,
      base: saved,
      idempotencyKey: crypto.randomUUID(),
      ...(source?.title ? { titleFromRevisionId: source.revisionId } : {}),
    });
  };

  reviewOpening = async (action: OpeningReview['action']) => {
    const base = this.reviewBase();
    if (!base || this.selection.kind !== 'opening' || (action === 'publish' && !base.title)) return;
    if (base.visibility === 'draft') {
      if (action !== 'publish') return;
    } else if (!base.publishedRevisionId || (action !== 'withdraw' && !base.openingChanged)) return;
    await this.prepareOpening(action, base);
  };

  retryWithdrawalDetails = async (review: OpeningReview) => {
    if (
      !this.isCurrent() ||
      review.action !== 'withdraw' ||
      this.state.phase !== 'review' ||
      this.state.review !== review
    )
      return;
    await this.prepareOpening('withdraw', review.base);
  };

  private async prepareOpening(action: OpeningReview['action'], base: ManuscriptView) {
    const { catalogueId, documentId, publishedRevisionId } = base;
    const idempotencyKey = crypto.randomUUID();
    const review: OpeningReview = { kind: 'opening', base, published: null, idempotencyKey, action };
    if (!publishedRevisionId) return this.update({ phase: 'review', error: null, review });

    this.update({ phase: 'preparing', review: null, error: null });
    // Optional details must not leave an urgent withdrawal waiting on a stalled request.
    const signal = action === 'withdraw' ? AbortSignal.any([this.signal, AbortSignal.timeout(5_000)]) : this.signal;
    const missing = { ok: false, error: unavailable } as const;
    const [exact, book] = await Promise.all([
      publishedRevisionId === base.revisionId
        ? { ok: true as const, value: base }
        : this.ports.native
            .readDocument({ ...this.address, catalogueId, documentId, revisionId: publishedRevisionId }, signal)
            .catch(() => missing),
      action === 'withdraw' ? this.owner(catalogueId, signal).catch(() => missing) : undefined,
    ]);
    if (!this.isCurrent()) return;
    // Missing context must not block an urgent withdrawal. A revoked visit or an observed change still wins.
    if (book && !book.ok && book.error.kind !== 'unavailable') return this.fail(book.error);
    if (!exact.ok && (action !== 'withdraw' || exact.error.kind !== 'unavailable')) return this.fail(exact.error);
    if (book?.ok) {
      const { item } = book.value;
      if (
        item.threadId !== null ||
        item.documentRevisionId !== base.revisionId ||
        item.visibility !== 'published' ||
        item.publishedRevisionId !== publishedRevisionId
      )
        return this.fail(stale);
      review.releaseId = item.publicationId;
    }
    if (exact.ok) {
      const published = exact.value;
      if (
        published.authorId !== this.address.expectedViewer.accountId ||
        published.catalogueId !== catalogueId ||
        published.documentId !== documentId ||
        published.revisionId !== publishedRevisionId
      )
        return this.dispose();
      if (
        published.headRevisionId !== base.revisionId ||
        published.visibility !== 'published' ||
        published.publishedRevisionId !== publishedRevisionId
      )
        return this.fail(stale);
      if (action === 'discard' && !published.title) return this.fail(stale);
      review.published = published;
    }
    this.update({ phase: 'review', error: null, review });
  }

  /** Check the current outline before review. An observed occurrence stays bound to its original outline revision. */
  review = async (title: string) => {
    const saved = this.reviewBase();
    if (this.state.outlineConflict || !saved || this.selection.kind !== 'chapter' || !validManuscriptTitle(title))
      return;
    const idempotencyKey = crypto.randomUUID();
    const placement = this.selection.placement;
    // A language body can be saved here. Only the language association command may replace its pin.
    if (placement?.translation || (placement && sameHostedTarget(placement.target, saved))) return;
    this.update({ phase: 'preparing', error: null });
    try {
      const owner = await this.owner(saved.catalogueId);
      if (!this.isCurrent()) return;
      if (!owner.ok) return this.fail(owner.error);
      const expectedRevisionId = owner.value.item.headRevisionId;
      if (placement && (this.appendedHead ?? placement.revisionId) !== expectedRevisionId) return this.fail(stale);
      const occurrenceId = placement?.occurrenceId ?? (await hostedOccurrenceId(saved.catalogueId, idempotencyKey));
      if (!this.isCurrent()) return;
      this.update({
        phase: 'review',
        review: {
          kind: placement ? 'repin' : 'append',
          base: saved,
          idempotencyKey,
          expectedRevisionId,
          occurrenceId,
          title: title.trim(),
        },
      });
    } catch {
      if (this.isCurrent()) this.fail(unavailable);
    }
  };

  cancelReview = () => {
    if (this.isCurrent() && this.state.phase === 'review') this.update({ phase: 'editing', review: null });
  };
  confirm = async (review: EditorState['review']) => {
    if (!review || !this.isCurrent() || this.state.phase !== 'review' || this.state.review !== review) return;
    if (review.kind === 'opening') {
      const { base, action, published, idempotencyKey } = review;
      if (action === 'discard') {
        if (!published?.title) return;
        const { title, body, licence, subjectIds } = published;
        return this.send({
          kind: 'save',
          titleFromRevisionId: published.revisionId,
          base,
          idempotencyKey,
          body: structuredClone({ title, body, licence, subjectIds, byline: published.byline ?? null }),
        });
      }
      return this.send({
        kind: 'visibility',
        base,
        idempotencyKey,
        visibility: action === 'publish' ? 'published' : 'draft',
      });
    }
    // This is the last observation before pinning. An uncertain write retries the reviewed exact target directly.
    this.update({ phase: 'preparing' });
    const result = await this.head(review.base.catalogueId, review.base.documentId).catch(() => ({
      ok: false as const,
      error: unavailable,
    }));
    if (!this.isCurrent()) return;
    if (!result.ok) return this.fail(result.error);
    if (!sameHostedTarget(result.value, review.base)) return this.fail(stale);
    await this.send(review);
  };

  private writeDocument(command: Extract<Command, { kind: 'visibility' | 'save' }>) {
    const { native } = this.ports;
    const { signal } = this.request;
    const { csrfToken } = this.binding;
    const envelope = { ...this.address, idempotencyKey: command.idempotencyKey };
    if (command.kind === 'visibility')
      return native.setVisibility(
        {
          ...envelope,
          catalogueId: command.base.catalogueId,
          expectedRevisionId: command.base.revisionId,
          visibility: command.visibility,
        },
        signal,
        csrfToken,
      );
    const { body, base } = command;
    if (base)
      return native.reviseDocument(
        {
          ...envelope,
          catalogueId: base.catalogueId,
          documentId: base.documentId,
          expectedRevisionId: base.revisionId,
          ...(command.titleFromRevisionId ? { titleFromRevisionId: command.titleFromRevisionId } : {}),
          ...(!base.title && base.documentId === base.catalogueId ? { replaceErasedTitle: true as const } : {}),
          body,
        },
        signal,
        csrfToken,
      );
    if (this.selection.kind === 'create') return native.createBook({ ...envelope, body }, signal, csrfToken);
    if (this.selection.kind !== 'chapter') throw new Error('Missing manuscript head');
    return native.createDocument({ ...envelope, catalogueId: this.selection.catalogueId, body }, signal, csrfToken);
  }

  private async send(command: Command) {
    const replay = this.command === command;
    this.command = command;
    this.update({ phase: 'sending', error: null });
    const uncertain = () => this.update({ phase: 'uncertain', error: { kind: 'uncertain', message: '' } });
    // A transient failure before a retry reaches the server cannot settle a previous lost response.
    const rejected = (error: StudioFailure) =>
      error.kind === 'uncertain' || (replay && error.kind === 'unavailable') ? uncertain() : this.fail(error);
    try {
      if (command.kind !== 'save' && command.kind !== 'visibility') {
        const { title, occurrenceId, expectedRevisionId, idempotencyKey, base } = command;
        const data = {
          catalogueId: base.catalogueId,
          idempotencyKey,
          expectedViewer: this.address.expectedViewer,
          body: { title, occurrenceId, expectedRevisionId, target: exactTarget(base) },
        };
        const { books } = this.ports;
        const { signal } = this.request;
        const { csrfToken } = this.binding;
        const result =
          command.kind === 'append'
            ? await books.appendRootChapter(data, signal, csrfToken)
            : await books.writeDraftPoint({ ...data, kind: 'update' }, signal, csrfToken);
        if (!this.isCurrent()) return;
        if (!result.ok) return rejected(result.error);
        if (result.value.catalogueId !== base.catalogueId || result.value.revisionId === expectedRevisionId)
          return uncertain();
        this.command = null;
        this.placedOccurrence = occurrenceId;
        this.update({ phase: 'placed', placed: { revisionId: result.value.revisionId, title }, review: null });
        if (command.kind === 'repin') void this.refreshNavigation(result.value.revisionId, data.body.target);
        return;
      }
      const result = await this.writeDocument(command);
      if (!this.isCurrent()) return;
      if (!result.ok) return rejected(result.error);
      const receipt = result.value;
      const { catalogueId, documentId } = receipt;
      if (
        (this.selection.kind !== 'create' && this.selection.catalogueId !== catalogueId) ||
        (this.selection.kind === 'chapter') !== (catalogueId !== documentId) ||
        (command.base && (command.base.documentId !== documentId || command.base.revisionId === receipt.revisionId)) ||
        (command.kind === 'visibility' && receipt.sha256 !== command.base.sha256)
      )
        return uncertain();
      this.command = null;
      this.receipt = receipt;
      this.publishedRevisionId =
        command.kind === 'visibility'
          ? command.visibility === 'published'
            ? receipt.revisionId
            : undefined
          : command.base?.publishedRevisionId;
      this.update({
        review: null,
        acknowledged: true,
        dirty: false,
        openingResult: this.state.review?.kind === 'opening' ? this.state.review.action : null,
      });
      await this.readSaved(catalogueId, documentId);
    } catch {
      if (this.isCurrent() && this.command === command) uncertain();
    }
  }

  retry = async () => {
    if (!this.isCurrent()) return;
    if (this.state.phase === 'uncertain' && this.command) await this.send(this.command);
    else if (this.state.phase === 'failed-read') {
      if (this.receipt) await this.readSaved(this.receipt.catalogueId, this.receipt.documentId);
      else {
        this.update({ phase: 'opening' });
        await this.open();
      }
    }
  };
}
