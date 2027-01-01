import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { BulkResultUpdates } from '../bulk-updates';
import { bulkWorkPending } from '../bulk-result-pages';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { GamePlayLinks } from '../playlog-links';
import { gameShelfType } from '../playlog';
import { selectionGroups } from '../selection-identity';
import { ResourceIdentifier } from '../../resource-identifier';
import { OperationReference } from '../bulk-operation-presentation';
import { useShelfReturn, type useShelfSortReturn } from './shelf-return';
import { StatusFileDialog, type useStatusFile } from './status-file';
import type { StatusEntry } from './status-proposal';
import { ShelfStatusAssistant } from './status-assistant';
import { useShelfAssistant } from '../selected-entry-correction/assistant';
import { useSelectedEntryCorrection, useSelectedEntryCorrectionAccess } from '../selected-entry-correction/view';
import { useReceivedAssignmentReading } from './received-label-assignment-reading/use-reading';
import { useConsolidationSelection } from '../label-consolidation/selection';
import { ShelfWorkContextView } from './shelf-work-context/view';
import { currentShelfWorkContext } from './shelf-work-context/context';
import { Exposure, useOperation } from '../../kernel/exposure';
import { EntryRemoveForm } from './entry-undo';
import { CoverCard, CoverGrid, type CoverDensity } from '@rezics/ui/cover-card';
import { ListRowControl } from '@rezics/ui/list-row';
import { ProgressRow } from '@rezics/ui/progress-row';
import { Tombstone } from '@rezics/ui/tombstone';
import { Menu, MenuTriggerSlot, type MenuEntry } from '@rezics/ui/menu';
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
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  EllipsisIcon,
  GlobeIcon,
  ListChecksIcon,
  LockKeyholeIcon,
} from 'lucide-react';
import {
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { shelfCover } from './shelf-cover';
import { ShelfSummaryAcknowledgement } from './shelf-summary-current';
import { m } from '../../paraglide/messages.js';
import { useShelfDestination } from './shelf-destination';
import { libraryEntryStateWrite, type LibraryEntryStateRead, type PersonalLibraryEntry } from './entries-read';
import { libraryEntryTitle } from '../entry-title';
import { displayLibraryTitle } from '../title';
import { shelfProgress } from '../activity/progress/progress-label';
import {
  shelfColumnIds,
  shelfColumns,
  shelfHref,
  shelfSort,
  validateShelfSearch,
  type ShelfDisplay,
  type ShelfLayout,
  type ShelfSize,
  type ShelfSort,
  type ShelfTitleFilter,
  type ShelfSearch,
} from './shelf-params';
import { useShelfInventory } from './inventory/dialog';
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
import { useBulkLibraryRemoval } from '../bulk-library-removal-controller';
import { BulkLibraryRemovalAction, BulkLibraryRemovalReviewView } from '../bulk-library-removal-view';
import { useSession } from '../../session';
import { selectableEntry, shelfSelectionLimit, type ShelfRemovalIdentity } from './shelf-selection';
import type { LabelShelfEntry } from './label-shelf-read';
import {
  SelectionReviewView,
  SelectionReviewList,
  StatusAudience,
  StatusChangeSummary,
  type SelectionReviewItem,
} from '../selection-review-view';
import { OperationDetailsLink, phaseLabel } from '../bulk-operation-presentation';
import { hasOutstandingTargets, selectionReviewSignature, selectionResultState } from '../selection-review';
import { SelectionResultView } from '../selection-result-view';
import { editionDescriptionLabel } from '../../features/pages/work-description';
import { recordEdition } from './received-entry-reading/edition';
import { useReceivedEntryReading } from './received-entry-reading/use-reading';
import { LibraryOwnScore, type LibraryScoreQuestion, type LibraryViewerFacts } from '../score';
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
const shelfGrid: Record<ShelfSize, { density: CoverDensity; className: string }> = {
  s: { density: 'small', className: 'grid-cols-4 @md:grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] @md:gap-x-3' },
  m: { density: 'medium', className: 'grid-cols-3 @md:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] @md:gap-x-4' },
  l: { density: 'large', className: 'grid-cols-2 @md:grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] @md:gap-x-5' },
};
function entryProgress(entry: PersonalLibraryEntry | LabelShelfEntry, locale: string) {
  return shelfProgress(entry.activeProgressSession, locale);
}
function titleOf(entry: Pick<PersonalLibraryEntry, 'subject'>, locale: string) {
  return entry.subject
    ? displayLibraryTitle(entry.subject.label, locale)
    : { text: m.library_subject_unavailable(), lang: undefined };
}
function coverOf(entry: PersonalLibraryEntry) {
  return shelfCover(entry.subject);
}
type Controls = ReturnType<typeof useShelfRows> & {
  locale: string;
  hydrated: boolean;
  remember: ReturnType<typeof useShelfReturn>['remember'];
  rememberSort: ReturnType<typeof useShelfSortReturn> | undefined;
  shelfReturn: { viewer: string; view: ShelfSearch } | undefined;
  selecting: boolean;
  toggleSelection: () => void;
  correctionAvailable: boolean;
  reviewPeers: readonly SelectionReviewItem[];
  sort?: ShelfSort;
  filterSort?: ShelfSort & ShelfTitleFilter;
  type?: string;
  layout: ShelfLayout;
  size: ShelfSize;
  columns?: string;
  scoreQuestion?: LibraryScoreQuestion;
  viewerFacts?: LibraryViewerFacts;
  readEntry: ReturnType<typeof useReceivedEntryReading>['trigger'];
  readEntryMenu: ReturnType<typeof useReceivedEntryReading>['menu'];
  destination: ReturnType<typeof useShelfDestination>;
  filmPeers: Map<string, readonly string[]>;
  editionPeers: ReturnType<typeof useReceivedEntryReading>['editionPeers'];
};

function editionOf(entry: PersonalLibraryEntry, controls: Controls) {
  return recordEdition(entry, controls.locale, controls.editionPeers.get(entry.subjectId));
}

function useEntryStatusActions(row: ShelfRow, controls: Controls) {
  const navigate = useNavigate();
  const { entry } = row;
  const { shelfReturn } = controls;
  const opener = useRef<HTMLButtonElement>(null);
  const apply = async (value: string) => {
    await controls.changeState(entry.subjectId, value);
    // The disabled fieldset cannot receive the menu's usual return focus during a pending write.
    requestAnimationFrame(() => {
      if (controls.isCurrent() && document.activeElement === document.body) opener.current?.focus();
    });
  };
  const manage =
    entry.subject && shelfReturn
      ? {
          type: 'item' as const,
          label:
            entry.audience === 'public'
              ? [libraryEntryTitle(entry.subject.type, controls.locale), m.library_visibility_public()].join(' · ')
              : libraryEntryTitle(entry.subject.type, controls.locale),
          onSelect: () => {
            if (!controls.isCurrent()) return;
            controls.remember(entry.subjectId, true);
            void navigate({
              to: '/library/entries/$subjectId',
              params: { subjectId: entry.subjectId },
              state: { libraryShelfReturn: { ...shelfReturn, subjectId: entry.subjectId, locale: controls.locale } },
            });
          },
        }
      : null;
  const quick =
    controls.writeAdmitted &&
    entry.audience === 'private' &&
    selectableEntry(entry) &&
    entry.stateOptions &&
    !row.unknownIntent &&
    !row.unknownLabelIntent &&
    !row.unknownRemove
      ? {
          type: 'radio' as const,
          label: [m.library_menu_status(), m.library_visibility_private()].join(' · '),
          value: entry.state,
          options: entry.stateOptions
            .filter(({ id }) => libraryEntryStateWrite(id))
            .map(({ id, label }) => ({ value: id, label: label.text })),
          onValueChange: (value: string) => void apply(value),
        }
      : null;
  const statusChoices: MenuEntry[] = quick ? [quick] : [];
  if (quick && manage) statusChoices.push({ type: 'separator' }, manage);
  return { manage, quick, statusChoices, opener };
}

function EntryStatus({ row, controls }: { row: ShelfRow; controls: Controls }) {
  const { entry } = row;
  const { manage, quick, statusChoices, opener } = useEntryStatusActions(row, controls);
  const status = visibleStateLabel(entry);
  if (!status || (!quick && !manage)) return status;
  const title = editionOf(entry, controls)?.name ?? titleOf(entry, controls.locale).text;
  const trigger = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="ui-control-sm h-auto min-w-0 max-w-full gap-1 px-0.5 text-start text-[13px] whitespace-normal wrap-anywhere"
      ref={opener}
      data-shelf-entry-status={entry.state}
      title={status}
      aria-label={[
        title,
        status,
        quick || !entry.subject ? m.library_menu_status() : libraryEntryTitle(entry.subject.type, controls.locale),
      ].join(' · ')}
      disabled={!controls.hydrated || controls.pending}
      {...(!quick && manage ? { onClick: manage.onSelect } : {})}
    >
      {entry.audience && controls.layout === 'table' ? (
        <>
          {entry.audience === 'public' ? (
            <GlobeIcon aria-hidden className="size-3!" />
          ) : (
            <LockKeyholeIcon aria-hidden className="size-3!" />
          )}
          {stateLabel(entry.state, entry.stateLabel)}
        </>
      ) : (
        status
      )}
      {quick ? <ChevronDownIcon aria-hidden /> : <ChevronRightIcon aria-hidden className="rtl:rotate-180" />}
    </Button>
  );
  if (!quick) return trigger;
  return (
    <Menu entries={statusChoices} title={title} sheetDescription={quick.label} closeOnNavigation trigger={trigger} />
  );
}
function EntryMenu({
  row,
  controls,
  triggerSlot,
  children,
}: {
  row: ShelfRow;
  controls: Controls;
  triggerSlot?: boolean;
  children?: ReactNode;
}) {
  const navigate = useNavigate();
  const deleteAdmitted = useOperation('library_entry.delete');
  const copiesAdmitted = useOperation('copy.list');
  const progressAdmitted = useOperation('progress_session.list');
  const { entry } = row;
  const title = titleOf(entry, controls.locale).text;
  const edition = editionOf(entry, controls);
  const clue =
    edition?.reference ?? editionDescriptionLabel(edition?.description ?? undefined, title) ?? edition?.actionClue;
  const subjectId = entry.subject?.id;
  const { quick, manage, statusChoices, opener } = useEntryStatusActions(row, controls);
  const entries: MenuEntry[] = [];
  if (subjectId) {
    for (const target of controls.destination(entry, controls.locale).alternatives) {
      entries.push({ type: 'link', ...target });
    }
  }
  if (controls.layout !== 'table') {
    const details = controls.readEntryMenu(row, () => opener.current);
    if (details) entries.push(details);
  }
  if (quick) entries.push({ type: 'submenu', label: quick.label, entries: statusChoices });
  else if (manage) entries.push(manage);
  if (controls.canRetryState(entry.subjectId)) {
    entries.push({
      type: 'item',
      label: m.library_selection_retry(),
      onSelect: () => void controls.retryState(entry.subjectId),
    });
  }
  if (subjectId) {
    if (copiesAdmitted)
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
        label:
          entry.subject?.type === 'schema:Movie' ? m.library_film_viewings() : m.library_progress_index_list_heading(),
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
    <Menu
      entries={entries}
      closeOnNavigation
      title={title}
      sheetDescription={[clue, visibleStateLabel(entry)].filter(Boolean).join(' · ')}
      backLabel={m.library_menu_back()}
      {...(triggerSlot !== undefined ? { triggerSlot } : {})}
      trigger={
        <Button
          ref={opener}
          className={
            triggerSlot
              ? 'ui-touch-target size-9 items-end justify-end rounded-none rounded-ee-lg border-none bg-[radial-gradient(farthest-corner_at_80%_80%,#0009,transparent_74%)] pe-2 pb-1.5 text-white hover:bg-black/30 hover:text-white focus-visible:bg-black/50 aria-expanded:bg-black/40 aria-expanded:text-white [&_svg]:size-4'
              : 'ui-touch-target'
          }
          variant="ghost"
          size={triggerSlot ? 'icon-xs' : 'icon-sm'}
          disabled={!controls.hydrated || controls.pending}
          aria-label={m.library_entry_actions({ title: edition?.name ?? title })}
        >
          <EllipsisIcon aria-hidden="true" />
        </Button>
      }
    >
      {children}
    </Menu>
  );
}
function Updated({ entry, locale }: { entry: PersonalLibraryEntry; locale: string }) {
  return <RelativeTime value={entry.lastActivityAt ?? entry.updatedAt} locale={locale} timeZone="UTC" />;
}
function canSelect(controls: Controls) {
  if (controls.bulkStatusReview?.proposal?.file && controls.bulkStatusReview.phase !== 'complete') return false;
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

function scrollToSelectionAction(event: FocusEvent<HTMLElement>) {
  if (event.target === event.currentTarget) event.currentTarget.scrollIntoView?.({ block: 'start' });
}

function ShelfSelectionLauncher({
  controls,
  trigger,
  bulkRemoval,
}: {
  controls: Controls;
  trigger: RefObject<HTMLButtonElement | null>;
  bulkRemoval: ReturnType<typeof useBulkLibraryRemoval>;
}) {
  if (!canSelect(controls)) return null;
  const count = controls.labelTargets.length;
  const eligibleRows = controls.rows.filter((row) => controls.selectable(row.entry));
  const eligible = eligibleRows.length > 0;
  const pageSelected = eligibleRows.every((row) =>
    controls.labelTargets.some((item) => item.subjectId === row.entry.subjectId),
  );
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 empty:hidden" data-shelf-selection-launcher>
      {eligible && !count ? (
        <Button
          type="button"
          ref={trigger}
          className={controls.selecting ? 'ui-control-sm' : 'ui-touch-target max-md:p-0 @max-3xl/toolbar:p-0 md:ms-1'}
          variant={controls.selecting ? 'outline' : 'ghost'}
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
              <ListChecksIcon aria-hidden />
              <span className="max-md:sr-only @max-3xl/toolbar:sr-only">{m.library_selection_start()}</span>
            </>
          )}
        </Button>
      ) : null}
      {eligible && controls.selecting ? (
        <Button
          type="button"
          className="ui-control-sm aria-disabled:cursor-default aria-disabled:text-muted-foreground max-md:px-1"
          title={pageSelected ? m.library_selection_page_selected() : m.library_selection_page()}
          variant={pageSelected ? 'ghost' : 'outline'}
          size="sm"
          focusableWhenDisabled
          disabled={!controls.hydrated || controls.selectionPending || pageSelected}
          onClick={controls.selectPage}
        >
          {pageSelected ? <CheckIcon aria-hidden /> : <ListChecksIcon aria-hidden className="md:hidden" />}
          <span className="max-md:sr-only">
            {pageSelected ? m.library_selection_page_selected() : m.library_selection_page()}
          </span>
        </Button>
      ) : null}
      {!count ? <BulkLibraryRemovalAction controller={bulkRemoval} pending={controls.pending} /> : null}
    </div>
  );
}

function ShelfSelectionBar({
  controls,
  bulkRemoval,
  selectionLimitReached,
  launcher,
  previewRef,
  correction,
  assistant,
  correctionRef,
}: {
  controls: Controls;
  launcher: RefObject<HTMLButtonElement | null>;
  previewRef: RefObject<HTMLElement | null>;
  correctionRef: RefObject<HTMLDivElement | null>;
  correction: ReturnType<typeof useSelectedEntryCorrection>;
  assistant: ReturnType<typeof useShelfAssistant>;
  bulkRemoval: ReturnType<typeof useBulkLibraryRemoval>;
  selectionLimitReached: boolean;
}) {
  const [chosen, setChosen] = useState('');
  const [suggesting, suggest] = useState(false);
  const count = controls.labelTargets.length;
  const inventory = useShelfInventory(controls.inventory, controls.locale, controls.columns);
  const pageOnly = count > 0 && controls.selected.length === count;
  const canReview = pageOnly || (controls.selected.length > 0 && controls.bulkStatusWriteAdmitted);
  const selectedState = controls.commonStates.some((option) => option.id === chosen) ? chosen : '';
  const nextFocus = useRef<RefObject<HTMLElement | null> | null>(null);
  const [reviewSnapshot, setReviewSnapshot] = useState<string | null>(null);
  const reviewTargets = controls.selectedEntries.map((entry) => reviewItem(entry, controls.locale));
  const signature = selectionReviewSignature(controls.selectedEntries);
  const statusSource =
    pageOnly &&
    controls.inventory &&
    controls.bulkStatusWriteAdmitted &&
    controls.bulkStatusReadAdmitted &&
    controls.commonStates.length &&
    !controls.selectionBlocked &&
    !controls.pending &&
    controls.selectedEntries.every((entry) => entry.audience && entry.incarnationId)
      ? { ...controls.inventory, entries: controls.selectedEntries, choices: controls.commonStates }
      : null;
  const reviewOpen =
    (!suggesting || !!statusSource) &&
    canReview &&
    !!reviewSnapshot &&
    reviewSnapshot === signature &&
    controls.isCurrent();
  const openReview = () => {
    if (canReview && controls.isCurrent()) {
      nextFocus.current = null;
      suggest(false);
      setReviewSnapshot(signature);
    }
  };
  const closeReview = () => {
    setReviewSnapshot(null);
  };
  useEffect(() => {
    if (!reviewSnapshot || reviewSnapshot === signature) return;
    setReviewSnapshot(null);
  }, [reviewSnapshot, signature, controls.isCurrent]);
  const reviewSelectedState = () => {
    if (!canReview || !selectedState || !controls.isCurrent() || reviewSnapshot !== signature) return;
    nextFocus.current = previewRef;
    closeReview();
    void controls.previewSelectedState(selectedState);
  };
  if (!canSelect(controls)) return null;
  const secondaryActions = pageOnly
    ? bulkRemoval.showAction ||
      bulkRemoval.changed ||
      bulkRemoval.error ||
      controls.labelWriteAdmitted ||
      controls.labelRemoveAdmitted
    : canReview
      ? controls.labelWriteAdmitted || controls.labelRemoveAdmitted
      : controls.labelWriteAdmitted && controls.labelRemoveAdmitted;
  return (
    <>
      {count ? (
        <SharedSelectionBar
          floating
          count={count}
          label={(count) =>
            pageOnly
              ? m.library_selection_count({ count })
              : m.library_selection_page_count({ total: count, here: controls.selected.length })
          }
          ariaLabel={m.library_selection_heading()}
          statusMessage={
            selectionLimitReached ? m.library_selection_limit_reached({ limit: shelfSelectionLimit }) : undefined
          }
          primaryAction={
            canReview ? (
              <Button
                className="ui-control max-sm:px-2"
                disabled={controls.selectionPending || !controls.isCurrent()}
                onClick={(event) => {
                  launcher.current = event.currentTarget;
                  openReview();
                }}
              >
                {pageOnly ? m.library_selection_review() : m.library_selection_review_page()}
              </Button>
            ) : (
              <ShelfLabelAction controls={controls} kind={controls.labelWriteAdmitted ? 'assign' : 'unassign'} />
            )
          }
          actions={
            secondaryActions || inventory || assistant ? (
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {assistant?.action}
                {inventory?.action}
                {pageOnly ? <BulkLibraryRemovalAction controller={bulkRemoval} pending={controls.pending} /> : null}
                {canReview ? <ShelfLabelAction controls={controls} /> : null}
                {canReview || controls.labelWriteAdmitted ? (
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
      {assistant?.dialog}
      {inventory?.dialog}
      <SelectionReviewView
        open={reviewOpen}
        onOpenChange={(open) => (open ? openReview() : closeReview())}
        items={reviewTargets}
        excluded={count - reviewTargets.length}
        peers={controls.reviewPeers}
        nextFocus={() => nextFocus.current?.current ?? null}
        onSuggest={statusSource ? () => suggest(true) : undefined}
        assistant={
          suggesting && statusSource && reviewOpen ? (
            <ShelfStatusAssistant
              source={statusSource}
              items={reviewTargets}
              peers={controls.reviewPeers}
              back={() => suggest(false)}
              preview={(proposal) => {
                if (!statusSource.current() || reviewSnapshot !== signature) return;
                nextFocus.current = previewRef;
                closeReview();
                void controls.previewSelectedState(proposal.state, proposal);
              }}
            />
          ) : null
        }
        correction={
          pageOnly && correction.available ? (
            <Button
              variant="outline"
              className="ui-control h-auto max-w-full whitespace-normal"
              disabled={correction.disabled}
              onClick={() => {
                if (!controls.isCurrent() || reviewSnapshot !== signature) return;
                nextFocus.current = correctionRef;
                correction.open();
                closeReview();
              }}
            >
              {m.library_selected_correction_title()}
            </Button>
          ) : null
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

function BulkStatusReview({
  controls,
  previewRef,
  launcher,
}: {
  controls: Controls;
  previewRef: RefObject<HTMLElement | null>;
  launcher: RefObject<HTMLButtonElement | null>;
}) {
  const summaryId = useId();
  const review = controls.bulkStatusReview;
  useVisibleRead(
    review?.manifest,
    review?.shelf === 'waiting' && !controls.pending ? 0 : null,
    () => void controls.refreshBulkStatusShelf(),
  );
  if (!review) return null;
  const retainReviewFocus = async (action: Promise<void>) => {
    await action;
    if (controls.isCurrent() && document.activeElement === document.body) previewRef.current?.focus();
  };
  const pendingWork = !!review.operation && bulkWorkPending(review.operation);
  const observe = review.phase === 'complete' || review.phase === 'uncertain' || review.phase === 'recovering';
  const file = review.proposal?.file;
  const entries = file?.entries ?? controls.selectedEntries;
  const contexts = new Map(entries.map((entry) => [entry.subjectId, currentShelfWorkContext(entry, controls.locale)]));
  const statuses = new Map(entries.map((entry) => [entry.subjectId, reviewStatus(entry)]));
  const items = review.targets.map((target) => ({
    ...target,
    ...(review.proposal && { number: entries.findIndex((entry) => entry.subjectId === target.subjectId) + 1 }),
    context: contexts.get(target.subjectId) ?? null,
    ...statuses.get(target.subjectId),
  }));
  const targetTitles = new Map(review.targets.map((target) => [target.subjectId, target.title]));
  const peers = [
    ...(file ? filePeers(controls, entries) : controls.reviewPeers),
    ...entries
      .filter((entry) => !targetTitles.has(entry.subjectId))
      .map((entry) => ({
        subjectId: entry.subjectId,
        title: titleOf(entry, controls.locale).text,
        context: contexts.get(entry.subjectId) ?? null,
      })),
  ];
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
      ref={previewRef}
      aria-describedby={review.phase === 'ready' ? summaryId : undefined}
      tabIndex={review.phase === 'ready' || review.phase === 'previewing' ? 0 : -1}
      onFocus={scrollToSelectionAction}
      className="max-w-2xl scroll-mt-20 space-y-2 rounded-sm text-sm"
      data-bulk-status-phase={review.phase}
    >
      {review.operationId &&
      (review.phase === 'complete' || review.phase === 'unverified') &&
      controls.bulkStatusReadAdmitted &&
      !controls.pending ? (
        <OperationDetailsLink id={review.operationId} />
      ) : review.operationId && review.phase !== 'ready' ? (
        <OperationReference id={review.operationId} />
      ) : null}
      {review.phase === 'ready' ? (
        <StatusChangeSummary
          id={summaryId}
          items={items}
          state={review.state}
          status={review.stateLabel}
          excluded={file ? 0 : controls.labelTargets.length - items.length}
        />
      ) : null}
      {review.phase === 'uncertain' || review.phase === 'preview-uncertain' ? (
        <div className="space-y-1">
          <p className="font-medium">
            {m.library_bulk_status_review_summary({ count: items.length, status: review.stateLabel })}
          </p>
          <StatusAudience items={items} state={review.state} />
        </div>
      ) : null}
      {review.phase === 'ready' || hasOutstandingTargets(review.targets, review.outcomes) ? (
        <SelectionReviewList
          items={items}
          peers={peers}
          requestedState={review.phase === 'ready' ? review.state : undefined}
          labelledBy={m.library_selection_heading()}
        />
      ) : null}
      {review.phase === 'unverified' && !review.readError ? <p role="alert">{m.ai_handoff_status_check()}</p> : null}
      {review.phase === 'previewing' ? <p role="status">{m.library_bulk_status_previewing()}</p> : null}
      {review.phase === 'preview-uncertain' ? (
        <Button
          className="ui-control"
          variant="outline"
          disabled={controls.pending || !controls.bulkStatusWriteAdmitted}
          onClick={() => void retainReviewFocus(controls.retryBulkStatusPreview())}
        >
          {m.library_bulk_status_retry_preview()}
        </Button>
      ) : null}
      {review.phase === 'uncertain' ? <p role="alert">{m.library_bulk_status_confirmation_uncertain()}</p> : null}
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {review.operationId && (review.phase === 'ready' || review.phase === 'uncertain') ? (
          <Button
            className="ui-control"
            disabled={controls.pending || !controls.bulkStatusWriteAdmitted}
            onClick={() => void retainReviewFocus(controls.confirmSelectedState(review.state))}
          >
            {review.phase === 'uncertain'
              ? m.library_bulk_status_retry_confirmation()
              : m.library_bulk_status_confirm()}
          </Button>
        ) : null}
        {review.phase === 'ready' || review.phase === 'unverified' ? (
          <Button
            className="ui-control"
            variant="outline"
            disabled={controls.pending}
            onClick={() => {
              if (!controls.isCurrent()) return;
              controls.invalidateBulkStatusReview(false);
              if (launcher.current?.isConnected) launcher.current.focus();
            }}
          >
            {m.action_cancel()}
          </Button>
        ) : null}
      </div>
      {review.phase === 'confirming' ? <p role="status">{m.library_bulk_status_confirming()}</p> : null}
      {pendingWork && review.operation ? (
        <p role="status">
          {phaseLabel(review.operation.phase)} ·{' '}
          {m.library_bulk_status_result_count({
            status: m.library_bulk_recovery_count_success(),
            count: review.operation.counts.applied,
          })}
        </p>
      ) : review.phase === 'recovering' ? (
        <p role="status">{m.library_bulk_status_recovering()}</p>
      ) : null}
      {review.readError ? <p role="alert">{m.library_bulk_status_read_error()}</p> : null}
      {review.operation && observe && controls.bulkStatusReadAdmitted && !review.readError ? (
        <BulkResultUpdates
          operation={review.operation}
          observed={!!review.observed}
          busy={controls.pending}
          update={() => void controls.recoverBulkStatus()}
        />
      ) : review.operationId && (review.readError || review.phase === 'unverified') ? (
        <Button
          className="ui-control"
          variant="outline"
          disabled={controls.pending || !controls.bulkStatusReadAdmitted}
          onClick={() => void retainReviewFocus(controls.recoverBulkStatus())}
        >
          {m.library_bulk_status_recover()}
        </Button>
      ) : null}
      {review.shelf === 'failed' ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="status">{m.library_bulk_status_result_shelf()}</p>
          <Button
            className="ui-control"
            variant="outline"
            disabled={controls.pending}
            onClick={() => void controls.refreshBulkStatusShelf()}
          >
            {m.library_window_retry()}
          </Button>
        </div>
      ) : null}
      {review.phase !== 'ready' && review.phase !== 'unverified' ? (
        <SelectionResultView peers={peers} results={results} requestedStatus={review.stateLabel} contexts={contexts} />
      ) : null}
    </section>
  );
}

function ShelfEntryIdentity({
  entry,
  controls,
  includeType = false,
  playMeasure,
}: {
  entry: PersonalLibraryEntry;
  controls: Controls;
  includeType?: boolean;
  playMeasure?: string | undefined;
}) {
  const edition = editionOf(entry, controls);
  return (
    <span className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground empty:hidden" data-shelf-entry-identity>
      {controls.sort?.orderBy === 'priority' && entry.priority !== undefined ? (
        entry.priority === null ? (
          <span>{m.library_rich_entry_unranked()}</span>
        ) : (
          <span className="font-semibold text-foreground tabular-nums">
            <span aria-hidden>#{entry.priority}</span>
            <span className="sr-only">{m.library_rich_entry_priority_value({ value: entry.priority })}</span>
          </span>
        )
      ) : null}
      {includeType && entry.subject?.typeLabel && controls.type !== entry.subject.type ? (
        <span>{entry.subject.typeLabel}</span>
      ) : null}
      {edition?.description && (
        <bdi lang={edition.description.language} className="line-clamp-2 wrap-anywhere">
          {edition.description.value}
        </bdi>
      )}
      {edition?.peers && <ResourceIdentifier value={edition.id} peers={edition.peers} label={edition.title} />}
      {entry.subject?.type === 'schema:Movie' && entry.subject.id === entry.subjectId && !controls.selecting && (
        <Exposure operation="progress_session.list">
          <ListRowControl className="w-fit">
            <Link
              to="/library/progress"
              search={{ subjectId: entry.subjectId }}
              preload={false}
              className="ui-control inline-flex flex-wrap items-center gap-x-2 text-sm font-medium text-primary underline-offset-4 hover:underline"
              onClick={(event) => {
                if (!controls.isCurrent() || !controls.progressAdmitted()) event.preventDefault();
                else controls.remember(entry.subjectId);
              }}
            >
              <span className="underline underline-offset-4">{m.library_film_viewings()}</span>
              <span className="sr-only">{titleOf(entry, controls.locale).text}</span>
              <bdi className="text-xs font-normal text-muted-foreground">
                {shortenIdentifier(entry.subjectId, controls.filmPeers.get(entry.subjectId))}
              </bdi>
            </Link>
          </ListRowControl>
        </Exposure>
      )}
      {!controls.selecting && gameShelfType(entry.subject?.type) && (
        <GamePlayLinks
          measure={playMeasure}
          entry={entry}
          locale={controls.locale}
          name={edition?.name ?? titleOf(entry, controls.locale).text}
          isCurrent={controls.isCurrent}
          progressAdmitted={controls.progressAdmitted}
        />
      )}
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

function reviewItem(entry: StatusEntry, locale: string): SelectionReviewItem {
  return {
    subjectId: entry.subjectId,
    title: titleOf(entry, locale).text,
    context: currentShelfWorkContext(entry, locale),
    ...reviewStatus(entry),
  };
}

function filePeers(controls: Controls, entries: readonly StatusEntry[]) {
  const ids = new Set(entries.map((entry) => entry.subjectId));
  return controls.rows
    .filter(({ entry }) => entry.subject && !ids.has(entry.subjectId))
    .map(({ entry }) => reviewItem(entry, controls.locale));
}

function reviewStatus(entry: StatusEntry) {
  const stateLabel = visibleStateLabel(entry);
  return {
    state: entry.state,
    ...(entry.audience && { audience: entry.audience }),
    ...(stateLabel ? { stateLabel } : {}),
  };
}

function visibleStateLabel(entry: StatusEntry) {
  const status = stateLabel(entry.state, entry.stateLabel);
  if (!entry.audience || !status) return status;
  return [status, entry.audience === 'public' ? m.library_visibility_public() : m.library_visibility_private()].join(
    ' · ',
  );
}

function TileProgress({ progress }: { progress: ReturnType<typeof entryProgress> }) {
  return progress ? (
    <div className="mt-1 text-xs text-muted-foreground [&_[data-slot=progress]]:max-w-16 [&_[data-slot=progress-row]]:justify-center [&_[data-slot=progress-row]]:gap-x-1.5 [&_[data-slot=progress-track]]:h-1">
      <ProgressRow {...progress} />
    </div>
  ) : null;
}

function GridView({ controls, size }: { controls: Controls; size: ShelfSize }) {
  const { rows, locale } = controls;
  return (
    <CoverGrid ratio="5:7" {...shelfGrid[size]}>
      {rows.map((row) => {
        const { entry } = row;
        const progress = entryProgress(entry, locale);
        const title = titleOf(entry, locale);
        const edition = editionOf(entry, controls);
        const selection = selectionControl(entry, controls);
        const notes =
          row.conflict || row.failure ? (
            <div className="space-y-1">
              {row.conflict ? <p role="status">{m.library_conflict()}</p> : null}
              {row.failure ? (
                <p role="alert">{row.unknownIntent ? m.library_selection_unknown() : failureText(row.failure)}</p>
              ) : null}
            </div>
          ) : row.statusSaved && entry.stateLabel ? (
            <p role="status" className="mt-1 text-xs">
              {m.library_subject_state_saved({ state: entry.stateLabel })}
            </p>
          ) : undefined;
        return (
          <EntryMenu key={entry.subjectId} row={row} controls={controls} triggerSlot>
            <CoverCard
              {...(entry.subject ? { href: controls.destination(entry, locale).href } : {})}
              compactTitle
              {...(edition && { linkLabel: edition.name })}
              coverControls={
                <>
                  <ShelfSelectionControl
                    label={edition?.name ?? title.text}
                    selection={selection}
                    className="absolute start-2 z-20 w-auto rounded-md bg-background p-1.5 shadow-sm @max-[88px]/cover-controls:top-2 @min-[88px]/cover-controls:bottom-2 [&_[data-slot=checkbox]]:after:-inset-[14px]"
                  />
                  {!controls.selecting && controls.readEntry(row, 'cover')}
                  <ListRowControl className="absolute! end-0 bottom-0 z-20">
                    <MenuTriggerSlot />
                  </ListRowControl>
                </>
              }
              title={title.text}
              {...(title.lang ? { titleLang: title.lang } : {})}
              cover={coverOf(entry)}
              secondary={
                <>
                  <ShelfEntryIdentity entry={entry} controls={controls} />
                  {(edition || gameShelfType(entry.subject?.type)) && (
                    <span className="text-xs">{visibleStateLabel(entry)}</span>
                  )}
                  <TileProgress progress={progress} />
                  {notes}
                </>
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
        const name = editionOf(entry, controls)?.name ?? title;
        const status = visibleStateLabel(entry);
        const progress = entryProgress(entry, locale);
        const selection = selectionControl(entry, controls);
        if (!entry.subject)
          return (
            <li key={entry.subjectId} className="space-y-2 border-b py-3">
              <Tombstone shape="row" labels={{ unavailable: m.library_subject_unavailable() }} />
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                {status ? <span>{status}</span> : null}
                {progress ? <ProgressRow {...progress} /> : null}
                {!controls.selecting && controls.readEntry(row, 'list')}
                <EntryMenu row={row} controls={controls}>
                  <span className="max-md:hidden">
                    <Updated entry={entry} locale={locale} />
                  </span>
                </EntryMenu>
              </div>
            </li>
          );
        // Keep an unscaled amount next to the session it opens, even on a narrow screen.
        const playMeasure =
          !controls.selecting &&
          entry.subject.id === entry.subjectId &&
          gameShelfType(entry.subject.type) &&
          progress?.value === null
            ? progress.label
            : undefined;
        return (
          <ShelfListRow
            key={entry.subjectId}
            href={controls.destination(entry, locale).href}
            cover={coverOf(entry)}
            title={title}
            {...(name !== title && { primaryLinkLabel: name })}
            {...(localizedTitle.lang ? { titleLang: localizedTitle.lang } : {})}
            meta={
              <>
                <ShelfSelectionControl label={name} selection={selection} className="w-fit" />
                <ShelfEntryIdentity entry={entry} controls={controls} includeType playMeasure={playMeasure} />
              </>
            }
            {...(progress && !playMeasure ? { progress } : {})}
            {...(status ? { status: <EntryStatus row={row} controls={controls} /> } : {})}
            date={
              <span className="inline-flex flex-wrap items-center gap-1">
                {!controls.selecting && controls.readEntry(row, 'list')}
                <EntryMenu row={row} controls={controls}>
                  <span className="max-md:hidden">
                    <Updated entry={entry} locale={locale} />
                  </span>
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
  const sortable =
    entries && progress && !!controls.sort && !controls.filterSort?.titlePrefix && !controls.filterSort?.titleContains;
  const chosen = (shelfColumns(controls.columns) ?? shelfColumnIds.join(',')).split(',');
  const columns: ShelfColumn[] = shelfColumnIds.map((id) => ({
    id,
    label: shelfColumnLabel(id),
    visible: chosen.includes(id),
    sortable: sortable && ['added', 'finished', 'lastActivity'].includes(id),
  }));
  const tableRows: ShelfTableRow[] = rows.map((row) => {
    const { entry } = row;
    const title = titleOf(entry, locale);
    const edition = editionOf(entry, controls);
    const selection = selectionControl(entry, controls);
    const progress = entryProgress(entry, locale);
    return {
      id: entry.subjectId,
      href: entry.subject ? controls.destination(entry, locale).href : '',
      ...selection,
      selectable: !!selection,
      selectLabel: edition?.name ?? title.text,
      ...(edition && { primaryLinkLabel: edition.name }),
      titleContext: <ShelfEntryIdentity entry={entry} controls={controls} />,
      title: title.text,
      ...(title.lang ? { titleLang: title.lang } : {}),
      cover: coverOf(entry),
      progress: progress ? <ProgressRow {...progress} /> : null,
      type: entry.subject?.typeLabel,
      status: <EntryStatus row={row} controls={controls} />,
      added: <RelativeTime value={entry.createdAt} locale={locale} timeZone="UTC" />,
      finished: entry.finishedAt ? (
        <RelativeTime value={entry.finishedAt} locale={locale} timeZone="UTC" />
      ) : (
        <span className="text-muted-foreground" title={m.library_shelf_no_finish()}>
          <span aria-hidden="true">—</span>
          <span className="sr-only">{m.library_shelf_no_finish()}</span>
        </span>
      ),
      lastActivity: <Updated entry={entry} locale={locale} />,
      actions: (
        <>
          {controls.readEntry(row)}
          <EntryMenu row={row} controls={controls} />
        </>
      ),
    };
  });
  return (
    <ShelfTable
      narrowDates={controls.columns ? 'all' : 'current'}
      actionsLabel={m.library_column_actions()}
      selection={{ label: m.library_selection_start(), trigger: 'checkbox' }}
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
        controls.rememberSort?.(field);
        void navigate({
          to: '/library',
          search: (previous) => {
            const { state: _state, cursor: _cursor, page: _page, columns: _columns, ...rest } = previous;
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

type ShelfEntriesProps = {
  statusFile?: ReturnType<typeof useStatusFile>;
  toolbar?: (selection: ReactNode) => ReactNode;
  rememberSort?: ReturnType<typeof useShelfSortReturn>;
  mutationLease?: ShelfMutationLease;
  isCurrent?: () => boolean;
  refreshEntries?: () => Promise<void>;
  refreshAfterBulk?: (() => Promise<(() => void) | null>) | undefined;
  requestedCursor?: string | undefined;
  empty?: ReactNode;
  type?: string;
  scoreQuestion?: LibraryScoreQuestion;
  viewerFacts?: LibraryViewerFacts;
  entries: PersonalLibraryEntry[];
  locale: string;
  layout: ShelfLayout;
  size: ShelfSize;
  sort?: ShelfSort;
  filterSort?: ShelfSort & ShelfTitleFilter;
  columns?: string;
  cursor?: string;
  pageNumber?: number;
  paginationEnd?: ReactNode;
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
    ? JSON.stringify([
        props.type,
        props.state,
        props.sort,
        props.filterSort?.titleContains,
        props.filterSort?.titlePrefix,
        props.requestedCursor ?? props.cursor,
        props.pageNumber,
      ])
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
  const summaryAcknowledged = useContext(ShelfSummaryAcknowledgement);
  const onBulkRemovalLanded = (targets: readonly ShelfRemovalIdentity[]) => {
    if (source.generation !== sourceGeneration || !source.active || !(latest.current?.() ?? true)) return;
    if (targets.some((target) => !source.landedEntries.some((known) => known.removeKey === target.removeKey))) {
      summaryAcknowledged?.();
    }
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
      shelfReturn={
        session.state === 'signed-in' && entryAdmitted
          ? {
              viewer: session.subject,
              view: validateShelfSearch({ ...location.search, cursor: props.cursor, page: props.pageNumber }),
            }
          : undefined
      }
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
  toolbar,
  rememberSort,
  shelfReturn,
  statusFile,
  locale,
  layout,
  size,
  sort,
  filterSort,
  type,
  columns,
  cursor,
  pageNumber,
  paginationEnd,
  state,
  mutationLease,
  onBulkRemovalLanded,
  isCurrent,
  empty,
  population,
  readingOrigin,
  refreshEntries,
  refreshAfterBulk,
  scoreQuestion,
  viewerFacts,
}: ShelfEntriesProps & {
  shelfReturn: Controls['shelfReturn'];
  mutationLease: ShelfMutationLease;
  onBulkRemovalLanded: (targets: readonly ShelfRemovalIdentity[]) => void;
  population: readonly PersonalLibraryEntry[];
  readingOrigin: object;
}) {
  const hydrated = useHydrated();
  const shelfRows = useShelfRows(
    entries,
    locale,
    mutationLease,
    isCurrent,
    cursor ?? null,
    pageNumber,
    state,
    refreshAfterBulk,
  );
  const reading = useReceivedEntryReading({
    originKey: readingOrigin,
    population,
    rows: shelfRows.rows,
    locale,
    isCurrent: shelfRows.isCurrent,
    progressAdmitted: shelfRows.progressAdmitted,
  });
  const back = useShelfReturn(reading.shelf, shelfRows.isCurrent, sort, shelfRows.rows);
  const [selecting, setSelecting] = useState(false);
  const [selectionLimitReached, setSelectionLimitReached] = useState(false);
  const correctionAccess = useSelectedEntryCorrectionAccess();
  const launcher = useRef<HTMLButtonElement>(null);
  const selectionTrigger = useRef<HTMLButtonElement>(null);
  const previewRef = useRef<HTMLElement>(null);
  const correctionRef = useRef<HTMLDivElement>(null);
  const correction = useSelectedEntryCorrection({
    entries: shelfRows.rows.map((row) => row.entry),
    selected: shelfRows.selected,
    isCurrent: shelfRows.isCurrent,
    lease: mutationLease,
    refreshEntries:
      correctionAccess && shelfRows.selected.length === shelfRows.labelTargets.length ? refreshEntries : undefined,
    onClose: () => {
      if (launcher.current?.isConnected) launcher.current.focus();
    },
  });
  const assistant = useShelfAssistant(
    correctionAccess && shelfRows.writeAdmitted && !correction.editor && !shelfRows.labelSelectionBlocked
      ? shelfRows.inventory
      : null,
    mutationLease,
    refreshEntries,
  );
  const destination = useShelfDestination();
  const controls: Controls = {
    ...shelfRows,
    filmPeers: identityPeers(
      shelfRows.rows.filter(
        ({ entry }) => entry.subject?.type === 'schema:Movie' && entry.subject.id === entry.subjectId,
      ),
      (row) => row.entry.subjectId,
      (row) => [titleOf(row.entry, locale).text],
    ),
    editionPeers: reading.editionPeers,
    reviewPeers: shelfRows.selected.length
      ? shelfRows.rows
          .filter(({ entry }) => entry.subject && !shelfRows.selected.includes(entry.subjectId))
          .map(({ entry }) => ({
            subjectId: entry.subjectId,
            title: titleOf(entry, locale).text,
            context: currentShelfWorkContext(entry, locale),
          }))
      : [],
    remember: back.remember,
    rememberSort,
    selecting: selecting || shelfRows.labelTargets.length > 0,
    toggleSelection: () => setSelecting((active) => !active),
    shelfReturn,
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
      window.requestAnimationFrame(() => selectionTrigger.current?.focus());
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
    readEntryMenu: reading.menu,
    destination,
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
    refreshAfterBulk,
  });
  const leaving = shelfRows.rows.find((row) => row.entry.subjectId === shelfRows.removing)?.entry;
  const noticeRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (shelfRows.statusNotice && document.activeElement === document.body) noticeRef.current?.focus();
  }, [shelfRows.statusNotice]);
  const statusNotice = shelfRows.statusNotice && (
    <p ref={noticeRef} tabIndex={-1} role="status" className="rounded-lg bg-muted px-3 py-2 text-sm wrap-anywhere">
      {shelfRows.statusNotice}
    </p>
  );
  const fileDialog = statusFile && (
    <StatusFileDialog
      file={statusFile}
      previewRef={previewRef}
      blocked={
        controls.pending ||
        !!bulkRemoval.review ||
        !!correction.editor ||
        (!!controls.bulkStatusReview && controls.bulkStatusReview.phase !== 'complete')
      }
    >
      {({ source, suggestion }, proceed) =>
        controls.rows.some(
          (row) =>
            (row.unknownIntent || row.unknownLabelIntent || row.unknownRemove) &&
            source.entries.some((entry) => row.entry.subjectId === entry.subjectId),
        ) ? (
          <p role="alert">{m.library_selection_unknown()}</p>
        ) : (
          <ShelfStatusAssistant
            source={source}
            initial={suggestion}
            items={source.entries.map((entry) => reviewItem(entry, locale))}
            peers={filePeers(controls, source.entries)}
            preview={(proposal) => {
              if (!source.current() || !controls.isCurrent()) return;
              proceed();
              void controls.previewSelectedState(proposal.state, { ...proposal, file: source });
            }}
          />
        )
      }
    </StatusFileDialog>
  );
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
        {toolbar?.(null)}
        {fileDialog}
        {statusNotice || empty}
        {paginationEnd}
      </>
    );
  const actions = <ShelfSelectionLauncher controls={controls} bulkRemoval={bulkRemoval} trigger={selectionTrigger} />;
  const selection = (
    <ShelfSelectionBar
      controls={controls}
      bulkRemoval={bulkRemoval}
      selectionLimitReached={selectionLimitReached}
      launcher={launcher}
      previewRef={previewRef}
      correction={correction}
      assistant={assistant}
      correctionRef={correctionRef}
    />
  );
  return (
    <>
      {toolbar ? toolbar(actions) : actions}
      {fileDialog}
      {statusNotice}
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
      {correction.editor ? (
        <div ref={correctionRef} tabIndex={-1} onFocus={scrollToSelectionAction} className="min-w-0 scroll-mt-20">
          {correction.editor}
        </div>
      ) : null}
      <BulkStatusReview
        controls={controls}
        previewRef={previewRef}
        launcher={controls.bulkStatusReview?.proposal?.file && statusFile ? statusFile.launcher : launcher}
      />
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
                ...(filterSort ?? sort),
                ...(columns ? { columns } : {}),
                ...(type ? { type } : {}),
                ...(state ? { state } : {}),
                ...(cursor ? { cursor } : {}),
                ...(pageNumber ? { page: String(pageNumber) } : {}),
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
        onClick={back.openWork}
        data-personal-library-shelf-focus=""
        className="min-w-0 outline-none [--shelf-header-top:var(--shell-header-height)]"
      >
        <fieldset disabled={shelfRows.pending} aria-busy={shelfRows.pending} className="min-w-0">
          <legend className="sr-only">{m.library_heading()}</legend>
          {layout === 'grid' ? <GridView controls={controls} size={size} /> : null}
          {layout === 'list' ? <ListView controls={controls} /> : null}
          {layout === 'table' ? <TableView controls={controls} {...(state ? { state } : {})} /> : null}
        </fieldset>
      </div>
      {reading.surface(back.openChapter)}
      {paginationEnd}
      {selection}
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
  const back = useShelfReturn(reading.shelf, props.readIsCurrent);
  return (
    <div
      ref={reading.shelf}
      tabIndex={-1}
      className="min-w-0 space-y-4 focus-visible:outline-ring [--shelf-header-top:var(--shell-header-height)]"
      onClick={back.openWork}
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
  const destination = useShelfDestination();
  const selection = useConsolidationSelection();
  const choices =
    selection &&
    selectionGroups(
      entries
        .filter((entry) => entry.subject)
        .map((entry) => ({
          subjectId: entry.subjectId,
          title: titleOf(entry, locale).text,
          context: currentShelfWorkContext(entry, locale),
        })),
    );
  const selectLabel = (entry: LabelShelfEntry, title: string) => {
    if (!choices?.names.has(entry.subjectId)) return title;
    const peers = choices.peers.get(entry.subjectId);
    const facts =
      currentShelfWorkContext(entry, locale)
        ?.facts.slice(0, 2)
        .map((fact) => fact.text) ?? [];
    return [title, ...facts, peers && shortenIdentifier(entry.subjectId, peers)].filter(Boolean).join(' · ');
  };
  const workContext = (entry: LabelShelfEntry) => {
    const peers = choices?.peers.get(entry.subjectId);
    return (
      <>
        {peers && <ResourceIdentifier value={entry.subjectId} peers={peers} label={titleOf(entry, locale).text} />}
        <ShelfWorkContextView entry={entry} locale={locale} isCurrent={isCurrent} />
      </>
    );
  };
  const removeAdmitted = useOperation('library_label.unassign');
  const display: ShelfDisplay = { layout, size, ...(columns ? { columns } : {}) };
  const assignmentMenu = (entry: LabelShelfEntry, title: string) => {
    const { alternatives } = destination(entry, locale);
    return removeAdmitted || alternatives.length ? (
      <Menu
        title={m.library_entry_actions({ title })}
        backLabel={m.library_menu_back()}
        trigger={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="ui-touch-target shrink-0"
            aria-label={m.library_entry_actions({ title })}
          >
            <EllipsisIcon aria-hidden="true" />
          </Button>
        }
        closeOnNavigation
        content={
          <div className="ui-menu-list">
            {alternatives.map(({ href, label }) => (
              <a key={href} href={href} className="ui-menu-row">
                {label}
              </a>
            ))}
            <LabelAssignmentRemoveForm
              display={display}
              {...(isCurrent ? { isCurrent } : {})}
              entry={entry}
              labelName={label.name}
              locale={locale}
              csrfToken={csrfToken}
            />
          </div>
        }
      />
    ) : null;
  };
  const actions = (entry: LabelShelfEntry, title: string) => {
    const details = readingTrigger(entry);
    const menu = assignmentMenu(entry, title);
    if (!details && !menu) return null;
    return (
      <span className="flex min-w-0 max-w-full flex-wrap items-center justify-center">
        {details}
        {menu}
      </span>
    );
  };
  if (layout === 'grid')
    return (
      <CoverGrid ratio="5:7" {...shelfGrid[size]}>
        {entries.map((entry) => {
          const title = titleOf(entry, locale);
          const selectionForEntry = selection?.(entry);
          if (!entry.subject)
            return (
              <div key={entry.id} className="flex min-w-0 flex-col pb-2">
                <Tombstone shape="card" className="flex-1" labels={{ unavailable: title.text }} />
                <ShelfSelectionControl
                  label={selectLabel(entry, title.text)}
                  selection={selectionForEntry}
                  className="mx-auto w-fit"
                />
                {actions(entry, title.text)}
              </div>
            );
          return (
            <CoverCard
              key={entry.id}
              href={destination(entry, locale).href}
              title={title.text}
              {...(title.lang ? { titleLang: title.lang } : {})}
              cover={shelfCover(entry.subject)}
              secondary={
                <>
                  <ShelfSelectionControl
                    label={selectLabel(entry, title.text)}
                    selection={selectionForEntry}
                    className="mx-auto w-fit"
                  />
                  {workContext(entry)}
                  {entry.state ? <div className="mt-1 text-xs">{entry.stateLabel ?? m.library_other()}</div> : null}
                  <TileProgress progress={entryProgress(entry, locale)} />
                </>
              }
              menuTrigger={actions(entry, title.text)}
            />
          );
        })}
      </CoverGrid>
    );
  if (layout === 'list')
    return (
      <ShelfList>
        {entries.map((entry) => {
          const title = titleOf(entry, locale);
          const selectionForEntry = selection?.(entry);
          if (!entry.subject)
            return (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-3">
                <Tombstone shape="row" labels={{ unavailable: title.text }} />
                <ShelfSelectionControl
                  label={selectLabel(entry, title.text)}
                  selection={selectionForEntry}
                  className="w-fit"
                />
                {actions(entry, title.text)}
              </li>
            );
          const progress = entryProgress(entry, locale);
          return (
            <ShelfListRow
              key={entry.id}
              href={destination(entry, locale).href}
              cover={shelfCover(entry.subject)}
              title={title.text}
              {...(title.lang ? { titleLang: title.lang } : {})}
              meta={
                <>
                  <ShelfSelectionControl
                    label={selectLabel(entry, title.text)}
                    selection={selectionForEntry}
                    className="w-fit"
                  />
                  <span>{entry.subject.typeLabel}</span>
                  {workContext(entry)}
                </>
              }
              {...(entry.state ? { status: entry.stateLabel ?? m.library_other() } : {})}
              {...(progress ? { progress } : {})}
              date={actions(entry, title.text)}
              labels={{
                select: title.text,
                menu: m.library_entry_actions({ title: title.text }),
                status: m.library_entry_status(),
              }}
            />
          );
        })}
      </ShelfList>
    );
  const chosen = (shelfColumns(columns) ?? shelfColumnIds.join(',')).split(',');
  const statusVisible = chosen.includes('status');
  // Label assignments supply a combined reading state without dates or a client sort.
  const tableColumns: ShelfColumn[] = [
    { id: 'cover', label: m.library_column_cover(), visible: chosen.includes('cover') },
    { id: 'title', label: m.library_column_title(), visible: true },
    {
      id: 'type',
      label: m.library_column_type(),
      visible: chosen.includes('type') && entries.some((entry) => entry.subject?.typeLabel),
    },
    {
      id: 'status',
      label: m.library_label_table_status_progress(),
      visible: statusVisible,
    },
  ];
  const tableRows: ShelfTableRow[] = entries.map((entry) => {
    const entryTitle = titleOf(entry, locale);
    const progress = entryProgress(entry, locale);
    const selectionForEntry = selection?.(entry);
    return {
      id: entry.id,
      title: entry.subject ? (
        entryTitle.text
      ) : (
        <Tombstone shape="row" labels={{ unavailable: m.library_subject_unavailable() }} />
      ),
      ...(entryTitle.lang ? { titleLang: entryTitle.lang } : {}),
      href: entry.subject ? destination(entry, locale).href : '',
      cover: shelfCover(entry.subject),
      ...selectionForEntry,
      selectLabel: selectLabel(entry, entryTitle.text),
      titleContext: entry.subject ? workContext(entry) : null,
      type: entry.subject?.typeLabel,
      status: (
        <div className="min-w-0 space-y-1">
          {entry.state ? <span>{entry.stateLabel ?? m.library_other()}</span> : null}
          {progress ? <ProgressRow {...progress} /> : null}
        </div>
      ),
      actions: actions(entry, entryTitle.text),
    };
  });
  return (
    <ShelfTable
      rows={tableRows}
      columns={tableColumns}
      actionsLabel={m.library_column_actions()}
      selection={{ label: m.library_selection_start(), trigger: 'checkbox' }}
      onSort={() => {}}
    />
  );
}

/** Content currentness or voter standing refused this owner-wide score order. */
export function ShelfScoreUnavailable({ locale, view }: { locale: string; view: ShelfSearch }) {
  const { cursor: _cursor, page: _page, ...restart } = view;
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
