import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { useOperation } from './application';
import { m } from '../paraglide/messages.js';
import { useSession } from './application';
import { readSubjectLabelPage } from './labels-actions';
import { labelReadMessage, SubjectLabelMore, SubjectLabelReadNotice } from './subject-labels.tsx';
import { normalizeShelfLabelPrefix } from './shelf-label-input';
import type { useShelfRows } from './shelf-rows';
import type { ShelfLabelKind } from './shelf-label-request';
import type { ShelfLabelOutcome } from './shelf-selection';
import { PersonalShelfOrigin } from './personal-shelf-origin';
import { SelectionReviewList } from './selection-review-view';

type Controls = ReturnType<typeof useShelfRows>;
type LabelPage = Awaited<ReturnType<typeof readSubjectLabelPage>>;
type LabelReview = { state: 'checking' } | { state: 'unavailable' } | { state: 'reviewed'; ready: readonly string[] };

/** A single current signed search page supplies both the label ID and its recognizable name. */
export function ShelfLabelAction({ controls, kind = 'assign' }: { controls: Controls; kind?: ShelfLabelKind }) {
  const removing = kind === 'unassign';
  const heading = removing ? m.library_selected_labels_remove_open() : m.library_selected_labels_open();
  const listAdmitted = useOperation('library_label.list');
  const session = useSession();
  const origin = useContext(PersonalShelfOrigin);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputErrorId = useId();
  const inputValidation = normalizeShelfLabelPrefix(query);
  const activeQuery = inputValidation.ok ? inputValidation.query : '';
  const inputError = inputValidation.ok
    ? null
    : inputValidation.error === 'invalid'
      ? m.library_shelf_label_input_invalid()
      : m.library_shelf_label_input_transport_limit();
  const [choiceId, setChoiceId] = useState('');
  const [page, setPage] = useState<LabelPage | null>(null);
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
    scope.active = false;
    requestId.current++;
    cancelTimer();
    livePage.current = null;
    liveChoice.current = '';
    updateReview(null);
    setPage(null);
    setChoiceId('');
  };
  if (previous.current.scope !== scope) {
    previous.current.scope.active = false;
    const changedSearch = previous.current.searchScope !== searchScope;
    previous.current = { scope, searchScope };
    requestId.current++;
    cancelTimer();
    liveChoice.current = '';
    updateReview(null);
    setChoiceId('');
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
    if (!open || !listAdmitted || !isCurrent() || !validation.ok) return;
    timer.current = setTimeout(() => {
      timer.current = undefined;
      if (id !== requestId.current || !isCurrent()) return;
      void readSubjectLabelPage({ data: { query: validation.query } })
        .then((result) => {
          if (id !== requestId.current || !isCurrent()) return;
          liveChoice.current = '';
          updateReview(null);
          setChoiceId('');
          const next: LabelPage = accept(result, { query }) ? result : { state: 'unavailable', labels: [] };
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
  }, [searchScope]);
  const ready = isCurrent() && listAdmitted && page?.state === 'loaded' && !labelReadMessage(page.reason);
  const choice = ready ? page.labels.find((label) => label.id === choiceId) : undefined;
  const activeReview = review === liveReview.current ? review : null;
  const reviewed = activeReview?.state === 'reviewed' ? activeReview : null;
  const checking = activeReview?.state === 'checking';
  const readyIds = reviewed ? new Set(reviewed.ready) : null;
  const confirmationCount = reviewed ? reviewed.ready.length : selectedCount;
  const needsReview = controls.labelReviewRequired && !reviewed?.ready.length;
  const canUseChoice = () =>
    retainedCurrent() &&
    !!choice &&
    choice.id === liveChoice.current &&
    selectedCount > 0 &&
    !blocked &&
    controls.captureLabel(kind)();
  async function reviewChoice() {
    if (!canUseChoice() || liveReview.current?.state === 'checking') return;
    const acceptedTargets = new Set(controls.labelTargets.map(({ subjectId }) => subjectId));
    const attempt: LabelReview = { state: 'checking' };
    updateReview(attempt);
    const current = () => canUseChoice() && liveReview.current === attempt;
    try {
      const ready = await controls.reviewSelectedLabel(kind);
      if (!current()) return;
      if (ready === undefined) updateReview(null);
      else if (new Set(ready).size !== ready.length || ready.some((subjectId) => !acceptedTargets.has(subjectId)))
        updateReview({ state: 'unavailable' });
      else updateReview({ state: 'reviewed', ready });
    } catch {
      if (current()) updateReview({ state: 'unavailable' });
    }
  }
  const acceptedMore = useRef<LabelPage | null>(null);
  if (!(removing ? controls.labelRemoveAdmitted : controls.labelWriteAdmitted)) return null;
  return (
    <Dialog open={open && isCurrent()} onOpenChange={changeOpen}>
      <DialogTrigger render={<Button className="ui-control" variant="outline" disabled={blocked || !selectedCount} />}>
        {heading}
      </DialogTrigger>
      {open && isCurrent() ? (
        <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{heading}</DialogTitle>
            <DialogDescription>
              {removing ? m.library_selected_labels_remove_description() : m.library_selected_labels_description()}
            </DialogDescription>
          </DialogHeader>
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            {m.library_selected_labels_search()}
            <Input
              autoComplete="off"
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
          {session.state === 'signed-out' ? (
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
            <p role="alert">{m.library_subject_label_unavailable()}</p>
          ) : (
            <div className="space-y-3">
              <ul aria-label={m.library_selected_labels_search()} className="max-h-64 space-y-1 overflow-y-auto">
                {page.labels.map((label) => (
                  <li key={label.id}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1 hover:bg-muted">
                      <Checkbox
                        aria-label={label.name}
                        checked={choiceId === label.id}
                        disabled={blocked}
                        onCheckedChange={(checked) => {
                          if (retainedCurrent() && !blocked) {
                            updateReview(null);
                            liveChoice.current = checked ? label.id : '';
                            setChoiceId(liveChoice.current);
                          }
                        }}
                      />
                      <span className="min-w-0 break-words">{label.name}</span>
                    </label>
                  </li>
                ))}
              </ul>
              {!page.labels.length ? (
                <p role="status">
                  {activeQuery || page.next ? m.library_selected_labels_no_matches() : m.library_labels_empty()}
                </p>
              ) : null}
              <SubjectLabelMore
                key={`${activeQuery}:${requestId.current}`}
                query={activeQuery}
                next={page.next && page.next.length <= 4096 ? page.next : null}
                isCurrent={retainedCurrent}
                acceptPage={(result, request) => {
                  if (!retainedCurrent()) return false;
                  if (
                    request.query !== activeQuery ||
                    (request.cursor !== undefined && request.cursor !== page.next) ||
                    !accept(result, request)
                  ) {
                    const unavailable: LabelPage = { state: 'unavailable', labels: [] };
                    requestId.current++;
                    liveChoice.current = '';
                    updateReview(null);
                    livePage.current = unavailable;
                    setChoiceId('');
                    setPage(unavailable);
                    return false;
                  }
                  acceptedMore.current = result;
                  return true;
                }}
                onPage={(result) => {
                  if (!retainedCurrent() || acceptedMore.current !== result) return;
                  acceptedMore.current = null;
                  requestId.current++;
                  liveChoice.current = '';
                  updateReview(null);
                  livePage.current = result;
                  setChoiceId('');
                  setPage(result);
                }}
              />
            </div>
          )}
          {choice && confirmationCount > 0 ? (
            <p role="status" className="break-words">
              {removing
                ? m.library_selected_labels_remove_confirm({ name: choice.name, count: confirmationCount })
                : m.library_selected_labels_confirm({ name: choice.name, count: confirmationCount })}
            </p>
          ) : null}
          {choice && activeReview ? (
            <>
              {checking ? <p role="status">{m.library_selected_labels_rechecking()}</p> : null}
              {activeReview.state === 'unavailable' ? (
                <p role="alert">{m.library_subject_label_unavailable()}</p>
              ) : null}
              <SelectionReviewList
                items={controls.labelTargets.map((target) =>
                  readyIds && !readyIds.has(target.subjectId)
                    ? { ...target, stateLabel: m.library_selected_labels_invalid() }
                    : target,
                )}
                labelledBy={m.library_selection_review_title()}
              />
            </>
          ) : null}
          <DialogFooter>
            <Button className="ui-control" variant="outline" onClick={() => changeOpen(false)}>
              {m.library_collection_cancel()}
            </Button>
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
                  if (controls.labelReviewRequired) {
                    if (!reviewed?.ready.length || liveReview.current !== reviewed) return;
                    void controls.assignSelectedLabel(choice, kind, reviewed.ready);
                  } else void controls.assignSelectedLabel(choice, kind);
                  changeOpen(false);
                }}
              >
                {removing ? m.library_selected_labels_remove_apply() : m.library_selected_labels_apply()}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

const outcomeLabels: Record<ShelfLabelOutcome['status'], () => string> = {
  assigned: () => m.library_selected_labels_assigned(),
  removed: () => m.library_subject_label_removed_status(),
  unchanged: () => m.library_selected_labels_absent(),
  invalid: () => m.library_selected_labels_invalid(),
  conflicted: () => m.library_selection_conflicted(),
  failed: () => m.library_selection_failed(),
  unknown: () => m.library_selection_unknown_label(),
  'not-attempted': () => m.library_selection_not_attempted(),
};

export function ShelfLabelOutcomes({ controls }: { controls: Controls }) {
  if (!controls.labelOutcomes.length) return null;
  const counts = new Map<ShelfLabelOutcome['status'], number>();
  for (const { status } of controls.labelOutcomes) counts.set(status, (counts.get(status) ?? 0) + 1);
  return (
    <section aria-label={m.library_selected_labels_results()} className="space-y-2 text-sm">
      <p className="break-words">{m.library_selected_labels_result_name({ name: controls.assignedLabelName })}</p>
      {counts.size > 1 ? (
        <p>
          {controls.labelKind === 'unassign'
            ? m.library_selected_labels_remove_partial()
            : m.library_selected_labels_partial()}
        </p>
      ) : null}
      <dl role="status" className="flex flex-wrap gap-x-4 gap-y-1">
        {Array.from(counts, ([status, count]) => (
          <div key={status} className="flex gap-1">
            <dt>{outcomeLabels[status]()}</dt>
            <dd>{count}</dd>
          </div>
        ))}
      </dl>
      <ul className="max-h-64 space-y-2 overflow-y-auto">
        {controls.labelOutcomes.map((outcome) => (
          <li key={outcome.subjectId} data-label-outcome={outcome.status} className="flex flex-wrap items-center gap-2">
            <span>
              {outcome.title}: {outcomeLabels[outcome.status]()}
            </span>
            {outcome.reason ? (
              <span>
                {outcome.reason === 'capacity'
                  ? m.library_subject_label_capacity()
                  : outcome.reason === 'closed'
                    ? m.library_subject_label_closed()
                    : outcome.reason === 'signed-out'
                      ? m.library_sign_in()
                      : m.library_subject_label_unavailable()}
              </span>
            ) : null}
            {outcome.status === 'conflicted' ? <span>{m.library_selected_labels_conflict()}</span> : null}
            {outcome.status === 'unknown' ? (
              <>
                <span>
                  {controls.labelKind === 'unassign'
                    ? m.library_selected_labels_remove_unknown()
                    : m.library_selected_labels_unknown()}
                </span>
                <Button
                  className="ui-control-sm"
                  variant="outline"
                  size="sm"
                  disabled={
                    controls.pending ||
                    !controls.canRetryLabel(outcome.subjectId) ||
                    !(controls.labelKind === 'unassign' ? controls.labelRemoveAdmitted : controls.labelWriteAdmitted)
                  }
                  onClick={() => void controls.retryLabel(outcome.subjectId)}
                  aria-label={(controls.labelKind === 'unassign'
                    ? m.library_selected_labels_remove_retry_title
                    : m.library_selected_labels_retry_title)({
                    title: outcome.title,
                    name: controls.assignedLabelName,
                  })}
                >
                  {controls.labelKind === 'unassign'
                    ? m.library_selected_labels_remove_retry()
                    : m.library_selected_labels_retry()}
                </Button>
              </>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
