import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../search/visited-pages';
import type { CollectionVisibility } from './ports/library';
import type {
  CollectionVisibilityWrite,
  NativePreferenceFailure,
  OwnedCollection,
  OwnedCollectionsPage,
} from './preferences';
import {
  collectionPrivacyFailureMetadata,
  isCollectionPrivacyReadRefusal,
  type CollectionPrivacyFailure,
  type CollectionPrivacyRead,
} from './collection-privacy-data';
import { withManagedReadDeadline } from './managed-read-deadline';
import { preferenceRetryDeadline, type SettingsAmbient } from './ports/ambient';

export type VisibilityAttempt = Readonly<{
  collectionId: string;
  revision: number;
  visibility: CollectionVisibility;
  idempotencyKey: string;
}>;
export type CollectionPrivacyIO = {
  save: (input: VisibilityAttempt) => Promise<CollectionVisibilityWrite>;
  read: (id: string) => Promise<CollectionPrivacyRead<OwnedCollection>>;
};
type VisibilityReceipt = { id: string; revision: number; visibility: CollectionVisibility };
type EditorState = {
  current: OwnedCollection | null;
  desired: CollectionVisibility;
  /** A deliberate local choice. A consumed original never becomes the next draft. */
  intent: CollectionVisibility | undefined;
  attempt: VisibilityAttempt | null;
  receipt: VisibilityReceipt | null;
  /** A replay can confirm a historical save that a newer owner read has already superseded. */
  savedThenChanged?: boolean;
  outcomeUnknown: boolean;
  readRefusal: 'closed' | 'forbidden' | null;
  phase:
    | 'idle'
    | 'draft'
    | 'saving'
    | 'uncertain'
    | 'readback'
    | 'conflict'
    | 'refused'
    | 'review'
    | 'reloading'
    | 'saved'
    | 'abandoned';
  failure?: CollectionPrivacyFailure | 'invalid' | undefined;
  nativeFailure?: NativePreferenceFailure | undefined;
};

class Observable<State> {
  protected listeners = new Set<() => void>();
  protected generation = 0;
  protected disposed = false;
  protected live = () => !this.disposed && this.isCurrent();
  constructor(
    protected state: State,
    private isCurrent: () => boolean = () => true,
  ) {}
  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  dispose = () => {
    this.disposed = true;
    this.generation++;
  };
  protected update(patch: Partial<State>) {
    if (!this.live()) return;
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }
}

/** An unresolved command never becomes the next draft's command. */
export class CollectionPrivacyEditor extends Observable<EditorState> {
  private readonly collectionId: string;
  // A refused read removes the row. Keep only the version needed to reject contradictory recovery reads.
  private withheldVersion: Pick<OwnedCollection, 'revision' | 'visibility'> | undefined;
  private commandRetryAt = 0;
  private currentReadRetryAt = 0;
  constructor(
    current: OwnedCollection,
    private io: CollectionPrivacyIO,
    private ambient: SettingsAmbient,
    isCurrent: () => boolean = () => true,
    private canWrite: () => boolean = isCurrent,
    private canRead: () => boolean = isCurrent,
  ) {
    super(
      {
        current,
        desired: current.visibility,
        intent: undefined,
        attempt: null,
        receipt: null,
        outcomeUnknown: false,
        readRefusal: null,
        phase: 'idle',
      },
      isCurrent,
    );
    this.collectionId = current.id;
  }
  hasDiscardableDraft = () => this.state.intent !== undefined;
  hasCurrentUpdateAdvice = () => !!this.state.current?.allowedVisibilityActions.length;
  commandRetryDeadline = () => this.commandRetryAt;
  currentReadRetryDeadline = () => this.currentReadRetryAt;
  private now = () => this.ambient.now();
  private commandWaiting = () => this.commandRetryAt > this.now();
  private currentReadWaiting = () => this.currentReadRetryAt > this.now();
  private retainCommandWait = (failure: NativePreferenceFailure | undefined) => {
    this.commandRetryAt = Math.max(this.commandRetryAt, preferenceRetryDeadline(failure?.retryAfter, this.now()));
  };
  private retainCurrentReadWait = (failure: NativePreferenceFailure | undefined) => {
    this.currentReadRetryAt = Math.max(
      this.currentReadRetryAt,
      preferenceRetryDeadline(failure?.retryAfter, this.now()),
    );
  };
  override dispose = () => {
    this.withheldVersion = undefined;
    this.commandRetryAt = 0;
    this.currentReadRetryAt = 0;
    this.state = {
      current: null,
      desired: 'private',
      intent: undefined,
      attempt: null,
      receipt: null,
      outcomeUnknown: false,
      readRefusal: null,
      phase: 'idle',
    };
    this.disposed = true;
    this.generation++;
    this.listeners.forEach((listener) => listener());
    this.listeners.clear();
  };
  needsListRestartProtection = () => {
    const current = this.state.current;
    return (
      this.state.attempt !== null ||
      this.state.intent !== undefined ||
      (this.state.phase !== 'abandoned' && current !== null && this.state.desired !== current.visibility) ||
      this.state.phase === 'saving' ||
      this.state.phase === 'reloading'
    );
  };
  /** A fresh list may update a clean mounted row, but cannot resolve its command or replace a draft. */
  receive(current: OwnedCollection) {
    if (!this.live()) return;
    const existing = this.state.current;
    if (
      !existing ||
      this.needsListRestartProtection() ||
      this.state.readRefusal ||
      current === existing ||
      current.id !== existing.id ||
      (existing.revision !== null && current.revision !== null && current.revision < existing.revision) ||
      (current.revision === existing.revision && current.visibility !== existing.visibility)
    )
      return;
    this.update({
      current,
      desired: current.visibility,
      intent: undefined,
      phase: this.state.phase === 'abandoned' ? 'abandoned' : 'idle',
      savedThenChanged: false,
    });
  }
  edit(desired: CollectionVisibility) {
    if (!this.live() || !this.canWrite() || this.state.phase === 'abandoned') return;
    const current = this.state.current;
    if (
      !current ||
      current.revision === null ||
      (desired !== current.visibility && !current.allowedVisibilityActions.includes(desired))
    )
      return;
    if (this.state.readRefusal) return;
    const intent = this.state.attempt || desired !== current.visibility ? desired : undefined;
    this.update({
      desired,
      intent,
      ...(intent === undefined && ['draft', 'review', 'conflict', 'refused'].includes(this.state.phase)
        ? { phase: 'idle' as const, failure: undefined, nativeFailure: undefined }
        : {}),
      ...(intent && ['idle', 'saved'].includes(this.state.phase)
        ? { phase: 'draft' as const, savedThenChanged: false }
        : {}),
    });
  }
  async submit() {
    if (!this.live() || !this.canWrite() || this.commandWaiting()) return;
    const current = this.state.current;
    if (
      this.state.readRefusal ||
      this.state.attempt ||
      this.state.phase === 'abandoned' ||
      !['draft', 'review'].includes(this.state.phase)
    )
      return;
    if (
      !current ||
      current.revision === null ||
      this.state.desired === current.visibility ||
      !current.allowedVisibilityActions.includes(this.state.desired)
    )
      return;
    const attempt = Object.freeze({
      collectionId: current.id,
      revision: current.revision,
      visibility: this.state.desired,
      idempotencyKey: this.ambient.id(),
    });
    this.update({ attempt, intent: undefined, savedThenChanged: false });
    await this.send(false);
  }
  async retry() {
    if (!this.live() || !this.canWrite() || this.commandWaiting() || !this.hasCurrentUpdateAdvice()) return;
    if (!this.state.readRefusal && this.state.attempt && this.state.phase === 'uncertain') await this.send(true);
  }
  abandon() {
    if (!this.live() || !this.state.attempt || !['uncertain', 'readback'].includes(this.state.phase)) return;
    this.commandRetryAt = 0;
    this.currentReadRetryAt = 0;
    this.update({
      attempt: null,
      receipt: null,
      intent: undefined,
      desired: this.state.current?.visibility ?? this.state.desired,
      phase: 'abandoned',
      failure: undefined,
      nativeFailure: undefined,
    });
  }
  useCurrent() {
    const current = this.state.current;
    if (
      !this.live() ||
      !this.hasDiscardableDraft() ||
      this.state.phase === 'abandoned' ||
      this.state.phase === 'saving' ||
      this.state.phase === 'reloading'
    )
      return;
    const { attempt, receipt } = this.state;
    this.update({
      desired: receipt?.visibility ?? attempt?.visibility ?? current?.visibility ?? this.state.desired,
      intent: undefined,
      ...(current && !attempt ? { phase: 'idle' as const, failure: undefined, nativeFailure: undefined } : {}),
    });
  }
  private draftFor(current: OwnedCollection) {
    return this.state.intent === current.visibility ? undefined : this.state.intent;
  }
  private async send(recovering: boolean) {
    if (!this.live() || !this.canWrite() || this.commandWaiting() || (recovering && !this.hasCurrentUpdateAdvice()))
      return;
    const attempt = this.state.attempt;
    if (!attempt) return;
    const generation = ++this.generation;
    this.update({ phase: 'saving', failure: undefined, nativeFailure: undefined });
    try {
      const answer = await withManagedReadDeadline(() => this.io.save(attempt), undefined, this.ambient.timer);
      if (!this.live() || !this.canWrite() || generation !== this.generation) return;
      if (!answer.ok) {
        this.retainCommandWait(answer.failure);
        if (this.state.receipt) {
          this.update({
            phase: 'readback',
            failure: answer.reason === 'conflict' ? undefined : answer.reason,
            nativeFailure: answer.failure,
          });
          return;
        }
        this.update(
          answer.reason === 'unavailable' || (recovering && answer.reason !== 'conflict')
            ? // A refused replay cannot establish whether the earlier transport-ambiguous command committed.
              { phase: 'uncertain', failure: answer.reason, nativeFailure: answer.failure, outcomeUnknown: true }
            : {
                attempt: null,
                receipt: null,
                desired: this.state.intent ?? attempt.visibility,
                intent: this.state.intent ?? attempt.visibility,
                outcomeUnknown: false,
                phase: answer.reason === 'conflict' ? 'conflict' : 'refused',
                failure: answer.reason === 'conflict' ? undefined : answer.reason,
                nativeFailure: answer.failure,
              },
        );
        if (answer.reason === 'conflict' || (answer.reason === 'unavailable' && !answer.failure)) {
          await this.checkAfterWrite(generation);
        }
        return;
      }
      const receipt = answer.collection;
      if (
        receipt.id !== attempt.collectionId ||
        receipt.revision === null ||
        receipt.revision !== attempt.revision + 1 ||
        receipt.visibility !== attempt.visibility
      ) {
        this.update({
          phase: this.state.receipt ? 'readback' : 'uncertain',
          failure: 'unavailable',
          outcomeUnknown: !this.state.receipt,
        });
        await this.checkAfterWrite(generation);
        return;
      }
      if (!recovering) {
        this.commandRetryAt = 0;
        const later = this.draftFor(receipt);
        this.update({
          current: receipt,
          desired: later ?? receipt.visibility,
          intent: later,
          attempt: null,
          receipt: null,
          outcomeUnknown: false,
          phase: later ? 'review' : 'saved',
        });
        return;
      }
      // A replay receipt is historical. Read current native state without replacing a later draft.
      const originalReceipt = { id: receipt.id, revision: receipt.revision, visibility: receipt.visibility };
      this.commandRetryAt = 0;
      const readWaiting = this.currentReadWaiting() || !this.canRead();
      this.update({
        desired: this.state.intent ?? receipt.visibility,
        phase: readWaiting ? 'readback' : 'reloading',
        receipt: originalReceipt,
        outcomeUnknown: false,
        nativeFailure: undefined,
      });
      if (readWaiting) return;
      const read = await withManagedReadDeadline(
        () => this.io.read(attempt.collectionId),
        undefined,
        this.ambient.timer,
      );
      if (!this.live() || generation !== this.generation) return;
      if (!read.ok) {
        this.retainCurrentReadWait(read.failure);
        const readRefusal = isCollectionPrivacyReadRefusal(read.reason) ? read.reason : null;
        const refused = readRefusal !== null;
        this.update({
          ...(refused ? { current: null } : {}),
          phase: 'readback',
          failure: read.reason,
          nativeFailure: read.failure,
          readRefusal: readRefusal ?? this.state.readRefusal,
        });
        return;
      }
      this.currentReadRetryAt = 0;
      const current = read.value;
      if (
        current.id !== originalReceipt.id ||
        current.revision === null ||
        current.revision < originalReceipt.revision ||
        (current.revision === originalReceipt.revision && current.visibility !== originalReceipt.visibility)
      ) {
        this.update({ phase: 'readback', failure: 'unavailable' });
        return;
      }
      const later = this.draftFor(current);
      this.update({
        current,
        desired: later ?? current.visibility,
        intent: later,
        attempt: null,
        receipt: null,
        outcomeUnknown: false,
        phase: later ? 'review' : 'saved',
        savedThenChanged: current.visibility !== originalReceipt.visibility,
        readRefusal: null,
      });
    } catch (error) {
      if (this.live() && generation === this.generation) {
        const nativeFailure = collectionPrivacyFailureMetadata(error);
        if (this.state.receipt) this.retainCurrentReadWait(nativeFailure);
        else this.retainCommandWait(nativeFailure);
        this.update({
          phase: this.state.receipt ? 'readback' : 'uncertain',
          failure: 'unavailable',
          nativeFailure,
          outcomeUnknown: this.state.receipt ? false : true,
        });
        if (!nativeFailure) await this.checkAfterWrite(generation);
      }
    }
  }
  private async checkAfterWrite(generation: number) {
    // Never follow a failed read or replay the command. Check only the original row, under live owner advice.
    if (!this.live() || this.generation !== generation || this.state.receipt || this.commandWaiting()) return;
    await this.reload();
  }
  async reload() {
    if (!this.live() || !this.canRead() || this.currentReadWaiting()) return;
    const current = this.state.current ?? this.withheldVersion;
    const attempt = this.state.attempt;
    const collectionId = this.collectionId;
    if (this.state.phase === 'saving' || this.state.phase === 'reloading' || this.state.phase === 'abandoned') return;
    const generation = ++this.generation;
    const previous = this.state.phase;
    const receipt = this.state.receipt;
    this.update({ phase: 'reloading', nativeFailure: undefined });
    try {
      const read = await withManagedReadDeadline(() => this.io.read(collectionId), undefined, this.ambient.timer);
      if (!this.live() || generation !== this.generation) return;
      if (!read.ok) {
        this.retainCurrentReadWait(read.failure);
        const readRefusal = isCollectionPrivacyReadRefusal(read.reason) ? read.reason : null;
        const refused = readRefusal !== null;
        if (refused && current) this.withheldVersion = { revision: current.revision, visibility: current.visibility };
        this.update({
          ...(refused ? { current: null } : {}),
          phase: refused ? (attempt ? (receipt ? 'readback' : 'uncertain') : 'refused') : previous,
          failure: read.reason,
          nativeFailure: read.failure,
          readRefusal: readRefusal ?? this.state.readRefusal,
        });
        return;
      }
      this.currentReadRetryAt = 0;
      if (
        read.value.id !== collectionId ||
        (current?.revision !== null &&
          current?.revision !== undefined &&
          (read.value.revision === null || read.value.revision < current.revision)) ||
        (current && read.value.revision === current.revision && read.value.visibility !== current.visibility) ||
        (attempt && read.value.revision !== null && read.value.revision < (receipt?.revision ?? attempt.revision)) ||
        (receipt &&
          (read.value.revision === null ||
            read.value.revision < receipt.revision ||
            (read.value.revision === receipt.revision && read.value.visibility !== receipt.visibility)))
      )
        throw new Error('Stale Collection read');
      this.withheldVersion = undefined;
      if (attempt && !receipt) {
        // Current state is useful advice, but cannot prove the original command applied or did not apply.
        this.update({
          current: read.value,
          desired: this.state.intent ?? attempt.visibility,
          readRefusal: null,
          phase: 'uncertain',
          outcomeUnknown: true,
          failure: undefined,
          nativeFailure: undefined,
        });
        return;
      }
      const later = this.draftFor(read.value);
      const desired = later ?? read.value.visibility;
      this.update({
        current: read.value,
        desired,
        intent: later,
        attempt: null,
        receipt: null,
        outcomeUnknown: false,
        readRefusal: null,
        phase: desired === read.value.visibility ? (attempt ? 'saved' : 'idle') : 'review',
        savedThenChanged: !!receipt && receipt.visibility !== read.value.visibility,
        failure: undefined,
        nativeFailure: undefined,
      });
    } catch (error) {
      if (this.live() && generation === this.generation) {
        const nativeFailure = collectionPrivacyFailureMetadata(error);
        this.retainCurrentReadWait(nativeFailure);
        this.update({
          phase: previous,
          failure: 'unavailable',
          nativeFailure,
        });
      }
    }
  }
}

type PageAddress = { cursor: string | null; trail: PageTrail };
type PageRequest = PageAddress & { replace: boolean };
const firstAddress = (): PageAddress => ({ cursor: null, trail: startTrail(undefined) });
type PageState = PageAddress & {
  collections: OwnedCollection[];
  next: string | null;
  window: number;
  loaded: boolean;
  loading: boolean;
  failure: CollectionPrivacyFailure | null;
  nativeFailure?: NativePreferenceFailure | undefined;
  restarting?: boolean;
  restartBlocked?: boolean;
};
export type CollectionPrivacyPageRead = (cursor: string | null) => Promise<CollectionPrivacyRead<OwnedCollectionsPage>>;

export class CollectionPrivacyPager extends Observable<PageState> {
  private rows = new Set<() => boolean>();
  private failedRequest: PageRequest | null = null;
  private retryWait = 0;
  constructor(
    private read: CollectionPrivacyPageRead,
    private ambient: SettingsAmbient,
    isCurrent: () => boolean = () => true,
  ) {
    super(
      {
        ...firstAddress(),
        collections: [],
        next: null,
        window: 0,
        loaded: false,
        loading: false,
        failure: null,
      },
      isCurrent,
    );
  }
  retryDeadline = () => this.retryWait;
  restartDeadline = () => this.retryWait;
  private now = () => this.ambient.now();
  private waitingFor = () => this.retryWait > this.now();
  private retainRetryWait = (failure: NativePreferenceFailure | undefined) => {
    this.retryWait = Math.max(this.retryWait, preferenceRetryDeadline(failure?.retryAfter, this.now()));
  };
  override dispose = () => {
    this.state = {
      ...firstAddress(),
      collections: [],
      next: null,
      window: 0,
      loaded: false,
      loading: false,
      failure: null,
      restarting: false,
      restartBlocked: false,
    };
    this.failedRequest = null;
    this.retryWait = 0;
    this.rows.clear();
    this.disposed = true;
    this.generation++;
    this.listeners.forEach((listener) => listener());
    this.listeners.clear();
  };
  /** Read-only registration: drafts and immutable commands remain inside their mounted row editors. */
  registerRow = (row: Pick<CollectionPrivacyEditor, 'needsListRestartProtection' | 'subscribe'>) => {
    this.rows.add(row.needsListRestartProtection);
    const refresh = () => {
      const restartBlocked = this.hasUnresolvedRows();
      if (restartBlocked !== !!this.state.restartBlocked) this.update({ restartBlocked });
    };
    const unsubscribe = row.subscribe(refresh);
    refresh();
    return () => {
      unsubscribe();
      this.rows.delete(row.needsListRestartProtection);
      refresh();
    };
  };
  private hasUnresolvedRows = () => [...this.rows].some((needsDecision) => needsDecision());
  retryReplacesRows = () => this.failedRequest !== null && this.state.collections.length > 0;
  retryAdvances = () => this.state.next !== null && this.failedRequest?.cursor === this.state.next;
  async load() {
    if (!this.live()) return;
    if (this.failedRequest) return this.requestPage(this.failedRequest);
    if (!this.state.loaded) return this.requestPage({ ...firstAddress(), replace: false });
    if (this.state.next !== null) return this.turn(this.state.window, this.state.next, 'next');
  }
  async turn(from: number, target: string | undefined, move: PageMove) {
    if (!this.live() || this.state.window !== from || this.state.failure || !this.state.loaded) return;
    const { cursor, trail, next } = this.state;
    if (move === 'first' && target !== undefined) return;
    if (move === 'next' && (target !== next || cursor === target || trail.prior.includes(target))) return;
    if (move === 'previous' && !trail.prior.includes(target)) return;
    await this.requestPage({
      cursor: target ?? null,
      trail: advanceTrail(trail, cursor ?? undefined, target, move),
      replace: false,
    });
  }
  async restart() {
    if (!this.live()) return;
    await this.requestPage({ ...firstAddress(), replace: true });
  }
  private async requestPage(request: PageRequest) {
    if (!this.live() || this.waitingFor()) return;
    if (this.state.loading || this.hasUnresolvedRows()) return;
    const generation = ++this.generation;
    this.update({
      loading: true,
      failure: null,
      nativeFailure: undefined,
      ...(request.replace ? { restarting: true } : {}),
    });
    try {
      const read = await withManagedReadDeadline(() => this.read(request.cursor), undefined, this.ambient.timer);
      if (!this.live() || generation !== this.generation) return;
      if (!read.ok) {
        this.retainRetryWait(read.failure);
        this.failedRequest = isCollectionPrivacyReadRefusal(read.reason) ? null : request;
        this.update(
          isCollectionPrivacyReadRefusal(read.reason)
            ? // An explicit refresh starts at the first native page; denied pages cannot revive cached rows.
              {
                failure: read.reason,
                nativeFailure: read.failure,
                ...firstAddress(),
                collections: [],
                next: null,
                window: this.state.window + 1,
                loaded: false,
              }
            : { failure: read.reason, nativeFailure: read.failure },
        );
        return;
      }
      // A row can become dirty while the native page read is in flight. Keep its window and retry this cursor.
      if (this.hasUnresolvedRows()) {
        this.failedRequest = request;
        return;
      }
      this.failedRequest = null;
      // The first occurrence from one native page wins; later duplicate identities are ignored.
      const rows = new Map<string, OwnedCollection>();
      for (const row of read.value.collections.slice(0, 20)) if (!rows.has(row.id)) rows.set(row.id, row);
      this.update({
        cursor: request.cursor,
        trail: request.trail,
        collections: [...rows.values()],
        next: read.value.next,
        window: this.state.window + 1,
        loaded: true,
      });
    } catch (error) {
      if (this.live() && generation === this.generation) {
        const nativeFailure = collectionPrivacyFailureMetadata(error);
        this.retainRetryWait(nativeFailure);
        this.failedRequest = request;
        this.update({ failure: 'unavailable', nativeFailure });
      }
    } finally {
      if (this.live() && generation === this.generation)
        this.update({ loading: false, ...(request.replace ? { restarting: false } : {}) });
    }
  }
}
