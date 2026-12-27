import { currentShelfWorkContext } from '../shelf-work-context/context';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuthoringDeparture } from '../../threads/authoring-departure';
import { visibleSelectionLauncher } from '../selection-review-view';
import { SelectionBar } from '@rezics/ui/selection-bar';
import { m } from '../../paraglide/messages.js';
import { readSubjectLabelPage } from '../labels-actions';
import type { LabelShelfEntry, LabelShelfPageData } from '../label-shelf-read';
import type { LibraryLabelSummary } from '../subject-labels.ts';
import { useLibraryWorkspaceAdmission } from '../library-workspace-admission';
import { displayLibraryTitle } from '../title';
import { mutateSubjectLabelAction } from '../subject-slot-actions';
import type { ConsolidationTransport } from './client';
import { ConsolidationReview } from './review';
import { ConsolidationVisit, type ConsolidationEnvelope, type RestoreSource, type VisitOutcome } from './visit';
import { ConsolidationSelection } from './selection';
import { ConsolidationPanel, type ConsolidationPicked } from './consolidation-panel';
import { Button } from '@rezics/ui/shadcn/button';

const catalogueOperations = ['library_label.list'] as const;
type Loaded = Extract<LabelShelfPageData, { state: 'loaded' }>;
type Picked = ConsolidationPicked;
type Catalogue = Awaited<ReturnType<typeof readSubjectLabelPage>>;
export type ConsolidationWorkspaceProps = {
  page: Loaded;
  viewer: string;
  locale: string;
  envelope: ConsolidationEnvelope;
  isCurrent(): boolean;
  transport(headers: Record<string, string>): ConsolidationTransport;
  refreshAssignments(sourceId: string, targetId: string): void;
  children: ReactNode | ((launcher: ReactNode) => ReactNode);
  catalogue?: typeof readSubjectLabelPage;
  restoreSource?: RestoreSource;
};

/** One shelf visit owns selection, bounded catalogue pages, exact evidence and native recovery. */
export function ConsolidationWorkspace({
  page,
  viewer,
  locale,
  envelope,
  isCurrent,
  transport,
  refreshAssignments,
  children,
  catalogue = readSubjectLabelPage,
  restoreSource = mutateSubjectLabelAction,
}: ConsolidationWorkspaceProps) {
  const { store: admission } = useLibraryWorkspaceAdmission(catalogueOperations);
  const [active, setActive] = useState(false);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cataloguePage, setCataloguePage] = useState<Catalogue | null>(null);
  const [catalogueRequest, setCatalogueRequest] = useState<{ query: string; cursor?: string } | null>(null);
  const [target, setTarget] = useState<LibraryLabelSummary | null>(null);
  const [visit, setVisit] = useState<ConsolidationVisit | null>(null);
  const [outcome, setOutcome] = useState<VisitOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [, render] = useState(0);
  const launcher = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const showPanel = (button: HTMLButtonElement) => {
    opener.current = button;
    setOpen(true);
  };
  const alive = useRef(true);
  const locking = useRef(false);
  const sequence = useRef(0);
  const visitRef = useRef<ConsolidationVisit | null>(null);
  const latest = useRef({ isCurrent, refreshAssignments });
  latest.current = { isCurrent, refreshAssignments };
  useEffect(() => {
    alive.current = true;
    const release = envelope.subscribeRetirement(() => {
      visitRef.current?.retire();
      setPicked([]);
      setCataloguePage(null);
      setTarget(null);
      setOpen(false);
      setOutcome('retired');
    });
    return () => {
      alive.current = false;
      sequence.current++;
      visitRef.current?.retire();
      release();
    };
  }, [envelope]);
  const current = () => alive.current && latest.current.isCurrent();
  const title = (entry: LabelShelfEntry) =>
    entry.subject ? displayLibraryTitle(entry.subject.label, locale).text : m.library_subject_unavailable();
  const select = (entry: LabelShelfEntry, checked: boolean) => {
    if (
      entry.labelId !== page.label.id ||
      !current() ||
      !envelope.capture('review') ||
      visitRef.current ||
      locking.current
    )
      return;
    setPicked((values) =>
      checked
        ? values.some((item) => item.selected.subjectId === entry.subjectId) || values.length >= 16
          ? values
          : [
              ...values,
              {
                title: title(entry),
                selected: { subjectId: entry.subjectId, assignmentId: entry.id, revision: entry.revision },
              },
            ]
        : values.filter((item) => item.selected.assignmentId !== entry.id),
    );
  };
  const endReview = () => {
    sequence.current++;
    visitRef.current?.retire();
    visitRef.current = null;
    setVisit(null);
    setOutcome(null);
  };
  const reset = () => {
    if (!current() || locking.current) return;
    endReview();
    setPicked([]);
    setTarget(null);
    setQuery('');
    setCataloguePage(null);
    setCatalogueRequest(null);
    setActive(false);
    setOpen(false);
    launcher.current?.focus();
  };
  async function loadTargets(request: { query: string; cursor?: string }) {
    if (!current() || locking.current || visitRef.current || !admission.allowed('library_label.list')) return;
    const captured = envelope.capture('review');
    if (!captured) return;
    const version = admission.dispatchVersion('library_label.list');
    const ticket = ++sequence.current;
    locking.current = true;
    setBusy(true);
    setCatalogueRequest(request);
    try {
      const response = await catalogue({ data: request });
      if (
        !current() ||
        !captured.isCurrent() ||
        ticket !== sequence.current ||
        version !== admission.dispatchVersion('library_label.list') ||
        !admission.allowed('library_label.list')
      )
        return;
      if (
        response.provenance?.viewer !== viewer ||
        response.provenance.query !== request.query ||
        (response.provenance.cursor ?? null) !== (request.cursor ?? null)
      ) {
        setCataloguePage({ state: 'unavailable', labels: [] });
        return;
      }
      setCataloguePage(response);
    } catch {
      if (current() && ticket === sequence.current) setCataloguePage({ state: 'unavailable', labels: [] });
    } finally {
      locking.current = false;
      if (current()) setBusy(false);
    }
  }
  async function perform(action: () => Promise<VisitOutcome | void>) {
    if (!current() || locking.current) return;
    locking.current = true;
    setBusy(true);
    try {
      const value = await action();
      if (current()) {
        if (value) setOutcome(value);
        render((value) => value + 1);
      }
    } finally {
      locking.current = false;
      if (current()) setBusy(false);
    }
  }
  function startReview(refresh: boolean) {
    if (!target || !picked.length || !current() || locking.current || !envelope.capture('review')?.isCurrent()) return;
    const previous = visitRef.current;
    if (previous && (!refresh || !previous.reviewNeedsRefresh)) return;
    previous?.retire();
    const next = new ConsolidationVisit(
      new ConsolidationReview(
        page.label.id,
        target.id,
        picked.map((item) => item.selected),
      ),
      envelope,
      transport,
      (source, target) => latest.current.refreshAssignments(source, target),
    );
    visitRef.current = next;
    setVisit(next);
    setOutcome(null);
    void perform(() => next.nextPage());
  }
  function moreTargets() {
    if (cataloguePage?.state === 'loaded' && cataloguePage.next && catalogueRequest)
      void loadTargets({ query: catalogueRequest.query, cursor: cataloguePage.next });
  }
  const selected = (entry: LabelShelfEntry) =>
    picked.some(
      (item) =>
        item.selected.assignmentId === entry.id &&
        item.selected.revision === entry.revision &&
        item.selected.subjectId === entry.subjectId,
    );
  const controls = current() && !!envelope.capture('review');
  const result = visit?.result;
  const finished = !!result && result.status !== 'active';
  const reviewLocked = !!visit?.confirmation || !!visit?.hasRetainedCommand;
  const discardLabel = finished
    ? m.library_consolidation_discard()
    : reviewLocked
      ? m.library_consolidation_discard_review()
      : m.library_selection_clear();
  const selectionLoss = m.library_consolidation_selection_loss();
  const reviewLoss = m.library_consolidation_review_loss();
  const { requestDiscard } = useAuthoringDeparture(
    () => controls && !finished && (picked.length > 0 || !!target),
    reviewLocked,
    JSON.stringify([page.label.id, picked.length, target?.id, reviewLocked, finished]),
    reset,
    undefined,
    undefined,
    {
      title: m.library_consolidation_leave_title(),
      unsaved: selectionLoss,
      pending: reviewLoss,
      discardTitle: reviewLocked
        ? m.library_consolidation_discard_review_title()
        : m.library_consolidation_clear_title(),
      discardUnsaved: selectionLoss,
      discardPending: reviewLoss,
      discardAction: discardLabel,
    },
  );
  const discard = () => {
    if (finished) reset();
    else requestDiscard(reset);
  };
  const restore = result && open ? envelope.capture('restore') : null;
  const openLabel = result ? m.library_archive_results_step() : m.library_consolidation_open();
  const move =
    controls && (active || page.entries.some((entry) => entry.subject)) ? (
      <section aria-label={m.library_consolidation_heading()} className="space-y-2">
        <Button
          className="ui-control h-auto max-w-full whitespace-normal"
          ref={launcher}
          variant="outline"
          disabled={busy}
          aria-pressed={picked.length || visit ? undefined : active}
          onClick={(event) => {
            if (!current()) return;
            if (picked.length || visit) showPanel(event.currentTarget);
            else if (active) discard();
            else setActive(true);
          }}
        >
          {picked.length || visit
            ? openLabel
            : active
              ? m.library_consolidation_exit()
              : m.library_consolidation_select()}
        </Button>
        {active && !visit ? (
          <p role="status" className="text-sm text-muted-foreground">
            {m.library_consolidation_hint()}
          </p>
        ) : null}
      </section>
    ) : null;
  return (
    <ConsolidationSelection.Provider
      value={
        active && controls && !visit
          ? (entry) => ({
              selectable: entry.labelId === page.label.id && !!entry.subject && (picked.length < 16 || selected(entry)),
              selected: selected(entry),
              onSelectedChange: (checked) => select(entry, checked),
            })
          : null
      }
    >
      <div className={active ? 'space-y-4 pb-28' : 'space-y-4'}>
        {typeof children === 'function' ? (
          children(move)
        ) : (
          <>
            {move}
            {children}
          </>
        )}
      </div>
      {/* Keep both launchers measurable so focus follows the visible layout if the viewport changes. */}
      {active && picked.length > 0 && controls ? (
        <div className={open ? 'invisible' : undefined}>
          <SelectionBar
            count={picked.length}
            label={(count) =>
              result ? (
                consolidationState(result.status)
              ) : visit?.confirmation ? (
                m.library_consolidation_active()
              ) : (
                <>
                  {m.library_consolidation_limit({ count })}
                  {target ? (
                    <span className="line-clamp-1 text-sm text-muted-foreground">
                      {m.library_consolidation_destination({
                        name: visit?.review.evidence[0]?.targetLabel.name ?? target.name,
                      })}
                    </span>
                  ) : null}
                </>
              )
            }
            actions={null}
            primaryAction={
              <Button
                className="ui-control"
                data-selection-review-opener
                onClick={(event) => showPanel(event.currentTarget)}
              >
                {openLabel}
              </Button>
            }
            onCancel={discard}
            cancelLabel={discardLabel}
            moreLabel={m.library_entry_actions({ title: page.label.name })}
            ariaLabel={m.library_consolidation_heading()}
          />
        </div>
      ) : null}
      {open && controls ? (
        <ConsolidationPanel
          source={{ id: page.label.id, name: page.label.name }}
          target={target}
          picked={picked}
          visible={page.entries
            .filter((entry) => entry.subject)
            .map((entry) => ({
              subjectId: entry.subjectId,
              title: title(entry),
              context: currentShelfWorkContext(entry, locale),
            }))}
          query={query}
          cataloguePage={cataloguePage}
          catalogueRequest={catalogueRequest}
          visit={visit}
          outcome={outcome}
          busy={busy}
          locale={locale}
          restoreToken={restore?.headers['x-csrf-token']}
          isCurrent={current}
          finalFocus={() => (current() ? (visibleSelectionLauncher(opener.current) ?? launcher.current) : false)}
          stateLabel={consolidationState}
          onOpenChange={(value) => {
            if (!locking.current && current()) setOpen(value);
          }}
          onQueryChange={(value) => {
            sequence.current++;
            setQuery(value);
            setCataloguePage(null);
          }}
          onSearch={() => void loadTargets({ query })}
          onMoreTargets={moreTargets}
          onRetryTargets={() => {
            if (catalogueRequest) void loadTargets(catalogueRequest);
          }}
          onRestartPrefix={() => void loadTargets({ query })}
          onTargetSelect={(label) => {
            if (current() && !busy) setTarget(label);
          }}
          onStart={() => startReview(false)}
          onRefreshReview={() => startReview(true)}
          onNextReview={() => {
            if (visit) void perform(() => visit.nextPage());
          }}
          onConfirm={() => {
            if (visit) void perform(() => visit.confirm());
          }}
          onApply={() => {
            if (visit) void perform(() => visit.apply());
          }}
          onCancel={() => {
            if (visit) void perform(() => visit.cancel());
          }}
          onReadResult={() => {
            if (visit) void perform(() => visit.readResult());
          }}
          onReplay={() => {
            if (visit) void perform(() => visit.recover());
          }}
          onRetryItem={(item) => {
            if (visit) void perform(() => visit.retry(item));
          }}
          onEdit={() => {
            if (!current() || locking.current || !visit || visit.confirmation || visit.hasRetainedCommand) return;
            endReview();
            setOpen(false);
          }}
          onReset={reset}
          onRestore={(index) => {
            if (visit && visitRef.current === visit && restore?.isCurrent())
              void perform(() => visit.restore(index, restoreSource));
          }}
        />
      ) : null}
    </ConsolidationSelection.Provider>
  );
}

/** Exhaustive native outcome labels, without turning a partial result into batch success. */
export function consolidationState(state: string): string {
  const labels: Record<string, () => string> = {
    movable: m.library_consolidation_movable,
    already_on_target: m.library_consolidation_already_on_target,
    missing: m.library_consolidation_missing,
    changed: m.library_consolidation_changed,
    inaccessible: m.library_consolidation_inaccessible,
    capacity_limited: m.library_consolidation_capacity,
    pending: m.library_consolidation_pending,
    processing: m.library_consolidation_processing,
    moved: m.library_consolidation_moved,
    target_applied_source_retained: m.library_consolidation_source_retained,
    active: m.library_consolidation_active,
    completed: m.library_consolidation_completed,
    cancelled: m.library_consolidation_cancelled,
  };
  return labels[state]?.() ?? state;
}
