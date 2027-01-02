import type { KernelClient } from '@rezics/client';
import {
  consolidationClient,
  consolidationError,
  type Confirmation,
  type ConfirmationInput,
  type ConsolidationResult,
  type ConsolidationTransport,
} from './client';
import type { SubjectLabelMutationInput, SubjectLabelMutationResult } from '../subject-labels.ts';
import { ConsolidationReview } from './review';

type Operation = 'review' | 'confirm' | 'apply' | 'retry' | 'cancel' | 'result' | 'restore';
export type ConsolidationEnvelope = {
  /** Capture the current owner, reader episode and this operation's exposure together. */
  capture(operation: Operation): { headers: Record<string, string>; isCurrent(): boolean } | null;
  /** Owner, address or reader retirement must notify synchronously, including A -> B -> A. */
  subscribeRetirement(retire: () => void): () => void;
};
type RestoreInput = Extract<SubjectLabelMutationInput, { assignmentId: string }> & { intent: 'restore' };
export type RestoreSource = (request: { data: RestoreInput; headers: Headers }) => Promise<SubjectLabelMutationResult>;
export type SourceRestoration = {
  input: RestoreInput;
  state:
    | 'ready'
    | 'working'
    | 'restored'
    | 'unknown'
    | 'restore-expired'
    | 'restore-stale'
    | 'restore-occupied'
    | 'restore-capacity'
    | 'closed'
    | 'signed-out';
};
type RestoreCommand = SourceRestoration & { retry?: () => Promise<SubjectLabelMutationResult> };
type Transport = ConsolidationTransport;
type Command =
  | { operation: 'confirm'; key: string; evidence: ConfirmationInput }
  | { operation: 'cancel'; key: string; confirmationId: string }
  | { operation: 'apply' | 'retry'; key: string; confirmationId: string; item: number };
export type VisitOutcome = 'accepted' | 'unknown' | 'rejected' | 'unavailable' | 'retired';

/** Visit-local evidence and immutable caller operands. Never put this object in a query cache. */
export class ConsolidationVisit {
  private retired = false;
  private busy = false;
  private unknown = false;
  private staleStep = false;
  private stepReadFailed = false;
  private command: Command | null = null;
  private sender: Transport | null = null;
  private confirmationValue: Confirmation | null = null;
  private rejectionValue: { status: number; code: string | null } | null = null;
  private restores = new Map<number, RestoreCommand>();
  private resultValue: ConsolidationResult | null = null;
  private release: (() => void) | undefined;

  constructor(
    readonly review: ConsolidationReview,
    private envelope: ConsolidationEnvelope,
    private transport: (headers: Record<string, string>) => Transport,
    private refreshAssignments: (sourceId: string, targetId: string) => void,
    private key: () => string = () => crypto.randomUUID(),
  ) {
    const release = envelope.subscribeRetirement(() => this.retire());
    if (this.retired) release();
    else this.release = release;
  }

  static native(
    client: KernelClient,
    review: ConsolidationReview,
    envelope: ConsolidationEnvelope,
    refreshAssignments: (sourceId: string, targetId: string) => void,
  ) {
    return new ConsolidationVisit(
      review,
      envelope,
      (headers) => consolidationClient(client, review.sourceLabelId, headers),
      refreshAssignments,
    );
  }

  get rejection() {
    return structuredClone(this.rejectionValue);
  }
  get isRetired() {
    return this.retired;
  }
  get hasRetainedCommand() {
    return this.command !== null;
  }
  get confirmation() {
    return structuredClone(this.confirmationValue);
  }
  get result() {
    return structuredClone(this.resultValue);
  }
  get acknowledgementUnknown() {
    return this.command !== null && !this.busy && this.unknown;
  }
  get stepNeedsRefresh() {
    return this.staleStep;
  }
  get stepRefreshFailed() {
    return this.stepReadFailed;
  }
  get nextItem() {
    if (!this.confirmationValue || this.staleStep) return null;
    const result = this.resultValue;
    // Confirmation creates a new plan at item zero. A replay can find it further along.
    if (!result) return this.confirmationValue.status === 'active' ? 0 : null;
    if (result.status !== 'active' || result.items.some(({ status }) => status === 'processing')) return null;
    return result.items.find(({ status }) => status === 'pending')?.item ?? null;
  }
  get remainingRun() {
    const first = this.nextItem;
    if (first === null || !this.confirmationValue || this.hasRetainedCommand) return 0;
    const result = this.resultValue;
    if (!result) return this.confirmationValue.itemCount;
    if (
      result.items.some(({ status }) => status === 'inaccessible') ||
      !result.items.slice(first).every((row) => row.status === 'pending' && row.selected)
    )
      return 0;
    return result.items.length - first;
  }
  /** Only this receipt can authorize the adjacent item of an approved run. */
  movedExactly(first: number, item: number) {
    const result = this.resultValue;
    if (!result || this.nextItem !== item + 1 || !this.remainingRun) return false;
    return result.items
      .slice(first, item + 1)
      .every(
        (row) =>
          row?.status === 'moved' &&
          !!row.targetAssignment?.id &&
          Number.isSafeInteger(row.targetAssignment.revision) &&
          row.targetAssignment.revision > 0 &&
          !!this.removal(row.item),
      );
  }

  get reviewNeedsRefresh() {
    return (
      !this.retired &&
      !this.unknown &&
      this.confirmationValue === null &&
      this.rejectionValue?.status === 409 &&
      (this.rejectionValue.code === 'stale_cursor' || this.rejectionValue.code === 'conflict')
    );
  }

  async nextPage(): Promise<VisitOutcome> {
    if (this.retired) return 'retired';
    if (this.busy || this.command || this.confirmationValue) return 'unavailable';
    const captured = this.envelope.capture('review');
    if (!captured || !captured.isCurrent()) return 'unavailable';
    const current = () => !this.retired && captured.isCurrent();
    const request = this.review.request(current);
    this.rejectionValue = null;
    this.busy = true;
    try {
      const response = await this.transport(captured.headers).review(request.body);
      if (!current()) return this.discard();
      if (response.error || !response.data) {
        request.failed();
        this.rejectionValue = consolidationError(response.error);
        return 'rejected';
      }
      if (!request.accept(response.data)) return this.discard();
      return 'accepted';
    } catch {
      request.failed();
      if (!current()) return this.discard();
      return 'unknown';
    } finally {
      this.busy = false;
    }
  }

  async confirm(): Promise<VisitOutcome> {
    if (this.retired) return 'retired';
    if (this.busy || this.command || this.confirmationValue) return 'unavailable';
    const evidence = this.review.confirmation();
    if (!evidence) return 'unavailable';
    // Save all evidence and the caller key before the transport can dispatch.
    return this.dispatch({ operation: 'confirm', key: this.key(), evidence });
  }

  async apply(): Promise<VisitOutcome> {
    if (this.retired) return 'retired';
    const item = this.nextItem;
    if (this.busy || this.command || !this.confirmationValue || item === null) return 'unavailable';
    return this.dispatch({
      operation: 'apply',
      confirmationId: this.confirmationValue.confirmationId,
      item,
      key: this.key(),
    });
  }
  async cancel(): Promise<VisitOutcome> {
    if (this.retired) return 'retired';
    if (this.busy || this.command || !this.confirmationValue) return 'unavailable';
    return this.dispatch({
      operation: 'cancel',
      confirmationId: this.confirmationValue.confirmationId,
      key: this.key(),
    });
  }
  async retry(item: number): Promise<VisitOutcome> {
    if (this.retired) return 'retired';
    if (this.busy || this.command || !this.confirmationValue) return 'unavailable';
    if (!this.resultValue?.items.some((value) => value.item === item && value.status === 'processing'))
      return 'unavailable';
    return this.dispatch({
      operation: 'retry',
      confirmationId: this.confirmationValue.confirmationId,
      item,
      key: this.key(),
    });
  }

  /** Unknown acknowledgements always replay the original addressed operation and key. */
  async recover(): Promise<VisitOutcome> {
    if (this.retired) return 'retired';
    if (this.busy || !this.command || this.staleStep) return 'unavailable';
    return this.dispatch(this.command);
  }

  async readResult(): Promise<VisitOutcome> {
    if (this.retired) return 'retired';
    if (this.busy || !this.confirmationValue) return 'unavailable';
    const captured = this.envelope.capture('result');
    if (!captured || !captured.isCurrent()) return 'unavailable';
    this.busy = true;
    this.stepReadFailed = this.staleStep;
    try {
      const response = await this.transport(captured.headers).result(this.confirmationValue.confirmationId);
      if (this.retired || !captured.isCurrent()) return this.discard();
      if (response.error || !response.data) {
        this.rejectionValue = consolidationError(response.error);
        return 'rejected';
      }
      this.acceptResult(response.data);
      if (this.staleStep) {
        // Only a definite stale step can be released by a fresh plan read. An uncertain
        // dispatch must still be recovered with its original item, sender and key.
        this.command = null;
        this.sender = null;
        this.staleStep = false;
        this.stepReadFailed = false;
        this.rejectionValue = null;
      }
      return 'accepted';
    } catch {
      return this.retired || !captured.isCurrent() ? this.discard() : 'unknown';
    } finally {
      this.busy = false;
    }
  }

  private async dispatch(command: Command): Promise<VisitOutcome> {
    const captured = this.envelope.capture(command.operation);
    if (!captured || !captured.isCurrent()) return 'unavailable';
    this.sender ??= this.transport({ ...captured.headers });
    this.command = structuredClone(command);
    this.rejectionValue = null;
    this.busy = true;
    try {
      const transport = this.sender;
      if (command.operation === 'confirm') {
        const response = await transport.confirm(structuredClone(command.evidence), command.key);
        if (this.retired || !captured.isCurrent()) return this.discard();
        if (response.error || !response.data) {
          this.rejectionValue = consolidationError(response.error);
          return 'rejected';
        }
        if (
          response.data.itemCount !== this.review.total ||
          !response.data.confirmationId ||
          !Number.isFinite(Date.parse(response.data.expiresAt))
        )
          throw new Error('Invalid consolidation confirmation');
        this.confirmationValue = structuredClone(response.data);
      } else {
        const response =
          command.operation === 'cancel'
            ? await transport.cancel(command.confirmationId, command.key)
            : await transport[command.operation](command.confirmationId, command.item, command.key);
        if (this.retired || !captured.isCurrent()) return this.discard();
        if (response.error || !response.data) {
          this.rejectionValue = consolidationError(response.error);
          this.staleStep =
            !this.unknown &&
            command.operation === 'apply' &&
            this.rejectionValue?.status === 409 &&
            this.rejectionValue.code === 'conflict';
          return 'rejected';
        }
        this.acceptResult(response.data);
      }
      this.command = null;
      this.sender = null;
      this.unknown = false;
      return 'accepted';
    } catch {
      if (this.retired || !captured.isCurrent()) return this.discard();
      this.unknown = true;
      return 'unknown';
    } finally {
      // Definite rejection still retains original operands: expiry or drift must never rebase them.
      this.busy = false;
    }
  }

  /** Keep the original removal receipt separate from the plan, even when a later read hides this item. */
  private removal(index: number) {
    const result = this.resultValue;
    const item = result?.items[index];
    if (
      !result ||
      result.confirmationId !== this.confirmationValue?.confirmationId ||
      result.sourceLabelId !== this.review.sourceLabelId ||
      result.targetLabelId !== this.review.targetLabelId ||
      item?.item !== index ||
      item.status !== 'moved' ||
      !item.selected ||
      !this.review.matches(index, item.selected) ||
      item.sourceUnassignRevision === undefined ||
      !Number.isSafeInteger(item.sourceUnassignRevision) ||
      item.sourceUnassignRevision <= item.selected.revision
    )
      return null;
    return {
      subjectId: item.selected.subjectId,
      assignmentId: item.selected.assignmentId,
      revision: item.sourceUnassignRevision,
    };
  }

  restoration(index: number): SourceRestoration | null {
    const command = this.restores.get(index);
    const removal = this.removal(index);
    if (!command || !removal || command.input.revision !== removal.revision) return null;
    return { input: { ...command.input }, state: command.state };
  }

  async restore(index: number, send: RestoreSource) {
    const command = this.restores.get(index);
    if (this.retired || this.busy) return;
    const captured = this.envelope.capture('restore');
    if (
      !captured?.isCurrent() ||
      !command ||
      !this.restoration(index) ||
      !['ready', 'unknown', 'restore-capacity'].includes(command.state)
    )
      return;
    const retry = command.state === 'unknown';
    command.retry ??= () => send({ data: { ...command.input }, headers: new Headers(captured.headers) });
    command.state = 'working';
    this.busy = true;
    try {
      const result = await command.retry();
      if (this.retired || !captured.isCurrent()) return;
      if (result.ok) {
        if (
          result.assignment?.id !== command.input.assignmentId ||
          result.assignment.revision !== command.input.revision + 1
        )
          return;
        command.state = 'restored';
        this.refreshAssignments(this.review.sourceLabelId, this.review.targetLabelId);
      } else if (!retry) {
        // A refusal on replay cannot resolve an earlier lost acknowledgement.
        const reason = result.reason;
        if (
          reason === 'restore-expired' ||
          reason === 'restore-occupied' ||
          reason === 'restore-stale' ||
          reason === 'restore-capacity' ||
          reason === 'closed' ||
          reason === 'signed-out'
        )
          command.state = reason;
        else if (reason === 'capacity') command.state = 'restore-capacity';
      }
    } catch {
      // Retain the exact sender, key and operands for a deliberate retry.
    } finally {
      if (command.state === 'working') command.state = 'unknown';
      if (command.state !== 'unknown') delete command.retry;
      this.busy = false;
    }
  }

  private acceptResult(value: ConsolidationResult) {
    if (
      !this.confirmationValue ||
      value.confirmationId !== this.confirmationValue.confirmationId ||
      value.expiresAt !== this.confirmationValue.expiresAt ||
      value.sourceLabelId !== this.review.sourceLabelId ||
      value.targetLabelId !== this.review.targetLabelId ||
      value.items.length !== this.confirmationValue.itemCount ||
      value.items.some(
        (row, index) =>
          row.item !== index ||
          (row.selected ? !this.review.matches(index, row.selected) : row.status !== 'inaccessible'),
      )
    )
      throw new Error('Consolidation results do not match the confirmed selection');
    this.resultValue = structuredClone(value);
    value.items.forEach((_, index) => {
      const removal = this.removal(index);
      if (removal && !this.restores.has(index)) {
        this.restores.set(index, {
          input: { intent: 'restore', labelId: this.review.sourceLabelId, ...removal, idempotencyKey: this.key() },
          state: 'ready',
        });
      }
    });
    if (value.items.some((item) => item.targetAssignment || item.sourceUnassignRevision !== undefined))
      this.refreshAssignments(this.review.sourceLabelId, this.review.targetLabelId);
  }

  private discard(): VisitOutcome {
    this.retire();
    return 'retired';
  }

  retire() {
    this.retired = true;
    this.review.retire();
    this.command = null;
    this.sender = null;
    this.unknown = false;
    this.staleStep = false;
    this.stepReadFailed = false;
    this.confirmationValue = null;
    this.resultValue = null;
    this.restores.clear();
    this.rejectionValue = null;
    this.release?.();
    this.release = undefined;
  }
}
