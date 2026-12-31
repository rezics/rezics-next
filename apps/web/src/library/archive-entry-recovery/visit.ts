import {
  ownRecoveryPage,
  ownRecoveryValue,
  RecoverySelection,
  type RecoveryChoice,
  type RecoveryPage,
  type RecoverySection,
} from './selection';

export type RecoveryBinding = Readonly<{
  viewer: string;
  credentialEpoch: string;
  csrfEpoch: string;
  admission: string;
  source: string;
  route: string;
  locale: string;
  exposure: string;
}>;

type Channel = 'upload' | 'page' | 'preflight' | 'review' | 'apply' | 'results' | 'cancel';
export type RecoveryReadDirection = 'first' | 'previous' | 'next' | 'refresh';
export type RecoveryReadTarget = Readonly<{
  after: number;
  direction: RecoveryReadDirection;
  failed: boolean;
}>;
export type RecoveryReaderPath = Readonly<{
  current: number | null;
  position: number;
  previous: readonly number[];
  staged: RecoveryReadTarget | null;
  generation: number;
}>;
type MutableReaderPath = {
  current: number | null;
  position: number;
  previous: number[];
  staged: RecoveryReadTarget | null;
  generation: number;
};
export type RecoveryRequest = Readonly<{ signal: AbortSignal }>;
type Pending = { request: RecoveryRequest; abort: AbortController; selectionRevision: number };
type Phase =
  | 'idle'
  | 'reviewed'
  | 'applying'
  | 'uncertain'
  | 'recoverable'
  | 'stale'
  | 'failed'
  | 'complete'
  | 'expired'
  | 'cancelling'
  | 'cancelled';
export type RecoveryApplyOutcome = 'complete' | 'uncertain' | 'recoverable' | 'stale' | 'failed';

const retainsOriginal = (phase: Phase) => phase === 'uncertain' || phase === 'recoverable';
const predecessorLimit = 8;
const emptyReaderPath = (): MutableReaderPath => ({
  current: null,
  position: 1,
  previous: [],
  staged: null,
  generation: 0,
});

function readerPathSnapshot(path: MutableReaderPath): RecoveryReaderPath {
  return Object.freeze({
    current: path.current,
    position: path.position,
    previous: Object.freeze([...path.previous]),
    staged: path.staged === null ? null : Object.freeze({ ...path.staged }),
    generation: path.generation,
  });
}

function samePage<Result, Context>(left: RecoveryPage<Result, Context> | null, right: RecoveryPage<Result, Context>) {
  return left !== null && JSON.stringify(left) === JSON.stringify(right);
}

const sameBinding = (left: RecoveryBinding, right: RecoveryBinding | null) =>
  right !== null &&
  left.viewer === right.viewer &&
  left.credentialEpoch === right.credentialEpoch &&
  left.csrfEpoch === right.csrfEpoch &&
  left.admission === right.admission &&
  left.source === right.source &&
  left.route === right.route &&
  left.locale === right.locale &&
  left.exposure === right.exposure;

/**
 * Transport-neutral private custody for the mounted archive visit. The Web adapter supplies generated DTOs,
 * fresh owner admission and the immutable native review operand; this class fences their private state and reads.
 * The mounted owner retires it on unmount/session events, and every access also checks the live binding.
 */
export class ArchiveRecoveryVisit<Upload, Row, Choice, Confirm, Result, PageContext = null, ResultContext = null> {
  #binding: RecoveryBinding;
  #currentBinding: () => RecoveryBinding | null;
  #now: () => number;
  #deadline: number;
  #visitDeadline: number;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #retired = false;
  #evidenceExpired = false;
  #pending = new Map<Channel, Pending>();
  #selection = new RecoverySelection<Choice>();
  #upload: Readonly<{ id: string; metadata: Upload }> | null = null;
  #page: RecoveryPage<Row, PageContext> | null = null;
  #results: RecoveryPage<Result, ResultContext> | null = null;
  #pagePath = emptyReaderPath();
  #resultsPath = emptyReaderPath();
  #originalSelection: readonly RecoveryChoice<Choice>[] | null = null;
  #resultSelection: readonly RecoveryChoice<Choice>[] = [];
  #review: Readonly<{ revision: number; operand: Confirm; ordinals?: readonly number[] }> | null = null;
  #original: Confirm | null = null;
  #cancelNeedsCheckpoint = false;
  #cancelCheckpointed = false;
  #phase: Phase = 'idle';

  constructor(currentBinding: () => RecoveryBinding | null, deadline: number, now = Date.now) {
    const binding = currentBinding();
    if (!binding || !Number.isFinite(deadline) || deadline <= now()) throw new Error('retired_visit');
    this.#binding = { ...binding };
    this.#currentBinding = currentBinding;
    this.#now = now;
    this.#deadline = deadline;
    this.#visitDeadline = deadline;
    this.#armDeadline();
  }

  #armDeadline() {
    clearTimeout(this.#timer);
    const deadline = this.#evidenceExpired ? this.#visitDeadline : this.#deadline;
    // Native retention is seven days. Longer credential deadlines need bounded timer slices.
    this.#timer = setTimeout(
      () => {
        if (this.#live()) this.#armDeadline();
      },
      Math.min(deadline - this.#now(), 2_147_483_647),
    );
  }

  #live() {
    if (!this.#retired && (!sameBinding(this.#binding, this.#currentBinding()) || this.#now() >= this.#visitDeadline))
      this.retire();
    if (!this.#retired && !this.#evidenceExpired && this.#now() >= this.#deadline) this.#expireEvidence();
    return !this.#retired;
  }

  #requireLive() {
    if (!this.#live()) throw new Error('retired_visit');
  }

  #abort(channel: Channel) {
    this.#pending.get(channel)?.abort.abort();
    this.#pending.delete(channel);
  }

  #abortAll() {
    for (const channel of this.#pending.keys()) this.#abort(channel);
  }

  #begin(channel: Channel): RecoveryRequest {
    this.#requireLive();
    this.#abort(channel);
    const abort = new AbortController();
    const request = Object.freeze({ signal: abort.signal });
    this.#pending.set(channel, { request, abort, selectionRevision: this.#selection.revision });
    return request;
  }

  #accept(channel: Channel, request: RecoveryRequest) {
    if (!this.#live()) return false;
    const pending = this.#pending.get(channel);
    if (!pending || pending.request !== request || request.signal.aborted) return false;
    if ((channel === 'preflight' || channel === 'review') && pending.selectionRevision !== this.#selection.revision)
      return false;
    this.#pending.delete(channel);
    return true;
  }

  #clearEvidence() {
    this.#abortAll();
    this.#upload = null;
    this.#page = null;
    this.#selection.clear();
    this.#pagePath = emptyReaderPath();
    this.#resultsPath = emptyReaderPath();
    this.#originalSelection = null;
    this.#resultSelection = [];
    this.#review = null;
    this.#original = null;
    this.#cancelNeedsCheckpoint = false;
    this.#cancelCheckpointed = false;
  }

  #clearPrivate() {
    this.#clearEvidence();
    this.#results = null;
    this.#phase = 'idle';
  }

  #expireEvidence() {
    this.#clearEvidence();
    this.#evidenceExpired = true;
    this.#phase = 'expired';
    // Accepted native outcomes survive evidence expiry, but never the session binding.
    this.#armDeadline();
  }

  restart(): boolean {
    if (!this.#live()) return false;
    if (retainsOriginal(this.#phase) || this.#phase === 'applying' || this.#phase === 'cancelling') return false;
    this.#clearPrivate();
    this.#evidenceExpired = false;
    this.#deadline = this.#visitDeadline;
    this.#armDeadline();
    return true;
  }

  retire(): void {
    this.#retired = true;
    clearTimeout(this.#timer);
    this.#clearPrivate();
  }

  /** Replacement retires the old upload before a new asynchronous transfer begins. */
  startUpload(): RecoveryRequest {
    this.#requireLive();
    this.#clearPrivate();
    this.#evidenceExpired = false;
    this.#deadline = this.#visitDeadline;
    this.#armDeadline();
    return this.#begin('upload');
  }

  admitUpload(request: RecoveryRequest, id: string, metadata: Upload, expiresAt: number): boolean {
    if (!this.#accept('upload', request)) return false;
    if (!id || !Number.isFinite(expiresAt) || expiresAt <= this.#now()) {
      this.retire();
      return false;
    }
    this.#deadline = Math.min(this.#deadline, expiresAt);
    this.#armDeadline();
    this.#upload = ownRecoveryValue({ id, metadata });
    return true;
  }

  #requireUpload() {
    this.#requireLive();
    if (this.#evidenceExpired) throw new Error('evidence_expired');
    if (!this.#upload) throw new Error('upload_required');
  }

  startPage(after = -1, direction: RecoveryReadDirection = 'first'): RecoveryRequest {
    this.#requireUpload();
    if (['cancelling', 'cancelled'].includes(this.#phase)) throw new Error('cancelled_visit');
    const request = this.#begin('page');
    this.#pagePath.staged = { after, direction, failed: false };
    return request;
  }

  admitPage(request: RecoveryRequest, page: RecoveryPage<Row, PageContext>): boolean {
    if (!this.#accept('page', request)) return false;
    this.#page = ownRecoveryPage(page);
    this.#admitRead(this.#pagePath);
    return true;
  }

  failPage(request: RecoveryRequest): boolean {
    if (!this.#accept('page', request)) return false;
    this.#failRead(this.#pagePath);
    return true;
  }

  #admitRead(path: MutableReaderPath) {
    const target = path.staged!;
    if (target.direction === 'first') {
      path.previous = [];
      path.position = 1;
    } else if (target.direction === 'next' && path.current !== null) {
      path.previous = [...path.previous, path.current].slice(-predecessorLimit);
      path.position++;
    } else if (target.direction === 'previous') {
      const at = path.previous.lastIndexOf(target.after);
      path.position -= path.previous.length - at;
      path.previous = path.previous.slice(0, at);
    }
    path.current = target.after;
    path.staged = null;
    path.generation++;
  }

  #failRead(path: MutableReaderPath) {
    const target = path.staged!;
    path.staged = { ...target, failed: true };
  }

  #discardRead(path: MutableReaderPath) {
    path.staged = null;
  }

  #resetResultsPath(after: number | null) {
    this.#resultsPath = {
      current: after,
      position: 1,
      previous: [],
      staged: null,
      generation: this.#resultsPath.generation + 1,
    };
  }

  #edit() {
    this.#requireUpload();
    if (retainsOriginal(this.#phase) || ['applying', 'cancelling', 'cancelled'].includes(this.#phase))
      throw new Error('selection_locked');
  }

  #invalidateReview() {
    this.#abort('preflight');
    this.#abort('review');
    this.#review = null;
    this.#phase = 'idle';
  }

  choose(ordinal: number, section: RecoverySection, choice: Choice): void {
    this.#edit();
    this.#selection.set(ordinal, section, choice);
    this.#invalidateReview();
  }

  unselect(ordinal: number): void {
    this.#edit();
    this.#selection.remove(ordinal);
    this.#invalidateReview();
  }

  changeInspection(): void {
    this.#edit();
    this.#invalidateReview();
  }

  startPreflight(): RecoveryRequest {
    this.#edit();
    return this.#begin('preflight');
  }

  settlePreflight(request: RecoveryRequest): boolean {
    return this.#accept('preflight', request);
  }

  startReview(): RecoveryRequest {
    this.#edit();
    if (this.#selection.choices.length === 0) throw new Error('selection_required');
    this.#review = null;
    this.#phase = 'idle';
    return this.#begin('review');
  }

  admitReview(request: RecoveryRequest, operand: Confirm, ordinals?: readonly number[]): boolean {
    if (!this.#accept('review', request)) return false;
    this.#review = ownRecoveryValue({
      revision: this.#selection.revision,
      operand,
      ...(ordinals ? { ordinals } : {}),
    });
    this.#phase = 'reviewed';
    return true;
  }

  /** Explicit confirmation or original replay; recoverable/failed outcomes come from the native owner. */
  startApply(): Readonly<{ request: RecoveryRequest; operand: Confirm }> {
    this.#requireUpload();
    const reconcilingCancellation =
      this.#phase === 'cancelling' && this.#cancelNeedsCheckpoint && !this.#cancelCheckpointed;
    if (this.#phase === 'reviewed' && this.#review?.revision === this.#selection.revision) {
      this.#original = this.#review.operand;
      const ordinals = this.#review.ordinals;
      this.#originalSelection = this.#selection.choices
        .filter(({ ordinal }) => !ordinals || ordinals.includes(ordinal))
        .map((choice) => ({ ...choice }));
    } else if (!retainsOriginal(this.#phase) && !reconcilingCancellation) {
      throw new Error('fresh_review_required');
    }
    if (this.#original === null) throw new Error('fresh_review_required');
    this.#abort('results');
    this.#discardRead(this.#resultsPath);
    if (!reconcilingCancellation) this.#phase = 'applying';
    return Object.freeze({ request: this.#begin('apply'), operand: this.#original });
  }

  settleApply(
    request: RecoveryRequest,
    outcome: RecoveryApplyOutcome,
    results?: RecoveryPage<Result, ResultContext>,
  ): boolean {
    if (!this.#accept('apply', request)) return false;
    this.#abort('results');
    this.#discardRead(this.#resultsPath);
    const reconcilingCancellation = this.#phase === 'cancelling' && this.#cancelNeedsCheckpoint;
    let admitted: RecoveryPage<Result, ResultContext> | undefined;
    try {
      admitted = results === undefined ? undefined : ownRecoveryPage(results);
    } catch {
      // An unusable acknowledgement cannot release the original uncertain command identity.
      if (!reconcilingCancellation) this.#phase = 'uncertain';
      throw new Error('invalid_result_page');
    }
    if (reconcilingCancellation) {
      // A partial page is not a receipt for the unresolved original command. In particular,
      // recoverable responses must keep the exact review/key available for explicit replay.
      if (admitted !== undefined && (outcome === 'complete' || outcome === 'failed')) this.#cancelCheckpointed = true;
    } else this.#phase = outcome;
    if (admitted !== undefined) {
      const selection =
        this.#originalSelection === null ? null : this.#originalSelection.map((choice) => ({ ...choice }));
      const changed =
        !samePage(this.#results, admitted) ||
        (selection !== null && JSON.stringify(this.#resultSelection) !== JSON.stringify(selection));
      this.#results = admitted;
      if (selection !== null) this.#resultSelection = selection;
      if (changed) this.#resetResultsPath(-1);
    }
    if (!reconcilingCancellation && !retainsOriginal(outcome)) {
      this.#original = null;
      this.#originalSelection = null;
      this.#review = null;
    }
    // Stale admission keeps choices as context, but cannot confirm them again without fresh review.
    return true;
  }

  startResults(after = -1, direction: RecoveryReadDirection = 'first'): RecoveryRequest {
    this.#requireUpload();
    const request = this.#begin('results');
    this.#resultsPath.staged = { after, direction, failed: false };
    return request;
  }

  admitResults(request: RecoveryRequest, results: RecoveryPage<Result, ResultContext>, checkpointed = false): boolean {
    if (!this.#accept('results', request)) return false;
    this.#results = ownRecoveryPage(results);
    this.#admitRead(this.#resultsPath);
    if (this.#phase === 'cancelling' && this.#cancelNeedsCheckpoint && checkpointed && !this.#pending.has('apply'))
      this.#cancelCheckpointed = true;
    return true;
  }

  failResults(request: RecoveryRequest): boolean {
    if (!this.#accept('results', request)) return false;
    this.#failRead(this.#resultsPath);
    return true;
  }

  startCancel(): RecoveryRequest {
    this.#requireUpload();
    if (this.#phase === 'cancelling' || this.#phase === 'cancelled') throw new Error('cancel_pending');
    this.#cancelNeedsCheckpoint = this.#phase === 'applying' || retainsOriginal(this.#phase);
    this.#cancelCheckpointed = false;
    if (this.#cancelNeedsCheckpoint) {
      // The claimed command may already have committed; keep its request and replay identity alive.
      this.#abort('page');
      this.#abort('preflight');
      this.#abort('review');
      this.#abort('results');
      this.#discardRead(this.#pagePath);
      this.#discardRead(this.#resultsPath);
    } else {
      this.#abortAll();
      this.#discardRead(this.#pagePath);
      this.#discardRead(this.#resultsPath);
      this.#selection.clear();
      this.#review = null;
      this.#original = null;
      this.#originalSelection = null;
    }
    this.#page = null;
    this.#phase = 'cancelling';
    // Native receipts already displayed stay visible; cancellation never rolls effects back.
    return this.#begin('cancel');
  }

  admitCancel(request: RecoveryRequest): boolean {
    if (this.#cancelNeedsCheckpoint && !this.#cancelCheckpointed) return false;
    const resultSetMayHaveChanged = this.#cancelNeedsCheckpoint || this.#results !== null;
    if (!this.#accept('cancel', request)) return false;
    this.#phase = 'cancelled';
    this.#selection.clear();
    this.#review = null;
    this.#original = null;
    this.#originalSelection = null;
    if (resultSetMayHaveChanged) this.#resetResultsPath(-1);
    this.#cancelNeedsCheckpoint = false;
    this.#cancelCheckpointed = false;
    return true;
  }

  get viewer() {
    return this.#live() ? this.#binding.viewer : null;
  }

  get state() {
    if (!this.#live()) return null;
    return Object.freeze({
      upload: this.#upload,
      page: this.#page,
      pageNavigation: readerPathSnapshot(this.#pagePath),
      choices: this.#selection.choices,
      results: this.#results,
      resultsNavigation: readerPathSnapshot(this.#resultsPath),
      resultSelection: Object.freeze(
        (this.#originalSelection ?? this.#resultSelection).map((choice) => Object.freeze({ ...choice })),
      ),
      phase: this.#phase,
      review: this.#review?.operand ?? null,
    });
  }
}
