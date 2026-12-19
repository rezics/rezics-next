import { useId, useSyncExternalStore, type ReactNode } from 'react';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { createReportsBulkAction, type ReportsBulkAction, type BulkItem } from '../reports-bulk-action';
import {
  ReportsBulkControls,
  ReportsBulkRefreshFailure,
  reportReviewDepartureMessages,
  reportReviewNavigationContext,
} from '../reports-bulk-controls';
import type { ReportQueueAction } from '../reports-view-action';
import type { Report } from '../reports-read';
import { m } from '../../paraglide/messages.js';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../../threads/authoring-departure';
import { workbenchScope, type WorkbenchSearch } from '../workbench-queue/scope';

export function createWorkbenchSelection(
  reports: readonly Report[],
  search: WorkbenchSearch,
  isCurrent: () => boolean,
): ReportsBulkAction {
  // Keep original row numbers, including gaps left by ineligible reports.
  const submitted = workbenchScope(search).kind === 'board' && search.queue === 'reports' && !search.history;
  return createReportsBulkAction(submitted ? reports : [], isCurrent);
}

export function WorkbenchSelection({
  controller,
  boardId,
  onAction,
  onRefresh,
}: {
  controller: ReportsBulkAction;
  boardId: string;
  onAction: ReportQueueAction;
  onRefresh?: () => Promise<void>;
}) {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useAuthoringDeparture(
    controller.needsDecision,
    controller.unresolved,
    JSON.stringify(snapshot),
    undefined,
    () => controller.leave(),
    undefined,
    reportReviewDepartureMessages(),
    reportReviewNavigationContext,
  );
  if (snapshot.retired && !snapshot.items.length) return null;
  const reviewContext =
    snapshot.phase === 'review'
      ? m.moderation_workbench_selection_identity({ board: boardId, reports: snapshot.selected.join(', ') })
      : undefined;
  return (
    <ReportsBulkControls
      controller={controller}
      snapshot={snapshot}
      onAction={onAction}
      {...(reviewContext ? { reviewContext } : {})}
      {...(onRefresh ? { onRefresh } : {})}
    />
  );
}

export function WorkbenchSelectionRefreshFailure({ items }: { items: readonly BulkItem[] }) {
  return <ReportsBulkRefreshFailure items={items} />;
}

export function WorkbenchReportSelect({
  controller,
  reportId,
  number,
}: {
  controller: ReportsBulkAction;
  reportId: string;
  number: number;
}) {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const id = useId();
  const selectable = controller.selectable(reportId);
  if (!selectable && !snapshot.selected.includes(reportId)) return null;
  return (
    <Field orientation="horizontal" className="w-fit max-w-full sm:ms-auto" data-disabled={!selectable}>
      <Checkbox
        id={id}
        checked={snapshot.selected.includes(reportId)}
        disabled={!selectable}
        onCheckedChange={() => controller.toggle(reportId)}
      />
      <FieldLabel htmlFor={id}>{m.moderation_bulk_select_report({ number })}</FieldLabel>
    </Field>
  );
}

export function WorkbenchSelectionBoundary({ children }: { children: ReactNode }) {
  return (
    <AuthoringDepartureBoundary sessionBound={false} navigationContext={reportReviewNavigationContext}>
      {children}
    </AuthoringDepartureBoundary>
  );
}
