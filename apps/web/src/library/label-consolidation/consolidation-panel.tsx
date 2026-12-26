import { IdentifierDetail } from '../../resource-identifier';
import { selectionIdentity, type SelectionIdentityItem } from '../selection-identity';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import type { FormEvent, ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { m } from '../../paraglide/messages.js';
import { readSubjectLabelPage } from '../labels-actions';
import type { LibraryLabelSummary } from '../subject-labels.ts';
import { shelfHref } from '../shelf-params';
import type { ConsolidationResult, SelectedAssignment } from './client';
import type { ConsolidationVisit, VisitOutcome } from './visit';
import { ConsolidationImpactPreview, AssignmentDetail } from './impact-preview';

const control = 'ui-control h-auto max-w-full whitespace-normal';
type Catalogue = Awaited<ReturnType<typeof readSubjectLabelPage>>;
export type ConsolidationPicked = { selected: SelectedAssignment; title: string };
type LabelContext = { id: string; name: string; revision?: number };
type TargetRequest = { query: string; cursor?: string };
type ResultItem = ConsolidationResult['items'][number];

export type ConsolidationPanelProps = {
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
  canUndo(): boolean;
  csrfToken(): string;
  isCurrent(): boolean;
  finalFocus(): HTMLElement | false | null;
  stateLabel(state: string): string;
  undoKey(item: ResultItem): string;
  onOpenChange(open: boolean): void;
  onQueryChange(query: string): void;
  onSearch(): void;
  onMoreTargets(): void;
  onRetryTargets(): void;
  onRestartPrefix(): void;
  onTargetSelect(label: LibraryLabelSummary): void;
  onStart(): void;
  onRefreshReview(): void;
  onNextReview(): void;
  onConfirm(): void;
  onApply(): void;
  onCancel(): void;
  onReadResult(): void;
  onReplay(): void;
  onRetryItem(item: number): void;
  onReset(): void;
  onUndoSubmit(event: FormEvent<HTMLFormElement>): void;
};

/** Stage presentation for the visit-local workspace. All commands and operands stay with its owner. */
export function ConsolidationPanel({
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
  canUndo,
  csrfToken,
  isCurrent,
  finalFocus,
  stateLabel,
  undoKey,
  onOpenChange,
  onQueryChange,
  onSearch,
  onMoreTargets,
  onRetryTargets,
  onRestartPrefix,
  onTargetSelect,
  onStart,
  onRefreshReview,
  onNextReview,
  onConfirm,
  onApply,
  onCancel,
  onReadResult,
  onReplay,
  onRetryItem,
  onReset,
  onUndoSubmit,
}: ConsolidationPanelProps) {
  const result = visit?.result;
  const confirmation = visit?.confirmation;
  const evidence = visit?.review.evidence ?? [];
  const reviewItems = evidence.flatMap((page) => page.items);
  const ready = !!visit?.review.confirmation();
  const reviewNeedsRefresh = visit?.reviewNeedsRefresh ?? false;
  const finished = result && result.status !== 'active';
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
  const display = selectionIdentity([...visible, ...selected]);
  const titleFor = (subjectId: string) =>
    display(
      selected.find((item) => item.subjectId === subjectId) ?? { subjectId, title: m.library_subject_unavailable() },
    );

  return (
    <Dialog
      open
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
                    {cataloguePage.next ? (
                      <div className="border-t pt-3">
                        <Button
                          className={control}
                          variant="outline"
                          disabled={busy || !catalogueRequest}
                          onClick={onMoreTargets}
                        >
                          {m.library_more()}
                        </Button>
                      </div>
                    ) : null}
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
                <ResultAssignments
                  items={result.items}
                  titleFor={titleFor}
                  sourceName={sourceName}
                  targetName={targetName}
                  stateLabel={stateLabel}
                  busy={busy}
                  hasRetainedCommand={visit.hasRetainedCommand}
                  canUndo={canUndo}
                  csrfToken={csrfToken}
                  isCurrent={isCurrent}
                  locale={locale}
                  sourceLabelId={result.sourceLabelId}
                  undoKey={undoKey}
                  onRetryItem={onRetryItem}
                  onUndoSubmit={onUndoSubmit}
                />
              ) : null}

              {outcome === 'unknown' ? <p role="alert">{m.library_consolidation_unknown()}</p> : null}
              {outcome === 'rejected' ? (
                <p role="alert">
                  {reviewNeedsRefresh ? m.library_consolidation_changed() : m.library_consolidation_rejected()}{' '}
                  {visit.rejection?.code ? <code>{visit.rejection.code}</code> : null}
                </p>
              ) : null}
            </>
          )}
          {busy ? <p role="status">{m.library_consolidation_working()}</p> : null}
        </div>

        <footer className="max-h-[35dvh] shrink-0 overflow-y-auto border-t px-4 py-3 sm:px-6">
          <div className="flex flex-wrap justify-end gap-2">
            {visit?.hasRetainedCommand && !reviewNeedsRefresh ? (
              <Button className={control} disabled={busy} onClick={onReplay}>
                {m.library_consolidation_replay()}
              </Button>
            ) : null}
            {!visit ? (
              <Button className={control} disabled={!target || !picked.length || busy} onClick={onStart}>
                {m.library_consolidation_review()}
              </Button>
            ) : !confirmation ? (
              reviewNeedsRefresh ? (
                <Button className={control} disabled={busy} onClick={onRefreshReview}>
                  {m.library_consolidation_review()}
                </Button>
              ) : visit.hasRetainedCommand || (visit.review.complete && !ready) ? null : visit.review.complete ? (
                <Button className={control} disabled={busy} onClick={onConfirm}>
                  {m.library_consolidation_confirm()}
                </Button>
              ) : (
                <Button className={control} disabled={busy} onClick={onNextReview}>
                  {m.library_consolidation_next_review()}
                </Button>
              )
            ) : (
              <>
                {!finished ? (
                  <>
                    <Button className={control} disabled={busy || visit.hasRetainedCommand} onClick={onApply}>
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
                <Button className={control} variant="outline" disabled={busy} onClick={onReadResult}>
                  {m.library_consolidation_result()}
                </Button>
              </>
            )}
            {visit && (!confirmation || finished || outcome === 'rejected') ? (
              <Button className={control} variant="outline" disabled={busy} onClick={onReset}>
                {m.library_consolidation_new_review()}
              </Button>
            ) : null}
            <Button className={control} variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              {m.library_selection_review_close()}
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

function ResultAssignments({
  items,
  titleFor,
  sourceName,
  targetName,
  stateLabel,
  busy,
  hasRetainedCommand,
  canUndo,
  csrfToken,
  isCurrent,
  locale,
  sourceLabelId,
  undoKey,
  onRetryItem,
  onUndoSubmit,
}: {
  items: readonly ResultItem[];
  titleFor(subjectId: string): ReactNode;
  sourceName: string;
  targetName: string;
  stateLabel(state: string): string;
  busy: boolean;
  hasRetainedCommand: boolean;
  canUndo(): boolean;
  csrfToken(): string;
  isCurrent(): boolean;
  locale: string;
  sourceLabelId: string;
  undoKey(item: ResultItem): string;
  onRetryItem(item: number): void;
  onUndoSubmit(event: FormEvent<HTMLFormElement>): void;
}) {
  return (
    <ol>
      {items.map((item) => (
        <ResultAssignment
          key={item.item}
          item={item}
          title={item.selected ? titleFor(item.selected.subjectId) : m.library_subject_unavailable()}
          sourceName={sourceName}
          targetName={targetName}
          stateLabel={stateLabel}
          busy={busy}
          hasRetainedCommand={hasRetainedCommand}
          canUndo={canUndo}
          csrfToken={csrfToken}
          isCurrent={isCurrent}
          locale={locale}
          sourceLabelId={sourceLabelId}
          undoKey={undoKey(item)}
          onRetryItem={onRetryItem}
          onUndoSubmit={onUndoSubmit}
        />
      ))}
    </ol>
  );
}

function ResultAssignment({
  item,
  title,
  sourceName,
  targetName,
  stateLabel,
  busy,
  hasRetainedCommand,
  canUndo,
  csrfToken,
  isCurrent,
  locale,
  sourceLabelId,
  undoKey,
  onRetryItem,
  onUndoSubmit,
}: {
  item: ResultItem;
  title: ReactNode;
  sourceName: string;
  targetName: string;
  stateLabel(state: string): string;
  busy: boolean;
  hasRetainedCommand: boolean;
  canUndo(): boolean;
  csrfToken(): string;
  isCurrent(): boolean;
  locale: string;
  sourceLabelId: string;
  undoKey: string;
  onRetryItem(item: number): void;
  onUndoSubmit(event: FormEvent<HTMLFormElement>): void;
}) {
  return (
    <li data-consolidation-result={item.status} className="min-w-0 border-t border-border py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <span className="h-auto break-words font-medium">{title}</span>
        <span className="text-sm">{stateLabel(item.status)}</span>
      </div>
      {item.targetUnchanged ? <p className="mt-2 text-sm">{m.library_consolidation_target_unchanged()}</p> : null}
      {item.status === 'processing' ? (
        <Button className={control} disabled={busy || hasRetainedCommand} onClick={() => onRetryItem(item.item)}>
          {m.library_consolidation_retry()}
        </Button>
      ) : null}
      <details className="text-sm">
        <LibraryDisclosureSummary className="min-h-10 py-2">
          {item.sourceUnassignRevision !== undefined
            ? m.subject_details() + ' · ' + m.library_subject_label_undo()
            : m.subject_details()}
        </LibraryDisclosureSummary>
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

        {item.selected && item.sourceUnassignRevision !== undefined ? (
          <form method="post" action={shelfHref(locale, { label: sourceLabelId })} onSubmit={onUndoSubmit}>
            <p className="mb-2 text-sm text-muted-foreground">{m.library_consolidation_undo_hint()}</p>
            <input type="hidden" name="intent" value="restore" />
            <input type="hidden" name="subjectId" value={item.selected.subjectId} />
            <input type="hidden" name="labelId" value={sourceLabelId} />
            <input type="hidden" name="assignmentId" value={item.selected.assignmentId} />
            <input type="hidden" name="revision" value={item.sourceUnassignRevision} />
            <input type="hidden" name="idempotencyKey" value={undoKey} />
            <input type="hidden" name="csrf_token" value={csrfToken()} />
            <Button className={control} type="submit" variant="outline" disabled={busy || !canUndo() || !isCurrent()}>
              {m.library_subject_label_undo()}
            </Button>
          </form>
        ) : null}
      </details>
    </li>
  );
}
