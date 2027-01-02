import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { cursorPageNavigation, type CursorPage } from '../../search/visited-pages';
import { IdentifierDetail } from '../../resource-identifier';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { selectionGroups, selectionIdentity, type SelectionIdentityItem } from '../selection-identity';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { useId, useRef, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { m } from '../../paraglide/messages.js';
import { readSubjectLabelPage } from '../labels-actions';
import type { LibraryLabelSummary } from '../subject-labels.ts';
import { shelfHref } from '../shelf/shelf-params';
import type { ConsolidationResult, SelectedAssignment } from './client';
import type { ConsolidationVisit, SourceRestoration, VisitOutcome } from './visit';
import { ConsolidationImpactPreview, AssignmentDetail } from './impact-preview';

const control = 'ui-control h-auto max-w-full whitespace-normal';
type Catalogue = Awaited<ReturnType<typeof readSubjectLabelPage>>;
export type ConsolidationPicked = { selected: SelectedAssignment; title: string };
type LabelContext = { id: string; name: string; revision?: number };
type TargetRequest = { query: string; pages: CursorPage[] };
type ResultItem = ConsolidationResult['items'][number];

export type ConsolidationPanelProps = {
  open: boolean;
  source: LabelContext;
  target: LibraryLabelSummary | null;
  picked: readonly ConsolidationPicked[];
  visible: readonly SelectionIdentityItem[];
  query: string;
  cataloguePage: Catalogue | null;
  catalogueRequest: TargetRequest | null;
  visit: ConsolidationVisit | null;
  outcome: VisitOutcome | null;
  busy: boolean;
  locale: string;
  restoreToken: string | undefined;
  isCurrent(): boolean;
  finalFocus(): HTMLElement | false | null;
  stateLabel(state: string): string;
  onOpenChange(open: boolean): void;
  onQueryChange(query: string): void;
  onSearch(): void;
  onTargetPage(pages: CursorPage[]): void;
  onRetryTargets(): void;
  onRestartPrefix(): void;
  onTargetSelect(label: LibraryLabelSummary): void;
  onStart(): void;
  onRefreshReview(): void;
  onNextReview(): void;
  changed: boolean;
  moving: boolean;
  pausing: boolean;
  onMoveAll(): void;
  onPause(): void;
  onConfirm(): void;
  onApply(): void;
  onCancel(): void;
  onReadResult(): void;
  onReplay(): void;
  onRetryItem(item: number): void;
  onEdit(): void;
  onReset(): void;
  onRestore(item: number): void;
};

/** Stage presentation for the visit-local workspace. All commands and operands stay with its owner. */
export function ConsolidationPanel({
  open,
  source,
  target,
  picked,
  visible,
  query,
  cataloguePage,
  catalogueRequest,
  visit,
  outcome,
  busy,
  locale,
  restoreToken,
  isCurrent,
  finalFocus,
  stateLabel,
  onOpenChange,
  onQueryChange,
  onSearch,
  onTargetPage,
  onRetryTargets,
  onRestartPrefix,
  onTargetSelect,
  onStart,
  onRefreshReview,
  onNextReview,
  changed,
  moving,
  pausing,
  onMoveAll,
  onPause,
  onConfirm,
  onApply,
  onCancel,
  onReadResult,
  onReplay,
  onRetryItem,
  onEdit,
  onReset,
  onRestore,
}: ConsolidationPanelProps) {
  const result = visit?.result;
  const confirmation = visit?.confirmation;
  const evidence = visit?.review.evidence ?? [];
  const reviewItems = evidence.flatMap((page) => page.items);
  const ready = !!visit?.review.confirmation();
  const reviewNeedsRefresh = visit?.reviewNeedsRefresh ?? false;
  const stepNeedsRefresh = visit?.stepNeedsRefresh ?? false;
  const nextItem = visit?.hasRetainedCommand ? null : (visit?.nextItem ?? null);
  const remaining = visit?.remainingRun ?? 0;
  const nextDescription = useId();
  const finished = result && result.status !== 'active';
  const hasMoves = result?.items.some((item) => item.status === 'moved');
  const reviewedSource = evidence[0]?.sourceLabel;
  const reviewedTarget = evidence[0]?.targetLabel;
  const sourceName = reviewedSource?.name ?? source.name;
  const targetName = reviewedTarget?.name ?? target?.name ?? m.library_consolidation_target();
  const sourceId = reviewedSource?.id ?? source.id;
  const targetId = reviewedTarget?.id ?? target?.id;
  const selected = picked.map(
    ({ selected: { subjectId }, title }) =>
      visible.find((item) => item.subjectId === subjectId && item.title === title) ?? { subjectId, title },
  );
  const compared = [...visible, ...selected];
  const display = selectionIdentity(compared);
  const { names } = selectionGroups(compared);
  const workName = (subjectId: string) => {
    const title = selected.find((item) => item.subjectId === subjectId)?.title ?? m.library_subject_unavailable();
    const peers = names.get(subjectId);
    return peers ? title + ' · ' + shortenIdentifier(subjectId, peers) : title;
  };
  const titleFor = (subjectId: string) =>
    display(
      selected.find((item) => item.subjectId === subjectId) ?? { subjectId, title: m.library_subject_unavailable() },
    );

  return (
    <Dialog
      open={open}
      onOpenChange={(open) => {
        if (!busy && isCurrent()) onOpenChange(open);
      }}
    >
      <DialogContent
        showCloseButton={false}
        finalFocus={finalFocus}
        className="flex gap-0 max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] min-w-0 sm:max-w-3xl flex-col overflow-hidden p-0 sm:max-h-[calc(100dvh-2rem)]"
      >
        <div
          key={confirmation ? 'result' : visit ? 'review' : 'target'}
          className="min-h-0 space-y-4 overflow-y-auto px-4 py-4 [overflow-wrap:anywhere] sm:px-6"
        >
          <header className="space-y-2">
            <DialogTitle>
              {!visit
                ? m.library_consolidation_heading()
                : result
                  ? m.library_archive_results_step()
                  : m.library_consolidation_review()}
            </DialogTitle>
            <DialogDescription className="text-base font-medium text-foreground">
              {result ? (
                <a
                  className="border-b border-current"
                  href={shelfHref(locale, { label: sourceId })}
                  target="_blank"
                  rel="noopener"
                >
                  {sourceName}
                </a>
              ) : (
                sourceName
              )}{' '}
              →{' '}
              {result && targetId ? (
                <a
                  className="border-b border-current"
                  aria-label={m.library_consolidation_destination({ name: targetName })}
                  href={shelfHref(locale, { label: targetId })}
                  target="_blank"
                  rel="noopener"
                >
                  {targetName}
                </a>
              ) : (
                targetName
              )}
            </DialogDescription>
            {!visit ? <p className="text-sm text-muted-foreground">{m.library_consolidation_meaning()}</p> : null}
          </header>
          {!visit ? (
            <div className="grid gap-5 sm:grid-cols-2">
              <section aria-label={m.library_consolidation_target()} className="min-w-0 space-y-3">
                <form
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    onSearch();
                  }}
                >
                  <label className="min-w-0 flex-1 space-y-1">
                    <span className="text-sm">{m.library_labels_prefix()}</span>
                    <Input
                      value={query}
                      maxLength={4096}
                      disabled={busy}
                      onChange={(event) => onQueryChange(event.target.value)}
                    />
                  </label>
                  <Button className={control} type="submit" disabled={busy}>
                    {m.library_consolidation_search()}
                  </Button>
                </form>
                {cataloguePage?.state === 'loaded' ? (
                  <>
                    <fieldset className="min-w-0 divide-y">
                      <legend className="sr-only">{m.library_consolidation_target()}</legend>
                      {cataloguePage.labels
                        .filter((label) => label.id !== source.id)
                        .map((label) => (
                          <label
                            key={label.id}
                            className="flex min-h-11 min-w-0 items-center gap-3 rounded px-2 py-2 hover:bg-muted/50"
                          >
                            <input
                              type="radio"
                              name="consolidation-target"
                              checked={target?.id === label.id}
                              disabled={busy}
                              onChange={() => {
                                if (isCurrent() && !busy) onTargetSelect(label);
                              }}
                            />
                            <span className="min-w-0">
                              <span className="h-auto block break-words">{label.name}</span>
                            </span>
                          </label>
                        ))}
                    </fieldset>
                    {!cataloguePage.labels.some((label) => label.id !== source.id) ? (
                      <p role="status">{m.library_consolidation_no_targets()}</p>
                    ) : null}
                    {catalogueRequest && (
                      <VisitedPageNavigation
                        section={m.library_consolidation_target()}
                        busy={busy}
                        {...cursorPageNavigation(catalogueRequest.pages, cataloguePage.next, onTargetPage)}
                      />
                    )}
                  </>
                ) : cataloguePage ? (
                  <div role="alert" className="space-y-2 rounded-md border p-3">
                    <p>
                      {cataloguePage.state === 'closed'
                        ? m.library_subject_label_closed()
                        : m.library_labels_unavailable()}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        className={control}
                        variant="outline"
                        disabled={busy || !catalogueRequest}
                        onClick={onRetryTargets}
                      >
                        {m.subject_view_retry()}
                      </Button>
                      <Button className={control} variant="outline" disabled={busy} onClick={onRestartPrefix}>
                        {m.library_consolidation_restart_prefix()}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </section>
              <SelectedAssignments picked={picked} titleFor={titleFor} />
            </div>
          ) : (
            <>
              {!confirmation ? (
                <p role="status">
                  {m.library_consolidation_reviewed({ count: visit.review.reviewed, total: visit.review.total })}
                </p>
              ) : (
                <p role="status">{stateLabel(result?.status ?? 'active')}</p>
              )}
              {confirmation && !finished ? (
                <p className="text-sm">
                  {m.library_consolidation_expiry({ time: new Date(confirmation.expiresAt).toLocaleString(locale) })}
                </p>
              ) : null}
              {visit.review.complete && !ready && !confirmation ? (
                <p role="alert" className="border-l-2 border-foreground pl-3 font-medium">
                  {m.library_consolidation_blocked()}
                </p>
              ) : null}
              {!result ? (
                <ConsolidationImpactPreview
                  items={reviewItems}
                  titleFor={titleFor}
                  sourceName={sourceName}
                  targetName={targetName}
                  stateLabel={stateLabel}
                />
              ) : null}

              {result ? (
                <>
                  {finished && hasMoves && restoreToken ? (
                    <p className="text-sm text-muted-foreground">{m.library_consolidation_restore_visit()}</p>
                  ) : null}
                  <ol role="list">
                    {result.items.map((item, index) => (
                      <ResultAssignment
                        key={item.item}
                        workName={item.selected ? workName(item.selected.subjectId) : m.library_subject_unavailable()}
                        item={item}
                        title={item.selected ? titleFor(item.selected.subjectId) : m.library_subject_unavailable()}
                        sourceName={sourceName}
                        targetName={targetName}
                        stateLabel={stateLabel}
                        busy={busy}
                        hasRetainedCommand={visit.hasRetainedCommand}
                        locale={locale}
                        restoreToken={restoreToken}
                        restoration={visit.restoration(index)}
                        onRetryItem={onRetryItem}
                        onRestore={onRestore}
                      />
                    ))}
                  </ol>
                </>
              ) : null}

              {stepNeedsRefresh ? null : !confirmation &&
                !visit.hasRetainedCommand &&
                (outcome === 'unknown' || outcome === 'rejected') ? (
                <p role="alert">{reviewNeedsRefresh ? m.library_consolidation_changed() : m.error_message()}</p>
              ) : confirmation && !visit.hasRetainedCommand && (outcome === 'rejected' || outcome === 'unknown') ? (
                <p role="alert">{m.library_consolidation_result_unavailable()}</p>
              ) : (
                <>
                  {outcome === 'unknown' ? <p role="alert">{m.library_consolidation_unknown()}</p> : null}
                  {outcome === 'rejected' ? (
                    <p role="alert">
                      {reviewNeedsRefresh ? m.library_consolidation_changed() : m.library_consolidation_rejected()}{' '}
                      {visit.rejection?.code ? <code>{visit.rejection.code}</code> : null}
                    </p>
                  ) : null}
                </>
              )}
            </>
          )}
          {busy && !result?.items.some((item) => visit?.restoration(item.item)?.state === 'working') ? (
            <p role="status">{m.library_consolidation_working()}</p>
          ) : null}
        </div>

        <footer className="max-h-[35dvh] shrink-0 overflow-y-auto border-t px-4 py-3 sm:px-6">
          {changed && !stepNeedsRefresh && !busy && !finished && (
            <p role="status" className="mb-2 text-sm">
              {m.library_consolidation_changed()}
            </p>
          )}
          {stepNeedsRefresh && !moving ? (
            <p className="mb-3 text-sm font-medium" role="alert">
              {visit?.stepRefreshFailed && !busy
                ? m.library_consolidation_result_unavailable()
                : m.library_consolidation_step_changed()}
            </p>
          ) : null}
          {confirmation && nextItem !== null && reviewItems[nextItem] ? (
            <p className="mb-2 flex min-w-0 items-baseline gap-2 text-sm" id={nextDescription} aria-live="polite">
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {nextItem + 1} / {confirmation.itemCount}
              </span>
              <bdi className="min-w-0 font-medium wrap-anywhere">
                {workName(reviewItems[nextItem].selected.subjectId)}
              </bdi>
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            {visit?.hasRetainedCommand && !reviewNeedsRefresh && !stepNeedsRefresh ? (
              <Button className={control} disabled={busy} onClick={onReplay}>
                {m.library_consolidation_replay()}
              </Button>
            ) : null}
            {moving ? (
              <Button className={control} disabled={pausing} onClick={onPause}>
                {m.library_consolidation_pause()}
              </Button>
            ) : !visit ? (
              <Button className={control} disabled={!target || !picked.length || busy} onClick={onStart}>
                {m.library_consolidation_review()}
              </Button>
            ) : !confirmation ? (
              reviewNeedsRefresh ? (
                <Button className={control} disabled={busy} onClick={onRefreshReview}>
                  {m.library_consolidation_review()}
                </Button>
              ) : visit.hasRetainedCommand || (visit.review.complete && !ready) ? null : visit.review.complete ? (
                <>
                  <Button className={control} disabled={busy} onClick={onMoveAll}>
                    {m.library_consolidation_move_all({ count: visit.review.total })}
                  </Button>
                  {visit.review.total > 1 && (
                    <Button className={control} variant="outline" disabled={busy} onClick={onConfirm}>
                      {m.library_consolidation_confirm()}
                    </Button>
                  )}
                </>
              ) : !busy && outcome !== 'accepted' ? (
                <Button className={control} onClick={onNextReview}>
                  {m.subject_view_retry()}
                </Button>
              ) : null
            ) : (
              <>
                {!finished && !stepNeedsRefresh ? (
                  <>
                    {remaining > 1 && (
                      <Button className={control} disabled={busy} onClick={onMoveAll}>
                        {m.library_consolidation_move_all({ count: remaining })}
                      </Button>
                    )}
                    <Button
                      className={control}
                      variant={remaining > 1 ? 'outline' : 'default'}
                      aria-describedby={nextItem === null ? undefined : nextDescription}
                      disabled={busy || nextItem === null}
                      onClick={onApply}
                    >
                      {m.library_consolidation_apply()}
                    </Button>
                    <Button
                      className={control}
                      variant="outline"
                      disabled={busy || visit.hasRetainedCommand}
                      onClick={onCancel}
                    >
                      {m.library_consolidation_cancel()}
                    </Button>
                  </>
                ) : null}
                <Button
                  className={control}
                  variant={stepNeedsRefresh ? 'default' : 'outline'}
                  disabled={busy}
                  onClick={onReadResult}
                >
                  {m.library_consolidation_result()}
                </Button>
              </>
            )}
            {visit && !confirmation && !visit.hasRetainedCommand ? (
              <Button className={control} variant="outline" disabled={busy} onClick={onEdit}>
                {m.library_consolidation_edit()}
              </Button>
            ) : null}
            {finished ? (
              <Button className={control} variant="outline" disabled={busy} onClick={onReset}>
                {m.library_consolidation_discard()}
              </Button>
            ) : null}
            <Button className={control} variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              {finished ? m.library_selection_review_close() : m.library_entry_reading_close()}
            </Button>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

function SelectedAssignments({
  picked,
  titleFor,
}: {
  picked: readonly ConsolidationPicked[];
  titleFor(subjectId: string): ReactNode;
}) {
  return (
    <section className="min-w-0 space-y-2">
      <h3 className="font-medium">{m.library_consolidation_limit({ count: picked.length })}</h3>
      <ol role="list" className="divide-y divide-border">
        {picked.map((item) => (
          <li key={item.selected.assignmentId} className="min-w-0 py-2">
            {titleFor(item.selected.subjectId)}
          </li>
        ))}
      </ol>
    </section>
  );
}

function partialMoveTarget(target: string, unchanged: ResultItem['targetUnchanged']) {
  if (unchanged === true) return m.library_consolidation_target_existing({ target });
  if (unchanged === false) return m.library_consolidation_target_added({ target });
  return m.library_consolidation_target_confirmed({ target });
}

function ResultAssignment({
  item,
  workName,
  title,
  sourceName,
  targetName,
  stateLabel,
  busy,
  hasRetainedCommand,
  restoreToken,
  restoration,
  locale,
  onRetryItem,
  onRestore,
}: {
  item: ResultItem;
  workName: string;
  title: ReactNode;
  sourceName: string;
  targetName: string;
  stateLabel(state: string): string;
  busy: boolean;
  hasRetainedCommand: boolean;
  restoreToken: string | undefined;
  restoration: SourceRestoration | null;
  locale: string;
  onRetryItem(item: number): void;
  onRestore(item: number): void;
}) {
  return (
    <li data-consolidation-result={item.status} className="min-w-0 border-t border-border py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="h-auto break-words font-medium">{title}</span>
        <span className="text-sm">{stateLabel(item.status)}</span>
      </div>
      {item.status === 'target_applied_source_retained' ? (
        <div className="mt-2 text-sm">
          <p>{partialMoveTarget(targetName, item.targetUnchanged)}</p>
          <p>{m.library_consolidation_source_not_removed({ source: sourceName })}</p>
        </div>
      ) : item.targetUnchanged ? (
        <p className="mt-2 text-sm">{m.library_consolidation_target_unchanged()}</p>
      ) : null}
      {item.status === 'processing' ? (
        <Button className={control} disabled={busy || hasRetainedCommand} onClick={() => onRetryItem(item.item)}>
          {m.library_consolidation_retry()}
        </Button>
      ) : null}
      {item.status === 'moved' ? (
        <RestoreAssignment
          workName={workName}
          sourceName={sourceName}
          targetName={targetName}
          locale={locale}
          busy={busy}
          restoration={restoration}
          restoreToken={restoreToken}
          onRestore={() => onRestore(item.item)}
        />
      ) : null}
      <details className="text-sm">
        <LibraryDisclosureSummary className="min-h-10 py-2">{m.subject_details()}</LibraryDisclosureSummary>
        <dl className="grid min-w-0 gap-x-4 gap-y-2 rounded bg-muted/50 p-3 sm:grid-cols-2">
          {item.selected && (
            <>
              <IdentifierDetail label={m.draft_preview_subject_id()} value={item.selected.subjectId} />
              <AssignmentDetail
                label={sourceName}
                assignment={{ id: item.selected.assignmentId, revision: item.selected.revision }}
              />
            </>
          )}
          {item.targetAssignment && <AssignmentDetail label={targetName} assignment={item.targetAssignment} />}
          {item.sourceUnassignRevision !== undefined && (
            <div className="min-w-0">
              <dt className="text-muted-foreground">{m.library_subject_label_undo()}</dt>
              <dd>{m.library_collection_metadata_history_revision({ revision: item.sourceUnassignRevision })}</dd>
            </div>
          )}
        </dl>
      </details>
    </li>
  );
}

function RestoreAssignment({
  workName,
  sourceName,
  targetName,
  busy,
  locale,
  restoration,
  restoreToken,
  onRestore,
}: {
  workName: string;
  sourceName: string;
  targetName: string;
  busy: boolean;
  locale: string;
  restoration: SourceRestoration | null;
  restoreToken: string | undefined;
  onRestore(): void;
}) {
  const descriptionId = useId();
  const feedback = useRef<HTMLDivElement>(null);
  const state = restoration?.state;
  const action =
    restoration &&
    restoreToken &&
    (state === 'ready' || state === 'unknown' || state === 'restore-capacity' || state === 'working')
      ? restoration.input
      : null;
  const actionLabel =
    state === 'unknown' ? m.library_consolidation_replay() : m.library_consolidation_restore({ source: sourceName });
  const message = () => {
    switch (state) {
      case 'restored':
        return m.library_consolidation_restored({ source: sourceName });
      case 'restore-expired':
        return m.library_consolidation_restore_ended({ source: sourceName });
      case 'restore-stale':
        return m.library_consolidation_restore_changed({ source: sourceName });
      case 'restore-occupied':
        return m.library_subject_label_restore_occupied();
      case 'restore-capacity':
        return m.library_subject_label_restore_capacity();
      case 'closed':
        return m.library_subject_label_closed();
      case 'signed-out':
        return m.library_sign_in();
      case 'working':
        return m.library_consolidation_working();
      case 'unknown':
        return m.library_consolidation_restore_unknown({ source: sourceName });
      default:
        return action ? null : m.library_consolidation_restore_unavailable({ source: sourceName });
    }
  };
  return (
    <div className="mt-2 space-y-2 text-sm">
      <div
        id={descriptionId}
        ref={feedback}
        tabIndex={-1}
        role="status"
        aria-atomic="true"
        className="rounded-sm focus-visible:outline-2"
      >
        <span className="font-medium">{message()}</span> {m.library_consolidation_keep_target({ target: targetName })}{' '}
        {action ? <span className="text-muted-foreground">{m.library_consolidation_undo_hint()}</span> : null}
      </div>
      {action ? (
        <form
          method="post"
          action={shelfHref(locale, { label: action.labelId })}
          onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            feedback.current?.focus();
            onRestore();
          }}
        >
          <input type="hidden" name="intent" value={action.intent} />
          <input type="hidden" name="subjectId" value={action.subjectId} />
          <input type="hidden" name="labelId" value={action.labelId} />
          <input type="hidden" name="assignmentId" value={action.assignmentId} />
          <input type="hidden" name="revision" value={action.revision} />
          <input type="hidden" name="idempotencyKey" value={action.idempotencyKey} />
          <input type="hidden" name="csrf_token" value={restoreToken} />
          <Button
            type="submit"
            variant="outline"
            className={control}
            disabled={busy}
            aria-label={actionLabel + ' · ' + workName}
            aria-describedby={descriptionId}
          >
            <span className="wrap-anywhere">{actionLabel}</span>
          </Button>
        </form>
      ) : null}
    </div>
  );
}
