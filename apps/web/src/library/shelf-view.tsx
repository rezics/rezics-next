import { SelectedEntryCorrection, useSelectedEntryCorrectionAccess } from './selected-entry-correction/view';
import { useReceivedAssignmentReading } from './received-label-assignment-reading/use-reading';
import { useConsolidationSelection } from './label-consolidation/selection';
import { ShelfWorkContextView } from './shelf-work-context/view';
import { currentShelfWorkContext } from './shelf-work-context/context';
import { Exposure, useOperation } from '../kernel/exposure';
import { EntryRemoveForm } from './entry-undo';
import { CoverCard, CoverGrid, type CoverDensity } from '@rezics/ui/cover-card';
import { ProgressRow } from '@rezics/ui/progress-row';
import { Tombstone } from '@rezics/ui/tombstone';
import { ItemMenu, ItemMenuTriggerSlot, type ItemMenuEntry } from '@rezics/ui/item-menu';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { RelativeTime } from '@rezics/ui/relative-time';
import { ShelfList, ShelfListRow, type ShelfSelectionProps } from '@rezics/ui/shelf-list';
import { ShelfTable, type ShelfColumn, type ShelfTableRow } from '@rezics/ui/shelf-table';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { SelectionBar as SharedSelectionBar } from '@rezics/ui/selection-bar';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { EllipsisIcon, ListChecksIcon } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { subjectHref } from '../subject/subject-href';
import { libraryEntryStateWrite, type LibraryEntryStateRead, type PersonalLibraryEntry } from './entries-read';
import { libraryEntryTitle } from './entry-title';
import { coverSubject } from './subject-row';
import { displayLibraryTitle } from './title';
import { shelfProgress } from './progress-label';
import {
  shelfColumnIds,
  shelfColumns,
  shelfHref,
  shelfSort,
  type ShelfDisplay,
  type ShelfLayout,
  type ShelfSize,
  type ShelfSort,
  type ShelfSearch,
} from './shelf-params';
import { shelfColumnLabel } from './shelf-columns';
import {
  shelfMutationLease,
  useHydrated,
  useShelfRows,
  type ShelfFailure,
  type ShelfRow,
  type ShelfMutationLease,
} from './shelf-rows';
import { ShelfLabelAction, ShelfLabelOutcomes } from './shelf-labels';
import { useBulkLibraryRemoval } from './bulk-library-removal-controller';
import { BulkLibraryRemovalAction, BulkLibraryRemovalReviewView } from './bulk-library-removal-view';
import { useSession } from '../session';
import { selectableEntry, shelfSelectionLimit, type ShelfRemovalIdentity } from './shelf-selection';
import type { LibrarySubject } from './reads';
import type { LabelShelfEntry } from './label-shelf-read';
import { SelectionReviewView, SelectionReviewList, type SelectionReviewItem } from './selection-review-view';
import { OperationDetailsLink } from './bulk-operation-presentation';
import { hasOutstandingTargets, selectionReviewSignature, selectionResultState } from './selection-review';
import { SelectionResultView } from './selection-result-view';
import { useReceivedEntryReading } from './received-entry-reading/use-reading';
import { LibraryOwnScore, type LibraryScoreQuestion, type LibraryViewerFacts } from './score';
import { ShelfSelectionControl } from './shelf-selection-control';

export function stateLabel(state: LibraryEntryStateRead, label?: string): string | undefined {
  return state ? (label ?? m.library_other()) : undefined;
}
function failureText(reason: ShelfFailure): string {
  if (reason === 'closed') return m.platform_closed_message();
  if (reason === 'denied') return m.library_sort_denied();
  if (reason === 'signed-out') return m.library_sign_in();
  if (reason === 'unsupported_library_profile') return m.library_entry_profile_unsupported();
  return m.error_message();
}
const densities: Record<ShelfSize, CoverDensity> = { s: 'small', m: 'medium', l: 'large' };
const compactTableQuery = '(width < 40rem)';
function subscribeToCompactTable(onChange: () => void) {
  const query = window.matchMedia?.(compactTableQuery);
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
}
const isCompactTable = () => window.matchMedia?.(compactTableQuery)?.matches ?? false;
const serverTable = () => false;
function entryProgress(entry: PersonalLibraryEntry | LabelShelfEntry, locale: string) {
  return shelfProgress(entry.activeProgressSession, locale);
}
function titleOf(entry: Pick<PersonalLibraryEntry, 'subject'>, locale: string) {
  return entry.subject
    ? displayLibraryTitle(entry.subject.label, locale)
    : { text: m.library_subject_unavailable(), lang: undefined };
}
export function shelfCover(subject: LibrarySubject | null) {
  return {
    subject: coverSubject(subject),
    cover: subject?.cover ?? null,
    src: coverSrc,
    labels: {
      withheld: m.thread_cover_withheld(),
      reveal: m.thread_cover_reveal(),
      credit: m.thread_cover_credit(),
      via: m.thread_cover_via(),
    },
  };
}
function coverOf(entry: PersonalLibraryEntry) {
  return shelfCover(entry.subject);
}
type Controls = ReturnType<typeof useShelfRows> & {
  locale: string;
  hydrated: boolean;
  managementAdmitted: boolean;
  selecting: boolean;
  toggleSelection: () => void;
  correctionAvailable: boolean;
  sort?: ShelfSort;
  filterSort?: ShelfSort & { titlePrefix?: string };
  type?: string;
  layout: ShelfLayout;
  size: ShelfSize;
  columns?: string;
  scoreQuestion?: LibraryScoreQuestion;
  viewerFacts?: LibraryViewerFacts;
  readEntry: (row: ShelfRow) => ReactNode;
};
function hrefOf(entry: Pick<PersonalLibraryEntry, 'subject'>, locale: string): string {
  return entry.subject
    ? subjectHref({ id: entry.subject.id, label: titleOf(entry, locale).text }, locale).href
    : `/${locale}/library`;
}
function stateHref(state: LibraryEntryStateRead, locale: string, controls: Controls) {
  const writable = libraryEntryStateWrite(state);
  return writable
    ? shelfHref(locale, {
        ...(controls.type ? { type: controls.type } : {}),
        state: writable,
        ...controls.filterSort,
        layout: controls.layout,
        size: controls.size,
        ...(controls.columns ? { columns: controls.columns } : {}),
      })
    : undefined;
}
function EntryMenu({
  row,
  controls,
  trigger,
  triggerSlot,
  children,
}: {
  row: ShelfRow;
  controls: Controls;
  trigger: { className?: string; variant: 'secondary' | 'ghost' };
  triggerSlot?: boolean;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const deleteAdmitted = useOperation('library_entry.delete');
  const progressAdmitted = useOperation('progress_session.list');
  const { entry } = row;
  const title = titleOf(entry, controls.locale).text;
  const subjectId = entry.subject?.id;
  const entries: ItemMenuEntry[] = [];
  if (
    controls.writeAdmitted &&
    entry.audience === 'private' &&
    entry.stateOptions?.length &&
    !row.unknownIntent &&
    !row.unknownLabelIntent &&
    !row.unknownRemove
  ) {
    entries.push({
      type: 'submenu',
      label: [m.library_menu_status(), m.library_visibility_private()].join(' · '),
      entries: [
        {
          type: 'radio',
          label: m.library_menu_status(),
          value: entry.state,
          options: entry.stateOptions.map(({ id, label }) => ({ value: id, label: label.text })),
          onValueChange: (value) => void controls.changeState(entry.subjectId, value),
        },
      ],
    });
  }
  if (controls.canRetryState(entry.subjectId)) {
    entries.push({
      type: 'item',
      label: m.library_selection_retry(),
      onSelect: () => void controls.retryState(entry.subjectId),
    });
  }
  if (entry.subject && controls.managementAdmitted) {
    entries.push({
      type: 'item',
      label:
        entry.audience === 'public'
          ? [libraryEntryTitle(entry.subject.type, controls.locale), m.library_visibility_public()].join(' · ')
          : libraryEntryTitle(entry.subject.type, controls.locale),
      onSelect: () => {
        if (!controls.isCurrent()) return;
        void navigate({
          to: '/library/entries/$subjectId',
          params: { subjectId: entry.subjectId },
          state: { libraryShelfReturn: true },
        });
      },
    });
  }
  if (subjectId) {
    entries.push({
      type: 'item',
      label: m.library_menu_open(),
      onSelect: () => {
        if (!controls.isCurrent() || !entry.subject) return;
        const href = subjectHref(
          { id: entry.subject.id, label: displayLibraryTitle(entry.subject.label, controls.locale).text },
          controls.locale,
        );
        void navigate({ to: href.to, params: href.params });
      },
    });
    entries.push({
      type: 'item',
      label: m.library_entry_copies(),
      onSelect: () => {
        if (controls.isCurrent() && controls.copiesAdmitted())
          void navigate({ to: '/library/copies', search: { subjectId } });
      },
    });
    if (progressAdmitted)
      entries.push({
        type: 'item',
        label: m.library_entry_progress(),
        onSelect: () => {
          if (controls.isCurrent() && controls.progressAdmitted())
            void navigate({ to: '/library/progress', search: { subjectId } });
        },
      });
  }
  if (deleteAdmitted && !row.unknownIntent && !row.unknownLabelIntent) {
    entries.push({ type: 'separator' });
    entries.push({
      type: 'item',
      label: m.library_remove_from_library(),
      onSelect: () => controls.askRemove(entry.subjectId),
    });
  }
  if (!entries.length) return children;
  return (
    <ItemMenu
      entries={entries}
      closeOnNavigation
      title={title}
      backLabel={m.library_menu_back()}
      {...(triggerSlot !== undefined ? { triggerSlot } : {})}
      trigger={
        <Button
          className="ui-touch-target"
          variant={trigger.variant}
          size={triggerSlot ? 'icon-xs' : 'icon-sm'}
          disabled={!controls.hydrated || controls.pending}
          aria-label={m.library_entry_actions({ title })}
          {...(trigger.className ? { className: trigger.className } : {})}
        >
          <EllipsisIcon aria-hidden="true" />
        </Button>
      }
    >
      {children}
    </ItemMenu>
  );
}
function Updated({ entry, locale }: { entry: PersonalLibraryEntry; locale: string }) {
  return <RelativeTime value={entry.lastActivityAt ?? entry.updatedAt} locale={locale} timeZone="UTC" />;
}
function canSelect(controls: Controls) {
  return (
    controls.correctionAvailable ||
    controls.bulkStatusWriteAdmitted ||
    controls.labelWriteAdmitted ||
    controls.labelRemoveAdmitted
  );
}

function selectionControl(entry: PersonalLibraryEntry, controls: Controls): ShelfSelectionProps | undefined {
  if (!controls.selecting || !canSelect(controls) || !controls.hydrated || !controls.selectable(entry))
    return undefined;
  if (!controls.labelTargets.length) return { onSelect: () => controls.select(entry.subjectId, true) };
  return {
    selectable: true,
    selected: controls.labelTargets.some(({ subjectId }) => subjectId === entry.subjectId),
    onSelectedChange: (selected: boolean) => controls.select(entry.subjectId, selected),
  };
}

function matchesRemovedShelfEntry(entry: PersonalLibraryEntry, landed: ShelfRemovalIdentity): boolean {
  return (
    entry.subjectId === landed.subjectId &&
    entry.revision === landed.revision &&
    entry.incarnationId === landed.incarnationId &&
    entry.removeKey === landed.removeKey
  );
}

function ShelfSelectionBar({
  controls,
  bulkRemoval,
  selectionLimitReached,
}: {
  controls: Controls;
  bulkRemoval: ReturnType<typeof useBulkLibraryRemoval>;
  selectionLimitReached: boolean;
}) {
  const [chosen, setChosen] = useState('');
  const count = controls.labelTargets.length;
  const pageOnly = count > 0 && controls.selected.length === count;
  const selectedState = controls.commonStates.some((option) => option.id === chosen) ? chosen : '';
  const launcher = useRef<HTMLButtonElement>(null);
  const [reviewSnapshot, setReviewSnapshot] = useState<string | null>(null);
  const reviewTargets: SelectionReviewItem[] = controls.selectedEntries.map((entry) => ({
    subjectId: entry.subjectId,
    title: titleOf(entry, controls.locale).text,
    context: currentShelfWorkContext(entry, controls.locale),
    ...reviewStatus(entry),
  }));
  const signature = selectionReviewSignature(controls.selectedEntries);
  const reviewOpen = pageOnly && !!reviewSnapshot && reviewSnapshot === signature && controls.isCurrent();
  const openReview = () => {
    if (pageOnly && controls.isCurrent()) setReviewSnapshot(signature);
  };
  const closeReview = () => {
    setReviewSnapshot(null);
  };
  useEffect(() => {
    if (!reviewSnapshot || reviewSnapshot === signature) return;
    setReviewSnapshot(null);
  }, [reviewSnapshot, signature, controls.isCurrent]);
  const reviewSelectedState = () => {
    if (!pageOnly || !selectedState || !controls.isCurrent() || reviewSnapshot !== signature) return;
    closeReview();
    void controls.previewSelectedState(selectedState);
  };
  if (!canSelect(controls)) return null;
  const eligible = controls.rows.some((row) => controls.selectable(row.entry));
  const secondaryActions = pageOnly
    ? bulkRemoval.showAction ||
      bulkRemoval.changed ||
      bulkRemoval.error ||
      controls.labelWriteAdmitted ||
      controls.labelRemoveAdmitted
    : controls.labelWriteAdmitted && controls.labelRemoveAdmitted;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2" data-shelf-selection-launcher>
        {eligible && !count ? (
          <Button
            type="button"
            className="ui-control-sm"
            variant="outline"
            size="sm"
            disabled={!controls.hydrated || controls.selectionPending}
            title={controls.selecting ? m.library_collection_cancel() : m.library_selection_start()}
            aria-pressed={controls.selecting}
            onClick={controls.toggleSelection}
          >
            {controls.selecting ? (
              m.library_collection_cancel()
            ) : (
              <>
                <ListChecksIcon className="min-[380px]:hidden" aria-hidden />
                <span className="max-[380px]:sr-only">{m.library_selection_start()}</span>
              </>
            )}
          </Button>
        ) : null}
        {eligible && controls.selecting ? (
          <Button
            type="button"
            className="ui-control-sm"
            variant="outline"
            size="sm"
            disabled={!controls.hydrated || controls.selectionPending}
            onClick={controls.selectPage}
          >
            {m.library_selection_page()}
          </Button>
        ) : null}
        {!count ? <BulkLibraryRemovalAction controller={bulkRemoval} pending={controls.pending} /> : null}
      </div>
      {count ? (
        <SharedSelectionBar
          count={count}
          label={(count) => m.library_selection_count({ count })}
          ariaLabel={m.library_selection_heading()}
          bottomOffset="var(--bottom-nav-height, 5rem)"
          statusMessage={
            selectionLimitReached ? m.library_selection_limit_reached({ limit: shelfSelectionLimit }) : undefined
          }
          primaryAction={
            pageOnly ? (
              <Button
                className="ui-control"
                variant="outline"
                data-selection-review-opener
                disabled={controls.selectionPending || !controls.isCurrent()}
                onClick={(event) => {
                  launcher.current = event.currentTarget;
                  openReview();
                }}
              >
                {m.library_selection_review()}
              </Button>
            ) : (
              <ShelfLabelAction controls={controls} kind={controls.labelWriteAdmitted ? 'assign' : 'unassign'} />
            )
          }
          actions={
            secondaryActions ? (
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {pageOnly ? (
                  <>
                    <BulkLibraryRemovalAction controller={bulkRemoval} pending={controls.pending} />
                    <ShelfLabelAction controls={controls} />
                  </>
                ) : null}
                {pageOnly || controls.labelWriteAdmitted ? (
                  <ShelfLabelAction controls={controls} kind="unassign" />
                ) : null}
              </div>
            ) : null
          }
          onCancel={controls.clearSelection}
          cancelLabel={m.library_selection_clear()}
          moreLabel={m.library_selection_more()}
        />
      ) : null}
      <SelectionReviewView
        open={reviewOpen}
        onOpenChange={(open) => (open ? openReview() : closeReview())}
        items={reviewTargets}
        actionMeaning={
          selectedState
            ? m.library_bulk_status_review_summary({
                count: reviewTargets.length,
                status:
                  controls.commonStates.find((option) => option.id === selectedState)?.label.text ?? selectedState,
              })
            : undefined
        }
        statusChoices={controls.commonStates}
        statusValue={selectedState}
        statusAllowed={controls.bulkStatusWriteAdmitted}
        statusBlocked={controls.selectionBlocked}
        pending={controls.pending}
        hydrated={controls.hydrated}
        episodeKey={signature}
        onStatusChange={(value) => {
          if (value !== selectedState) controls.invalidateBulkStatusReview();
          setChosen(value);
        }}
        onReviewStatus={reviewSelectedState}
        launcher={launcher}
        isCurrent={controls.isCurrent}
      />
    </>
  );
}

function BulkStatusReview({ controls }: { controls: Controls }) {
  const review = controls.bulkStatusReview;
  if (!review) return null;
  const contexts = new Map(
    controls.selectedEntries.map(
      (entry) => [entry.subjectId, currentShelfWorkContext(entry, controls.locale)] as const,
    ),
  );
  const statuses = new Map(controls.selectedEntries.map((entry) => [entry.subjectId, reviewStatus(entry)] as const));
  const targetTitles = new Map(review.targets.map((target) => [target.subjectId, target.title]));
  const results = review.outcomes.map((outcome) => ({
    key: `${outcome.ordinal}:${outcome.subjectId}`,
    subjectId: outcome.subjectId,
    title: targetTitles.get(outcome.subjectId) ?? outcome.subjectId,
    state: selectionResultState(outcome.state),
    source: 'bulk-status' as const,
    sourceState: outcome.state,
  }));
  return (
    <section
      aria-label={m.library_bulk_status_journey()}
      className="space-y-2 text-sm"
      data-bulk-status-phase={review.phase}
    >
      {review.operationId && review.phase === 'complete' && controls.bulkStatusReadAdmitted && !controls.pending ? (
        <OperationDetailsLink id={review.operationId} />
      ) : review.operationId && review.phase !== 'ready' ? (
        <p className="break-all text-muted-foreground">
          {m.library_bulk_status_operation_id({ id: review.operationId })}
        </p>
      ) : null}
      {review.phase === 'ready' ? (
        <p>{m.library_bulk_status_review_summary({ count: review.targets.length, status: review.stateLabel })}</p>
      ) : null}
      {hasOutstandingTargets(review.targets, review.outcomes) ? (
        <SelectionReviewList
          items={review.targets.map((target) => ({
            ...target,
            context: contexts.get(target.subjectId) ?? null,
            ...statuses.get(target.subjectId),
          }))}
          labelledBy={m.library_selection_heading()}
        />
      ) : null}
      {review.phase === 'previewing' ? <p role="status">{m.library_bulk_status_previewing()}</p> : null}
      {review.phase === 'preview-uncertain' ? (
        <Button
          className="ui-control"
          variant="outline"
          disabled={controls.pending || !controls.bulkStatusWriteAdmitted}
          onClick={() => void controls.retryBulkStatusPreview()}
        >
          {m.library_bulk_status_retry_preview()}
        </Button>
      ) : null}
      {review.operationId && (review.phase === 'ready' || review.phase === 'uncertain') ? (
        <Button
          className="ui-control"
          disabled={controls.pending || !controls.bulkStatusWriteAdmitted}
          onClick={() => void controls.confirmSelectedState(review.state)}
        >
          {review.phase === 'uncertain' ? m.library_bulk_status_retry_confirmation() : m.library_bulk_status_confirm()}
        </Button>
      ) : null}
      {review.phase === 'confirming' ? <p role="status">{m.library_bulk_status_confirming()}</p> : null}
      {review.phase === 'recovering' ? <p role="status">{m.library_bulk_status_recovering()}</p> : null}
      {review.phase === 'uncertain' ? <p role="alert">{m.library_bulk_status_confirmation_uncertain()}</p> : null}
      {review.readError ? <p role="alert">{m.library_bulk_status_read_error()}</p> : null}
      {review.operationId ? (
        <Button
          className="ui-control"
          variant="outline"
          disabled={controls.pending || !controls.bulkStatusReadAdmitted}
          onClick={() => void controls.recoverBulkStatus()}
        >
          {m.library_bulk_status_recover()}
        </Button>
      ) : null}
      <SelectionResultView results={results} requestedStatus={review.stateLabel} contexts={contexts} />
    </section>
  );
}

function ShelfEntryIdentity({
  entry,
  controls,
  includeType = false,
}: {
  entry: PersonalLibraryEntry;
  controls: Controls;
  includeType?: boolean;
}) {
  return (
    <span className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground empty:hidden" data-shelf-entry-identity>
      {includeType && entry.subject?.typeLabel && controls.type !== entry.subject.type ? (
        <span>{entry.subject.typeLabel}</span>
      ) : null}
      <ShelfWorkContextView entry={entry} locale={controls.locale} isCurrent={controls.isCurrent} />
      <LibraryOwnScore
        subjectId={entry.subjectId}
        locale={controls.locale}
        {...(entry.viewerRowKey ? { rowKey: entry.viewerRowKey } : {})}
        {...(entry.personalScore !== undefined ? { personalScore: entry.personalScore } : {})}
        {...(controls.scoreQuestion ? { scoreQuestion: controls.scoreQuestion } : {})}
        {...(controls.viewerFacts ? { viewerFacts: controls.viewerFacts } : {})}
      />
    </span>
  );
}

function reviewStatus(entry: PersonalLibraryEntry) {
  const stateLabel = visibleStateLabel(entry);
  return stateLabel ? { stateLabel } : {};
}

function visibleStateLabel(entry: PersonalLibraryEntry) {
  const status = stateLabel(entry.state, entry.stateLabel);
  if (!entry.audience || !status) return status;
  return [status, entry.audience === 'public' ? m.library_visibility_public() : m.library_visibility_private()].join(
    ' · ',
  );
}

function GridView({ controls, size }: { controls: Controls; size: ShelfSize }) {
  const { rows, locale } = controls;
  return (
    <CoverGrid ratio="5:7" density={densities[size]} fixedDensity>
      {rows.map((row) => {
        const { entry } = row;
        const status = visibleStateLabel(entry);
        const statusHref = stateHref(entry.state, locale, controls);
        const progress = entryProgress(entry, locale);
        const title = titleOf(entry, locale);
        const readEntry = controls.readEntry(row);
        const selection = selectionControl(entry, controls);
        const notes =
          row.conflict || row.failure ? (
            <div className="space-y-1">
              {row.conflict ? <p role="status">{m.library_conflict()}</p> : null}
              {row.failure ? (
                <p role="alert">{row.unknownIntent ? m.library_selection_unknown() : failureText(row.failure)}</p>
              ) : null}
            </div>
          ) : undefined;
        return (
          <EntryMenu key={entry.subjectId} row={row} controls={controls} triggerSlot trigger={{ variant: 'ghost' }}>
            <CoverCard
              {...(entry.subject ? { href: hrefOf(entry, locale) } : {})}
              title={title.text}
              {...(title.lang ? { titleLang: title.lang } : {})}
              cover={coverOf(entry)}
              secondary={
                <>
                  <ShelfSelectionControl
                    label={title.text}
                    selection={selection}
                    className="absolute top-12 right-2 z-20 w-auto rounded-md bg-background p-1.5 shadow-sm [&_[data-slot=checkbox]]:after:-inset-[14px]"
                  />
                  <ShelfEntryIdentity entry={entry} controls={controls} includeType />
                  {progress ? (
                    <div className="mt-1 text-xs text-foreground [&_[data-slot=progress-row]]:justify-center">
                      <ProgressRow {...progress} />
                    </div>
                  ) : null}
                  {notes}
                </>
              }
              {...(status ? { status: { label: status, ...(statusHref ? { href: statusHref } : {}) } } : {})}
              menuTrigger={
                <span className="flex max-w-full flex-wrap items-center justify-center">
                  {readEntry}
                  <ItemMenuTriggerSlot />
                </span>
              }
            />
          </EntryMenu>
        );
      })}
    </CoverGrid>
  );
}
function ListView({ controls }: { controls: Controls }) {
  const { rows, locale } = controls;
  return (
    <ShelfList>
      {rows.map((row) => {
        const { entry } = row;
        const localizedTitle = titleOf(entry, locale);
        const title = localizedTitle.text;
        const status = visibleStateLabel(entry);
        const href = stateHref(entry.state, locale, controls);
        const progress = entryProgress(entry, locale);
        const readEntry = controls.readEntry(row);
        const selection = selectionControl(entry, controls);
        if (!entry.subject)
          return (
            <li key={entry.subjectId} className="space-y-2 border-b py-3">
              <Tombstone shape="row" labels={{ unavailable: m.library_subject_unavailable() }} />
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                {status ? <span>{status}</span> : null}
                {progress ? <ProgressRow {...progress} /> : null}
                {readEntry}
                <EntryMenu row={row} controls={controls} trigger={{ variant: 'ghost' }}>
                  <Updated entry={entry} locale={locale} />
                </EntryMenu>
              </div>
            </li>
          );
        return (
          <ShelfListRow
            key={entry.subjectId}
            href={hrefOf(entry, locale)}
            cover={coverOf(entry)}
            title={title}
            {...(localizedTitle.lang ? { titleLang: localizedTitle.lang } : {})}
            meta={
              <>
                <ShelfSelectionControl label={title} selection={selection} className="w-fit" />
                <ShelfEntryIdentity entry={entry} controls={controls} includeType />
              </>
            }
            {...(progress ? { progress } : {})}
            {...(status
              ? {
                  status: href ? (
                    <a
                      href={href}
                      aria-label={status}
                      className="rounded-sm bg-muted px-1.5 py-0.5 text-xs text-muted-foreground underline"
                    >
                      {status}
                    </a>
                  ) : (
                    status
                  ),
                }
              : {})}
            date={
              <span className="inline-flex flex-wrap items-center gap-2">
                {readEntry}
                <EntryMenu row={row} controls={controls} trigger={{ variant: 'ghost' }}>
                  <Updated entry={entry} locale={locale} />
                </EntryMenu>
              </span>
            }
            labels={{ select: title, menu: m.library_entry_actions({ title }), status: m.library_entry_status() }}
          />
        );
      })}
    </ShelfList>
  );
}
function TableView({ controls, state }: { controls: Controls; state?: string }) {
  const { rows, locale } = controls;
  const navigate = useNavigate();
  const entries = useOperation('library_entry.list');
  const progress = useOperation('progress_session.list');
  const sortable = entries && progress && !!controls.sort && !controls.filterSort?.titlePrefix;
  const chosen = (shelfColumns(controls.columns) ?? shelfColumnIds.join(',')).split(',');
  const activityVisible = chosen.includes('lastActivity');
  const statusVisible = chosen.includes('status');
  // ShelfTable has no title action slot. Reuse its status cell for actions when activity is hidden;
  // if status is hidden too, the cell contains only the labeled actions, never hidden status data.
  const columns: ShelfColumn[] = shelfColumnIds.map((id) => ({
    id,
    label: id === 'status' && !statusVisible ? m.library_column_actions() : shelfColumnLabel(id),
    visible: chosen.includes(id) || (id === 'status' && !activityVisible),
    sortable: sortable && ['added', 'finished', 'lastActivity'].includes(id),
  }));
  const tableRows: ShelfTableRow[] = rows.map((row) => {
    const { entry } = row;
    const status = visibleStateLabel(entry);
    const href = stateHref(entry.state, locale, controls);
    const title = titleOf(entry, locale);
    const selection = selectionControl(entry, controls);
    const progress = entryProgress(entry, locale);
    return {
      id: entry.subjectId,
      href: entry.subject ? hrefOf(entry, locale) : '',
      titleContext: (
        <div className="min-w-0 space-y-1">
          <ShelfSelectionControl label={title.text} selection={selection} className="w-fit" />
          <ShelfEntryIdentity entry={entry} controls={controls} />
        </div>
      ),
      title: title.text,
      ...(title.lang ? { titleLang: title.lang } : {}),
      cover: coverOf(entry),
      progress: progress ? <ProgressRow {...progress} /> : null,
      type: entry.subject?.typeLabel,
      status: (
        <span className="inline-flex flex-wrap items-center gap-1 wrap-break-word">
          {!activityVisible ? (
            <>
              <EntryMenu row={row} controls={controls} trigger={{ variant: 'ghost' }}>
                {null}
              </EntryMenu>
              {controls.readEntry(row)}
            </>
          ) : null}
          {statusVisible ? (
            status && href ? (
              <a href={href} className="underline">
                {status}
              </a>
            ) : (
              status
            )
          ) : null}
        </span>
      ),
      added: <RelativeTime value={entry.createdAt} locale={locale} timeZone="UTC" />,
      finished: entry.finishedAt ? (
        <RelativeTime value={entry.finishedAt} locale={locale} timeZone="UTC" />
      ) : (
        m.library_shelf_no_finish()
      ),
      lastActivity: (
        <span className="flex flex-wrap items-center gap-1">
          <span className="shrink-0 whitespace-nowrap">
            <Updated entry={entry} locale={locale} />
          </span>
          {activityVisible ? controls.readEntry(row) : null}
          <EntryMenu row={row} controls={controls} trigger={{ variant: 'ghost' }}>
            {null}
          </EntryMenu>
        </span>
      ),
    };
  });
  return (
    <ShelfTable
      rows={tableRows}
      columns={columns}
      {...(controls.sort &&
      controls.sort.orderBy !== 'personalScore' &&
      controls.sort.orderBy !== 'priority' &&
      controls.sort.orderBy !== 'title'
        ? {
            sort: {
              field:
                controls.sort.orderBy === 'createdAt'
                  ? 'added'
                  : controls.sort.orderBy === 'finishedAt'
                    ? 'finished'
                    : 'lastActivity',
              direction: controls.sort.direction,
            } as const,
          }
        : {})}
      onSort={(field, direction) => {
        if (
          !controls.isCurrent() ||
          !controls.sortAdmitted() ||
          !sortable ||
          !['added', 'finished', 'lastActivity'].includes(field)
        )
          return;
        const orderBy = field === 'added' ? 'createdAt' : field === 'finished' ? 'finishedAt' : 'lastActivity';
        void navigate({
          to: '/library',
          search: (previous) => {
            const { state: _state, cursor: _cursor, columns: _columns, ...rest } = previous;
            return {
              ...rest,
              ...(controls.type ? { type: controls.type } : {}),
              ...(state ? { state } : {}),
              orderBy,
              direction,
              layout: controls.layout,
              size: controls.size,
              ...(controls.columns ? { columns: controls.columns } : {}),
            };
          },
        });
      }}
    />
  );
}

function ResponsiveTableView({ controls, state }: { controls: Controls; state?: string }) {
  const compact = useSyncExternalStore(subscribeToCompactTable, isCompactTable, serverTable);
  return compact ? <ListView controls={controls} /> : <TableView controls={controls} {...(state ? { state } : {})} />;
}
type ShelfEntriesProps = {
  filters?: ReactNode;
  displayControls?: ReactNode;
  mutationLease?: ShelfMutationLease;
  isCurrent?: () => boolean;
  refreshEntries?: () => Promise<void>;
  empty?: ReactNode;
  type?: string;
  scoreQuestion?: LibraryScoreQuestion;
  viewerFacts?: LibraryViewerFacts;
  entries: PersonalLibraryEntry[];
  locale: string;
  layout: ShelfLayout;
  size: ShelfSize;
  sort?: ShelfSort;
  filterSort?: ShelfSort & { titlePrefix?: string };
  columns?: string;
  cursor?: string;
  state?: string;
};

export function ShelfEntries(props: ShelfEntriesProps) {
  const session = useSession();
  const entryAdmitted = useOperation('library_entry.get');
  const location = useLocation();
  // Display preferences cannot change the loaded population. The actual composition owns viewer/source
  // retirement; its authoritative refreshes reconcile rows without replacing an unresolved command.
  const sourceUrl = new URL(location.href, 'https://shelf.invalid');
  for (const field of ['columns', 'layout', 'size']) sourceUrl.searchParams.delete(field);
  const population = props.isCurrent
    ? JSON.stringify([props.type, props.state, props.sort, props.cursor])
    : sourceUrl.href;
  const context = `${session.subject ?? session.state}:${props.locale}:${population}`;
  const [source, setSource] = useState({
    entries: props.entries,
    context,
    generation: 0,
    active: true,
    landedEntries: [] as ShelfRemovalIdentity[],
  });
  const pageEntries = useMemo(
    () =>
      props.entries.filter((entry) => !source.landedEntries.some((landed) => matchesRemovedShelfEntry(entry, landed))),
    [props.entries, source.landedEntries],
  );
  const latest = useRef(props.isCurrent);
  latest.current = props.isCurrent;
  const [fallbackLease] = useState(shelfMutationLease);
  const mutationLease = props.mutationLease ?? fallbackLease;
  if ((!props.isCurrent && source.entries !== props.entries) || source.context !== context) {
    source.active = false;
    setSource({
      entries: props.entries,
      context,
      generation: source.generation + 1,
      active: true,
      landedEntries: [],
    });
  }
  const sourceGeneration = source.generation;
  const onBulkRemovalLanded = (targets: readonly ShelfRemovalIdentity[]) => {
    if (source.generation !== sourceGeneration || !source.active || !(latest.current?.() ?? true)) return;
    setSource((current) => {
      if (current.generation !== sourceGeneration || !current.active) return current;
      const known = new Set(
        current.landedEntries.map(({ subjectId, revision, incarnationId, removeKey }) =>
          JSON.stringify([subjectId, revision, incarnationId ?? null, removeKey]),
        ),
      );
      const added = targets.filter(
        ({ subjectId, revision, incarnationId, removeKey }) =>
          !known.has(JSON.stringify([subjectId, revision, incarnationId ?? null, removeKey])),
      );
      return added.length ? { ...current, landedEntries: [...current.landedEntries, ...added] } : current;
    });
  };
  return (
    <ShelfEntriesPage
      key={source.generation}
      {...props}
      managementAdmitted={session.state === 'signed-in' && entryAdmitted}
      entries={pageEntries}
      population={pageEntries}
      readingOrigin={source}
      isCurrent={() => source.active && (latest.current?.() ?? true)}
      mutationLease={mutationLease}
      onBulkRemovalLanded={onBulkRemovalLanded}
    />
  );
}

function ShelfEntriesPage({
  entries,
  filters,
  displayControls,
  managementAdmitted,
  locale,
  layout,
  size,
  sort,
  filterSort,
  type,
  columns,
  cursor,
  state,
  mutationLease,
  onBulkRemovalLanded,
  isCurrent,
  empty,
  population,
  readingOrigin,
  refreshEntries,
  scoreQuestion,
  viewerFacts,
}: ShelfEntriesProps & {
  managementAdmitted: boolean;
  mutationLease: ShelfMutationLease;
  onBulkRemovalLanded: (targets: readonly ShelfRemovalIdentity[]) => void;
  population: readonly PersonalLibraryEntry[];
  readingOrigin: object;
}) {
  const hydrated = useHydrated();
  const shelfRows = useShelfRows(entries, locale, mutationLease, isCurrent, cursor ?? null);
  const reading = useReceivedEntryReading({
    originKey: readingOrigin,
    population,
    rows: shelfRows.rows,
    locale,
    isCurrent: shelfRows.isCurrent,
    progressAdmitted: shelfRows.progressAdmitted,
  });
  const [selecting, setSelecting] = useState(false);
  const [selectionLimitReached, setSelectionLimitReached] = useState(false);
  const correctionAccess = useSelectedEntryCorrectionAccess();
  const controls: Controls = {
    ...shelfRows,
    selecting: selecting || shelfRows.labelTargets.length > 0,
    toggleSelection: () => setSelecting((active) => !active),
    managementAdmitted,
    correctionAvailable: !!refreshEntries && correctionAccess && shelfRows.writeAdmitted,
    locale,
    hydrated,
    select: (subjectId, value) => {
      const overflow = shelfRows.select(subjectId, value);
      setSelectionLimitReached(overflow);
      return overflow;
    },
    selectPage: () => {
      const overflow = shelfRows.selectPage();
      setSelectionLimitReached(overflow);
      return overflow;
    },
    clearSelection: () => {
      setSelecting(false);
      setSelectionLimitReached(false);
      shelfRows.clearSelection();
    },
    layout,
    size,
    ...(columns ? { columns } : {}),
    ...(type ? { type } : {}),
    ...(sort ? { sort } : {}),
    ...(filterSort ? { filterSort } : {}),
    ...(scoreQuestion ? { scoreQuestion } : {}),
    ...(viewerFacts ? { viewerFacts } : {}),
    readEntry: reading.trigger,
  };
  const bulkRemoval = useBulkLibraryRemoval({
    rows: shelfRows.rows,
    selected: shelfRows.selected,
    locale,
    isCurrent: shelfRows.isCurrent,
    selectionBlocked: shelfRows.selectionBlocked,
    writeAdmitted: shelfRows.bulkStatusWriteAdmitted,
    readAdmitted: shelfRows.bulkStatusReadAdmitted,
    pending: shelfRows.pending,
    mutationLease,
    onLanded: onBulkRemovalLanded,
  });
  const leaving = shelfRows.rows.find((row) => row.entry.subjectId === shelfRows.removing)?.entry;
  const notices = layout === 'grid' ? [] : shelfRows.rows.filter((row) => row.conflict || row.failure);
  if (
    !shelfRows.rows.length &&
    !shelfRows.labelTargets.length &&
    !shelfRows.restoreMessage &&
    !shelfRows.labelOutcomes.length &&
    !shelfRows.bulkStatusReview &&
    !bulkRemoval.review
  )
    return (
      <>
        {filters}
        {empty}
      </>
    );
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {filters}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {displayControls}
          <ShelfSelectionBar
            controls={controls}
            bulkRemoval={bulkRemoval}
            selectionLimitReached={selectionLimitReached}
          />
        </div>
      </div>
      {shelfRows.bulkStatusReviewChanged ? (
        <p role="status" className="text-sm">
          {m.library_bulk_status_review_required()}
        </p>
      ) : null}
      {shelfRows.bulkStatusError === 'preview' ? (
        <p role="alert" className="text-sm">
          {m.library_bulk_status_preview_error()}
        </p>
      ) : null}
      {refreshEntries && correctionAccess && shelfRows.selected.length === shelfRows.labelTargets.length ? (
        <SelectedEntryCorrection
          entries={shelfRows.rows.map((row) => row.entry)}
          selected={shelfRows.selected}
          selecting={controls.selecting}
          isCurrent={shelfRows.isCurrent}
          lease={mutationLease}
          refreshEntries={refreshEntries}
        />
      ) : null}
      <BulkStatusReview controls={controls} />
      <BulkLibraryRemovalReviewView controller={bulkRemoval} pending={shelfRows.pending} />
      <ShelfLabelOutcomes controls={controls} />
      {!shelfRows.rows.length && shelfRows.labelTargets.length ? empty : null}
      {shelfRows.restoreMessage ? (
        <p role="status" className="text-sm">
          {shelfRows.restoreMessage}
        </p>
      ) : null}
      {shelfRows.canRetryRestore ? (
        <Button
          className="ui-control-sm"
          type="button"
          variant="outline"
          size="sm"
          disabled={shelfRows.pending}
          onClick={() => void shelfRows.retryRestore()}
        >
          {m.library_entry_restore_retry_action()}
        </Button>
      ) : null}
      {notices.map((row) => (
        <p key={row.entry.subjectId} role={row.failure ? 'alert' : 'status'} className="text-sm">
          <span className="font-medium">{titleOf(row.entry, locale).text}</span>{' '}
          {row.unknownIntent
            ? m.library_selection_unknown()
            : row.failure
              ? failureText(row.failure)
              : m.library_conflict()}
        </p>
      ))}
      <noscript>
        {shelfRows.rows.map(({ entry }) => (
          <div key={entry.subjectId}>
            <p>{titleOf(entry, locale).text}</p>
            <EntryRemoveForm
              subjectId={entry.subjectId}
              revision={entry.revision}
              {...(entry.incarnationId === undefined ? {} : { incarnationId: entry.incarnationId })}
              idempotencyKey={entry.removeKey}
              credential={entry.removeCredential}
              locale={locale}
              returnTo={shelfHref(locale, {
                layout,
                size,
                ...sort,
                ...(columns ? { columns } : {}),
                ...(type ? { type } : {}),
                ...(state ? { state } : {}),
                ...(cursor ? { cursor } : {}),
              })}
            />
          </div>
        ))}
      </noscript>
      <div
        ref={reading.shelf}
        tabIndex={-1}
        role="region"
        aria-label={m.library_heading()}
        data-personal-library-shelf-focus=""
        className="min-w-0 outline-none"
      >
        <fieldset disabled={shelfRows.pending} aria-busy={shelfRows.pending} className="min-w-0">
          <legend className="sr-only">{m.library_heading()}</legend>
          {layout === 'grid' ? <GridView controls={controls} size={size} /> : null}
          {layout === 'list' ? <ListView controls={controls} /> : null}
          {layout === 'table' ? <ResponsiveTableView controls={controls} {...(state ? { state } : {})} /> : null}
        </fieldset>
      </div>
      {reading.surface}
      {shelfRows.selected.length ? <div aria-hidden="true" className="h-40 md:hidden" /> : null}
      <Exposure operation="library_entry.delete">
        <AlertDialog open={leaving !== undefined} onOpenChange={(open) => !open && shelfRows.cancelRemove()}>
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>{m.library_remove_confirm()}</AlertDialogTitle>
              <AlertDialogDescription>
                {leaving ? m.library_remove_description({ title: titleOf(leaving, locale).text }) : null}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="ui-control" disabled={shelfRows.pending}>
                {m.library_collection_cancel()}
              </AlertDialogCancel>
              <AlertDialogAction
                className="ui-control"
                variant="destructive"
                disabled={shelfRows.pending}
                onClick={() => void shelfRows.remove()}
              >
                {m.library_remove_submit()}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </Exposure>
    </>
  );
}

function LabelAssignmentRemoveForm({
  entry,
  labelName,
  locale,
  csrfToken,
  display,
  isCurrent,
}: {
  isCurrent?: () => boolean;
  display: ShelfDisplay;
  entry: LabelShelfEntry;
  labelName: string;
  locale: string;
  csrfToken: string | null;
}) {
  const admitted = useOperation('library_label.unassign');
  const labelNameId = useId();
  if (!admitted) return null;
  return (
    <form
      method="post"
      action={shelfHref(locale, { label: entry.labelId, ...display })}
      onSubmit={(event) => {
        if (isCurrent && !isCurrent()) event.preventDefault();
      }}
    >
      <input type="hidden" name="intent" value="unassign" />
      <input type="hidden" name="subjectId" value={entry.subjectId} />
      <input type="hidden" name="labelId" value={entry.labelId} />
      <input type="hidden" name="assignmentId" value={entry.id} />
      <input type="hidden" name="idempotencyKey" value={entry.removeKey} />
      <input type="hidden" name="revision" value={entry.revision} />
      <input type="hidden" name="csrf_token" value={csrfToken ?? ''} />
      <Button
        type="submit"
        variant="outline"
        size="sm"
        className="ui-control-sm"
        aria-label={m.library_label_shelf_remove()}
        aria-describedby={labelNameId}
      >
        {m.library_label_shelf_remove()}
      </Button>
      <span id={labelNameId} className="sr-only">
        {labelName}
      </span>
    </form>
  );
}

/** The label shelf shares the main shelf's cover, list and table primitives without manufacturing entry state. */
type LabelShelfEntriesProps = {
  isCurrent?: () => boolean;
  readIsCurrent?: () => boolean;
  readObservation?: object;
  columns?: string;
  entries: LabelShelfEntry[];
  label: { id: string; name: string };
  locale: string;
  layout: ShelfLayout;
  size: ShelfSize;
  csrfToken: string | null;
};

export function LabelShelfEntries(props: LabelShelfEntriesProps) {
  const reading = useReceivedAssignmentReading({
    observation: props.readObservation ?? props.entries,
    entries: props.entries,
    label: props.label,
    locale: props.locale,
    isCurrent: props.readIsCurrent,
  });
  return (
    <div
      ref={reading.shelf}
      tabIndex={-1}
      className="min-w-0 space-y-4 focus-visible:outline-ring"
      data-received-shelf=""
    >
      {reading.surface}
      <LabelShelfTiles {...props} readingTrigger={reading.trigger} />
    </div>
  );
}

function LabelShelfTiles({
  entries,
  label,
  locale,
  layout,
  size,
  columns,
  csrfToken,
  isCurrent,
  readingTrigger,
}: LabelShelfEntriesProps & { readingTrigger: (row: LabelShelfEntry) => ReactNode }) {
  const selection = useConsolidationSelection();
  const removeAdmitted = useOperation('library_label.unassign');
  const display: ShelfDisplay = { layout, size, ...(columns ? { columns } : {}) };
  if (layout === 'grid')
    return (
      <CoverGrid ratio="5:7" density={densities[size]} fixedDensity>
        {entries.map((entry) => {
          const title = titleOf(entry, locale);
          if (!entry.subject)
            return (
              <div key={entry.id} className="min-w-0">
                <Tombstone shape="card" />
                {readingTrigger(entry)}
                {removeAdmitted ? (
                  <div className="flex min-w-0 justify-end">
                    <ItemMenu
                      title={m.library_entry_actions({ title: title.text })}
                      backLabel={m.library_menu_back()}
                      trigger={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="ui-touch-target shrink-0"
                          aria-label={m.library_entry_actions({ title: title.text })}
                        >
                          <EllipsisIcon aria-hidden="true" />
                        </Button>
                      }
                      content={
                        <LabelAssignmentRemoveForm
                          display={display}
                          {...(isCurrent ? { isCurrent } : {})}
                          entry={entry}
                          labelName={label.name}
                          locale={locale}
                          csrfToken={csrfToken}
                        />
                      }
                    />
                  </div>
                ) : null}
              </div>
            );
          const progress = entryProgress(entry, locale);
          const selectionForEntry = selection?.(entry);
          return (
            <div key={entry.id} className="min-w-0 space-y-2">
              <CoverCard
                href={hrefOf(entry, locale)}
                title={title.text}
                {...(title.lang ? { titleLang: title.lang } : {})}
                cover={shelfCover(entry.subject)}
                secondary={
                  <>
                    <ShelfSelectionControl label={title.text} selection={selectionForEntry} className="mx-auto w-fit" />
                    <ShelfWorkContextView entry={entry} locale={locale} isCurrent={isCurrent} />
                  </>
                }
                {...(progress ? { progress } : {})}
                {...(entry.state ? { status: { label: entry.stateLabel ?? m.library_other() } } : {})}
                {...(removeAdmitted
                  ? {
                      menu: (
                        <LabelAssignmentRemoveForm
                          display={display}
                          {...(isCurrent ? { isCurrent } : {})}
                          entry={entry}
                          labelName={label.name}
                          locale={locale}
                          csrfToken={csrfToken}
                        />
                      ),
                      menuLabel: m.library_entry_actions({ title: title.text }),
                    }
                  : {})}
              />
              {readingTrigger(entry)}
            </div>
          );
        })}
      </CoverGrid>
    );
  if (layout === 'list')
    return (
      <ShelfList>
        {entries.map((entry) => {
          const title = titleOf(entry, locale);
          if (!entry.subject)
            return (
              <li key={entry.id} className="space-y-2 border-b py-3">
                <Tombstone shape="row" />
                {readingTrigger(entry)}
                <LabelAssignmentRemoveForm
                  display={display}
                  {...(isCurrent ? { isCurrent } : {})}
                  entry={entry}
                  labelName={label.name}
                  locale={locale}
                  csrfToken={csrfToken}
                />
              </li>
            );
          const progress = entryProgress(entry, locale);
          const selectionForEntry = selection?.(entry);
          return (
            <ShelfListRow
              key={entry.id}
              href={hrefOf(entry, locale)}
              cover={shelfCover(entry.subject)}
              title={title.text}
              {...(title.lang ? { titleLang: title.lang } : {})}
              meta={
                <>
                  <ShelfSelectionControl label={title.text} selection={selectionForEntry} className="w-fit" />
                  <span>{entry.subject.typeLabel}</span>
                  {readingTrigger(entry)}
                  <ShelfWorkContextView entry={entry} locale={locale} isCurrent={isCurrent} />
                </>
              }
              {...(entry.state ? { status: entry.stateLabel ?? m.library_other() } : {})}
              {...(progress ? { progress } : {})}
              labels={{ select: title.text, menu: m.library_menu_open(), status: m.library_entry_status() }}
              {...(removeAdmitted
                ? {
                    menu: (
                      <LabelAssignmentRemoveForm
                        display={display}
                        {...(isCurrent ? { isCurrent } : {})}
                        entry={entry}
                        labelName={label.name}
                        locale={locale}
                        csrfToken={csrfToken}
                      />
                    ),
                  }
                : {})}
            />
          );
        })}
      </ShelfList>
    );
  const chosen = (shelfColumns(columns) ?? shelfColumnIds.join(',')).split(',');
  const statusVisible = chosen.includes('status');
  // The endpoint supplies no dates or sort authority. Its display grammar has no progress column,
  // so keep real progress in the status cell, alongside the family's existing action placement.
  // The shared title cell requires a link. Its content-capable creator cell carries this table's
  // title instead, preserving unlinkable tombstones without claiming a creator or a destination.
  const tableColumns: ShelfColumn[] = [
    { id: 'cover', label: m.library_column_cover(), visible: chosen.includes('cover') },
    { id: 'creator', label: m.library_column_title(), visible: true },
    { id: 'type', label: m.library_column_type(), visible: chosen.includes('type') },
    {
      id: 'status',
      label: statusVisible ? m.library_label_table_status_progress() : m.library_column_actions(),
      visible: statusVisible || removeAdmitted,
    },
  ];
  const tableRows: ShelfTableRow[] = entries.map((entry) => {
    const entryTitle = titleOf(entry, locale);
    const progress = entryProgress(entry, locale);
    const selectionForEntry = selection?.(entry);
    return {
      id: entry.id,
      title: entryTitle.text,
      href: entry.subject ? hrefOf(entry, locale) : '',
      cover: shelfCover(entry.subject),
      creator: entry.subject ? (
        <div className="min-w-0 space-y-1">
          <ShelfSelectionControl label={entryTitle.text} selection={selectionForEntry} className="w-fit" />
          <a
            className="font-medium break-words hover:underline focus-visible:outline-ring"
            href={hrefOf(entry, locale)}
            lang={entryTitle.lang}
          >
            {entryTitle.text}
          </a>
          <ShelfWorkContextView entry={entry} locale={locale} isCurrent={isCurrent} />
          {readingTrigger(entry)}
        </div>
      ) : (
        <div className="min-w-0 space-y-2">
          <ShelfSelectionControl label={entryTitle.text} selection={selectionForEntry} className="w-fit" />
          <Tombstone shape="row" labels={{ unavailable: m.library_subject_unavailable() }} />
          {readingTrigger(entry)}
        </div>
      ),
      type: entry.subject?.typeLabel,
      status: (
        <div className="flex flex-wrap items-center gap-2">
          {statusVisible ? (
            <div className="min-w-0 space-y-1">
              {entry.state ? <span>{entry.stateLabel ?? m.library_other()}</span> : null}
              {progress ? <ProgressRow {...progress} /> : null}
            </div>
          ) : null}
          {removeAdmitted ? (
            <ItemMenu
              title={m.library_entry_actions({ title: entryTitle.text })}
              backLabel={m.library_menu_back()}
              trigger={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="ui-touch-target shrink-0"
                  aria-label={m.library_entry_actions({ title: entryTitle.text })}
                >
                  <EllipsisIcon aria-hidden="true" />
                </Button>
              }
              content={
                <LabelAssignmentRemoveForm
                  display={display}
                  {...(isCurrent ? { isCurrent } : {})}
                  entry={entry}
                  labelName={label.name}
                  locale={locale}
                  csrfToken={csrfToken}
                />
              }
            />
          ) : null}
        </div>
      ),
    };
  });
  return <ShelfTable rows={tableRows} columns={tableColumns} onSort={() => {}} />;
}

/** Content currentness or voter standing refused this owner-wide score order. */
export function ShelfScoreUnavailable({ locale, view }: { locale: string; view: ShelfSearch }) {
  const { cursor: _cursor, ...restart } = view;
  const dateOrder = shelfSort(view.state ? { state: view.state } : {});
  return (
    <div data-shelf-score-state="unavailable" className="flex min-w-0 flex-col items-start gap-3">
      <p role="alert">{m.library_score_unavailable()}</p>
      <div className="flex max-w-full flex-wrap gap-2">
        <a
          href={shelfHref(locale, restart)}
          className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
        >
          {m.library_entries_first_page()}
        </a>
        <a
          href={shelfHref(locale, { ...restart, ...dateOrder })}
          className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
        >
          {m.library_score_date_order()}
        </a>
      </div>
    </div>
  );
}
