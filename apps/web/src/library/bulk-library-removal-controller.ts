import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { bulkWorkPending } from './bulk-result-pages';
import { useEffect, useRef, useState } from 'react';
import { csrfHeaders } from '../session/browser-state';
import { displayLibraryTitle } from './title';
import type { ShelfMutationLease, ShelfRow } from './shelf/shelf-rows';
import type { ShelfRemovalIdentity } from './shelf/shelf-selection';
import {
  bulkLibraryRemovalReviewMatches,
  captureBulkLibraryRemovalPreview,
  createBulkLibraryRemovalManifest,
  landedBulkLibraryRemovalEntries,
  outcomesForBulkLibraryRemovalTargets,
  readCapturedBulkLibraryRemoval,
  sendCapturedBulkLibraryRemovalConfirmation,
  type RemovalConflict,
  type BulkLibraryRemovalManifest,
  type BulkLibraryRemovalOperation,
  type BulkLibraryRemovalTargetOutcome,
} from './bulk-library-removal';

export type BulkLibraryRemovalPhase =
  | 'previewing'
  | 'stale'
  | 'preview-uncertain'
  | 'ready'
  | 'confirming'
  | 'uncertain'
  | 'recovering'
  | 'complete';

export type BulkLibraryRemovalReview = Readonly<{
  manifest: BulkLibraryRemovalManifest;
  signature: string;
  locale: string;
  targets: readonly (ShelfRemovalIdentity & Readonly<{ title: string }>)[];
  operationId?: string;
  operation?: BulkLibraryRemovalOperation;
  outcomes: readonly BulkLibraryRemovalTargetOutcome[];
  phase: BulkLibraryRemovalPhase;
  readError?: boolean;
  observed?: boolean;
  shelf?: 'waiting' | 'observed' | 'failed' | undefined;
  conflict?: RemovalConflict;
}>;

export type BulkLibraryRemovalControllerOptions = Readonly<{
  rows: readonly ShelfRow[];
  selected: readonly string[];
  locale: string;
  isCurrent: () => boolean;
  selectionBlocked: boolean;
  writeAdmitted: boolean;
  readAdmitted: boolean;
  pending: boolean;
  mutationLease: ShelfMutationLease;
  refreshAfterBulk?: (() => Promise<(() => void) | null>) | undefined;
  onLanded: (targets: readonly ShelfRemovalIdentity[]) => void;
}>;

export type BulkLibraryRemovalController = Readonly<{
  review: BulkLibraryRemovalReview | null;
  changed: boolean;
  error: 'selection_too_large' | 'preview' | null;
  busy: boolean;
  showAction: boolean;
  canPreview: boolean;
  canRetryPreview: boolean;
  canConfirm: boolean;
  canRecover: boolean;
  preview: () => Promise<void>;
  retryPreview: () => Promise<void>;
  confirm: () => Promise<void>;
  recover: () => Promise<void>;
  retryShelf?: (() => void) | undefined;
}>;

const pageOwned = (phase: BulkLibraryRemovalPhase) =>
  phase === 'stale' || phase === 'previewing' || phase === 'preview-uncertain' || phase === 'ready';

function selectedRows(options: BulkLibraryRemovalControllerOptions): ShelfRow[] {
  const selected = new Set(options.selected);
  return options.rows.filter(({ entry }) => selected.has(entry.subjectId));
}

export function useBulkLibraryRemoval(options: BulkLibraryRemovalControllerOptions): BulkLibraryRemovalController {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [reviewState, setReviewState] = useState<BulkLibraryRemovalReview | null>(null);
  const reviewRef = useRef(reviewState);
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState<BulkLibraryRemovalController['error']>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  const releaseRef = useRef<(() => void) | null>(null);

  const updateReview = (next: BulkLibraryRemovalReview | null) => {
    reviewRef.current = next;
    setReviewState(next);
    if (next) {
      setChanged(false);
      setError(null);
    }
  };
  const invalidate = (announce = true) => {
    const hadReview = reviewRef.current !== null;
    reviewRef.current = null;
    setReviewState(null);
    setChanged(announce && hadReview);
    setError(null);
  };
  const currentEntries = () => selectedRows(optionsRef.current).map(({ entry }) => entry);
  const currentSignature = () => {
    const capture = captureBulkLibraryRemovalPreview(currentEntries());
    return capture.ok ? capture.signature : null;
  };
  const reviewCurrent = (review: BulkLibraryRemovalReview, requireSelection: boolean) => {
    const current = optionsRef.current;
    const selectionCurrent =
      !requireSelection ||
      bulkLibraryRemovalReviewMatches(
        review.signature,
        currentEntries(),
        review.locale,
        current.locale,
        current.isCurrent(),
      );
    return (
      reviewRef.current?.manifest === review.manifest &&
      review.locale === current.locale &&
      current.isCurrent() &&
      selectionCurrent
    );
  };
  const writeCurrent = () => {
    const current = optionsRef.current;
    return current.isCurrent() && current.writeAdmitted;
  };
  const readCurrent = () => {
    const current = optionsRef.current;
    return current.isCurrent() && current.readAdmitted;
  };
  const acquire = (allowed: () => boolean) => {
    const lease = optionsRef.current.mutationLease;
    if (!allowed() || lease.current) return undefined;
    const owner = Symbol();
    lease.owner = owner;
    lease.current = true;
    lease.listeners.forEach((listener) => listener());
    const release = () => {
      if (lease.owner !== owner) return;
      delete lease.owner;
      lease.current = false;
      lease.listeners.forEach((listener) => listener());
      releaseRef.current = null;
      if (mounted.current) setBusy(false);
    };
    releaseRef.current = release;
    setBusy(true);
    return release;
  };

  useEffect(() => {
    const current = optionsRef.current;
    const review = reviewRef.current;
    if (!current.isCurrent()) {
      invalidate(false);
      releaseRef.current?.();
      return;
    }
    if (review && review.locale !== current.locale) {
      invalidate(false);
      return;
    }
    if (review && pageOwned(review.phase) && currentSignature() !== review.signature) invalidate(true);
  }, [options.rows, options.selected, options.locale, options.isCurrent]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      releaseRef.current?.();
    };
  }, []);

  const refreshShelf = async () => {
    const review = reviewRef.current;
    const refresh = optionsRef.current.refreshAfterBulk;
    if (!refresh || !review || (review.shelf !== 'waiting' && review.shelf !== 'failed')) return;
    const allowed = () => mounted.current && reviewCurrent(review, review.phase === 'stale');
    const release = acquire(allowed);
    if (!release) return;
    const commit = await refresh().catch(() => null);
    release();
    if (!allowed()) return;
    updateReview({ ...review, shelf: commit ? 'observed' : 'failed' });
    commit?.();
  };
  useVisibleRead(
    reviewState?.manifest,
    reviewState?.shelf === 'waiting' && !busy && !options.pending ? 0 : null,
    () => void refreshShelf(),
  );

  const currentShelfRead = () => (optionsRef.current.refreshAfterBulk ? ('waiting' as const) : undefined);
  const preview = async () => {
    const current = optionsRef.current;
    if (
      !current.isCurrent() ||
      !current.writeAdmitted ||
      current.pending ||
      current.selectionBlocked ||
      !current.selected.length ||
      (reviewRef.current !== null &&
        reviewRef.current.phase !== 'complete' &&
        !(reviewRef.current.phase === 'stale' && reviewRef.current.shelf === 'observed'))
    )
      return;
    const entries = currentEntries();
    const captured = captureBulkLibraryRemovalPreview(entries);
    if (!captured.ok) {
      setError('selection_too_large');
      return;
    }
    const headers = new Headers(csrfHeaders());
    if (!headers.get('x-csrf-token')) {
      setError('preview');
      return;
    }
    const release = acquire(writeCurrent);
    if (!release) return;
    const manifest = createBulkLibraryRemovalManifest(captured, Object.fromEntries(headers.entries()));
    const review: BulkLibraryRemovalReview = {
      manifest,
      signature: captured.signature,
      locale: current.locale,
      targets: entries.map((entry) => ({
        subjectId: entry.subjectId,
        revision: entry.revision,
        ...(entry.incarnationId === undefined ? {} : { incarnationId: entry.incarnationId }),
        removeKey: entry.removeKey,
        title: entry.subject ? displayLibraryTitle(entry.subject.label, current.locale).text : entry.subjectId,
      })),
      outcomes: [],
      phase: 'previewing',
    };
    updateReview(review);
    try {
      const operation = await manifest.sender.preview(manifest.preview);
      if (!reviewCurrent(review, true) || !writeCurrent()) return;
      if (!operation || 'changedIds' in operation) {
        updateReview({
          ...review,
          phase: 'stale',
          shelf: currentShelfRead(),
          ...(operation ? { conflict: operation } : {}),
        });
        return;
      }
      updateReview({
        ...review,
        operation,
        operationId: operation.id,
        phase: operation.phase === 'preview' ? 'ready' : 'complete',
      });
    } catch {
      if (reviewCurrent(review, true) && writeCurrent()) {
        updateReview({ ...review, phase: 'preview-uncertain' });
        setError('preview');
      }
    } finally {
      release();
    }
  };

  const retryPreview = async () => {
    const review = reviewRef.current;
    if (!review || review.phase !== 'preview-uncertain' || !reviewCurrent(review, true) || !writeCurrent()) return;
    const release = acquire(writeCurrent);
    if (!release) return;
    updateReview({ ...review, phase: 'previewing' });
    try {
      const operation = await review.manifest.sender.preview(review.manifest.preview);
      if (!reviewCurrent(review, true) || !writeCurrent()) return;
      if (!operation || 'changedIds' in operation) {
        updateReview({
          ...review,
          phase: 'stale',
          shelf: currentShelfRead(),
          ...(operation ? { conflict: operation } : {}),
        });
        return;
      }
      updateReview({
        ...review,
        operation,
        operationId: operation.id,
        phase: operation.phase === 'preview' ? 'ready' : 'complete',
      });
    } catch {
      if (reviewCurrent(review, true) && writeCurrent()) {
        updateReview({ ...review, phase: 'preview-uncertain' });
        setError('preview');
      }
    } finally {
      release();
    }
  };

  const readOperation = async (review: BulkLibraryRemovalReview, returnPhase: BulkLibraryRemovalPhase) => {
    if (!review.operationId || !reviewCurrent(review, false) || !readCurrent()) return;
    updateReview({ ...review, phase: 'recovering', readError: false });
    try {
      const result = await readCapturedBulkLibraryRemoval(
        review.manifest,
        review.operationId,
        () => reviewCurrent(review, false) && readCurrent(),
      );
      if (!result || !reviewCurrent(review, false) || !readCurrent()) return;
      if (
        result.operation.id !== review.operationId ||
        result.operation.action !== 'remove_from_library' ||
        result.operation.selectionKind !== 'explicit' ||
        (returnPhase === 'complete' && result.operation.phase === 'preview')
      )
        throw new Error('The native library removal operation changed identity.');
      const outcomes = outcomesForBulkLibraryRemovalTargets(review.targets, result.outcomes);
      const landed = landedBulkLibraryRemovalEntries(review.targets, outcomes);
      const changed = landed.length > 0 || outcomes.some((row) => row.state === 'conflict');
      updateReview({
        ...review,
        operation: result.operation,
        outcomes,
        phase: returnPhase === 'uncertain' ? 'uncertain' : result.operation.phase === 'preview' ? 'ready' : 'complete',
        observed: true,
        shelf:
          changed && returnPhase === 'complete' && !bulkWorkPending(result.operation) ? currentShelfRead() : undefined,
        readError: false,
      });
      if (returnPhase !== 'uncertain' && landed.length && reviewCurrent({ ...review, phase: 'complete' }, false))
        optionsRef.current.onLanded(landed);
    } catch {
      if (reviewCurrent(review, false) && readCurrent()) {
        updateReview({ ...review, phase: returnPhase, readError: true });
        setError(null);
      }
    }
  };

  const confirm = async () => {
    const review = reviewRef.current;
    if (
      !review ||
      !review.operationId ||
      (review.phase !== 'ready' && review.phase !== 'uncertain') ||
      !reviewCurrent(review, true)
    ) {
      if (review && pageOwned(review.phase) && !reviewCurrent(review, true)) invalidate(true);
      return;
    }
    if (!writeCurrent()) return;
    const release = acquire(writeCurrent);
    if (!release) return;
    updateReview({ ...review, phase: 'confirming', readError: false, observed: false });
    try {
      const operation = await sendCapturedBulkLibraryRemovalConfirmation(
        review.manifest,
        review.operationId,
        () => reviewCurrent(review, true) && writeCurrent(),
      );
      if (!operation || !reviewCurrent(review, false)) return;
      if (
        operation.id !== review.operationId ||
        operation.phase === 'preview' ||
        operation.action !== 'remove_from_library' ||
        operation.selectionKind !== 'explicit'
      )
        throw new Error('Unexpected Shelf removal acknowledgement');
      updateReview({ ...review, operation, phase: 'complete', observed: false, readError: false });
    } catch {
      if (reviewCurrent(review, false))
        updateReview({ ...review, phase: 'uncertain', observed: false, readError: false });
    } finally {
      release();
    }
  };

  const recover = async () => {
    const review = reviewRef.current;
    if (!review?.operationId || !reviewCurrent(review, false) || !readCurrent()) return;
    const release = acquire(readCurrent);
    if (!release) return;
    await readOperation(review, review.phase);
    release();
  };

  const activeReview =
    reviewState?.locale === options.locale && options.isCurrent() && (options.writeAdmitted || options.readAdmitted)
      ? reviewState
      : null;
  const selectionMatches = activeReview ? reviewCurrent(activeReview, true) : false;
  return {
    review: activeReview,
    changed,
    error,
    busy,
    showAction: options.selected.length > 0 && options.writeAdmitted && options.isCurrent(),
    canPreview:
      options.selected.length > 0 &&
      options.writeAdmitted &&
      options.isCurrent() &&
      !options.pending &&
      !options.selectionBlocked &&
      !busy &&
      (!activeReview ||
        (activeReview.phase === 'stale' && activeReview.shelf === 'observed') ||
        (activeReview.phase === 'complete' &&
          activeReview.observed === true &&
          activeReview.shelf !== 'waiting' &&
          !!activeReview.operation &&
          !bulkWorkPending(activeReview.operation))),
    canRetryPreview:
      activeReview?.phase === 'preview-uncertain' &&
      selectionMatches &&
      options.writeAdmitted &&
      !options.pending &&
      !busy,
    canConfirm:
      !!activeReview?.operationId &&
      (activeReview.phase === 'ready' || activeReview.phase === 'uncertain') &&
      selectionMatches &&
      options.writeAdmitted &&
      !options.pending &&
      !busy,
    canRecover: !!activeReview?.operationId && options.readAdmitted && options.isCurrent() && !options.pending && !busy,
    preview,
    retryPreview,
    confirm,
    recover,
    retryShelf: activeReview?.shelf === 'failed' && options.refreshAfterBulk ? () => void refreshShelf() : undefined,
  };
}
