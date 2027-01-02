import type { PageMove } from '../../search/visited-pages';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import {
  RECOVERY_APPLY_COMMANDS,
  RECOVERY_PAGE_ROWS,
  type RecoveryApplied,
  type RecoveryCheckpoint,
  newRecoveryCommandKey,
  type RecoveryCollection,
  type RecoveryCollectionsPage,
  type RecoveryEffectCommand,
  type RecoveryFailure,
  type RecoveryOccurrence,
  type RecoveryOccurrencesPage,
  type RecoveryOutcome,
  type RecoveryOutcomesPage,
  type RecoveryPageQuery,
  type RecoveryPort,
  type RecoveryReview,
  type RecoveryStatus,
  type RecoveryUnknown,
} from './contract';
import { RecoveryCostLedger, type RecoveryCost } from './cost';
import type { ReceivingCollectionReadback } from './readback';
import {
  commitReceivingRead,
  emptyReceivingReadWindow,
  receivingReadTarget,
  type ReceivingReadWindow,
} from './receiving-window';
import { makeReviewBody, type OccurrenceSelection } from './selection';
import type { RecoveryVisit } from './visit';
import {
  commitRecoveryRead,
  emptyRecoveryReadWindow,
  recoveryReadTarget,
  sameRecoveryReadAdmission,
  type RecoveryReadAdmission,
  type RecoveryReadTarget,
  type RecoveryReadWindow,
  type RecoveryReader,
} from './window';

export type RecoveryStage =
  | 'upload'
  | 'collections'
  | 'occurrences'
  | 'review'
  | 'results'
  | 'conflict'
  | 'expired'
  | 'denied'
  | 'unavailable';

export type RecoveryNotice = RecoveryFailure | RecoveryUnknown | null;

export type RecoveryWindowSnapshot = Pick<RecoveryReadWindow, 'current' | 'trail' | 'revision'>;
function windowSnapshot({ current, trail, revision }: RecoveryReadWindow): RecoveryWindowSnapshot {
  return { current, trail, revision };
}

export type RecoverySnapshot = {
  stage: RecoveryStage;
  busy: boolean;
  notice: RecoveryNotice;
  uploadId: string | null;
  expiresAt: string | null;
  status: RecoveryStatus | null;
  checkpoint: RecoveryCheckpoint | null;
  collectionsPage: RecoveryCollectionsPage | null;
  selectedCollection: RecoveryCollection | null;
  occurrencesPage: RecoveryOccurrencesPage | null;
  selected: OccurrenceSelection;
  targets: ReadonlyMap<string, EntityPickerSubject>;
  presentationKind: string | null;
  review: RecoveryReview | null;
  outcomesPage: RecoveryOutcomesPage | null;
  collectionsWindow: RecoveryWindowSnapshot;
  occurrencesWindow: RecoveryWindowSnapshot;
  outcomesWindow: RecoveryWindowSnapshot;
  readRetry: RecoveryReader | null;
  receiving: ReceivingCollectionReadback | null;
  receivingWindow: ReceivingReadWindow;
  originalName: string | null;
  cost: RecoveryCost;
};

export type ArchiveCollectionRecoveryJourney = {
  snapshot: () => RecoverySnapshot;
  subscribe: (listener: () => void) => () => void;
  upload: (archiveBase64: string, filename?: string) => Promise<void>;
  loadCollections: (cursor?: string, move?: PageMove) => Promise<void>;
  chooseCollection: (collection: RecoveryCollection) => Promise<void>;
  loadOccurrences: (cursor?: string, move?: PageMove) => Promise<void>;
  setSelection: (selection: OccurrenceSelection) => void;
  prepareReview: () => void;
  setTarget: (sourceSubjectId: string, target: EntityPickerSubject | null) => void;
  setPresentationKind: (kind: string | null) => void;
  editSelection: () => void;
  reviewSelection: () => Promise<void>;
  apply: (scope?: 'all' | 'batch') => Promise<void>;
  advance: (checkpoint: RecoveryCheckpoint) => Promise<void>;
  continueApply: () => Promise<void>;
  readStatus: () => Promise<void>;
  refreshConflict: () => Promise<void>;
  loadOutcomes: (cursor?: string, move?: PageMove) => Promise<void>;
  retryRead: () => Promise<void>;
  cancel: () => Promise<void>;
  retryUnknown: () => Promise<void>;
  restart: () => void;
  adoptOriginalArchive: () => Promise<void>;
  readReceivingCollection: (cursor?: string, move?: PageMove) => Promise<void>;
  retryReceivingCollection: () => Promise<void>;
  expire: () => void;
  retire: () => void;
};

export function createArchiveCollectionRecoveryJourney(input: {
  port: RecoveryPort;
  visit: RecoveryVisit;
  onChange?: () => void;
  now?: () => number;
}) {
  const { port, visit } = input;
  const now = input.now ?? Date.now;
  const ledger = new RecoveryCostLedger();
  const listeners = new Set<() => void>();
  let stage: RecoveryStage = 'upload';
  let busy = false;
  let notice: RecoveryNotice = null;
  let uploadId: string | null = null;
  let expiresAt: string | null = null;
  let status: RecoveryStatus | null = null;
  let checkpoint: RecoveryCheckpoint | null = null;
  let collectionPageData: RecoveryCollectionsPage | null = null;
  let selectedCollection: RecoveryCollection | null = null;
  let occurrencePageData: RecoveryOccurrencesPage | null = null;
  let selected: OccurrenceSelection = new Map();
  let targets = new Map<string, EntityPickerSubject>();
  let presentationKind: string | null = null;
  let review: RecoveryReview | null = null;
  let outcomePageData: RecoveryOutcomesPage | null = null;
  let windows = {
    collections: emptyRecoveryReadWindow(),
    occurrences: emptyRecoveryReadWindow(),
    outcomes: emptyRecoveryReadWindow(),
  };
  let readRetry: RecoveryReader | null = null;
  let receiving: ReceivingCollectionReadback | null = null;
  let receivingWindow = emptyReceivingReadWindow();
  let originalArchive: { base64: string; name: string } | null = null;
  let unknown: RecoveryEffectCommand | null = null;
  let expiredTimer: ReturnType<typeof setTimeout> | undefined;
  let retired = false;
  let generation = 0;

  function snapshot(): RecoverySnapshot {
    return {
      stage,
      busy,
      notice: notice ? structuredClone(notice) : null,
      uploadId,
      expiresAt,
      status,
      checkpoint,
      collectionsPage: collectionPageData,
      selectedCollection,
      occurrencesPage: occurrencePageData,
      selected: new Map(selected),
      targets: new Map(targets),
      presentationKind,
      review,
      outcomesPage: outcomePageData,
      collectionsWindow: windowSnapshot(windows.collections),
      occurrencesWindow: windowSnapshot(windows.occurrences),
      outcomesWindow: windowSnapshot(windows.outcomes),
      readRetry,
      receiving,
      receivingWindow,
      originalName: originalArchive?.name ?? null,
      cost: ledger.snapshot(),
    };
  }

  function publish(): RecoverySnapshot {
    for (const listener of listeners) listener();
    input.onChange?.();
    return snapshot();
  }

  function clearPrivateEvidence() {
    collectionPageData = null;
    selectedCollection = null;
    occurrencePageData = null;
    selected = new Map();
    targets = new Map();
    presentationKind = null;
    review = null;
    outcomePageData = null;
    checkpoint = null;
    clearReceivingReadback();
    unknown = null;
    clearReadWindows();
  }

  function clearReceivingReadback() {
    receiving = null;
    receivingWindow = emptyReceivingReadWindow(receivingWindow.lifetime + 1);
  }

  function clearReadWindows() {
    windows = {
      collections: emptyRecoveryReadWindow(),
      occurrences: emptyRecoveryReadWindow(),
      outcomes: emptyRecoveryReadWindow(),
    };
    readRetry = null;
  }

  function clearReadWindow(kind: RecoveryReader) {
    windows[kind] = emptyRecoveryReadWindow();
    if (readRetry === kind) readRetry = null;
  }

  function clearSelectionWindows() {
    clearReadWindow('collections');
    clearReadWindow('occurrences');
  }

  function setExpiry(value: string | null) {
    if (expiredTimer) clearTimeout(expiredTimer);
    expiredTimer = undefined;
    expiresAt = value;
    if (!value) return;
    const deadline = Date.parse(value);
    if (!Number.isFinite(deadline)) return;
    const delay = Math.max(0, deadline - now());
    expiredTimer = setTimeout(() => expire(), delay);
  }

  function live(): boolean {
    if (retired || stage === 'expired' || !visit.current()) return false;
    if (expiresAt && Date.parse(expiresAt) <= now()) {
      expire();
      return false;
    }
    return true;
  }

  function expire() {
    if (retired || stage === 'expired') return;
    generation += 1;
    if (expiredTimer) clearTimeout(expiredTimer);
    expiredTimer = undefined;
    clearPrivateEvidence();
    stage = 'expired';
    busy = false;
    notice = null;
    publish();
  }

  function retire() {
    if (retired) return;
    retired = true;
    generation += 1;
    if (expiredTimer) clearTimeout(expiredTimer);
    expiredTimer = undefined;
    visit.retire();
    clearPrivateEvidence();
    originalArchive = null;
    uploadId = null;
    expiresAt = null;
    status = null;
    collectionPageData = null;
    busy = false;
    notice = null;
  }

  function matchesReview(value: RecoveryStatus) {
    const seal = review?.review;
    return (
      !!seal &&
      value.uploadId === uploadId &&
      value.selectedCollectionId === selectedCollection?.id &&
      value.selectedOccurrences === selected.size &&
      value.state === 'applying' &&
      !value.cancelRequested &&
      value.confirmation?.reviewId === seal.reviewId &&
      value.confirmation.digest === seal.digest
    );
  }

  function acceptStatus(value: RecoveryStatus) {
    if (checkpoint && (!matchesReview(value) || checkpoint.collectionId !== value.collectionId)) checkpoint = null;
    const previousState = status?.state;
    if (uploadId !== value.uploadId || status?.collectionId !== value.collectionId) clearReceivingReadback();
    status = value;
    uploadId = value.uploadId;
    setExpiry(value.expiresAt);
    if (value.state === 'expired') {
      expire();
      return;
    }
    if (previousState && previousState !== value.state) {
      outcomePageData = null;
      clearReadWindow('outcomes');
    }
    if (value.state === 'cancelled' || value.state === 'complete' || value.state === 'partial') {
      clearSelectionWindows();
      stage = 'results';
    }
  }

  function fail(response: RecoveryFailure) {
    checkpoint = null;
    notice = response;
    if (response.kind === 'denied') {
      stage = 'denied';
      clearPrivateEvidence();
      originalArchive = null;
      status = null;
    } else if (response.kind === 'conflict') {
      stage = 'conflict';
    } else if (response.kind === 'not-found') {
      expire();
    }
  }

  async function mutation<T>(
    command: RecoveryEffectCommand,
    send: () => Promise<{ kind: 'ok'; value: T } | RecoveryFailure | RecoveryUnknown>,
    onValue: (value: T) => void | Promise<void>,
    retry = false,
  ): Promise<void> {
    if (!live() || busy || unknown) return;
    const ticket = generation;
    busy = true;
    notice = null;
    ledger.call(command.kind, retry);
    publish();
    let result: { kind: 'ok'; value: T } | RecoveryFailure | RecoveryUnknown;
    try {
      result = await send();
    } catch {
      result = { kind: 'unknown', command: structuredClone(command) };
    }
    if (ticket !== generation || !live()) return;
    busy = false;
    if (command.kind === 'apply' && result.kind === 'ok') {
      const value = result.value as RecoveryApplied;
      if (
        value.uploadId !== command.uploadId ||
        (value.confirmation &&
          (value.confirmation.reviewId !== command.body.reviewId ||
            value.confirmation.digest !== command.body.digest)) ||
        (command.body.checkpoint && value.collectionId && value.collectionId !== command.body.checkpoint.collectionId)
      ) {
        result = { kind: 'unknown', command };
      }
    }
    if (result.kind === 'unknown') {
      checkpoint = null;
      unknown = structuredClone(command);
      notice = { kind: 'unknown', command: structuredClone(command) };
      publish();
      return;
    }
    if (result.kind !== 'ok') {
      if (retry && command.kind === 'apply' && result.kind !== 'not-found' && result.kind !== 'denied') {
        checkpoint = null;
        unknown = structuredClone(command);
        notice = { kind: 'unknown', command: structuredClone(command) };
        publish();
        return;
      }
      unknown = null;
      fail(result);
      publish();
      return;
    }
    unknown = null;
    notice = null;
    try {
      await onValue(result.value);
    } catch {
      notice = { kind: 'unavailable' };
    }
    if (ticket === generation && live()) publish();
  }

  async function read<T>(inputRead: {
    kind: 'status';
    send: () => Promise<{ kind: 'ok'; value: T } | RecoveryFailure | RecoveryUnknown>;
    onValue: (value: T) => void | Promise<void>;
  }): Promise<void> {
    if (!live() || busy || unknown) return;
    const ticket = generation;
    busy = true;
    notice = null;
    ledger.call(inputRead.kind);
    publish();
    let result: { kind: 'ok'; value: T } | RecoveryFailure | RecoveryUnknown;
    try {
      result = await inputRead.send();
    } catch {
      result = { kind: 'unavailable' };
    }
    if (ticket !== generation || !live()) return;
    busy = false;
    if (result.kind !== 'ok') {
      fail(result.kind === 'unknown' ? { kind: 'unavailable' } : result);
      publish();
      return;
    }
    notice = null;
    try {
      await inputRead.onValue(result.value);
    } catch {
      notice = { kind: 'unavailable' };
    }
    if (ticket === generation && live()) publish();
  }

  function readerWindow(kind: RecoveryReader): RecoveryReadWindow {
    return windows[kind];
  }

  function readAdmission(kind: RecoveryReader, sourceStage: RecoveryStage): RecoveryReadAdmission | null {
    if (!uploadId) return null;
    if (kind === 'occurrences' && !selectedCollection) return null;
    return {
      uploadId,
      collectionId: kind === 'occurrences' ? selectedCollection!.id : null,
      phase: kind === 'outcomes' ? 'results' : 'selection',
      statusState: kind === 'outcomes' ? (status?.state ?? null) : null,
      sourceStage,
    };
  }

  function pageReadAdmitted(kind: RecoveryReader, target: RecoveryReadTarget): boolean {
    if (!live() || uploadId !== target.admission.uploadId) return false;
    if (kind === 'occurrences' && selectedCollection?.id !== target.admission.collectionId) return false;
    if (target.admission.phase === 'results') {
      return (stage === 'results' || stage === 'conflict') && status?.state === target.admission.statusState;
    }
    if (kind === 'occurrences') return stage === 'occurrences' || stage === 'conflict';
    return stage === 'collections' || stage === 'occurrences' || stage === 'conflict';
  }

  async function readPage(kind: RecoveryReader, direction: 'first' | 'next' | 'previous' | 'retry', cursor?: string) {
    if (!live() || busy || unknown || !uploadId) return;
    if (readRetry && direction !== 'retry') return;
    if (direction === 'next') {
      const page =
        kind === 'collections' ? collectionPageData : kind === 'occurrences' ? occurrencePageData : outcomePageData;
      if (cursor === undefined || page?.next !== cursor) return;
    }
    const sourceStage = stage;
    const admission = readAdmission(kind, sourceStage);
    if (!admission) return;
    let target =
      direction === 'retry'
        ? readerWindow(kind).staged
        : recoveryReadTarget(readerWindow(kind), direction, admission, cursor);
    if (!target) return;
    if (direction === 'retry') {
      if (
        readRetry !== kind ||
        !sameRecoveryReadAdmission(target.admission, admission) ||
        !pageReadAdmitted(kind, target)
      )
        return;
    } else if (!pageReadAdmitted(kind, target)) {
      return;
    }

    const ticket = generation;
    readerWindow(kind).staged = target;
    busy = true;
    notice = null;
    ledger.pageRequest(kind, direction === 'retry');
    publish();
    let result:
      | { kind: 'ok'; value: RecoveryCollectionsPage | RecoveryOccurrencesPage | RecoveryOutcomesPage }
      | RecoveryFailure
      | RecoveryUnknown;
    try {
      const query: RecoveryPageQuery =
        target.cursor === null ? { limit: RECOVERY_PAGE_ROWS } : { limit: RECOVERY_PAGE_ROWS, cursor: target.cursor };
      switch (kind) {
        case 'collections':
          result = await port.collections(uploadId, query);
          break;
        case 'occurrences':
          result = await port.occurrences(uploadId, selectedCollection!.id, query);
          break;
        case 'outcomes':
          result = await port.outcomes(uploadId, query);
          break;
      }
    } catch {
      result = { kind: 'unavailable' };
    }
    if (ticket !== generation || !pageReadAdmitted(kind, target)) return;
    busy = false;
    if (result.kind !== 'ok') {
      fail(result.kind === 'unknown' ? { kind: 'unavailable' } : result);
      if (readerWindow(kind).staged === target) readRetry = kind;
      publish();
      return;
    }

    const page = result.value;
    const previousState = status?.state;
    const rows =
      kind === 'collections'
        ? (page as RecoveryCollectionsPage).collections.length
        : kind === 'occurrences'
          ? (page as RecoveryOccurrencesPage).occurrences.length
          : (page as RecoveryOutcomesPage).outcomes.length;
    ledger.pageResult(rows);
    notice = null;
    acceptStatus(page);
    if (stage === 'expired' || stage === 'denied') {
      publish();
      return;
    }

    const changedOutcomeState = kind === 'outcomes' && previousState !== page.state;
    if (changedOutcomeState && target.cursor !== null) {
      outcomePageData = null;
      clearReadWindow('outcomes');
      stage = 'results';
      publish();
      return;
    }

    if (kind === 'collections') {
      collectionPageData = page as RecoveryCollectionsPage;
      if (stage !== 'results') stage = 'collections';
    } else if (kind === 'occurrences') {
      occurrencePageData = page as RecoveryOccurrencesPage;
      if (stage !== 'results') stage = 'occurrences';
    } else {
      outcomePageData = page as RecoveryOutcomesPage;
      stage = 'results';
    }

    if (changedOutcomeState) {
      const freshAdmission = readAdmission('outcomes', 'results')!;
      target = recoveryReadTarget(readerWindow('outcomes'), 'first', freshAdmission)!;
      readerWindow('outcomes').staged = target;
    }
    if (readerWindow(kind).staged === target && pageReadAdmitted(kind, target)) {
      windows[kind] = commitRecoveryRead(readerWindow(kind), target);
      readRetry = null;
    }
    if (ticket === generation && live()) publish();
  }

  async function acceptedMutationStatus(value: RecoveryStatus) {
    acceptStatus(value);
    if (stage !== 'expired' && stage !== 'denied') {
      clearReadWindow('outcomes');
      outcomePageData = null;
      stage = 'results';
      await readPage('outcomes', 'first');
    }
  }

  async function acceptBatch(
    value: RecoveryApplied,
    command: Extract<RecoveryEffectCommand, { kind: 'apply' }>,
    follow: boolean,
  ) {
    const previous = command.body.checkpoint;
    const next = value.checkpoint;
    checkpoint = null;
    // Creation and the optional pin are single steps. Each selected occurrence has
    // at most one add, one note and one order command. A full batch consumes 25.
    const bound = previous?.remaining ?? selected.size * 3 + 2;
    if (
      follow &&
      next &&
      matchesReview(value) &&
      next.collectionId === value.collectionId &&
      Number.isSafeInteger(next.revision) &&
      next.revision > 0 &&
      (!previous || (previous.collectionId === next.collectionId && previous.revision <= next.revision)) &&
      Number.isSafeInteger(next.remaining) &&
      next.remaining >= 0 &&
      next.remaining <= bound - RECOVERY_APPLY_COMMANDS
    ) {
      acceptStatus(value);
      if (!live()) return;
      checkpoint = Object.freeze({ ...next });
      stage = 'results';
      clearReadWindow('outcomes');
      outcomePageData = null;
      clearReceivingReadback();
      return;
    }
    await acceptedMutationStatus(value);
  }

  async function dispatch(command: RecoveryEffectCommand, retry = false, follow = false) {
    switch (command.kind) {
      case 'upload':
        await mutation(
          command,
          () => port.upload(command),
          async (value) => {
            acceptStatus(value);
            if (stage !== 'expired' && stage !== 'denied') stage = 'collections';
            await readPage('collections', 'first');
          },
          retry,
        );
        break;
      case 'review':
        await mutation(
          command,
          () => port.review(command),
          (value) => {
            review = value;
            acceptStatus(value);
            stage = 'review';
          },
          retry,
        );
        break;
      case 'apply':
        await mutation(
          command,
          () => port.apply(command),
          (value) => acceptBatch(value, command, follow && !retry),
          retry,
        );
        break;
      case 'cancel':
        await mutation(command, () => port.cancel(command), acceptedMutationStatus, retry);
        break;
    }
  }

  async function readReceivingPage(direction: 'first' | 'next' | 'previous' | 'retry', cursor?: string) {
    // The latest native status owns the destination, independently of the displayed outcomes page.
    const collectionId = status?.collectionId;
    if (!collectionId || !live() || busy || stage !== 'results') return;
    if (direction === 'next' && receivingWindow.displayed && cursor !== receiving?.next) return;
    const target = receivingReadTarget(receivingWindow, collectionId, direction, cursor);
    if (!target) return;
    const ticket = generation;
    receivingWindow = {
      ...receivingWindow,
      requested: target,
      loading: true,
      failure: null,
      request: receivingWindow.request + 1,
    };
    ledger.call('readback', direction === 'retry');
    publish();
    const result = await port
      .receivingCollection(collectionId, target.cursor ?? undefined)
      .catch(() => ({ kind: 'unavailable' as const }));
    // A newer request, replacement destination, source or viewer retires this response.
    if (
      ticket !== generation ||
      !live() ||
      receivingWindow.requested !== target ||
      status?.collectionId !== collectionId
    )
      return;
    if (result.kind !== 'ok' || result.value.id !== collectionId) {
      if (result.kind === 'denied' || result.kind === 'not-found' || result.kind === 'ok') receiving = null;
      receivingWindow = {
        ...receivingWindow,
        loading: false,
        failure: result.kind === 'unknown' || result.kind === 'ok' ? 'unavailable' : result.kind,
      };
      publish();
      return;
    }
    receiving = result.value;
    receivingWindow = commitReceivingRead(receivingWindow, target);
    ledger.pageResult(result.value.members.length);
    publish();
  }

  return {
    snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    upload(archiveBase64: string, filename = '') {
      if (!live() || busy || unknown || stage !== 'upload') return Promise.resolve();
      originalArchive = { base64: archiveBase64, name: filename };
      const command: Extract<RecoveryEffectCommand, { kind: 'upload' }> = {
        kind: 'upload',
        key: newRecoveryCommandKey(),
        body: { archiveBase64 },
      };
      return dispatch(command);
    },
    loadCollections(cursor?: string, move: PageMove = cursor === undefined ? 'first' : 'next') {
      return readPage('collections', move, cursor);
    },
    async chooseCollection(collection: RecoveryCollection) {
      if (!live() || busy || unknown || !collection.eligible) return;
      clearReceivingReadback();
      selectedCollection = structuredClone(collection);
      clearReadWindow('occurrences');
      clearReadWindow('outcomes');
      selected = new Map();
      targets = new Map();
      presentationKind = null;
      review = null;
      outcomePageData = null;
      stage = 'occurrences';
      await readPage('occurrences', 'first');
    },
    loadOccurrences(cursor?: string, move: PageMove = cursor === undefined ? 'first' : 'next') {
      return readPage('occurrences', move, cursor);
    },
    setSelection(value: OccurrenceSelection) {
      if (!live() || busy || unknown) return;
      selected = new Map(value);
      review = null;
      if (stage === 'review') stage = 'occurrences';
      publish();
    },
    prepareReview() {
      if (!live() || busy || unknown || readRetry || !selected.size) return;
      review = null;
      stage = 'review';
      publish();
    },
    setTarget(sourceSubjectId: string, target: EntityPickerSubject | null) {
      if (!live() || busy || unknown || review) return;
      const next = new Map(targets);
      if (target) next.set(sourceSubjectId, structuredClone(target));
      else next.delete(sourceSubjectId);
      targets = next;
      publish();
    },
    editSelection() {
      if (!live() || busy || unknown) return;
      review = null;
      stage = occurrencePageData ? 'occurrences' : 'collections';
      publish();
    },
    setPresentationKind(kind: string | null) {
      if (!live() || busy || unknown || review || stage !== 'review') return;
      presentationKind = kind;
      publish();
    },
    reviewSelection() {
      if (!live() || busy || unknown || !selectedCollection || !uploadId || !selected.size) return Promise.resolve();
      const targetIds = new Map([...targets].map(([sourceId, subject]) => [sourceId, subject.id]));
      const body = makeReviewBody({
        collectionId: selectedCollection.id,
        selected,
        targets: targetIds,
        presentationKind,
      });
      const command: Extract<RecoveryEffectCommand, { kind: 'review' }> = {
        kind: 'review',
        uploadId,
        key: newRecoveryCommandKey(),
        body: structuredClone(body),
      };
      return dispatch(command);
    },
    apply(scope: 'all' | 'batch' = 'all') {
      const confirmation = review?.review;
      if (!live() || busy || unknown || stage !== 'review' || !uploadId || !confirmation) return Promise.resolve();
      const command: Extract<RecoveryEffectCommand, { kind: 'apply' }> = {
        kind: 'apply',
        uploadId,
        body: { reviewId: confirmation.reviewId, digest: confirmation.digest },
      };
      return dispatch(command, false, scope === 'all');
    },
    advance(target: RecoveryCheckpoint) {
      if (
        !live() ||
        busy ||
        unknown ||
        readRetry ||
        notice ||
        stage !== 'results' ||
        checkpoint !== target ||
        !uploadId ||
        !review?.review ||
        !status ||
        !matchesReview(status) ||
        status.collectionId !== target.collectionId
      )
        return Promise.resolve();
      const { reviewId, digest } = review.review;
      return dispatch({ kind: 'apply', uploadId, body: { reviewId, digest, checkpoint: target } }, false, true);
    },
    continueApply() {
      if (!live() || busy || unknown || !uploadId || !review?.review || !status || !matchesReview(status))
        return Promise.resolve();
      checkpoint = null;
      const confirmation = review.review;
      const command: Extract<RecoveryEffectCommand, { kind: 'apply' }> = {
        kind: 'apply',
        uploadId,
        body: { reviewId: confirmation.reviewId, digest: confirmation.digest },
      };
      return dispatch(command);
    },
    async readStatus() {
      if (!uploadId) return;
      await read({
        kind: 'status',
        send: () => port.status(uploadId!),
        onValue: (value) => {
          acceptStatus(value);
          if (value.state === 'preview') stage = selectedCollection ? 'occurrences' : 'collections';
          if (value.state === 'reviewed' && review) stage = 'review';
        },
      });
    },
    async refreshConflict() {
      if (!uploadId) return;
      await read({
        kind: 'status',
        send: () => port.status(uploadId!),
        onValue: (value) => {
          acceptStatus(value);
          if (value.presentation.state === 'unsupported_or_stale' && !value.collectionId) {
            review = null;
            stage = 'results';
            return;
          }
          if (value.state === 'preview') {
            review = null;
            stage = selectedCollection ? 'occurrences' : 'collections';
          }
        },
      });
    },
    loadOutcomes(cursor?: string, move: PageMove = cursor === undefined ? 'first' : 'next') {
      return readPage('outcomes', move, cursor);
    },
    retryRead() {
      return readRetry ? readPage(readRetry, 'retry') : Promise.resolve();
    },
    cancel() {
      if (!live() || busy || unknown || !uploadId) return Promise.resolve();
      checkpoint = null;
      return dispatch({ kind: 'cancel', uploadId });
    },
    async retryUnknown() {
      const command = unknown;
      if (!command || !live() || busy) return;
      unknown = null;
      const cloned = structuredClone(command);
      await dispatch(cloned, true);
    },
    restart() {
      // The old evidence deadline blocks reads, not a fresh upload for this viewer.
      if (retired || !visit.current() || busy || unknown) return;
      generation += 1;
      clearPrivateEvidence();
      uploadId = null;
      status = null;
      notice = null;
      setExpiry(null);
      stage = 'upload';
      publish();
    },
    adoptOriginalArchive() {
      if (!live() || busy || unknown || !originalArchive) return Promise.resolve();
      return dispatch({
        kind: 'upload',
        key: newRecoveryCommandKey(),
        body: { archiveBase64: originalArchive.base64 },
      });
    },
    readReceivingCollection(cursor?: string, move: PageMove = cursor === undefined ? 'first' : 'next') {
      return readReceivingPage(move, cursor);
    },
    retryReceivingCollection() {
      return readReceivingPage('retry');
    },
    expire,
    retire,
  } satisfies ArchiveCollectionRecoveryJourney;
}
