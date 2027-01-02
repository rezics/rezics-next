import { archiveBytesBase64 } from '../private-export/archive-bytes';
import {
  archiveUploadBytes,
  type ArchiveConfirmation,
  type ArchivePreflightItem,
  type ArchiveRecoveryPort,
  type ArchiveReply,
  type ArchiveReviewItem,
  type ArchiveRow,
  type NativeArchivePreflight,
  type NativeArchivePreview,
  type NativeArchiveReview,
  type NativeArchiveStatus,
} from './native';
import { selectedArchiveRecoveryResults } from './results';
import { ownRecoveryValue, recoverySelectionLimit, type RecoverySection } from './selection';
import {
  ArchiveRecoveryVisit,
  type RecoveryBinding,
  type RecoveryReadDirection,
  type RecoveryReaderPath,
  type RecoveryRequest,
} from './visit';

type ResultPage = ReturnType<typeof selectedArchiveRecoveryResults>;
type Confirmation = { uploadId: string; body: ArchiveConfirmation };
type InspectedRow = Readonly<{ ordinal: number; section: string }>;
type Visit = ArchiveRecoveryVisit<
  NativeArchiveStatus,
  ArchiveRow,
  ArchiveReviewItem,
  Confirmation,
  ResultPage['rows'][number],
  Omit<NativeArchivePreview, 'records'>,
  ResultPage['context']
>;
const sectionOf = (choice: ArchiveReviewItem): RecoverySection => {
  switch (choice.kind) {
    case 'entry':
      return 'entries';
    case 'label':
      return 'labels';
    case 'assignment':
      return 'assignments';
    case 'annotation':
      return 'annotations';
    case 'journal':
      return 'journals';
    case 'observation':
      return 'provenance';
  }
};
export const supportedRecoverySection = (section: string): section is RecoverySection =>
  ['entries', 'labels', 'assignments', 'annotations', 'journals', 'provenance'].includes(section);

function readTarget(
  path: RecoveryReaderPath,
  action: RecoveryReadDirection | 'retry',
  next: number | null | undefined,
  destination?: number,
): { after: number; direction: RecoveryReadDirection } | undefined {
  if (action === 'retry') return path.staged?.failed ? path.staged : undefined;
  if (action === 'previous') {
    if (destination === undefined || !path.previous.includes(destination)) return;
    return { after: destination, direction: action };
  }
  if (action === 'next') {
    if (next == null || (destination !== undefined && next !== destination)) return;
    return { after: next, direction: action };
  }
  if (action === 'refresh' && path.current !== null) return { after: path.current, direction: action };
  return { after: -1, direction: 'first' };
}

export class ArchiveEntryRecoveryJourney {
  readonly visit: Visit;
  #port: ArchiveRecoveryPort;
  #listeners = new Set<() => void>();
  #retired = false;
  #busy = false;
  #notice = '';
  #reviewed: NativeArchiveReview['reviewed'] = [];
  #inspectionOnly = new Map<number, InspectedRow>();
  #preflight: NativeArchivePreflight | null = null;
  #preflightUnavailable = false;
  #reviewPreflight: NativeArchivePreflight | null = null;
  #located: { subjectId: string; incarnationId: string; title: string | undefined } | null = null;
  #readback: { row: ResultPage['rows'][number]; value: unknown; failed?: boolean } | null = null;
  #cancelRequest: RecoveryRequest | null = null;
  #cancelAcknowledged = false;
  #cancelNeedsReconcile = false;
  #pendingUpload: { base64: string; key: string; request: RecoveryRequest } | null = null;
  #originalBytes: Uint8Array | null = null;
  #originalName = 'library.json';
  #evidenceId: string | null = null;
  #expiry: ReturnType<typeof setTimeout> | undefined;

  constructor(port: ArchiveRecoveryPort, current: () => RecoveryBinding | null, deadline: number, now = Date.now) {
    this.#port = port;
    this.visit = new ArchiveRecoveryVisit(current, deadline, now);
  }
  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };
  #emit() {
    if (!this.#retired) for (const listener of this.#listeners) listener();
  }
  snapshot() {
    const state = this.visit.state;
    const activeEvidence = state?.upload && !['cancelling', 'cancelled'].includes(state.phase);
    const preflight = activeEvidence ? this.#preflight : null;
    const reviewOrdinals = new Set(
      state && preflight ? this.#reviewChoices(state.choices, preflight).map((item) => item.ordinal) : [],
    );
    const inspectionOnly = activeEvidence ? [...this.#inspectionOnly.values()] : [];
    return {
      state,
      busy: this.#busy,
      notice: this.#notice,
      reviewed: state?.review ? this.#reviewed : [],
      selectedCount: (state?.choices.length ?? 0) + inspectionOnly.length,
      inspectionOnly,
      preflight,
      preflightUnavailable: !!activeEvidence && this.#preflightUnavailable,
      reviewOrdinals,
      canReview: reviewOrdinals.size > 0,
      reviewCurrent: !!state?.review && !!preflight && this.#reviewPreflight === preflight,
      located: activeEvidence ? this.#located : null,
      readback:
        this.#readback && state?.results?.rows.includes(this.#readback.row) && state.phase !== 'expired'
          ? this.#readback
          : null,
      canUpload:
        !!state &&
        !this.#busy &&
        !this.#pendingUpload &&
        !['applying', 'uncertain', 'recoverable', 'cancelling'].includes(state.phase),
      uploadUncertain: !!state && this.#pendingUpload !== null,
      // The retained bytes can outlive a failed replacement. Identify only a pending or admitted upload.
      archiveName:
        state && (this.#pendingUpload || state.upload) && this.#originalBytes
          ? this.#originalName.split(/[\\/]/).pop() || null
          : null,
      originalName: state && this.#originalBytes ? this.#originalName : null,
      retryOriginal:
        !!state &&
        (['uncertain', 'recoverable'].includes(state.phase) ||
          (state.phase === 'cancelling' && this.#cancelNeedsReconcile)),
    };
  }
  retire() {
    this.#retired = true;
    clearTimeout(this.#expiry);
    this.visit.retire();
    this.#originalBytes = null;
    this.#originalName = 'library.json';
    this.#pendingUpload = null;
    this.#reviewed = [];
    this.#clearInspection();
    this.#located = null;
    this.#readback = null;
    this.#listeners.clear();
  }
  #current() {
    return !this.#retired && this.visit.state !== null;
  }
  #invalidatePreflight() {
    this.#preflight = null;
    this.#reviewPreflight = null;
    this.#preflightUnavailable = false;
  }
  #clearInspection() {
    this.#inspectionOnly.clear();
    this.#invalidatePreflight();
  }
  #reviewChoices(
    choices: readonly { ordinal: number; choice: ArchiveReviewItem }[],
    preflight: NativeArchivePreflight,
  ) {
    const eligible = new Set(
      preflight.records
        .filter(
          ({ classification, reasons }) =>
            classification !== 'unsupported' &&
            classification !== 'unbound' &&
            !reasons.includes('target-not-canonical') &&
            !reasons.includes('label-name-in-use'),
        )
        .map(({ ordinal }) => ordinal),
    );
    return choices.filter(({ ordinal }) => eligible.has(ordinal));
  }
  #feedback(reply: ArchiveReply<unknown>) {
    this.#notice =
      reply.kind === 'uncertain' ? 'uncertain' : reply.kind === 'refused' ? `${reply.status}:${reply.code}` : '';
  }
  #retainAcknowledged(
    page: ResultPage,
    selection: readonly Readonly<{ ordinal: number; section: RecoverySection }>[] = this.visit.state!.resultSelection,
  ): ResultPage {
    const state = this.visit.state!;
    const previous = state.results?.context.uploadId === page.context.uploadId ? state.results.rows : [];
    const accepted = previous.filter(
      (row) =>
        (row.status === 'acknowledged' || row.status === 'accepted' || (row.status === 'unchanged' && row.subjectId)) &&
        selection.some((choice) => choice.ordinal === row.ordinal && choice.section === row.section),
    );
    const rows = new Map(page.rows.map((row) => [row.ordinal, row]));
    // A later supplied page cannot erase matching receipts already acknowledged for this selection.
    for (const row of accepted) rows.set(row.ordinal, row);
    return { rows: [...rows.values()], context: page.context };
  }
  async #run(action: () => Promise<void>) {
    this.#busy = true;
    this.#notice = '';
    this.#emit();
    try {
      await action();
    } finally {
      this.#busy = false;
      this.#emit();
    }
  }

  /** File size is checked before reading; native validation receives the original bytes. */
  async upload(file: File) {
    if (!this.snapshot().canUpload) return;
    if (file.size > archiveUploadBytes) {
      this.#notice = 'file_too_large';
      this.#emit();
      return;
    }
    const request = this.visit.startUpload();
    clearTimeout(this.#expiry);
    this.#cancelRequest = null;
    this.#cancelAcknowledged = false;
    this.#cancelNeedsReconcile = false;
    this.#located = null;
    this.#readback = null;
    this.#reviewed = [];
    this.#clearInspection();
    await this.#run(async () => {
      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(await file.arrayBuffer());
      } catch {
        if (!request.signal.aborted && this.#current()) this.#notice = 'file_read_failed';
        return;
      }
      if (request.signal.aborted || !this.#current()) return;
      this.#originalBytes = bytes;
      this.#originalName = file.name;
      this.#pendingUpload = { base64: archiveBytesBase64(bytes), key: crypto.randomUUID(), request };
      await this.#sendUpload();
    });
  }
  async retryUpload() {
    if (!this.#current() || this.#busy || !this.#pendingUpload) return;
    await this.#run(() => this.#sendUpload());
  }
  async #sendUpload() {
    const original = this.#pendingUpload;
    if (!original || original.request.signal.aborted || !this.#current()) return;
    const reply = await this.#port.upload({ base64: original.base64 }, original.key, original.request.signal);
    if (!this.#current() || original !== this.#pendingUpload || original.request.signal.aborted) return;
    this.#feedback(reply);
    if (reply.kind === 'uncertain') return;
    this.#pendingUpload = null;
    if (reply.kind !== 'ok') return;
    const status = reply.value;
    this.#evidenceId = status.uploadId;
    if (!this.visit.admitUpload(original.request, status.uploadId, status, Date.parse(status.expiresAt))) return;
    clearTimeout(this.#expiry);
    this.#expiry = setTimeout(
      () => {
        void this.visit.state;
        this.#located = null;
        this.#readback = null;
        this.#reviewed = [];
        this.#clearInspection();
        this.#emit();
      },
      Math.max(0, Date.parse(status.expiresAt) - Date.now()),
    );
    await this.#page(-1, 'first');
  }
  async page(action: RecoveryReadDirection | 'retry' = 'first', destination?: number) {
    const state = this.visit.state!;
    const target = readTarget(state.pageNavigation, action, state.page?.context.next, destination);
    if (target) await this.#run(() => this.#page(target.after, target.direction));
  }
  async #page(after: number, direction: RecoveryReadDirection) {
    const uploadId = this.visit.state!.upload!.id;
    const request = this.visit.startPage(after, direction);
    const reply = await this.#port.preview(uploadId, after, request.signal);
    if (!this.#current() || this.visit.state?.upload?.id !== uploadId || request.signal.aborted) return;
    this.#feedback(reply);
    if (reply.kind === 'ok') {
      const { records, ...context } = reply.value;
      this.visit.admitPage(request, { rows: records, context });
    } else this.visit.failPage(request);
  }
  choose(choice: ArchiveReviewItem) {
    const snapshot = this.snapshot();
    if (
      snapshot.selectedCount >= recoverySelectionLimit &&
      !snapshot.state?.choices.some(({ ordinal }) => ordinal === choice.ordinal) &&
      !this.#inspectionOnly.has(choice.ordinal)
    )
      throw new Error('selection_limit');
    this.visit.choose(choice.ordinal, sectionOf(choice), choice);
    this.#inspectionOnly.delete(choice.ordinal);
    this.#invalidatePreflight();
    this.#reviewed = [];
    this.#emit();
  }
  inspect(row: ArchiveRow) {
    const state = this.visit.state;
    if (
      !state?.upload ||
      !state.page?.rows.includes(row) ||
      state.choices.some(({ ordinal }) => ordinal === row.ordinal) ||
      this.#inspectionOnly.has(row.ordinal)
    )
      return;
    if (state.choices.length + this.#inspectionOnly.size >= recoverySelectionLimit) throw new Error('selection_limit');
    this.visit.changeInspection();
    this.#inspectionOnly.set(row.ordinal, Object.freeze({ ordinal: row.ordinal, section: row.section }));
    this.#invalidatePreflight();
    this.#emit();
  }
  unselect(ordinal: number) {
    if (this.#inspectionOnly.has(ordinal)) {
      this.visit.changeInspection();
      this.#inspectionOnly.delete(ordinal);
    } else this.visit.unselect(ordinal);
    this.#invalidatePreflight();
    this.#emit();
  }
  async preflight() {
    const state = this.visit.state;
    if (!state?.upload || this.#busy) return;
    const selection = [
      ...state.choices.map(({ ordinal, section, choice }) => ({ ordinal, section, item: choice })),
      ...[...this.#inspectionOnly.values()].map(({ ordinal, section }) => ({ ordinal, section, item: { ordinal } })),
    ] satisfies Array<InspectedRow & { item: ArchivePreflightItem }>;
    if (!selection.length) return;
    const uploadId = state.upload.id;
    const request = this.visit.startPreflight();
    this.#invalidatePreflight();
    await this.#run(async () => {
      const reply = await this.#port
        .preflight(
          uploadId,
          selection.map(({ item }) => item),
          request.signal,
        )
        .catch(() => null);
      if (!this.#current() || this.visit.state?.upload?.id !== uploadId || !this.visit.settlePreflight(request)) return;
      if (
        reply?.kind === 'ok' &&
        reply.value.uploadId === uploadId &&
        reply.value.records.length === selection.length &&
        reply.value.records.every(({ ordinal, section }, index) => {
          const expected = selection[index]!;
          return ordinal === expected.ordinal && section === expected.section;
        })
      ) {
        this.#preflight = ownRecoveryValue(reply.value);
      } else this.#preflightUnavailable = true;
    });
  }
  async review() {
    const state = this.visit.state;
    const preflight = this.#preflight;
    if (!state?.upload || !preflight || this.#busy) return;
    const choices = this.#reviewChoices(state.choices, preflight);
    if (!choices.length) return;
    const request = this.visit.startReview();
    this.#reviewPreflight = null;
    const uploadId = state.upload.id;
    await this.#run(async () => {
      const reply = await this.#port.review(
        uploadId,
        choices.map(({ choice }) => choice),
        request.signal,
      );
      if (!this.#current() || request.signal.aborted || this.#preflight !== preflight) return;
      this.#feedback(reply);
      if (reply.kind !== 'ok') return;
      const ordinals = choices.map(({ ordinal }) => ordinal);
      if (
        reply.value.uploadId !== uploadId ||
        reply.value.reviewed.length !== ordinals.length ||
        reply.value.reviewed.some(({ ordinal }, index) => ordinal !== ordinals[index])
      ) {
        this.#notice = 'invalid_reply';
        return;
      }
      if (
        !this.visit.admitReview(
          request,
          {
            uploadId,
            body: { items: reply.value.reviewed.map(({ ordinal, reviewRevision }) => ({ ordinal, reviewRevision })) },
          },
          ordinals,
        )
      )
        return;
      this.#reviewed = reply.value.reviewed;
      this.#reviewPreflight = preflight;
      // Replace only the displayed native page, including its exact immutable review and conflicts.
      const currentAfter = state.pageNavigation.current;
      if (currentAfter !== null) await this.#page(currentAfter, 'refresh');
    });
  }
  async apply() {
    const replaying = ['uncertain', 'recoverable', 'cancelling'].includes(this.visit.state!.phase);
    if (!replaying && this.visit.state?.phase === 'reviewed' && !this.snapshot().reviewCurrent)
      throw new Error('fresh_preflight_required');
    const original = this.visit.startApply();
    this.#invalidatePreflight();
    await this.#run(async () => {
      const reply = await this.#port.apply(original.operand.uploadId, original.operand.body, original.request.signal);
      if (!this.#current() || original.request.signal.aborted) return;
      this.#feedback(reply);
      const cancelling = this.visit.state!.phase === 'cancelling';
      if (reply.kind !== 'ok') {
        const replay = replaying || cancelling || this.#notice === 'uncertain';
        this.visit.settleApply(
          original.request,
          replay ? 'uncertain' : reply.kind === 'refused' && reply.status === 409 ? 'stale' : 'failed',
        );
        return;
      }
      const state = this.visit.state!;
      const selection = state.resultSelection;
      const results = selectedArchiveRecoveryResults(
        {
          uploadId: reply.value.uploadId,
          state: cancelling ? 'cancelled' : 'ready',
          results: reply.value.applied.map((row) => ({
            ...row,
            section: selection.find((choice) => choice.ordinal === row.ordinal)!.section,
          })),
          next: null,
        },
        selection,
      );
      const unresolved = reply.value.applied.some((row) => row.status === 'applying');
      const changed = results.rows.some((row) =>
        ['current_conflict', 'unresolved', 'unsupported', 'stale', 'failed', 'unknown'].includes(row.status),
      );
      if (cancelling && !unresolved) this.#cancelNeedsReconcile = false;
      this.visit.settleApply(
        original.request,
        unresolved ? 'recoverable' : changed && !cancelling ? 'stale' : 'complete',
        this.#retainAcknowledged(results, selection),
      );
      if (unresolved) this.#notice = 'uncertain';
      if (this.#cancelRequest && this.#cancelAcknowledged) this.visit.admitCancel(this.#cancelRequest);
    });
  }
  async results(action: RecoveryReadDirection | 'retry' = 'refresh', destination?: number) {
    const state = this.visit.state!;
    const target = readTarget(state.resultsNavigation, action, state.results?.context.next, destination);
    if (target) await this.#readResults(target.after, target.direction, state.upload!.id);
  }
  async #readResults(after: number, direction: RecoveryReadDirection, uploadId: string) {
    const request = this.visit.startResults(after, direction);
    await this.#run(async () => {
      const reply = await this.#port.results(uploadId, after, request.signal);
      if (!this.#current() || this.visit.state?.upload?.id !== uploadId || request.signal.aborted) return;
      this.#feedback(reply);
      if (reply.kind === 'ok')
        this.visit.admitResults(
          request,
          this.#retainAcknowledged(selectedArchiveRecoveryResults(reply.value, this.visit.state!.resultSelection)),
        );
      else this.visit.failResults(request);
    });
  }
  async status() {
    const state = this.visit.state!;
    const id = state.upload!.id;
    await this.#run(async () => {
      const reply = await this.#port.status(id);
      if (!this.#current() || this.visit.state!.upload?.id !== id) return;
      this.#feedback(reply);
      if (reply.kind === 'ok') this.#notice = reply.value.state;
    });
  }
  async cancel() {
    if (!this.#cancelRequest)
      this.#cancelNeedsReconcile = ['applying', 'uncertain', 'recoverable'].includes(this.visit.state!.phase);
    const request = this.#cancelRequest ?? this.visit.startCancel();
    this.#clearInspection();
    this.#cancelRequest = request;
    const id = this.visit.state!.upload!.id;
    // Cancellation can overlap an apply. It does not abort the claimed native command.
    const reply = await this.#port.cancel(id, request.signal);
    if (!this.#current() || request.signal.aborted) return;
    this.#feedback(reply);
    if (reply.kind === 'ok') {
      this.#cancelAcknowledged = true;
      this.visit.admitCancel(request);
    }
    this.#emit();
  }
  /** Resolve one candidate on request. The archived Subject is never an automatic mapping. */
  async findAnnotationEntry(row: ArchiveRow, subjectId: string) {
    const state = this.visit.state;
    if (!state?.upload || this.#busy || row.section !== 'annotations' || !state.page?.rows.includes(row)) return null;
    const reply = await this.#port.entry(subjectId).catch(() => null);
    const current = this.visit.state;
    if (!current?.upload || current.upload !== state.upload || current.page !== state.page || reply?.kind !== 'ok')
      return null;
    const entry = reply.value.libraryEntry;
    if (entry.subjectId !== subjectId || !entry.incarnationId) return null;
    const label = entry.subject?.id === subjectId ? entry.subject.label : null;
    this.#located = {
      subjectId,
      incarnationId: entry.incarnationId,
      title: typeof label === 'string' ? label : label?.value,
    };
    this.#emit();
    return this.#located;
  }
  async readCurrent(ordinal: number) {
    const state = this.visit.state;
    const row = state?.results?.rows.find((row) => row.ordinal === ordinal);
    if (!row || this.#busy || state?.phase === 'expired' || !(row.subjectId || row.labelId)) return;
    this.#readback = null;
    await this.#run(async () => {
      const accept = async <T>(replyPromise: Promise<ArchiveReply<T>>, select: (value: T) => unknown) => {
        const reply = await replyPromise.catch(() => null);
        const current = this.visit.state;
        if (!current?.results?.rows.includes(row) || current.phase === 'expired') return;
        const value = reply?.kind === 'ok' ? select(reply.value) : null;
        this.#readback = value == null ? { row, value: null, failed: true } : { row, value };
      };
      switch (row.section) {
        case 'entries':
        case 'assignments':
          await accept(this.#port.entry(row.subjectId!), (value) =>
            value.libraryEntry.subjectId === row.subjectId ? value : null,
          );
          break;
        case 'annotations':
          await accept(this.#port.personal(row.subjectId!), (value) =>
            value.personalEntry.subjectId === row.subjectId ? value.personalEntry : null,
          );
          break;
        case 'provenance':
          await accept(this.#port.personal(row.subjectId!), (value) =>
            value.personalEntry.subjectId !== row.subjectId
              ? null
              : (value.personalEntry.sourceObservations.find(
                  (observation) => observation.provider === row.provider && observation.recordId === row.recordId,
                ) ?? null),
          );
          break;
        case 'journals':
          await accept(this.#port.journal(row.sessionId!), (value) =>
            value.journal.sessionId === row.sessionId ? value.journal : null,
          );
          break;
        default:
          await accept(this.#port.label(row.labelId!), (value) =>
            'label' in value && value.label.id === row.labelId ? value : null,
          );
      }
      // Current facts never checkpoint the original archive command.
    });
  }
  restart() {
    if (!this.snapshot().canUpload) return;
    this.#reviewed = [];
    this.#located = null;
    this.#readback = null;
    this.#clearInspection();
    this.#pendingUpload = null;
    this.#notice = '';
    this.#evidenceId = null;
    clearTimeout(this.#expiry);
    this.visit.restart();
    this.#emit();
  }
  async adoptOriginal() {
    if (!this.#originalBytes || !this.snapshot().canUpload) return;
    const file = new File([new Uint8Array(this.#originalBytes).buffer], this.#originalName, {
      type: 'application/json',
    });
    await this.upload(file);
  }
  async trash() {
    const id = this.#evidenceId;
    if (!id || !this.snapshot().canUpload) return;
    await this.#run(async () => {
      const reply = await this.#port.trash(id);
      if (!this.#current() || this.#evidenceId !== id) return;
      this.#feedback(reply);
      if (reply.kind === 'ok' || (reply.kind === 'refused' && reply.status === 404)) {
        this.#pendingUpload = null;
        this.#originalBytes = null;
        this.#evidenceId = null;
        this.#reviewed = [];
        this.#located = null;
        this.#readback = null;
        this.#clearInspection();
        clearTimeout(this.#expiry);
        this.visit.restart();
        this.#notice = 'trashed';
      }
    });
  }
}
