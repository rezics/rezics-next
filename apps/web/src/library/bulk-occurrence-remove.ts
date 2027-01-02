import { bulkResultPages, bulkResultRequest, type BulkResultRequest } from './bulk-result-pages';
import type { CursorPage } from '../search/visited-pages';
import {
  collectionTargetIdentity,
  isCatalogueTarget,
  sameResource,
  type CollectionTarget,
  type ResourceSummary,
} from '@rezics/operations/resource';
import { hasAudience, matchesDestination, type BulkCollection } from './bulk-collection-destination';
import type { BulkOperation, OperationAddress } from './bulk-operation-recovery-native';
import type { BulkUndoOutcome, BulkUndoRead } from './bulk-operation-undo-evidence';
import type {
  BulkStatusConfirmCall,
  BulkStatusOperation,
  BulkStatusPreviewCall,
  BulkStatusSender,
} from './bulk-status';

type LoadedOccurrence = Readonly<{
  id: string;
  subjectId?: string;
  resource?: ResourceSummary;
  subject: Readonly<{ id: string }> | null;
}>;

type Occurrence = Readonly<{ memberId: string; target: CollectionTarget }>;
export type BulkOccurrenceRemoveCapture = Readonly<{
  ok: true;
  source: BulkCollection;
  targets: readonly Occurrence[];
}>;

export type BulkOccurrenceRemoveSelection =
  | BulkOccurrenceRemoveCapture
  | Readonly<{ ok: false; reason: 'empty' | 'limit' | 'unavailable' }>;

/** Capture loaded selection only. Native preview owns persistence, expectations and admission. */
export function captureBulkOccurrenceRemove(
  source: Readonly<{ id: string; title: string; visibility: unknown }>,
  loaded: readonly LoadedOccurrence[],
  selectedIds: ReadonlySet<string>,
): BulkOccurrenceRemoveSelection {
  if (!source.id || !hasAudience(source.visibility)) return { ok: false, reason: 'unavailable' };
  if (!selectedIds.size) return { ok: false, reason: 'empty' };
  if (selectedIds.size > 1_000) return { ok: false, reason: 'limit' };

  // Index only selected occurrences. An unavailable unselected row cannot broaden this capture.
  const selected = new Map<string, LoadedOccurrence>();
  for (const member of loaded) {
    if (!selectedIds.has(member.id)) continue;
    if (selected.has(member.id)) return { ok: false, reason: 'unavailable' };
    selected.set(member.id, member);
  }
  const targets: Occurrence[] = [];
  for (const memberId of selectedIds) {
    const member = selected.get(memberId);
    if (!member) return { ok: false, reason: 'unavailable' };
    const { subject, resource } = member;
    const target = subject ? { family: 'subject' as const, id: subject.id } : resource;
    if (!target?.id || (member.subjectId !== undefined && member.subjectId !== subject?.id))
      return { ok: false, reason: 'unavailable' };
    // Keep only typed identity. Private labels and Post context do not belong in a receipt.
    targets.push(Object.freeze({ memberId, target: Object.freeze(collectionTargetIdentity(target)) }));
  }
  return Object.freeze({
    ok: true,
    source: Object.freeze({ id: source.id, title: source.title, visibility: source.visibility }),
    targets: Object.freeze(targets),
  });
}

export type BulkOccurrenceRemovePreviewRequest = Readonly<{
  action: 'remove_from_collection';
  collectionId: string;
  selection: Readonly<{ kind: 'occurrences'; memberIds: readonly string[] }>;
}>;

export type BulkOccurrenceRemoveSender = Pick<BulkStatusSender, 'preview' | 'confirm'>;
export type BulkOccurrenceRemoveManifest = Readonly<{
  preview: BulkStatusPreviewCall;
  confirm: Omit<BulkStatusConfirmCall, 'operationId'>;
  sender: BulkOccurrenceRemoveSender;
}>;

/** Freeze the detached source and selected occurrence IDs before native admission. */
export function createBulkOccurrenceRemoveManifest(
  capture: BulkOccurrenceRemoveCapture,
  headers: Readonly<Record<string, string>>,
  sender: BulkOccurrenceRemoveSender,
): BulkOccurrenceRemoveManifest {
  const capturedHeaders = Object.freeze({ ...headers });
  const request: BulkOccurrenceRemovePreviewRequest = Object.freeze({
    action: 'remove_from_collection',
    collectionId: capture.source.id,
    selection: Object.freeze({
      kind: 'occurrences',
      memberIds: Object.freeze(capture.targets.map(({ memberId }) => memberId)),
    }),
  });
  return Object.freeze({
    preview: Object.freeze({
      body: JSON.stringify(request),
      headers: capturedHeaders,
      idempotencyKey: crypto.randomUUID(),
    }),
    confirm: Object.freeze({
      body: '{}',
      headers: capturedHeaders,
      idempotencyKey: crypto.randomUUID(),
    }),
    sender,
  });
}

export type BulkOccurrenceRemovePhase =
  | 'review'
  | 'previewing'
  | 'preview_uncertain'
  | 'changed'
  | 'previewed'
  | 'confirming'
  | 'confirmation_uncertain'
  | 'confirmed'
  | 'retired';

type BulkOperationSnapshot = BulkStatusOperation | BulkOperation;
export function matchesOccurrenceRemoval(capture: BulkOccurrenceRemoveCapture, operation: BulkOperationSnapshot) {
  return (
    operation.action === 'remove_from_collection' &&
    operation.selectionKind === 'occurrences' &&
    matchesDestination(operation, capture.source)
  );
}

export type BulkOccurrenceRemoveJourneyState = Readonly<{
  phase: BulkOccurrenceRemovePhase;
  operation?: BulkOperationSnapshot;
  read?: BulkUndoRead;
  reading?: boolean;
  pages?: CursorPage[];
  request?: BulkResultRequest;
}>;
export type BulkOccurrenceRemoveReader = (address: OperationAddress) => Promise<BulkUndoRead>;

type CurrentAdmission = {
  context: () => boolean;
  read: () => boolean;
  preview: () => boolean;
  confirm: () => boolean;
};

/** Mounted memory only; result recovery never replaces the captured preview or confirmation command. */
export class BulkOccurrenceRemoveJourney {
  state: BulkOccurrenceRemoveJourneyState = { phase: 'review' };
  private captureValue: BulkOccurrenceRemoveCapture | undefined;
  private manifestValue: BulkOccurrenceRemoveManifest | undefined;
  private confirmCall: BulkStatusConfirmCall | undefined;
  private retired = false;
  private reading = false;
  private selectionChanged = false;

  constructor(
    capture: BulkOccurrenceRemoveCapture,
    manifest: BulkOccurrenceRemoveManifest,
    private viewer: string,
    private admission: CurrentAdmission,
    private reader: BulkOccurrenceRemoveReader,
    private changed: () => void,
  ) {
    this.captureValue = capture;
    this.manifestValue = manifest;
  }

  get capture() {
    return this.captureValue;
  }

  get busy() {
    return this.reading || this.state.phase === 'previewing' || this.state.phase === 'confirming';
  }

  private current(kind: keyof CurrentAdmission) {
    if (this.retired) return false;
    if (!this.admission.context()) {
      this.retire();
      return false;
    }
    return this.admission[kind]();
  }

  retire() {
    if (this.retired) return;
    this.retired = true;
    this.captureValue = undefined;
    this.manifestValue = undefined;
    this.confirmCall = undefined;
    this.state = { phase: 'retired' };
  }

  invalidateSelection() {
    // A pending preview can still become an unknown attempt. Keep its original key until it resolves.
    if (this.state.phase === 'review' || this.state.phase === 'previewed') this.retire();
    else if (this.state.phase === 'previewing' || this.state.phase === 'preview_uncertain')
      this.selectionChanged = true;
  }

  retireIfStale() {
    if (this.retired) return true;
    if (this.admission.context()) return false;
    this.retire();
    return true;
  }

  async preview(retry = false) {
    const expected = retry ? 'preview_uncertain' : 'review';
    if (!this.current('preview') || this.state.phase !== expected || !this.manifestValue) return false;
    const manifest = this.manifestValue;
    this.state = { phase: 'previewing' };
    this.changed();
    try {
      const operation = await manifest.sender.preview(manifest.preview);
      if (!this.current('preview')) return false;
      const capture = this.captureValue;
      if (!capture || !matchesOccurrenceRemoval(capture, operation) || operation.phase !== 'preview') {
        this.state = { phase: 'changed' };
        this.changed();
        return false;
      }
      if (this.selectionChanged) {
        this.retire();
        this.changed();
        return false;
      }
      this.state = { phase: 'previewed', operation };
      this.changed();
      return true;
    } catch {
      if (!this.current('preview')) return false;
      this.state = { phase: 'preview_uncertain' };
      this.changed();
      return false;
    }
  }

  async confirm(retry = false) {
    if (!this.current('confirm') || this.busy || !this.manifestValue || !this.captureValue) return false;
    if (retry) {
      if (this.state.phase !== 'confirmation_uncertain' || !this.confirmCall) return false;
    } else {
      if (this.state.phase !== 'previewed' || !this.state.operation) return false;
      if (!matchesOccurrenceRemoval(this.captureValue, this.state.operation)) {
        this.state = { phase: 'changed' };
        this.changed();
        return false;
      }
      this.confirmCall = Object.freeze({
        ...this.manifestValue.confirm,
        operationId: this.state.operation.id,
      });
    }
    const manifest = this.manifestValue;
    const call = this.confirmCall!;
    this.state = { operation: this.state.operation!, phase: 'confirming' };
    this.changed();
    try {
      const operation = await manifest.sender.confirm(call);
      if (!this.current('confirm')) return false;
      if (
        operation.phase === 'preview' ||
        operation.id !== call.operationId ||
        !matchesOccurrenceRemoval(this.captureValue, operation)
      ) {
        this.state = { ...this.state, phase: 'confirmation_uncertain' };
        this.changed();
        return false;
      }
      this.state = { ...this.state, phase: 'confirmed', operation };
      this.changed();
      return true;
    } catch {
      if (!this.current('confirm')) return false;
      this.state = { ...this.state, phase: 'confirmation_uncertain' };
      this.changed();
      return false;
    }
  }

  async read(cursor?: string) {
    if (!this.current('read') || this.busy || !this.state.operation || !this.captureValue) return false;
    const operationId = this.state.operation.id;
    const address: OperationAddress = {
      id: operationId,
      viewer: this.viewer,
      ...(cursor === undefined ? {} : { cursor }),
    };
    this.reading = true;
    const request = bulkResultRequest(this.state, cursor);
    this.state = { ...this.state, request, reading: true };
    this.changed();
    let result: BulkUndoRead;
    try {
      result = await this.reader(address);
    } catch {
      result = { state: 'unavailable' };
    }
    this.reading = false;
    if (!this.current('read')) return false;
    if (
      result.state === 'ready' &&
      ((this.state.phase === 'confirmed' && result.operation.phase === 'preview') ||
        result.operation.id !== operationId ||
        !matchesOccurrenceRemoval(this.captureValue, result.operation))
    ) {
      if (this.state.phase === 'previewed') {
        this.state = { phase: 'changed' };
        this.changed();
        return false;
      }
      result = { state: 'unavailable' };
    }
    this.state = {
      ...this.state,
      reading: false,
      read: result,
      ...(result.state === 'ready'
        ? {
            pages: bulkResultPages(this.state.pages, request.offered, cursor),
          }
        : {}),
    };
    this.changed();
    return result.state === 'ready';
  }
}

export type BulkOccurrenceRemoveResultKind = 'removed' | 'changed' | 'missing' | 'skipped' | 'failed' | 'pending';

export function bulkOccurrenceRemoveResultKind(outcome: BulkUndoOutcome): BulkOccurrenceRemoveResultKind {
  if (outcome.state === 'applied') return 'removed';
  if (outcome.state === 'pending' || outcome.state === 'reconciling') return 'pending';
  if (outcome.state === 'failed' || outcome.state === 'denied') return 'failed';
  if (outcome.reason === 'revision_mismatch' || outcome.reason === 'incarnation_mismatch') return 'changed';
  if (outcome.reason === 'missing_target') return 'missing';
  if (outcome.state === 'conflict' || outcome.state === 'no_effect' || outcome.state === 'cancelled') return 'skipped';
  return 'failed';
}

export type BulkOccurrenceRemoveUndoReceipt = Readonly<{
  collectionId: string;
  memberId: string;
  deletionId: string;
  revision: number;
  purgeAfter: string;
}>;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function bulkOccurrenceRemoveRestoreAvailable(
  purgeAfter: string | undefined,
  currentRestoreAdmission: boolean,
  now = Date.now(),
  uncertainRetry = false,
): boolean {
  return (
    currentRestoreAdmission &&
    (uncertainRetry ||
      purgeAfter === undefined ||
      (Number.isFinite(Date.parse(purgeAfter)) && Date.parse(purgeAfter) > now))
  );
}

export function selectedOccurrence(capture: BulkOccurrenceRemoveCapture, outcome: BulkUndoOutcome) {
  return capture.targets.find(
    ({ memberId, target }) =>
      memberId === outcome.memberId &&
      sameResource(outcome.target, target) &&
      outcome.subjectId === (isCatalogueTarget(target) ? target.id : null),
  );
}

/** Accept only the exact stored receipt for a selected occurrence and its original live deadline. */
export function bulkOccurrenceRemoveUndoReceipt(
  capture: BulkOccurrenceRemoveCapture,
  operation: BulkOperationSnapshot,
  outcome: BulkUndoOutcome,
  now = Date.now(),
): BulkOccurrenceRemoveUndoReceipt | undefined {
  const receipt = outcome.memberDeletion;
  const target = selectedOccurrence(capture, outcome);
  if (
    !matchesOccurrenceRemoval(capture, operation) ||
    outcome.state !== 'applied' ||
    !target ||
    !receipt ||
    !uuid.test(receipt.deletionId) ||
    !Number.isSafeInteger(receipt.revision) ||
    receipt.revision < 1 ||
    !Number.isFinite(Date.parse(receipt.purgeAfter)) ||
    Date.parse(receipt.purgeAfter) <= now
  )
    return;
  return Object.freeze({
    collectionId: capture.source.id,
    memberId: target.memberId,
    deletionId: receipt.deletionId,
    revision: receipt.revision,
    purgeAfter: receipt.purgeAfter,
  });
}
