import { bulkWorkPending } from '../bulk-result-pages';
import {
  useContext,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { undoToast } from '@rezics/ui/undo-toast';
import { m } from '../../paraglide/messages.js';
import { useOperation } from '../../kernel/exposure';
import { csrfHeaders } from '../../session/browser-state';
import {
  deletePersonalLibraryEntry,
  restorePersonalLibraryEntryAction,
  savePersonalLibraryEntry,
} from './entries-actions';
import { useAuthoringDeparture } from '../../threads/authoring-departure';
import type {
  LibraryRemoveInput,
  LibraryRestoreInput,
  LibraryRestoreResult,
  PersonalLibraryEntry,
} from './entries-read';
import {
  commonShelfStates,
  matchesShelfIntent,
  matchesShelfLabelIntent,
  selectableEntry,
  shelfSelectionLimit,
  shelfStateIntent,
  type ShelfStateIntent,
  type ShelfLabelIntent,
} from './shelf-selection';
import { currentShelfWorkContext } from './shelf-work-context/context';
import { inventoryRow } from './inventory/csv';
import { displayLibraryTitle } from '../title';
import { mutateSubjectLabelAction } from '../subject-slot-actions';
import type { LibraryLabelSummary } from '../subject-labels.ts';
import { useSession } from '../../session';
import { readShelfLabelAssignment } from '../labels-actions';
import {
  captureShelfLabelEntry,
  executeShelfLabelRequest,
  matchesShelfLabelEntry,
  reviewShelfLabelTargets,
  labelReviewSkip,
  type ShelfLabelMembership,
  type ShelfLabelResult,
  type ShelfAssignmentRead,
  type ShelfLabelKind,
} from './shelf-label-request';
import {
  createShelfLabelWork,
  emptyShelfLabelSelection,
  PersonalShelfLabelSelection,
  watchEmptyShelfLabelSelection,
  type ShelfLabelOperation,
  type ShelfLabelTarget,
} from './shelf-label-selection';
import { readSelectionPage, statusSelectionReader } from './selection-page';
import { matchesStatusPreview, matchesStatusTargets, type StatusSelection } from './status-proposal';
import { ShelfSummaryAcknowledgement } from './shelf-summary-current';
import { PersonalShelfOrigin } from './personal-shelf-origin';
import {
  bulkStatusReviewMatches,
  bulkStatusSelectionSignature,
  captureBulkStatusPreview,
  createBulkStatusManifest,
  bulkStatusSender,
  type BulkStatusManifest,
  type BulkStatusOperation,
  type BulkStatusSelectionItem,
  type BulkStatusTargetOutcome,
} from '../bulk-status';

/** A synchronous lease releases only its own command, including after an originating authority retires. */
export type ShelfMutationLease = { current: boolean; owner?: symbol; listeners: Set<() => void> };
export const shelfMutationLease = (): ShelfMutationLease => ({ current: false, listeners: new Set() });

export type ShelfFailure = 'closed' | 'denied' | 'unavailable' | 'signed-out' | 'unsupported_library_profile';
type ShelfRemoveCommand = { data: LibraryRemoveInput; headers: Headers; viewer: string | null | undefined };
/** One entry as the shelf holds it: what the kernel last said, and what happened to the last write. */
export type ShelfRow = {
  entry: PersonalLibraryEntry;
  conflict: boolean;
  failure: ShelfFailure | null;
  statusSaved?: boolean;
  unknownIntent?: ShelfStateIntent;
  unknownRemove?: ShelfRemoveCommand | undefined;
  unknownLabelIntent?: ShelfLabelIntent;
};

function shelfRow(entry: PersonalLibraryEntry, pending?: ShelfLabelIntent): ShelfRow {
  return {
    entry,
    conflict: false,
    failure: null,
    ...(pending?.input.subjectId === entry.subjectId ? { unknownLabelIntent: pending } : {}),
  };
}

function selectedShelfPageIds(rows: readonly ShelfRow[], targets: readonly ShelfLabelTarget[]): string[] {
  return rows
    .filter(({ entry }) => entry.subject && targets.some((target) => matchesShelfLabelEntry(target.entry, entry)))
    .map(({ entry }) => entry.subjectId);
}

type BulkStatusReview = {
  manifest: BulkStatusManifest;
  signature: string;
  locale: string;
  state: string;
  stateLabel: string;
  viewer: string;
  proposal?: StatusSelection;
  targets: readonly { subjectId: string; title: string }[];
  operationId?: string;
  operation?: BulkStatusOperation;
  outcomes: readonly BulkStatusTargetOutcome[];
  phase:
    | 'previewing'
    | 'unverified'
    | 'preview-uncertain'
    | 'ready'
    | 'confirming'
    | 'uncertain'
    | 'recovering'
    | 'complete';
  readError?: boolean;
  observed?: boolean;
  shelf?: 'waiting' | 'observed' | 'failed' | undefined;
};

function bulkStatusItems(
  rows: readonly ShelfRow[],
  ids: readonly string[],
  proposal?: StatusSelection,
): BulkStatusSelectionItem[] {
  // A local edit to a visible file target invalidates preview even when the shelf checkboxes are unrelated.
  const reviewed = proposal?.file ? proposal.targets.map(({ subjectId }) => subjectId) : ids;
  return rows
    .filter(({ entry }) => reviewed.includes(entry.subjectId))
    .map(({ entry }) => ({
      subjectId: entry.subjectId,
      state: entry.state ?? '',
      revision: entry.revision,
      changeKey: entry.changeKey,
      ...(entry.audience && { audience: entry.audience }),
      ...(entry.incarnationId == null ? {} : { incarnationId: entry.incarnationId }),
    }));
}

function withoutIncarnation(entry: PersonalLibraryEntry): PersonalLibraryEntry {
  const current = { ...entry };
  delete current.incarnationId;
  return current;
}

function failureOf(reason: string): ShelfFailure {
  if (reason === 'closed' || reason === 'denied' || reason === 'signed-out' || reason === 'unsupported_library_profile')
    return reason;
  return 'unavailable';
}

/** True once the page has hydrated; writes need JavaScript, so their controls stay disabled until then. */
export function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return hydrated;
}

/**
 * The entries of one shelf, with the writes that change them. A confirmed status change retains the entry only while
 * it still matches the filter. A conflict stays visible for review. Each write carries the
 * revision, incarnation and idempotency key the entry holds, and takes a fresh key once it has been answered.
 */
export function useShelfRows(
  initial: PersonalLibraryEntry[],
  locale: string,
  busy: ShelfMutationLease,
  originatingCurrent?: () => boolean,
  cursor: string | null = null,
  pageNumber?: number,
  stateFilter?: string,
  refreshAfterBulk?: () => Promise<(() => void) | null>,
) {
  const shelfOrigin = useContext(PersonalShelfOrigin);
  const labelContext = useContext(PersonalShelfLabelSelection);
  const labelSelection = labelContext?.selection;
  const [localLabelWork] = useState(createShelfLabelWork);
  const labelWork = labelContext?.work ?? localLabelWork;
  const labelView = useSyncExternalStore(labelWork.watch, labelWork.snapshot, labelWork.server);
  const labelOperation = labelWork.operation;
  const retainedSelection = useSyncExternalStore(
    labelSelection?.watch ?? watchEmptyShelfLabelSelection,
    labelSelection?.snapshot ?? emptyShelfLabelSelection,
    emptyShelfLabelSelection,
  );
  const summaryAcknowledged = useContext(ShelfSummaryAcknowledgement);
  const session = useSession();
  const currentViewer = shelfOrigin ? shelfOrigin.viewer() : session.subject;
  const [rows, setRows] = useState<ShelfRow[]>(() =>
    initial.map((entry) => shelfRow(entry, labelOperation.current?.pending)),
  );
  const currentRows = useRef(rows);
  const mounted = useRef(true);
  const currentLocale = useRef(locale);
  currentLocale.current = locale;
  const queuedUndo = useRef<(() => void) | null>(null);
  const pagePending = useSyncExternalStore(
    useCallback(
      (listener: () => void) => {
        busy.listeners.add(listener);
        return () => {
          busy.listeners.delete(listener);
        };
      },
      [busy],
    ),
    () => busy.current,
    () => false,
  );
  const pending = pagePending || labelView.running;
  const [localSelected, setSelectedState] = useState<string[]>([]);
  const currentSelection = useRef(localSelected);
  const currentPageSelection = useCallback(
    () =>
      labelSelection ? selectedShelfPageIds(currentRows.current, labelSelection.snapshot()) : currentSelection.current,
    [labelSelection],
  );
  const selected = labelSelection ? selectedShelfPageIds(rows, retainedSelection) : localSelected;
  const [bulkStatusReviewState, setBulkStatusReviewState] = useState<BulkStatusReview | null>(null);
  const bulkStatusReview = useRef(bulkStatusReviewState);
  const verification = useRef<AbortController | null>(null);
  const [bulkStatusReviewChanged, setBulkStatusReviewChanged] = useState(false);
  const [bulkStatusError, setBulkStatusError] = useState<'preview' | 'confirmation' | 'read' | null>(null);
  const updateBulkStatusReview = (next: BulkStatusReview | null) => {
    bulkStatusReview.current = next;
    setBulkStatusReviewState(next);
    if (next) {
      setBulkStatusReviewChanged(false);
      setBulkStatusError(null);
    }
  };
  const invalidateBulkStatusReview = useCallback((announce = true) => {
    const hadReview = bulkStatusReview.current !== null;
    verification.current?.abort();
    bulkStatusReview.current = null;
    setBulkStatusReviewState(null);
    setBulkStatusReviewChanged(announce && hadReview);
    setBulkStatusError(null);
  }, []);
  const setSelected = useCallback(
    (change: string[] | ((value: string[]) => string[]), retainReceipt = false) => {
      const next = typeof change === 'function' ? change(currentSelection.current) : change;
      if (
        !retainReceipt &&
        (next.length !== currentSelection.current.length ||
          next.some((id, index) => id !== currentSelection.current[index]))
      )
        invalidateBulkStatusReview();
      currentSelection.current = next;
      setSelectedState(next);
    },
    [invalidateBulkStatusReview],
  );
  const stateCommands = useRef(
    new WeakMap<ShelfStateIntent, { headers: Headers; send: typeof savePersonalLibraryEntry }>(),
  );
  const [removing, setRemoving] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [restoreMessage, setRestoreMessage] = useState<string | null>(null);
  const restoreIntent = useRef<{
    input: LibraryRestoreInput;
    headers: Headers;
    send: typeof restorePersonalLibraryEntryAction;
    response?: LibraryRestoreResult | undefined;
    alive: () => boolean;
    running: boolean;
  } | null>(null);
  const restoreAdmitted = useOperation('library_entry.restore');
  const writeAdmitted = useOperation('library_entry.put');
  const bulkPreviewAdmitted = useOperation('library_operation.preview');
  const bulkConfirmAdmitted = useOperation('library_operation.confirm');
  const bulkReadAdmitted = useOperation('library_operation.get');
  const bulkOutcomesAdmitted = useOperation('library_operation.outcomes');
  const removeAdmitted = useOperation('library_entry.delete');
  const progress = useOperation('progress_session.list');
  const list = useOperation('library_entry.list');
  const copies = useOperation('copy.list');
  const origin = useRef(originatingCurrent);
  origin.current = originatingCurrent;
  const epoch = shelfOrigin?.epoch?.('library_entry.list', 'progress_session.list');
  const rowCurrent = useMemo(
    () => shelfOrigin?.capture('library_entry.list', 'progress_session.list'),
    [shelfOrigin, epoch],
  );
  const isCurrent = useCallback(
    () =>
      (rowCurrent?.() ?? true) && mounted.current && (origin.current?.() ?? true) && (shelfOrigin?.current() ?? true),
    [shelfOrigin, rowCurrent],
  );
  const labelWriteAdmitted = useOperation('library_label.assign');
  const labelListAdmitted = useOperation('library_label.list');
  const labelRemoveAdmitted = useOperation('library_label.unassign');
  const labelReadAdmitted = useOperation('library_label.assignment_list');
  const headers = () => shelfOrigin?.headers() ?? csrfHeaders();
  const captureMutationHeaders = () => {
    const captured = new Headers(headers());
    return captured.get('x-csrf-token')?.trim() ? captured : null;
  };
  const hasMutationCredential = () => !!new Headers(headers()).get('x-csrf-token')?.trim();
  const guard = (fallback: boolean, ...ops: Parameters<NonNullable<typeof shelfOrigin>['capture']>) => {
    const current = shelfOrigin?.capture(...ops);
    return () => isCurrent() && (current ? current() : fallback);
  };
  const stateCurrent = guard(writeAdmitted, 'library_entry.put');
  const bulkPreviewCurrent = guard(bulkPreviewAdmitted, 'library_operation.preview');
  const bulkConfirmCurrent = guard(bulkConfirmAdmitted, 'library_operation.confirm');
  const bulkReadCurrent = guard(bulkReadAdmitted, 'library_operation.get');
  const bulkOutcomesCurrent = guard(bulkOutcomesAdmitted, 'library_operation.outcomes');
  const bulkWriteCurrent = () => bulkPreviewCurrent() && bulkConfirmCurrent();
  const bulkReadResultCurrent = () => bulkReadCurrent() && bulkOutcomesCurrent();
  const labelReadCurrent = guard(labelReadAdmitted, 'library_label.assignment_list');
  const labelCurrent = guard(labelWriteAdmitted && labelListAdmitted, 'library_label.assign', 'library_label.list');
  const labelRemoveCurrent = guard(
    labelRemoveAdmitted && labelListAdmitted && labelReadAdmitted,
    'library_label.unassign',
    'library_label.list',
    'library_label.assignment_list',
  );
  const labelKindCurrent = (kind: ShelfLabelKind) => (kind === 'assign' ? labelCurrent() : labelRemoveCurrent());
  const labelCommandCurrent = (intent: ShelfLabelIntent['input']['intent']) =>
    intent === 'restore' ? labelCurrent() && labelRemoveCurrent() : labelKindCurrent(intent);
  const removeCurrent = guard(removeAdmitted, 'library_entry.delete');
  const restoreCurrent = guard(restoreAdmitted, 'library_entry.restore');
  const latestRestoreCurrent = useRef(restoreCurrent);
  latestRestoreCurrent.current = restoreCurrent;
  if (restoreIntent.current && !restoreIntent.current.alive()) {
    restoreIntent.current = null;
    setRestoreMessage(null);
  }
  const discardRestore = () => {
    restoreIntent.current = null;
    queuedUndo.current = null;
    setRestoreMessage(null);
  };
  useAuthoringDeparture(
    () => !!restoreIntent.current?.alive(),
    () => restoreIntent.current !== null,
    `${locale}:${restoreMessage}:${restoreIntent.current?.input.idempotencyKey}`,
    discardRestore,
    discardRestore,
  );
  const copiesCurrent = guard(copies, 'copy.list');
  const progressCurrent = guard(progress, 'progress_session.list');
  const listCurrent = guard(list, 'library_entry.list');
  const versions = [
    shelfOrigin?.version('library_entry.put'),
    shelfOrigin?.version(
      'library_label.assign',
      'library_label.list',
      'library_label.unassign',
      'library_label.assignment_list',
    ),
    shelfOrigin?.version('library_entry.delete'),
    shelfOrigin?.version(
      'library_operation.preview',
      'library_operation.confirm',
      'library_operation.get',
      'library_operation.outcomes',
    ),
  ];
  const previousVersions = useRef(versions);
  if (versions.some((version, i) => version !== previousVersions.current[i])) {
    const [state, , remove, bulk] = versions.map((version, i) => version !== previousVersions.current[i]);
    previousVersions.current = versions;
    // Fresh commands get new keys after retirement; uncertain native commands keep their exact input.
    const next = currentRows.current.map((row) => {
      const next = { ...row, entry: { ...row.entry } };
      if (state) {
        if (!next.unknownIntent) next.entry.changeKey = crypto.randomUUID();
      }
      if (remove) {
        if (!next.unknownRemove) next.entry.removeKey = crypto.randomUUID();
      }
      return next;
    });
    currentRows.current = next;
    setRows(next);
    if (bulk) invalidateBulkStatusReview(false);
    if (remove) setRemoving(null);
  }
  const labelVersion = versions[1];
  const previousLabelVersion = useRef(labelVersion);
  useLayoutEffect(() => {
    if (previousLabelVersion.current === labelVersion) return;
    previousLabelVersion.current = labelVersion;
    if (!labelWork.operation.current?.pending && !labelWork.snapshot().running)
      labelWork.update((view) => ({ ...view, outcomes: [], name: '' }));
  }, [labelVersion, labelWork]);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      verification.current?.abort();
      queuedUndo.current = null;
      restoreIntent.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    if (bulkStatusReview.current && bulkStatusReview.current.locale !== locale) invalidateBulkStatusReview(false);
  }, [locale, invalidateBulkStatusReview]);
  useEffect(() => {
    const unwatch = shelfOrigin?.watch(() => {
      const file = bulkStatusReview.current?.proposal?.file;
      if (!isCurrent() || (file && !file.current())) invalidateBulkStatusReview(false);
    });
    const leave = () => {
      if (bulkStatusReview.current?.proposal?.file) invalidateBulkStatusReview(false);
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      unwatch?.();
    };
  }, [shelfOrigin, isCurrent, invalidateBulkStatusReview]);

  const previousInitial = useRef(initial);
  if (previousInitial.current !== initial) {
    previousInitial.current = initial;
    setStatusNotice(null);
    const unresolved = currentRows.current.filter(
      (row) =>
        (!row.unknownRemove || row.unknownRemove.viewer === currentViewer) &&
        (row.unknownIntent || row.unknownLabelIntent || row.unknownRemove || busy.current),
    );
    const next = initial.map((entry) => {
      const retained = unresolved.find((row) => row.entry.subjectId === entry.subjectId);
      if (!retained) return shelfRow(entry, labelOperation.current?.pending);
      return retained.unknownLabelIntent || labelWork.snapshot().running ? { ...retained, entry } : retained;
    });
    for (const row of unresolved)
      if (!next.some((item) => item.entry.subjectId === row.entry.subjectId)) next.push(row);
    currentRows.current = next;
    setRows(next);
    const review = bulkStatusReview.current;
    const retainReceipt = review?.phase === 'complete' && review.shelf === 'observed';
    if (
      review &&
      !retainReceipt &&
      review.signature !==
        bulkStatusSelectionSignature(bulkStatusItems(next, currentPageSelection(), review.proposal), review.state)
    )
      invalidateBulkStatusReview();
    if (!labelSelection)
      setSelected(
        (current) =>
          current.filter((id) => next.some((row) => row.entry.subjectId === id && row.entry.subject !== null)),
        retainReceipt,
      );
  }

  // Update the imperative snapshot together with React state, so a sequence never reads a previous render's rows.
  const updateRows = useCallback(
    (change: (current: ShelfRow[]) => ShelfRow[]) => {
      if (!isCurrent()) return;
      const next = change(currentRows.current);
      currentRows.current = next;
      setRows(next);
      const review = bulkStatusReview.current;
      if (
        review &&
        review.signature !==
          bulkStatusSelectionSignature(bulkStatusItems(next, currentPageSelection(), review.proposal), review.state)
      )
        invalidateBulkStatusReview();
      if (!labelSelection)
        setSelected((current) =>
          current.filter((id) => next.some((row) => row.entry.subjectId === id && row.entry.subject !== null)),
        );
    },
    [currentPageSelection, invalidateBulkStatusReview, isCurrent, labelSelection, setSelected],
  );
  const patch = useCallback(
    (subjectId: string, change: (row: ShelfRow) => ShelfRow | null) =>
      updateRows((current) =>
        current.flatMap((row) => {
          if (row.entry.subjectId !== subjectId) return [row];
          const next = change(row);
          return next ? [next] : [];
        }),
      ),
    [updateRows],
  );
  const lock = (current: () => boolean) => {
    if (!current() || busy.current || labelWork.snapshot().running) return undefined;
    const owner = Symbol();
    busy.owner = owner;
    busy.current = true;
    busy.listeners.forEach((listener) => listener());
    let unwatch: (() => void) | undefined;
    const release = () => {
      unwatch?.();
      if (busy.owner !== owner) return;
      delete busy.owner;
      busy.current = false;
      busy.listeners.forEach((listener) => listener());
      const undo = queuedUndo.current;
      queuedUndo.current = null;
      if (isCurrent()) undo?.();
    };
    unwatch = shelfOrigin?.watch(() => {
      if (!current()) release();
    });
    return release;
  };

  const removeSelection = (subjectId: string) => {
    if (labelSelection) {
      labelSelection.remove(subjectId);
      invalidateBulkStatusReview();
    } else setSelected((current) => current.filter((id) => id !== subjectId));
  };
  /** A single entry change and its exact retry share the same captured command. */
  const transition = async (intent: ShelfStateIntent) => {
    if (!isCurrent() || !stateCurrent()) return;
    const row = currentRows.current.find((item) => item.entry.subjectId === intent.subjectId);
    if (!row || row.unknownRemove || row.unknownLabelIntent || !matchesShelfIntent(row.entry, intent)) return;
    let command = stateCommands.current.get(intent);
    if (!command) {
      const requestHeaders = captureMutationHeaders();
      if (!requestHeaders) return;
      command = { headers: requestHeaders, send: savePersonalLibraryEntry };
      stateCommands.current.set(intent, command);
    }
    patch(intent.subjectId, (current) => ({ ...current, statusSaved: false, unknownIntent: intent }));
    try {
      const result = await command.send({ data: intent, headers: new Headers(command.headers) });
      if (!isCurrent() || !stateCurrent()) return;
      if (result.ok && result.entry && result.entry.subjectId === intent.subjectId) {
        summaryAcknowledged?.();
        const saved = result.entry;
        const stateLabel =
          row.entry.stateOptions?.find((option) => option.id === saved.state)?.label.text ?? m.library_other();
        if (stateFilter && stateFilter !== saved.state) {
          const title = row.entry.subject
            ? displayLibraryTitle(row.entry.subject.label, locale).text
            : m.library_subject_unavailable();
          setStatusNotice(m.library_shelf_status_filtered({ title, status: stateLabel }));
          removeSelection(intent.subjectId);
          patch(intent.subjectId, () => null);
          return;
        }
        patch(intent.subjectId, (current) => ({
          entry: {
            ...withoutIncarnation(current.entry),
            ...saved,
            stateLabel,
            revision: saved.revision,
            ...(saved.incarnationId === undefined ? {} : { incarnationId: saved.incarnationId }),
            updatedAt: saved.updatedAt,
            changeKey: crypto.randomUUID(),
          },
          conflict: false,
          failure: null,
          statusSaved: true,
        }));
        removeSelection(intent.subjectId);
        return;
      }
      if (!result.ok && result.reason === 'conflict') {
        patch(intent.subjectId, (current) => ({
          entry: { ...withoutIncarnation(current.entry), ...result.entry, changeKey: crypto.randomUUID() },
          conflict: true,
          failure: null,
        }));
        return;
      }
      if (!result.ok && result.reason === 'missing') {
        patch(intent.subjectId, () => null);
        return;
      }
      if (!result.ok && result.reason !== 'unavailable') {
        // A refused replay cannot establish whether the earlier, unanswered command committed.
        if (row.unknownIntent) {
          patch(intent.subjectId, (current) => ({ ...current, failure: failureOf(result.reason) }));
          return;
        }
        patch(intent.subjectId, (current) => {
          const next = { ...current };
          delete next.unknownIntent;
          return {
            ...next,
            entry: { ...current.entry, changeKey: crypto.randomUUID() },
            conflict: false,
            failure: failureOf(result.reason),
          };
        });
        return;
      }
    } catch {
      // Transport loss says nothing about whether the native command committed.
    }
    if (!isCurrent() || !stateCurrent()) return;
    patch(intent.subjectId, (current) => ({ ...current, failure: 'unavailable', unknownIntent: intent }));
  };

  const selectable = (entry: PersonalLibraryEntry) =>
    selectableEntry(entry) || (entry.subject !== null && (labelCurrent() || labelRemoveCurrent()));
  const eligible = rows.filter((row) => selectable(row.entry));
  const selectedRows = rows.filter((row) => selected.includes(row.entry.subjectId) && selectable(row.entry));
  const commonStates = commonShelfStates(selectedRows.map((row) => row.entry));
  const captureTarget = (entry: PersonalLibraryEntry): ShelfLabelTarget => ({
    entry: captureShelfLabelEntry(entry),
    inventory: inventoryRow(entry),
    context: currentShelfWorkContext(entry, locale),
    title: entry.subject ? displayLibraryTitle(entry.subject.label, locale).text : m.library_subject_unavailable(),
    cursor,
    ...(pageNumber ? { page: pageNumber } : {}),
  });
  const select = (subjectId: string, value: boolean) => {
    const entry = currentRows.current.find((row) => row.entry.subjectId === subjectId)?.entry;
    if (!isCurrent() || (busy.current && !labelWork.snapshot().running) || !entry || !selectable(entry)) return false;
    if (!value) {
      removeSelection(subjectId);
      return false;
    }
    if (labelSelection) {
      const before = labelSelection.snapshot();
      const overflow = labelSelection.add([captureTarget(entry)]);
      if (before !== labelSelection.snapshot()) invalidateBulkStatusReview();
      return overflow;
    }
    if (currentSelection.current.includes(subjectId)) return false;
    if (currentSelection.current.length >= shelfSelectionLimit) return true;
    setSelected((current) => [...current, subjectId]);
    return false;
  };
  const changeState = async (subjectId: string, value: string) => {
    const row = currentRows.current.find((item) => item.entry.subjectId === subjectId);
    if (
      !row ||
      row.unknownIntent ||
      row.unknownRemove ||
      row.unknownLabelIntent ||
      row.entry.state === value ||
      !stateCurrent() ||
      !hasMutationCredential()
    )
      return;
    const intent = shelfStateIntent(row.entry, value);
    if (!intent) return;
    const release = lock(stateCurrent);
    if (!release) return;
    try {
      await transition(intent);
    } finally {
      release();
    }
  };
  // Recovery belongs to the captured action, even when the person has selected different rows since it stopped.
  const recoverableState = (subjectId: string) => {
    if (!stateCurrent()) return undefined;
    const row = currentRows.current.find((item) => item.entry.subjectId === subjectId);
    if (!row || row.unknownRemove || row.unknownLabelIntent) return undefined;
    const intent = row.unknownIntent;
    if (!intent || !matchesShelfIntent(row.entry, intent)) return undefined;
    if (!stateCommands.current.has(intent) && !hasMutationCredential()) return undefined;
    return { intent };
  };
  const retryState = async (subjectId: string) => {
    const target = recoverableState(subjectId);
    if (!target) return;
    const release = lock(stateCurrent);
    if (!release) return;
    try {
      await transition(target.intent);
    } finally {
      release();
    }
  };
  const selectedBulkRows = () => {
    const ids = new Set(currentPageSelection());
    return currentRows.current.filter((row) => ids.has(row.entry.subjectId));
  };
  const bulkSignature = (state: string, proposal?: StatusSelection) =>
    bulkStatusSelectionSignature(bulkStatusItems(currentRows.current, currentPageSelection(), proposal), state);
  const bulkReviewIsCurrent = (review: BulkStatusReview) =>
    bulkStatusReviewMatches(
      review.signature,
      bulkStatusItems(currentRows.current, currentPageSelection(), review.proposal),
      review.state,
      review.locale,
      currentLocale.current,
      isCurrent() &&
        (review.proposal?.file?.current() ?? true) &&
        bulkStatusReview.current?.manifest === review.manifest,
    );
  const previewSelectedState = async (value: string, proposal?: StatusSelection) => {
    const file = proposal?.file;
    if (!currentViewer || !bulkWriteCurrent() || !hasMutationCredential()) return;
    if (file && (file.viewer !== currentViewer || !file.current())) return;
    const selected = file?.entries ?? selectedBulkRows().map(({ entry }) => entry);
    const proposed = proposal && new Set(proposal.targets.map((target) => target.subjectId));
    const targets = proposed ? selected.filter((entry) => proposed.has(entry.subjectId)) : selected;
    if (
      proposal &&
      ((!file && !labelContext) ||
        !bulkReadResultCurrent() ||
        !listCurrent() ||
        proposal.state !== value ||
        !matchesStatusTargets(proposal.targets, targets))
    )
      return;
    if (
      currentRows.current.some(
        (row) =>
          (row.unknownIntent || row.unknownLabelIntent || row.unknownRemove) &&
          targets.some((target) => target.subjectId === row.entry.subjectId),
      )
    )
      return;
    const captured = captureBulkStatusPreview(targets, value);
    if (!captured.ok) {
      setBulkStatusError('preview');
      return;
    }
    const requestHeaders = captureMutationHeaders();
    if (!requestHeaders) return;
    const release = lock(bulkPreviewCurrent);
    if (!release) return;
    const manifest = createBulkStatusManifest(
      captured,
      Object.fromEntries(requestHeaders.entries()),
      currentViewer,
      bulkStatusSender,
    );
    const review: BulkStatusReview = {
      manifest,
      viewer: currentViewer,
      ...(proposal && { proposal }),
      signature: bulkSignature(value, proposal),
      locale,
      state: value,
      stateLabel: (file?.choices ?? commonStates).find((choice) => choice.id === value)?.label.text ?? value,
      targets: targets.map((entry) => ({
        subjectId: entry.subjectId,
        title: entry.subject ? displayLibraryTitle(entry.subject.label, locale).text : m.library_subject_unavailable(),
      })),
      outcomes: [],
      phase: 'previewing',
    };
    await sendStatusPreview(review, release);
  };
  const retryBulkStatusPreview = async () => {
    const review = bulkStatusReview.current;
    if (!review || review.phase !== 'preview-uncertain' || !bulkReviewIsCurrent(review) || !bulkPreviewCurrent())
      return;
    const release = lock(bulkPreviewCurrent);
    if (!release) return;
    await sendStatusPreview(review, release);
  };
  const sendStatusPreview = async (review: BulkStatusReview, release: () => void) => {
    updateBulkStatusReview({ ...review, phase: 'previewing' });
    try {
      const operation = await review.manifest.sender.preview(review.manifest.preview);
      if (!bulkReviewIsCurrent(review)) return;
      const captured = { ...review, operation, operationId: operation.id };
      if (review.proposal && operation.phase === 'preview') {
        await readBulkStatus(captured, 'unverified');
      } else {
        updateBulkStatusReview({ ...captured, phase: operation.phase === 'preview' ? 'ready' : 'complete' });
      }
    } catch {
      if (bulkReviewIsCurrent(review)) {
        updateBulkStatusReview({ ...review, phase: 'preview-uncertain' });
        setBulkStatusError('preview');
      }
    } finally {
      release();
    }
  };
  const readBulkStatus = async (review: BulkStatusReview, returnPhase: BulkStatusReview['phase']) => {
    if (!review.operationId || !bulkReviewIsCurrent(review) || !bulkReadResultCurrent()) return;
    updateBulkStatusReview({ ...review, phase: 'recovering', readError: false });
    try {
      const result = await review.manifest.sender.read({
        viewer: review.viewer,
        operationId: review.operationId,
        headers: review.manifest.readHeaders,
      });
      if (!bulkReviewIsCurrent(review) || !bulkReadResultCurrent()) return;
      if (
        result.operation.id !== review.operationId ||
        result.operation.action !== 'set_status' ||
        result.operation.selectionKind !== 'explicit' ||
        result.operation.state !== review.state ||
        (returnPhase === 'complete' && result.operation.phase === 'preview')
      )
        throw new Error('Unexpected Shelf status operation');
      if (returnPhase !== 'uncertain' && review.proposal && result.operation.phase === 'preview') {
        const { file, targets } = review.proposal;
        if (!bulkReadResultCurrent() || !listCurrent() || (!file && !labelContext))
          throw new Error('Shelf access changed');
        const task = new AbortController();
        verification.current = task;
        const rows = await (
          file
            ? file.read(
                targets.map(({ subjectId }) => subjectId),
                task.signal,
              )
            : statusSelectionReader.read(labelContext!.address, review.viewer, pageNumber ?? cursor, task.signal)
        ).finally(() => {
          if (verification.current === task) verification.current = null;
        });
        if (task.signal.aborted || !bulkReviewIsCurrent(review)) return;
        if (!matchesStatusPreview(review.proposal, review.operationId, result, rows)) {
          updateBulkStatusReview({ ...review, phase: 'unverified', readError: false });
          return;
        }
      }
      const applied = result.outcomes.some((outcome) => outcome.state === 'applied');
      if (
        applied &&
        result.outcomes.filter((outcome) => outcome.state === 'applied').length >
          review.outcomes.filter((outcome) => outcome.state === 'applied').length
      )
        summaryAcknowledged?.();
      const currentShelf = applied || result.outcomes.some((outcome) => outcome.state === 'conflict');
      const phase =
        returnPhase === 'uncertain' ? 'uncertain' : result.operation.phase === 'preview' ? 'ready' : 'complete';
      updateBulkStatusReview({
        ...review,
        operation: result.operation,
        outcomes: result.operation.phase === 'preview' ? [] : result.outcomes,
        phase,
        observed: true,
        shelf:
          phase === 'complete' && refreshAfterBulk && currentShelf && !bulkWorkPending(result.operation)
            ? 'waiting'
            : undefined,
        readError: false,
      });
    } catch {
      if (bulkReviewIsCurrent(review)) {
        const phase = review.proposal && returnPhase === 'ready' ? 'unverified' : returnPhase;
        updateBulkStatusReview({ ...review, phase, readError: true });
        setBulkStatusError('read');
      }
    }
  };
  const confirmSelectedState = async (value: string) => {
    const review = bulkStatusReview.current;
    if (!review || !review.operationId || !['ready', 'uncertain'].includes(review.phase)) return;
    if (review.state !== value || !bulkReviewIsCurrent(review)) {
      invalidateBulkStatusReview();
      return;
    }
    if (!bulkConfirmCurrent()) return;
    if (review.proposal && review.phase === 'ready' && !(Date.parse(review.operation!.expiresAt) > Date.now())) {
      updateBulkStatusReview({ ...review, phase: 'unverified' });
      return;
    }
    const release = lock(bulkConfirmCurrent);
    if (!release) return;
    updateBulkStatusReview({ ...review, phase: 'confirming', readError: false });
    try {
      const operation = await review.manifest.sender.confirm({
        ...review.manifest.confirm,
        operationId: review.operationId,
      });
      if (!bulkReviewIsCurrent(review)) return;
      if (
        operation.id !== review.operationId ||
        operation.action !== 'set_status' ||
        operation.state !== review.state ||
        operation.selectionKind !== 'explicit' ||
        operation.phase === 'preview'
      )
        throw new Error('Unexpected Shelf status acknowledgement');
      updateBulkStatusReview({
        ...review,
        operation,
        phase: 'complete',
        observed: false,
        readError: false,
        outcomes: [],
      });
    } catch {
      if (bulkReviewIsCurrent(review)) {
        updateBulkStatusReview({ ...review, phase: 'uncertain', observed: false, readError: false });
        setBulkStatusError('confirmation');
      }
    } finally {
      release();
    }
  };
  const recoverBulkStatus = async () => {
    const review = bulkStatusReview.current;
    if (!review?.operationId || !bulkReviewIsCurrent(review) || !bulkReadResultCurrent()) return;
    const release = lock(bulkReadResultCurrent);
    if (!release) return;
    await readBulkStatus(review, review.phase);
    release();
  };

  const refreshBulkStatusShelf = async () => {
    const review = bulkStatusReview.current;
    if (
      !refreshAfterBulk ||
      !review ||
      (review.shelf !== 'waiting' && review.shelf !== 'failed') ||
      !bulkReviewIsCurrent(review) ||
      !bulkReadResultCurrent()
    )
      return;
    const release = lock(listCurrent);
    if (!release) return;
    const commit = await refreshAfterBulk().catch(() => null);
    release();
    if (!bulkReviewIsCurrent(review) || !bulkReadResultCurrent() || !listCurrent()) return;
    updateBulkStatusReview({ ...review, shelf: commit ? 'observed' : 'failed' });
    commit?.();
  };

  const renderedLabelOperation = labelOperation.current?.id;
  const labelCommandEntry = (operation: ShelfLabelOperation, subjectId: string) => {
    const row = currentRows.current.find((item) => item.entry.subjectId === subjectId);
    if (row && (row.unknownIntent || row.unknownRemove || !row.entry.subject)) return undefined;
    if (!operation.reviewed) return row?.entry;
    const reviewed = operation.reviewed.get(subjectId);
    return reviewed && (!row || (row.entry.subject?.id === subjectId && matchesShelfLabelEntry(reviewed, row.entry)))
      ? reviewed
      : undefined;
  };
  const recordLabel = (operationId: string, subjectId: string, result: ShelfLabelResult) => {
    if (!isCurrent() || labelOperation.current?.id !== operationId) return;
    labelWork.update((view) => ({
      ...view,
      outcomes: view.outcomes.map((outcome) =>
        outcome.subjectId === subjectId
          ? { subjectId, title: outcome.title, context: outcome.context, ...result }
          : outcome,
      ),
    }));
  };
  const mutateLabel = async (intent: ShelfLabelIntent): Promise<ShelfLabelResult> => {
    const operation = labelOperation.current;
    const current = () =>
      isCurrent() &&
      labelCommandCurrent(intent.input.intent) &&
      labelOperation.current === operation &&
      operation?.id === intent.operationId;
    if (!operation || !current()) return { status: 'not-attempted' };
    const subjectId = intent.input.subjectId;
    const row = currentRows.current.find((item) => item.entry.subjectId === subjectId);
    if (row?.unknownIntent || row?.unknownRemove) return { status: 'not-attempted' };
    const retry = operation.pending === intent;
    if (operation.pending && !retry) return { status: 'not-attempted' };
    // A recovery replays the original label command, even after an entry-state refresh. It never adopts new CAS.
    if (!retry && intent.input.intent !== 'restore') {
      const entry = labelCommandEntry(operation, subjectId);
      if (!entry || !matchesShelfLabelIntent(entry, intent)) return { status: 'conflicted' };
    }
    let command = labelWork.commands.get(intent);
    if (!command) {
      const requestHeaders = captureMutationHeaders();
      if (!requestHeaders) return { status: 'not-attempted' };
      command = { headers: requestHeaders, send: mutateSubjectLabelAction };
      labelWork.commands.set(intent, command);
    }
    operation.pending = intent;
    patch(subjectId, (value) => ({ ...value, unknownLabelIntent: intent }));
    recordLabel(intent.operationId, subjectId, { status: 'unknown' });
    const settled = () => {
      delete operation.pending;
      patch(subjectId, (value) => {
        const next = { ...value };
        delete next.unknownLabelIntent;
        return next;
      });
    };
    try {
      const result = await command.send({ data: intent.input, headers: new Headers(command.headers) });
      if (!current()) return { status: 'unknown' };
      if (
        result.ok &&
        result.assignment?.id &&
        Number.isSafeInteger(result.assignment.revision) &&
        result.assignment.revision > 0 &&
        (intent.input.intent === 'assign' || result.assignment.id === intent.input.assignmentId)
      ) {
        settled();
        if (intent.input.intent === 'restore') return { status: 'restored' };
        if (intent.input.intent === 'assign') return { status: 'assigned' };
        const revision = result.restoreRevision;
        if (!revision || !Number.isSafeInteger(revision) || revision < 1) return { status: 'removed' };
        return {
          status: 'removed',
          undo: {
            ...intent,
            input: { ...intent.input, intent: 'restore', revision, idempotencyKey: crypto.randomUUID() },
          },
        };
      }
      if (
        !result.ok &&
        (result.reason === 'restore-stale' ||
          result.reason === 'restore-expired' ||
          result.reason === 'restore-occupied' ||
          result.reason === 'restore-capacity')
      ) {
        if (retry) return { status: 'unknown' };
        settled();
        return { status: 'failed', reason: result.reason };
      }
      if (!result.ok && ['capacity', 'closed', 'signed-out', 'conflict'].includes(result.reason)) {
        // A refusal during recovery cannot establish what happened to the original uncertain command.
        if (retry) return { status: 'unknown' };
        settled();
        if (result.reason === 'conflict')
          return {
            status: 'conflicted',
            ...(result.currentLabelName && labelReadCurrent() ? { currentLabelName: result.currentLabelName } : {}),
          };
        if (result.reason === 'capacity' || result.reason === 'closed' || result.reason === 'signed-out')
          return { status: 'failed', reason: result.reason };
      }
    } catch {
      // Transport loss leaves the exact input and key available for deliberate recovery.
    }
    return { status: 'unknown' };
  };
  const currentLabelTargets = () =>
    labelSelection?.snapshot() ?? selectedBulkRows().map(({ entry }) => captureTarget(entry));
  const selectionIdentity = (targets: readonly ShelfLabelTarget[]) =>
    JSON.stringify(targets.map(({ entry, cursor, page }) => [entry, page ?? cursor]));
  const visibleLabelTargets = labelSelection
    ? retainedSelection
    : selectedRows.map(({ entry }) => captureTarget(entry));
  const labelSelectionIdentity = labelSelection
    ? String(labelSelection.revision())
    : selectionIdentity(visibleLabelTargets);
  const captureLabel = (kind: ShelfLabelKind = 'assign') => {
    return () =>
      labelKindCurrent(kind) &&
      (labelSelection
        ? labelSelection.current() && labelSelection.snapshot() === retainedSelection
        : labelSelectionIdentity === selectionIdentity(currentLabelTargets()));
  };
  const inventoryCurrent = () =>
    isCurrent() &&
    listCurrent() &&
    progressCurrent() &&
    !busy.current &&
    !labelWork.snapshot().running &&
    (labelSelection
      ? labelSelection.current() && labelSelection.snapshot() === retainedSelection
      : labelSelectionIdentity === selectionIdentity(currentLabelTargets()));
  const recheckLabelTargets = (targets: readonly ShelfLabelTarget[], current: () => boolean) => {
    const viewer = shelfOrigin ? shelfOrigin.viewer() : session.subject;
    if (!labelSelection || !viewer || !current()) return Promise.resolve(undefined);
    return reviewShelfLabelTargets(targets, current, (position) =>
      readSelectionPage(labelSelection.address, viewer, position),
    );
  };
  const readAssignment = async (subjectId: string, labelId: string): Promise<ShelfAssignmentRead> => {
    if (!labelReadCurrent()) return { ok: false, reason: 'closed' };
    try {
      const read = await readShelfLabelAssignment({ data: { subjectId, labelId } });
      const viewer = shelfOrigin ? shelfOrigin.viewer() : session.subject;
      if (read.state === 'signed-out') return { ok: false, reason: 'signed-out' };
      if (
        !labelReadCurrent() ||
        read.state !== 'loaded' ||
        read.provenance.viewer !== viewer ||
        read.provenance.subjectId !== subjectId ||
        read.provenance.labelId !== labelId ||
        (read.assignment !== null &&
          (!read.assignment.id || !Number.isSafeInteger(read.assignment.revision) || read.assignment.revision < 1))
      )
        return { ok: false, reason: 'unavailable' };
      return { ok: true, assignment: read.assignment, full: read.full };
    } catch {
      return { ok: false, reason: 'unavailable' };
    }
  };
  const reviewSelectedLabel = (kind: ShelfLabelKind = 'assign') =>
    recheckLabelTargets(currentLabelTargets(), captureLabel(kind));

  const assignSelectedLabel = async (
    label: LibraryLabelSummary,
    kind: ShelfLabelKind = 'assign',
    reviewed?: readonly string[],
    membership?: ShelfLabelMembership,
  ) => {
    const selectionCurrent = captureLabel(kind);
    if (
      !selectionCurrent() ||
      (labelSelection && !reviewed?.length) ||
      (membership && !labelReadCurrent()) ||
      (labelSelection && kind === 'unassign' && !membership)
    )
      return;
    const targets = currentLabelTargets();
    const targetIds = new Set(targets.map(({ entry }) => entry.subjectId));
    if (
      !targets.length ||
      targets.length > shelfSelectionLimit ||
      labelOperation.current?.pending ||
      (!labelSelection &&
        currentRows.current.some(
          (row) =>
            targetIds.has(row.entry.subjectId) &&
            (row.unknownIntent || row.unknownRemove || row.entry.subject === null),
        ))
    )
      return;
    const release = lock(() => labelKindCurrent(kind));
    if (!release) return;
    const operation: ShelfLabelOperation = { id: crypto.randomUUID() };
    labelOperation.current = operation;
    const request = {
      id: operation.id,
      kind,
      label: { ...label },
      ...(membership ? { membership } : {}),
      targets,
    };
    const current = () =>
      labelOperation.current === operation && (labelSelection?.current() ?? true) && labelKindCurrent(kind);
    labelWork.update(() => ({
      name: request.label.name,
      labelId: request.label.id,
      kind,
      running: true,
      outcomes: request.targets.map(({ entry, title, context }) => ({
        context,
        subjectId: entry.subjectId,
        title,
        status: 'not-attempted',
      })),
    }));
    try {
      let chosen = request.targets;
      if (labelSelection) {
        const fresh = await recheckLabelTargets(targets, () => current() && selectionCurrent());
        if (!fresh || !current() || !selectionCurrent()) return;
        const ready = new Set(fresh);
        chosen = targets.filter(({ entry }) => reviewed?.includes(entry.subjectId) && ready.has(entry.subjectId));
        operation.reviewed = new Map(chosen.map(({ entry }) => [entry.subjectId, entry]));
        chosen = chosen.filter(({ entry }) => labelCommandEntry(operation, entry.subjectId));
        const confirmed = new Set(chosen.map(({ entry }) => entry.subjectId));
        labelWork.update((view) => ({
          ...view,
          outcomes: view.outcomes.map((outcome) =>
            confirmed.has(outcome.subjectId) ? outcome : { ...outcome, status: 'invalid' },
          ),
        }));
      }
      if (membership) {
        if (!labelReadCurrent() || !current()) return;
        chosen = chosen.filter(({ entry }) => {
          const read = membership.get(entry.subjectId);
          const skip = read ? labelReviewSkip(kind, read) : { status: 'invalid' as const };
          if (skip) recordLabel(operation.id, entry.subjectId, skip);
          return !skip;
        });
      }
      await executeShelfLabelRequest(
        { ...request, targets: chosen },
        {
          isCurrent: () => current() && (!membership || labelReadCurrent()),
          entry: (id) => labelCommandEntry(operation, id),
          readAssignment,
          mutate: mutateLabel,
          record: (id, result) => recordLabel(request.id, id, result),
        },
      );
    } finally {
      labelWork.update((view) => ({ ...view, running: false }));
      release();
    }
  };
  const recoverLabel = async (subjectId: string, undo?: ShelfLabelIntent) => {
    const operation = labelOperation.current;
    const intent = undo ?? operation?.pending;
    if (
      undo &&
      (operation?.pending || labelWork.snapshot().outcomes.find((item) => item.subjectId === subjectId)?.undo !== undo)
    )
      return;
    if (
      !operation ||
      !intent ||
      intent.input.subjectId !== subjectId ||
      renderedLabelOperation !== intent.operationId ||
      operation.id !== intent.operationId
    )
      return;
    const release = lock(() => labelCommandCurrent(intent.input.intent));
    if (!release) return;
    labelWork.update((view) => ({ ...view, running: true }));
    try {
      const result = await mutateLabel(intent);
      // A blocked recovery left the previous receipt or uncertain command untouched.
      if (result.status !== 'not-attempted') recordLabel(intent.operationId, subjectId, result);
    } finally {
      labelWork.update((view) => ({ ...view, running: false }));
      release();
    }
  };

  async function retryRestore() {
    const operation = restoreIntent.current;
    if (!operation || !operation.alive() || !latestRestoreCurrent.current() || operation.running) return;
    const release = lock(latestRestoreCurrent.current);
    if (!release) {
      queuedUndo.current = () => void retryRestore();
      return;
    }
    operation.running = true;
    try {
      const restored =
        operation.response ??
        (await operation.send({ data: { ...operation.input }, headers: new Headers(operation.headers) }));
      if (restored.ok || ['occupied', 'stale', 'expired'].includes(restored.reason)) operation.response = restored;
      if (!isCurrent() || restoreIntent.current !== operation || !operation.alive() || !latestRestoreCurrent.current())
        return;
      if (restored.ok) summaryAcknowledged?.();
      if (restored.ok || restored.reason === 'occupied') {
        if (restored.entry)
          updateRows((current) => [
            ...current.filter((row) => row.entry.subjectId !== operation.input.subjectId),
            {
              entry: { ...restored.entry!, changeKey: crypto.randomUUID(), removeKey: crypto.randomUUID() },
              conflict: false,
              failure: null,
            },
          ]);
        restoreIntent.current = null;
        setRestoreMessage(restored.ok ? null : m.library_restore_occupied());
      } else if (restored.reason === 'stale' || restored.reason === 'expired') {
        restoreIntent.current = null;
        setRestoreMessage(restored.reason === 'stale' ? m.library_restore_stale() : m.library_restore_expired());
      } else setRestoreMessage(m.library_subject_unavailable());
    } catch {
      if (restoreIntent.current === operation && operation.alive()) setRestoreMessage(m.library_subject_unavailable());
    } finally {
      operation.running = false;
      release();
    }
  }

  const remove = async () => {
    const subjectId = removing;
    const row = currentRows.current.find((item) => item.entry.subjectId === subjectId);
    if (!isCurrent() || !removeCurrent() || !subjectId || !row || row.unknownIntent || row.unknownLabelIntent) return;
    const existing = row.unknownRemove;
    if (existing && existing.viewer !== currentViewer) return;
    const requestHeaders = existing?.headers ?? captureMutationHeaders();
    if (!requestHeaders) return;
    const release = lock(removeCurrent);
    if (!release) return;
    const { entry } = row;
    const command: ShelfRemoveCommand = existing ?? {
      data: {
        subjectId,
        revision: entry.revision,
        ...(entry.incarnationId === undefined ? {} : { incarnationId: entry.incarnationId }),
        idempotencyKey: entry.removeKey,
        ...(entry.removeCredential ? { credential: entry.removeCredential } : {}),
      },
      headers: new Headers(requestHeaders),
      viewer: currentViewer,
    };
    try {
      patch(subjectId, (current) => ({ ...current, unknownRemove: command }));
      const result = await deletePersonalLibraryEntry({
        data: { ...command.data },
        headers: new Headers(command.headers),
      });
      if (!isCurrent() || !removeCurrent()) return;
      if (result.ok) summaryAcknowledged?.();
      if (result.ok || result.reason === 'missing') {
        patch(subjectId, () => null);
        if (result.ok && result.undo && restoreCurrent()) {
          const input: LibraryRestoreInput = {
            subjectId,
            ...result.undo,
            idempotencyKey: result.undo.idempotencyKey ?? crypto.randomUUID(),
          };
          // Viewer/locale and exposure retirement are monotonic, independent of healthy read recovery.
          const origin = shelfOrigin;
          const viewer = origin?.viewer();
          const alive = () => mounted.current && (!origin || origin.viewer() === viewer);
          undoToast(
            m.library_removed(),
            () => {
              if (!alive() || !latestRestoreCurrent.current()) return;
              if (restoreIntent.current && restoreIntent.current.input.idempotencyKey !== input.idempotencyKey) return;
              const captured = captureMutationHeaders();
              if (!captured) return;
              restoreIntent.current ??= {
                input,
                headers: captured,
                send: restorePersonalLibraryEntryAction,
                alive,
                running: false,
              };
              void retryRestore();
            },
            { undo: m.editor_undo() },
          );
        }
      } else if (result.reason === 'conflict') {
        patch(subjectId, (current) => {
          return {
            entry: {
              ...withoutIncarnation(current.entry),
              ...result.entry,
              ...(result.entry.incarnationId === undefined ? {} : { incarnationId: result.entry.incarnationId }),
              removeKey: crypto.randomUUID(),
            },
            conflict: true,
            failure: null,
          };
        });
      } else {
        const uncertain = !!existing || result.reason === 'unavailable';
        patch(subjectId, (current) => ({
          ...current,
          entry: uncertain ? current.entry : { ...current.entry, removeKey: crypto.randomUUID() },
          failure: failureOf(result.reason),
          unknownRemove: uncertain ? command : undefined,
        }));
      }
    } catch {
      if (isCurrent() && removeCurrent())
        patch(subjectId, (current) => ({ ...current, failure: 'unavailable', unknownRemove: command }));
    } finally {
      release();
      if (removeCurrent()) setRemoving(null);
    }
  };

  return {
    rows,
    isCurrent,
    copiesAdmitted: copiesCurrent,
    progressAdmitted: progressCurrent,
    sortAdmitted: () => progressCurrent() && listCurrent(),
    pending,
    restoreMessage,
    statusNotice,
    retryRestore,
    canRetryRestore: !!restoreIntent.current?.alive() && restoreCurrent() && !restoreIntent.current.running,
    removing,
    selectedEntries: selectedRows.map((row) => row.entry),
    selected: selectedRows.map((row) => row.entry.subjectId),
    commonStates,
    bulkStatusReview:
      bulkStatusReviewState?.locale === locale &&
      isCurrent() &&
      (bulkStatusReviewState.proposal?.file?.current() ?? true)
        ? bulkStatusReviewState
        : null,
    bulkStatusReviewChanged,
    bulkStatusError,
    bulkStatusWriteAdmitted: bulkWriteCurrent() && hasMutationCredential(),
    bulkStatusReadAdmitted: bulkReadResultCurrent(),
    invalidateBulkStatusReview,
    previewSelectedState,
    retryBulkStatusPreview,
    confirmSelectedState,
    recoverBulkStatus,
    refreshBulkStatusShelf,
    labelOutcomes: labelKindCurrent(labelView.kind) ? labelView.outcomes : [],
    assignedLabelName: labelView.name,
    labelLocale: locale,
    assignedLabelId: labelView.labelId,
    canVisitLabel: labelReadCurrent() && listCurrent() && progressCurrent(),
    labelReadAdmitted: labelReadCurrent(),
    readAssignment,
    labelWorking: labelView.running,
    labelRecoveryKind: labelOperation.current?.pending?.input.intent,
    canUndoLabel: labelCommandCurrent('restore') && hasMutationCredential() && !labelOperation.current?.pending,
    undoLabel: (intent: ShelfLabelIntent) => recoverLabel(intent.input.subjectId, intent),
    labelKind: labelView.kind,
    labelSelectionIdentity,
    inventory:
      labelContext && shelfOrigin && currentViewer && listCurrent() && progressCurrent()
        ? {
            viewer: currentViewer,
            address: labelContext.address,
            targets: visibleLabelTargets,
            current: inventoryCurrent,
          }
        : null,
    labelTargets: visibleLabelTargets.map(({ entry, title, context }) => ({
      subjectId: entry.subjectId,
      title,
      context: context ?? null,
    })),
    labelReviewRequired: !!labelSelection,
    reviewSelectedLabel,
    selectionPending: pending && !labelView.running,
    labelRemoveAdmitted: labelRemoveCurrent(),
    labelWriteAdmitted: labelCurrent(),
    captureLabel,
    labelVersion,
    labelEpoch: shelfOrigin?.epoch?.(
      'library_entry.list',
      'progress_session.list',
      'library_label.assign',
      'library_label.list',
      'library_label.unassign',
      'library_label.assignment_list',
    ),
    assignSelectedLabel,
    retryLabel: (subjectId: string) => recoverLabel(subjectId),
    canRetryLabel: (subjectId: string) =>
      labelOperation.current?.pending?.input.subjectId === subjectId &&
      !!renderedLabelOperation &&
      labelCommandCurrent(labelOperation.current.pending.input.intent),
    labelSelectionBlocked:
      selectedRows.some((row) => !!row.unknownIntent || !!row.unknownRemove) || !!labelOperation.current?.pending,
    select,
    selectable,
    selectPage: () => {
      if (!isCurrent() || (busy.current && !labelWork.snapshot().running)) return false;
      if (labelSelection) {
        const before = labelSelection.snapshot();
        const overflow = labelSelection.add(eligible.map(({ entry }) => captureTarget(entry)));
        if (before !== labelSelection.snapshot()) invalidateBulkStatusReview();
        return overflow;
      }
      setSelected(eligible.slice(0, shelfSelectionLimit).map((row) => row.entry.subjectId));
      return eligible.length > shelfSelectionLimit;
    },
    clearSelection: () => {
      if (!isCurrent() || (busy.current && !labelWork.snapshot().running)) return;
      if (labelSelection) {
        labelSelection.clear();
        invalidateBulkStatusReview();
      } else setSelected([]);
    },
    retryState,
    canRetryState: (subjectId: string) => !!recoverableState(subjectId),
    writeAdmitted: stateCurrent() && hasMutationCredential(),
    selectionBlocked: selectedRows.some(
      (row) => !!row.unknownIntent || !!row.unknownLabelIntent || !!row.unknownRemove,
    ),
    askRemove: (subjectId: string) => {
      if (
        isCurrent() &&
        removeCurrent() &&
        !busy.current &&
        !currentRows.current.some((row) => row.entry.subjectId === subjectId && row.unknownLabelIntent)
      )
        setRemoving(subjectId);
    },
    cancelRemove: () => {
      if (removeCurrent()) setRemoving(null);
    },
    changeState,
    remove,
  };
}
