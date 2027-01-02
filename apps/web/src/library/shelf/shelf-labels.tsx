import { firstCursorPage } from '../../search/visited-pages';
import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { selectionIdentity } from '../selection-identity';
import { shelfHref } from './shelf-params';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { DialogFooter } from '@rezics/ui/shadcn/dialog';
import { useOperation } from '../application';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../application';
import { readSubjectLabelPage } from '../labels-actions';
import { labelReadMessage, SubjectLabelMore, SubjectLabelReadNotice } from '../subject-labels.tsx';
import { normalizeShelfLabelPrefix } from './shelf-label-input';
import type { useShelfRows } from './shelf-rows';
import {
  inspectShelfLabel,
  labelReviewSkip,
  type ShelfLabelKind,
  type ShelfLabelMembership,
} from './shelf-label-request';
import type { ShelfLabelOutcome } from './shelf-selection';
import { PersonalShelfOrigin } from './personal-shelf-origin';
import { SelectionReviewList } from '../selection-review-view';

type Controls = ReturnType<typeof useShelfRows>;
type LabelPage = Awaited<ReturnType<typeof readSubjectLabelPage>>;
type LabelReview =
  | { state: 'checking' }
  | { state: 'unavailable' }
  | { state: 'reviewed'; ready: readonly string[]; membership: ShelfLabelMembership | undefined };

function reviewDescription(kind: ShelfLabelKind, membership: ShelfLabelMembership | undefined, id: string) {
  if (!membership) return undefined;
  const read = membership.get(id);
  if (!read?.ok) return m.library_selected_labels_read_failed();
  const skip = labelReviewSkip(kind, read);
  if (!skip) return kind === 'assign' ? m.library_selected_labels_add() : m.library_selected_labels_remove();
  if (skip.reason === 'capacity') return m.library_subject_label_restore_capacity();
  return skip.status === 'present' ? m.library_selected_labels_present() : m.library_selected_labels_absent();
}

/** The signed choice survives paging within one prefix. A different draft retires it. */
export function ShelfLabelAction({ controls, kind = 'assign' }: { controls: Controls; kind?: ShelfLabelKind }) {
  const removing = kind === 'unassign';
  const heading = removing ? m.library_selected_labels_remove_open() : m.library_selected_labels_open();
  const listAdmitted = useOperation('library_label.list');
  const session = useSession();
  const origin = useContext(PersonalShelfOrigin);
  const [open, setOpen] = useState(false);
  const [receipt, setReceipt] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState('');
  const inputErrorId = useId();
  const inputValidation = normalizeShelfLabelPrefix(query);
  const activeQuery = inputValidation.ok ? inputValidation.query : '';
  const inputError = inputValidation.ok
    ? null
    : inputValidation.error === 'invalid'
      ? m.library_shelf_label_input_invalid()
      : m.library_shelf_label_input_transport_limit();
  const [picked, setPicked] = useState<LabelPage['labels'][number] | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [progress, setProgress] = useState<{ count: number; total: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const reviewHeading = useRef<HTMLParagraphElement>(null);
  const focus = useRef<'first' | 'edit' | 'review' | null>(null);
  const group = useId();
  const [page, setPage] = useState<LabelPage | null>(null);
  const [pages, setPages] = useState(() => firstCursorPage());
  const requestId = useRef(0);
  const livePage = useRef<LabelPage | null>(null);
  const liveChoice = useRef('');
  const [review, setReview] = useState<LabelReview | null>(null);
  const liveReview = useRef<LabelReview | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(true);
  const blocked = controls.pending || controls.labelSelectionBlocked;
  const selected = controls.labelTargets.map(({ subjectId }) => subjectId).join(':');
  const selectedCount = controls.labelTargets.length;
  const searchScope = useMemo(
    () => ({}),
    [
      open,
      query,
      refresh,
      controls.labelReadAdmitted,
      session.state,
      session.subject,
      controls.labelVersion,
      selected,
      controls.labelSelectionIdentity,
      controls.labelReviewRequired,
      kind,
    ],
  );
  const scope = useMemo(
    () => ({ active: true, current: controls.captureLabel(kind) }),
    [searchScope, controls.labelEpoch, origin],
  );
  const previous = useRef({ scope, searchScope });
  const cancelTimer = () => {
    clearTimeout(timer.current);
    timer.current = undefined;
  };
  const updateReview = (next: LabelReview | null) => {
    liveReview.current = next;
    setReview(next);
  };
  const invalidate = () => {
    setPages(firstCursorPage());
    focus.current = null;
    scope.active = false;
    requestId.current++;
    cancelTimer();
    livePage.current = null;
    liveChoice.current = '';
    updateReview(null);
    setPage(null);
    setPicked(null);
  };
  if (previous.current.scope !== scope) {
    previous.current.scope.active = false;
    const changedSearch = previous.current.searchScope !== searchScope;
    if (changedSearch) setPages(firstCursorPage());
    previous.current = { scope, searchScope };
    requestId.current++;
    cancelTimer();
    liveChoice.current = '';
    updateReview(null);
    setPicked(null);
    // Observation churn retires callbacks, but does not replay an accepted search.
    // An interrupted first read can be retried by reopening the chooser.
    const next = changedSearch ? null : (livePage.current ?? { state: 'unavailable' as const, labels: [] });
    livePage.current = next;
    setPage(next);
  }
  const isCurrent = () => mounted.current && scope.active && scope.current();
  const retainedCurrent = () => isCurrent() && page === livePage.current;
  const changeOpen = (value: boolean) => {
    if (!retainedCurrent() || value === open) return;
    invalidate();
    setQuery('');
    setReceipt(false);
    setOpen(value);
  };
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      requestId.current++;
      liveReview.current = null;
      clearTimeout(timer.current);
    };
  }, []);
  useLayoutEffect(
    () =>
      origin?.watch(() => {
        if (scope.current()) return;
        scope.active = false;
        requestId.current++;
        liveReview.current = null;
        clearTimeout(timer.current);
      }),
    [origin, scope],
  );
  const accept = (result: LabelPage, request: { query: string; cursor?: string }) => {
    if (!isCurrent()) return false;
    const provenance = result.provenance;
    if (!provenance) return result.state !== 'loaded' && !result.labels.length;
    const viewer = origin ? origin.viewer() : session.state === 'signed-in' ? session.subject : null;
    return (
      !!viewer &&
      provenance.viewer === viewer &&
      provenance.query === request.query &&
      provenance.cursor === request.cursor
    );
  };
  useEffect(() => {
    const id = ++requestId.current;
    const validation = normalizeShelfLabelPrefix(query);
    if (!open || receipt || !listAdmitted || !isCurrent() || !validation.ok) return;
    timer.current = setTimeout(() => {
      timer.current = undefined;
      if (id !== requestId.current || !isCurrent()) return;
      void readSubjectLabelPage({ data: { query: validation.query } })
        .then((result) => {
          if (id !== requestId.current || !isCurrent()) return;
          liveChoice.current = '';
          updateReview(null);
          setPicked(null);
          const next: LabelPage = accept(result, { query: validation.query })
            ? result
            : { state: 'unavailable', labels: [] };
          livePage.current = next;
          setPage(next);
        })
        .catch(() => {
          if (id === requestId.current && isCurrent()) {
            const next: LabelPage = { state: 'unavailable', labels: [] };
            livePage.current = next;
            setPage(next);
          }
        });
    }, 250);
    return () => {
      clearTimeout(timer.current);
      requestId.current++;
    };
  }, [searchScope, receipt]);
  const ready = isCurrent() && listAdmitted && page?.state === 'loaded' && !labelReadMessage(page.reason);
  const choice = ready ? picked : null;
  const activeReview = review === liveReview.current ? review : null;
  const reviewed = activeReview?.state === 'reviewed' ? activeReview : null;
  const checking = activeReview?.state === 'checking';
  const readyIds = reviewed ? new Set(reviewed.ready) : null;
  const failedReads = reviewed?.membership && [...reviewed.membership.values()].some((item) => !item.ok);
  const confirmationCount = reviewed
    ? reviewed.ready.filter((id) => {
        const item = reviewed.membership?.get(id);
        return item ? !labelReviewSkip(kind, item) : !reviewed.membership;
      }).length
    : selectedCount;
  const reviewRequired = controls.labelReviewRequired || controls.labelReadAdmitted;
  const needsReview = reviewRequired && !reviewed;
  useLayoutEffect(() => {
    if (focus.current === 'review' && reviewHeading.current) {
      reviewHeading.current.focus();
    } else if (focus.current === 'edit' && input.current) {
      (list.current?.querySelector<HTMLInputElement>('input:checked') ?? input.current).focus();
    } else if (focus.current === 'first' && page && input.current) {
      (list.current?.querySelector<HTMLInputElement>('input') ?? input.current).focus();
    } else return;
    focus.current = null;
  }, [page, activeReview]);
  const restart = () => {
    if (!retainedCurrent()) return;
    invalidate();
    setRefresh((value) => value + 1);
    input.current?.focus();
  };
  const canUseChoice = () =>
    retainedCurrent() &&
    !!choice &&
    choice.id === liveChoice.current &&
    selectedCount > 0 &&
    !blocked &&
    controls.captureLabel(kind)();
  async function reviewChoice() {
    if (!choice || !canUseChoice() || liveReview.current?.state === 'checking') return;
    const acceptedTargets = new Set(controls.labelTargets.map(({ subjectId }) => subjectId));
    const attempt: LabelReview = { state: 'checking' };
    setProgress(null);
    focus.current = 'review';
    updateReview(attempt);
    const current = () => canUseChoice() && liveReview.current === attempt;
    try {
      const ready = controls.labelReviewRequired ? await controls.reviewSelectedLabel(kind) : [...acceptedTargets];
      if (!current()) return;
      if (ready === undefined) updateReview(null);
      else if (new Set(ready).size !== ready.length || ready.some((subjectId) => !acceptedTargets.has(subjectId)))
        updateReview({ state: 'unavailable' });
      else {
        const membership = controls.labelReadAdmitted
          ? await inspectShelfLabel(ready, choice.id, current, controls.readAssignment, (count) =>
              setProgress({ count, total: ready.length }),
            )
          : undefined;
        if (!current()) return;
        if (controls.labelReadAdmitted && !membership) return updateReview({ state: 'unavailable' });
        updateReview({ state: 'reviewed', ready, membership });
      }
    } catch {
      if (current()) updateReview({ state: 'unavailable' });
    }
  }
  const acceptedMore = useRef<LabelPage | null>(null);
  if (!(removing ? controls.labelRemoveAdmitted : controls.labelWriteAdmitted)) return null;
  return (
    <>
      <Button
        type="button"
        ref={launcher}
        className="ui-control"
        variant="outline"
        aria-haspopup="dialog"
        disabled={blocked || !selectedCount}
        onClick={() => changeOpen(true)}
      >
        {heading}
      </Button>
      <ResponsiveDialog
        open={open && isCurrent()}
        onOpenChange={changeOpen}
        title={receipt ? m.library_selected_labels_results() : heading}
        description={
          receipt
            ? null
            : removing
              ? m.library_selected_labels_remove_description()
              : m.library_selected_labels_description()
        }
        closeLabel={receipt ? m.library_entry_reading_close() : m.library_collection_cancel()}
        finalFocus={() => launcher.current ?? false}
        className="gap-4 sm:max-w-lg"
      >
        {open &&
          isCurrent() &&
          (receipt ? (
            <ShelfLabelOutcomes controls={controls} inDialog />
          ) : (
            <div className="space-y-3 wrap-anywhere">
              {!activeReview && (
                <>
                  <label className="grid min-w-0 gap-1 text-sm font-medium">
                    {m.library_selected_labels_search()}
                    <Input
                      autoComplete="off"
                      ref={input}
                      placeholder={m.library_labels_prefix()}
                      onKeyDown={(event) => {
                        if ((event.key === 'ArrowDown' || event.key === 'Enter') && !event.nativeEvent.isComposing) {
                          event.preventDefault();
                          list.current?.querySelector<HTMLInputElement>('input')?.focus();
                        }
                      }}
                      value={query}
                      aria-invalid={inputError ? true : undefined}
                      aria-describedby={inputError ? inputErrorId : undefined}
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        if (!retainedCurrent() || value === query) return;
                        invalidate();
                        setQuery(value);
                      }}
                    />
                  </label>
                  {inputError ? (
                    <p id={inputErrorId} role="alert" className="text-sm text-destructive">
                      {inputError}
                    </p>
                  ) : null}
                  {inputError ? null : session.state === 'signed-out' ? (
                    <p role="status">{m.library_sign_in()}</p>
                  ) : !listAdmitted ? (
                    <p role="status">{m.library_subject_label_closed()}</p>
                  ) : !page ? (
                    <p role="status">{m.library_selected_labels_loading()}</p>
                  ) : labelReadMessage(page.reason) ? (
                    <SubjectLabelReadNotice {...(page.reason !== undefined ? { reason: page.reason } : {})} />
                  ) : page.state === 'closed' ? (
                    <p role="status">{m.library_subject_label_closed()}</p>
                  ) : page.state === 'signed-out' ? (
                    <p role="status">{m.library_sign_in()}</p>
                  ) : page.state === 'unavailable' ? (
                    <>
                      <p role="alert">{m.library_subject_label_unavailable()}</p>
                      <Button type="button" className="ui-control" variant="outline" onClick={restart}>
                        {m.library_label_retry_page()}
                      </Button>
                    </>
                  ) : (
                    <div className="space-y-3">
                      <ul
                        ref={list}
                        aria-label={m.library_selected_labels_search()}
                        className="max-h-[38dvh] divide-y overflow-y-auto px-1"
                      >
                        {page.labels.map((label) => (
                          <li key={label.id}>
                            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-muted has-checked:bg-muted">
                              <input
                                type="radio"
                                name={group}
                                aria-label={label.name}
                                value={label.id}
                                checked={choice?.id === label.id}
                                disabled={blocked}
                                className="shrink-0 accent-primary"
                                onChange={() => {
                                  if (retainedCurrent() && !blocked) {
                                    updateReview(null);
                                    liveChoice.current = label.id;
                                    setPicked(label);
                                  }
                                }}
                              />
                              <bdi className="min-w-0 wrap-anywhere">{label.name}</bdi>
                            </label>
                          </li>
                        ))}
                      </ul>
                      {!page.labels.length ? (
                        <p role="status">
                          {activeQuery || page.next ? m.library_selected_labels_no_matches() : m.library_labels_empty()}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap gap-2">
                        <SubjectLabelMore
                          key={`${activeQuery}:${requestId.current}`}
                          query={activeQuery}
                          pages={pages}
                          next={page.next && page.next.length <= 4096 ? page.next : null}
                          isCurrent={retainedCurrent}
                          acceptPage={(result, request) => {
                            if (!retainedCurrent()) return false;
                            if (
                              request.query !== activeQuery ||
                              (request.cursor !== undefined &&
                                request.cursor !== page.next &&
                                !pages.slice(0, -1).some(({ cursor }) => cursor === request.cursor)) ||
                              !accept(result, request)
                            ) {
                              const unavailable: LabelPage = { state: 'unavailable', labels: [] };
                              requestId.current++;
                              liveChoice.current = '';
                              updateReview(null);
                              livePage.current = unavailable;
                              setPicked(null);
                              setPage(unavailable);
                              return false;
                            }
                            acceptedMore.current = result;
                            return true;
                          }}
                          onPage={(result, target) => {
                            if (!retainedCurrent() || acceptedMore.current !== result) return;
                            acceptedMore.current = null;
                            setPages(target);
                            requestId.current++;
                            if (!result.provenance?.cursor) {
                              liveChoice.current = '';
                              setPicked(null);
                            }
                            focus.current = 'first';
                            updateReview(null);
                            livePage.current = result;
                            setPage(result);
                          }}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
              {choice && (
                <p ref={reviewHeading} tabIndex={-1} role="status" className="font-medium wrap-anywhere">
                  {(!reviewRequired || reviewed) && confirmationCount > 0
                    ? removing
                      ? m.library_selected_labels_remove_confirm({ name: choice.name, count: confirmationCount })
                      : m.library_selected_labels_confirm({ name: choice.name, count: confirmationCount })
                    : m.library_selected_labels_result_name({ name: choice.name })}
                </p>
              )}
              {choice && activeReview ? (
                <>
                  {checking ? (
                    <p role="status">
                      {progress
                        ? m.library_selected_labels_check_progress(progress)
                        : m.library_selected_labels_rechecking()}
                    </p>
                  ) : null}
                  {activeReview.state === 'unavailable' ? (
                    <p role="alert">{m.library_subject_label_unavailable()}</p>
                  ) : null}
                  {reviewed && !reviewed.membership && !removing && <p>{m.library_selected_labels_unchecked()}</p>}
                  {failedReads ? (
                    <Button
                      type="button"
                      className="ui-control"
                      variant="outline"
                      disabled={blocked}
                      onClick={() => void reviewChoice()}
                    >
                      {m.library_label_retry_page()}
                    </Button>
                  ) : (
                    reviewed &&
                    !confirmationCount &&
                    reviewed.ready.length > 0 && <p role="status">{m.library_selected_labels_nothing()}</p>
                  )}
                  <SelectionReviewList
                    summary={
                      reviewed && confirmationCount !== selectedCount ? (
                        <p className="text-sm text-muted-foreground">
                          {m.library_collection_selection_count({ count: selectedCount })}
                        </p>
                      ) : null
                    }
                    items={controls.labelTargets.map((target) => {
                      const stateLabel =
                        readyIds && !readyIds.has(target.subjectId)
                          ? m.library_selected_labels_invalid()
                          : reviewDescription(kind, reviewed?.membership, target.subjectId);
                      return stateLabel ? { ...target, stateLabel } : target;
                    })}
                    labelledBy={m.library_selection_review_title()}
                  />
                </>
              ) : null}
              <DialogFooter className="flex-row flex-wrap items-center justify-end">
                {activeReview && (
                  <Button
                    className="ui-control me-auto"
                    variant="ghost"
                    onClick={() => {
                      focus.current = 'edit';
                      updateReview(null);
                    }}
                  >
                    {m.library_subject_label_review_edit()}
                  </Button>
                )}
                {needsReview ? (
                  <Button
                    className="ui-control"
                    disabled={!choice || blocked || !selectedCount}
                    aria-disabled={checking || undefined}
                    onClick={() => void reviewChoice()}
                  >
                    {m.library_selection_review()}
                  </Button>
                ) : (
                  <Button
                    className="ui-control"
                    disabled={!choice || blocked || !confirmationCount}
                    onClick={() => {
                      if (!choice || !canUseChoice()) return;
                      if (reviewRequired) {
                        if (!reviewed?.ready.length || liveReview.current !== reviewed) return;
                        void controls.assignSelectedLabel(choice, kind, reviewed.ready, reviewed.membership);
                      } else void controls.assignSelectedLabel(choice, kind);
                      // The phone action sheet still covers the shelf until the reader goes back.
                      if (launcher.current?.closest('[data-slot="bottom-sheet-body"]')) setReceipt(true);
                      else changeOpen(false);
                    }}
                  >
                    {removing ? m.library_selected_labels_remove_apply() : m.library_selected_labels_apply()}
                  </Button>
                )}
              </DialogFooter>
            </div>
          ))}
      </ResponsiveDialog>
    </>
  );
}

const outcomeLabels: Record<ShelfLabelOutcome['status'], () => string> = {
  assigned: () => m.library_selected_labels_assigned(),
  present: () => m.library_selected_labels_present(),
  restored: () => m.library_archive_compare_restored(),
  removed: () => m.library_subject_label_removed_status(),
  unchanged: () => m.library_selected_labels_absent(),
  invalid: () => m.library_selected_labels_invalid(),
  conflicted: () => m.library_selection_conflicted(),
  failed: () => m.library_selection_failed(),
  unknown: () => m.library_selection_unknown_label(),
  'not-attempted': () => m.library_selection_not_attempted(),
};

const reasonLabels: Record<NonNullable<ShelfLabelOutcome['reason']>, () => string> = {
  capacity: () => m.library_subject_label_capacity(),
  closed: () => m.library_subject_label_closed(),
  'signed-out': () => m.library_sign_in(),
  unavailable: () => m.library_selected_labels_read_failed(),
  'restore-stale': () => m.library_subject_label_restore_stale(),
  'restore-occupied': () => m.library_subject_label_restore_occupied(),
  'restore-expired': () => m.library_subject_label_restore_expired(),
  'restore-capacity': () => m.library_subject_label_restore_capacity(),
};

export function ShelfLabelOutcomes({ controls, inDialog = false }: { controls: Controls; inDialog?: boolean }) {
  const group = useId();
  const result = useRef<HTMLElement>(null);
  const previous = useRef(controls.labelOutcomes);
  useLayoutEffect(() => {
    if (inDialog) result.current?.focus();
  }, [inDialog]);
  useLayoutEffect(() => {
    const section = result.current;
    if (
      section &&
      previous.current !== controls.labelOutcomes &&
      !controls.labelWorking &&
      section.ownerDocument.activeElement === section.ownerDocument.body
    )
      section.focus();
    previous.current = controls.labelOutcomes;
  }, [controls.labelOutcomes, controls.labelWorking]);
  if (!controls.labelOutcomes.length) return null;
  const identity = selectionIdentity(controls.labelOutcomes);
  const restoring = controls.labelRecoveryKind === 'restore';
  const removing = controls.labelKind === 'unassign';
  const text = (status: ShelfLabelOutcome['status']) =>
    controls.labelWorking && (status === 'unknown' || status === 'not-attempted')
      ? m.library_bulk_status_pending()
      : outcomeLabels[status]();
  const counts = new Map<string, number>();
  for (const { status } of controls.labelOutcomes) counts.set(text(status), (counts.get(text(status)) ?? 0) + 1);
  const name = m.library_selected_labels_result_name({ name: controls.assignedLabelName });
  return (
    <section
      ref={result}
      tabIndex={-1}
      aria-label={m.library_selected_labels_results()}
      className="space-y-2 text-sm wrap-anywhere"
    >
      {controls.canVisitLabel && controls.assignedLabelId ? (
        <a
          className="ui-control inline-flex items-center font-medium text-primary underline"
          target="_blank"
          rel="noopener noreferrer"
          href={shelfHref(controls.labelLocale, { label: controls.assignedLabelId })}
        >
          {name}
        </a>
      ) : (
        <p className="font-medium">{name}</p>
      )}
      <dl role="status" className="flex flex-wrap gap-x-4 gap-y-1">
        {Array.from(counts, ([label, count]) => (
          <div key={label} className="flex gap-1">
            <dt>{label}</dt>
            <dd>{count}</dd>
          </div>
        ))}
      </dl>
      {!controls.labelWorking && controls.labelOutcomes.some((item) => item.status === 'not-attempted') && (
        <p>{removing ? m.library_selected_labels_remove_partial() : m.library_selected_labels_partial()}</p>
      )}
      <ul className="max-h-64 divide-y overflow-y-auto">
        {controls.labelOutcomes.map((outcome, index) => {
          const { undo, status, subjectId } = outcome;
          const id = group + index;
          return (
            <li key={subjectId} data-label-outcome={status} className="flex flex-wrap items-center gap-2 py-2">
              <div id={id} className="min-w-0 grow basis-36">
                {identity(outcome)}
              </div>
              <span>{text(status)}</span>
              {outcome.reason && <span>{reasonLabels[outcome.reason]()}</span>}
              {status === 'conflicted' && <span>{m.library_selected_labels_conflict()}</span>}
              {controls.canVisitLabel && outcome.currentLabelName && (
                <span>{m.library_labels_current_name({ name: outcome.currentLabelName })}</span>
              )}
              {status === 'removed' && undo && controls.canUndoLabel && (
                <Button
                  className="ui-control"
                  variant="outline"
                  aria-describedby={id}
                  disabled={controls.pending}
                  onClick={() => void controls.undoLabel(undo)}
                >
                  {m.library_subject_label_undo()}
                </Button>
              )}
              {status === 'unknown' && !controls.labelWorking && (
                <>
                  <span>
                    {restoring
                      ? m.library_subject_label_steps_retry()
                      : removing
                        ? m.library_selected_labels_remove_unknown()
                        : m.library_selected_labels_unknown()}
                  </span>
                  <Button
                    className="ui-control"
                    variant="outline"
                    disabled={controls.pending || !controls.canRetryLabel(subjectId)}
                    onClick={() => void controls.retryLabel(subjectId)}
                    aria-describedby={id}
                    aria-label={
                      restoring
                        ? m.library_subject_label_retry_original()
                        : (removing
                            ? m.library_selected_labels_remove_retry_title
                            : m.library_selected_labels_retry_title)({
                            title: outcome.title,
                            name: controls.assignedLabelName,
                          })
                    }
                  >
                    {restoring
                      ? m.library_subject_label_retry_original()
                      : removing
                        ? m.library_selected_labels_remove_retry()
                        : m.library_selected_labels_retry()}
                  </Button>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
