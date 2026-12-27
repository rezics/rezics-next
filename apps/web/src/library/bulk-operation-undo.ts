import type { BulkOperation, OperationAddress, ReadFailure } from './bulk-operation-recovery-native';
import type { BulkUndoOutcome, BulkUndoRead } from './bulk-operation-undo-evidence';
import type { LibraryRestoreInput, LibraryRestoreResult } from './shelf/entries-read';

export function bulkOperationUndoHref(locale: string, id: string) {
  return `/${encodeURIComponent(locale)}/library/operations/${encodeURIComponent(id)}/undo`;
}

/** Starting here needs both a readable result and a live receipt. Never shorten the receipt itself. */
export function undoOffer(operation: BulkOperation, outcome: BulkUndoOutcome, now = Date.now()) {
  const receipt = outcome.deletion;
  if (
    operation.action !== 'remove_from_library' ||
    outcome.state !== 'applied' ||
    outcome.memberId ||
    !outcome.subjectId ||
    !receipt ||
    !receipt.deletionId ||
    !Number.isSafeInteger(receipt.revision) ||
    receipt.revision < 1
  )
    return;
  const item = Date.parse(receipt.restoreUntil);
  const results = Date.parse(operation.resultsExpireAt);
  if (!(item > now && results > now)) return;
  return {
    startBefore: results < item ? operation.resultsExpireAt : receipt.restoreUntil,
    operand: { subjectId: outcome.subjectId, ...receipt },
  };
}

/** Only the dedicated authorized result route can supply this subject-bound receipt. */
export function undoOperand(operation: BulkOperation, outcome: BulkUndoOutcome, now = Date.now()) {
  return undoOffer(operation, outcome, now)?.operand;
}

export type UndoTarget = OperationAddress & { ordinal: string; subjectId: string; csrf: string };
export type PreparedUndo = LibraryRestoreInput & { restoreUntil: string };
export type UndoPreparation = { state: 'ready'; undo: PreparedUndo } | { state: ReadFailure };
export type RestoreSender = (input: { data: LibraryRestoreInput; headers: Headers }) => Promise<LibraryRestoreResult>;
type Access = {
  current: () => boolean;
  capture: () => () => boolean;
  captureRestore: () => () => boolean;
  restore: () => boolean;
  csrf: () => string;
  headers: () => Headers;
};
type Transport = {
  read: (address: OperationAddress) => Promise<BulkUndoRead>;
  prepare: (target: UndoTarget, headers: Headers) => Promise<UndoPreparation>;
  sender: () => RestoreSender;
};
export type UndoAttempt = {
  status: 'sending' | 'uncertain' | 'finished';
  command: PreparedUndo;
  headers: Headers;
  send: RestoreSender;
  result?: LibraryRestoreResult;
};
export type UndoState = {
  read: BulkUndoRead['state'] | 'loading';
  operation?: BulkOperation;
  page?: Extract<BulkUndoRead, { state: 'ready' }>['page'] | undefined;
  cursor?: string | undefined;
  previous?: boolean;
  readRetry?: boolean;
  preparing?: string | undefined;
  failure?: ReadFailure | undefined;
};

/** Mounted memory only. Recovering a read never replaces a captured restore. */
export class BulkOperationUndo {
  state: UndoState = { read: 'loading' };
  readonly attempts = new Map<string, UndoAttempt>();
  private live = true;
  private reading = false;
  private sending = false;
  private predecessors: (string | undefined)[] = [];
  private target: { cursor: string | undefined; movement: 'current' | 'more' | 'previous' | 'first' } | undefined;
  private evidenceCurrent: (() => boolean) | undefined;

  /** Coordinates retire with read authority; captured commands retain their separate lifetime. */
  retireEvidence() {
    if (!this.evidenceCurrent || this.evidenceCurrent()) return;
    this.evidenceCurrent = undefined;
    this.predecessors = [];
    this.target = undefined;
    this.state = { read: 'unavailable' };
    this.publish();
  }
  constructor(
    readonly address: Readonly<{ id: string; viewer: string }>,
    private access: Access,
    private transport: Transport,
    private changed: () => void,
  ) {}
  retire() {
    this.live = false;
  }
  get busy() {
    return this.sending;
  }
  private current() {
    return this.live && this.access.current();
  }
  private publish() {
    if (this.current()) this.changed();
  }
  read() {
    this.retireEvidence();
    return this.move({ cursor: this.state.cursor, movement: 'current' });
  }
  retryRead() {
    this.retireEvidence();
    if (this.target) return this.move(this.target);
  }
  first() {
    this.retireEvidence();
    return this.move({ cursor: undefined, movement: 'first' });
  }
  previous() {
    this.retireEvidence();
    if (this.predecessors.length) return this.move({ cursor: this.predecessors.at(-1), movement: 'previous' });
  }
  more() {
    this.retireEvidence();
    if (this.state.page?.next) return this.move({ cursor: this.state.page.next, movement: 'more' });
  }
  private async move(target: NonNullable<BulkOperationUndo['target']>) {
    if (!this.current() || this.reading || this.sending) return;
    const current = this.access.capture();
    this.evidenceCurrent = current;
    this.target = target;
    this.reading = true;
    // Keep only the current admitted window visible. New preparation still requires a settled read.
    this.state = { ...this.state, read: 'loading', readRetry: false, failure: undefined };
    this.publish();
    let result: BulkUndoRead;
    try {
      result = await this.transport.read({
        ...this.address,
        ...(target.cursor === undefined ? {} : { cursor: target.cursor }),
      });
    } catch {
      result = { state: 'unavailable' };
    }
    this.reading = false;
    if (!this.current() || !current()) return;
    if (result.state === 'ready' && result.operation.id !== this.address.id) result = { state: 'unavailable' };
    if (result.state === 'ready') {
      if (target.movement === 'more') this.predecessors = [...this.predecessors, this.state.cursor].slice(-8);
      else if (target.movement === 'previous') this.predecessors.pop();
      else if (target.movement === 'first') this.predecessors = [];
      this.target = undefined;
      this.state = {
        ...this.state,
        read: 'ready',
        operation: result.operation,
        page: result.page,
        cursor: target.cursor,
        previous: this.predecessors.length > 0,
        readRetry: false,
      };
    } else if (result.state === 'unavailable') {
      this.state = { ...this.state, read: result.state, readRetry: true };
    } else {
      if (result.state === 'forbidden' || result.state === 'expired') {
        this.predecessors = [];
        this.target = undefined;
        this.state = { read: result.state };
      } else {
        this.state = {
          read: result.state,
          cursor: this.state.cursor,
          previous: this.predecessors.length > 0,
          readRetry: true,
        };
      }
    }
    this.publish();
  }
  async restore(ordinal: string, retry = false) {
    this.retireEvidence();
    if (!this.current() || this.sending || this.reading || !this.access.restore()) return;
    let attempt = this.attempts.get(ordinal);
    if (retry ? attempt?.status !== 'uncertain' : !!attempt) return;
    const current = this.access.captureRestore();
    const send = this.transport.sender();
    this.sending = true;
    try {
      if (!attempt) {
        const { operation, page } = this.state;
        const row = page?.outcomes.find((item) => item.ordinal === ordinal);
        if (
          this.state.read !== 'ready' ||
          !operation ||
          !row?.subjectId ||
          !undoOperand(operation, row) ||
          !this.access.csrf()
        )
          return;
        const headers = new Headers(this.access.headers());
        const csrf = this.access.csrf();
        if (headers.get('x-csrf-token') !== csrf) return;
        this.state = { ...this.state, preparing: ordinal, failure: undefined };
        this.publish();
        const prepared = await this.transport.prepare(
          {
            ...this.address,
            ordinal,
            subjectId: row.subjectId,
            csrf,
            ...(this.state.cursor === undefined ? {} : { cursor: this.state.cursor }),
          },
          new Headers(headers),
        );
        if (!this.current() || !current() || !this.access.restore()) return;
        if (prepared.state !== 'ready') {
          this.state = { ...this.state, failure: prepared.state };
          return;
        }
        // The preparation response is bound to this exact native target; reads cannot substitute operands.
        const original = undoOperand(operation, row);
        if (!original) {
          this.state = { ...this.state, failure: 'expired' };
          return;
        }
        if (
          prepared.undo.subjectId !== original.subjectId ||
          prepared.undo.deletionId !== original.deletionId ||
          prepared.undo.revision !== original.revision ||
          prepared.undo.restoreUntil !== original.restoreUntil
        ) {
          this.state = { ...this.state, failure: 'invalid' };
          return;
        }
        attempt = { command: Object.freeze(prepared.undo), headers, send, status: 'sending' };
        this.attempts.set(ordinal, attempt);
      }
      attempt.status = 'sending';
      this.publish();
      let result: LibraryRestoreResult;
      try {
        result = await attempt.send({ data: attempt.command, headers: new Headers(attempt.headers) });
      } catch {
        result = { ok: false, reason: 'unavailable' };
      }
      attempt.status =
        !result.ok && ['unavailable', 'closed', 'signed-out'].includes(result.reason) ? 'uncertain' : 'finished';
      if (!this.current() || !current()) {
        attempt.status = 'uncertain';
        return;
      }
      attempt.result = result;
    } catch {
      this.state = { ...this.state, failure: 'unavailable' };
    } finally {
      this.sending = false;
      this.state = { ...this.state, preparing: undefined };
      this.publish();
    }
  }
}
