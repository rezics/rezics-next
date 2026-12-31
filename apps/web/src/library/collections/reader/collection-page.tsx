import { CollectionDesignationControl } from '../../../features/catalogue/collection-designation';
import { CollectionCapabilityFields } from '../editor/collection-capability-fields';
import { PrivateReading } from '../plan/reading';
import { CollectionPageTrail, memberPageLabel, useCollectionPages } from '../directory/collection-page-trail';
import { ReadingShift } from '../editor/reading-shift';
import { ListAssistant } from '../editor/list-assistant';
import { admitsOrder, sameList, type ReadOrderPage } from '../editor/list-order';
import { readingTarget } from '../reading-schedule';
import { ReadingCalendar } from './collection-public-reading/reading-calendar';
import { usePublicCollectionRestore } from './collection-public-reading/document';
import { LibraryDisclosureSummary } from '../../disclosure-summary';
import { CollectionApplicationFilter, SubjectApplicationsEditor } from '../collection-applications';
import { cn } from '@rezics/ui/utils';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { CollectionReadingToolbar } from './collection-reading-toolbar';
import { CollectionSaveReview } from '../editor/collection-save-review/review';
import { CollectionFilteredActions } from './collection-filtered-actions';
import { collectionTextIssue } from '../editor/collection-text-input';
import {
  batchRemoveCollectionMembers,
  transferCollectionMembers,
  type CollectionBatchResult,
  type CollectionTransferResult,
} from '../collection-commands';
import { CollectionBatchRemoveConfirmation, removalIdentity, RemovedItem } from '../editor/collection-batch-remove';
import { CollectionDraftPreview } from '../editor/collection-draft-preview';
import { introductionDraft, reviewIntroduction } from '../editor/collection-introduction-draft';
import { CollectionIntroductionFields } from '../editor/collection-introduction-fields';
import { useCollectionDraftNavigation } from '../editor/collection-draft-navigation';
import { CollectionMoveChooser, type CollectionMoveChoice } from '../editor/collection-move-chooser';
import { readCollectionDestination } from './collection-read';
import { readCollectionMovePlacements } from '../editor/collection-move-read';
import {
  collectionTransferDestinationRead,
  collectionTransferMatchedSource,
  collectionTransferReceipt,
  collectionTransferReceiptUpdate,
  type CollectionTransferReceipt,
  type CollectionTransferReview,
  type CollectionTransferReviewState,
} from '../editor/collection-placement-journey/transfer';
import { CollectionTransferReceiptPanel } from '../editor/collection-transfer-receipt';
import { CollectionTransferReviewPanel } from '../editor/collection-transfer-review';
import { CollectionAddMembers } from '../editor/collection-add-members';
import {
  CollectionLinkCopy,
  collectionPositionScopeMessage,
  copyCollectionLink,
  copyCollectionMemberReference,
  type CollectionReadMember,
} from './collection-member-details';
import { CollectionMemberFinder } from './collection-member-finder';
import { ResourceMoreActions } from '../../../report/content-actions';
import { memberHref, memberTitle, memberTarget } from '../collection-resource';
import { useCollectionReadingView } from './collection-reading-view';
import { CollectionDirectoryLink } from '../collection-access';
import {
  directoryForCollection,
  libraryIsExternal,
  listsReturnTo,
  myListsHref,
  openCollectionDirectory,
} from '../directory/mine-collections-return';
import { ArrowLeftIcon, ArrowDownIcon, ArrowRightIcon, ArrowUpIcon, CheckIcon, ChevronsLeftIcon } from 'lucide-react';
import { CollectionReadMembers, CollectionReadingTools } from './collection-reading';
import {
  collectionPageIsFiltered,
  collectionPositionScope,
  collectionReadingPageKey,
} from './collection-public-reading/position';
import { CollectionHeader } from './collection-header';
import { CollectionPrivateCopy } from '../editor/collection-private-copy-view';
import { collectionPrivateCopyLabels } from '../editor/collection-private-copy-labels';
import { privateFollowCountsHref } from '../../private-follow-counts-link';
import { ResourceAccessLink } from '../../../accounts/resource-access/link';
import { CollectionMembersStatus } from './collection-members-status';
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
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { CoverSources } from '../../../shell/cover-credit';
import { useSession } from '../../../session';
import {
  useCollectionCurrentAdmission,
  type CollectionAdmission,
  type CollectionOperation,
} from './collection-current-admission';
import { collectionFindTarget } from '../../../subject/collection-return';
import { pageText } from '../../../features/pages/shared';
import { libraryTitleValue } from '../../title';
import {
  deleteCollection,
  moveCollectionMember,
  removeCollectionMember,
  restoreCollectionMember,
  updateCollection,
  updateMemberNote,
  type CollectionWriteResult,
} from '../editor/collection-edit';
import { collectionRequestVariant, type CollectionPageResult, type EditableCollectionPage } from './collection-load';
import { admitsCollectionOperation, type CollectionMemberUndo } from '../collection-records';
import type { CollectionMember, CollectionVisibility } from '../../reads';
import { LibraryWorkspace } from '../../workspace/panes';
import { CollectionSections } from '../../workspace/collection-sections';
import { LibraryNavigationNotice, libraryNavigationMenuEntries } from '../../workspace/library-nav';
import { useCurrentLibraryNavigation } from '../../workspace/pins-current';
import { PinControlNotice, usePinControlActions } from '../../workspace/pin-control';
import { CollectionFilterFeedback, CollectionFilters } from './collection-filters';
import { collectionPageAddress, reorderCollectionMembers } from '../collection-presentation';
import { CollectionFollow } from './collection-follow';
import { CollectionExport } from './collection-export';
import { collectionViewerProjection } from './collection-viewer/model';
import {
  BulkOccurrenceRemoveJourney,
  bulkOccurrenceRemoveRestoreAvailable,
  bulkOccurrenceRemoveUndoReceipt,
  matchesOccurrenceRemoval,
  captureBulkOccurrenceRemove,
  selectedOccurrence,
  createBulkOccurrenceRemoveManifest,
} from '../../bulk-occurrence-remove';
import { BulkOccurrenceRemoveJourneyControls, BulkOccurrenceRemoveReview } from '../../bulk-occurrence-remove-review';
import { bulkStatusSender } from '../../bulk-status';
import { hasAudience } from '../../bulk-collection-destination';
import { FilteredOccurrenceRemoval, filteredOccurrenceRemovalManifest } from '../../bulk-filtered-occurrence-removal';
import { filteredOccurrenceRemovalSender } from '../../bulk-filtered-occurrence-removal-server';
import { FilteredOccurrenceRemovalReview } from '../../bulk-filtered-occurrence-removal-view';
import { readBulkOperation } from '../../bulk-operation-recovery-server';
import { receiveUndoEvidence } from '../../bulk-operation-undo-evidence';
import {
  CollectionMemberList,
  CollectionMetadataEditor,
  CollectionPresentationFields,
} from '../editor/collection-editor';
import { CollectionAuthoringWorkspace } from '../editor/collection-authoring-workspace';
import {
  buildCollectionSaveReviewPlan,
  collectionSaveHasUnknown,
  collectionSaveOutcomeStatus,
  initialCollectionSaveOutcomes,
  rebaseRemainingCollectionDraft,
  remainingCollectionMemberOperations,
  runCollectionSaveSteps,
  type CollectionSavePlanStep,
  type CollectionSaveReviewPlan,
  type CollectionSaveStepOutcome,
  type ReviewedCollectionMemberOperation,
} from '../editor/collection-member-edit-plan';
import { CollectionMetadataHistory } from '../editor/collection-metadata-history-view';
import { collectionPublicOrigin } from './collection-page-head';
import { VisibilityField, visibilityLabel } from '../editor/collection-visibility-field';

export { VisibilityField } from '../editor/collection-visibility-field';

export { fieldClass } from '../editor/collection-editor';
export const buttonClass = buttonVariants({ variant: 'outline', className: 'ui-control' });

function writeMessage(result: Extract<CollectionWriteResult, { ok: false }>): string {
  return result.reason === 'full'
    ? m.library_collection_full()
    : result.reason === 'unsupported'
      ? m.library_collection_move_unsupported()
      : m.error_message();
}

function collectionHref(id: string) {
  return `/${getLocale()}/collections/${encodeURIComponent(id)}`;
}

function readTransferDestination(destinationId: string) {
  return collectionTransferDestinationRead(
    destinationId,
    readCollectionDestination({ data: destinationId }),
    (destination) =>
      readCollectionMovePlacements({
        data: { collectionId: destination.id, revision: destination.revision },
      }),
  );
}

function collectionViewAddress(
  id: string,
  layout: 'grid' | 'list',
  cursor: string | undefined,
  search?: Record<string, string | string[]>,
  defaultGrid = false,
) {
  return collectionPageAddress(getLocale(), id, cursor, search, layout, defaultGrid);
}

type BoundaryMove = {
  intent: Readonly<{
    context: string;
    title: string;
    placement: 'start' | 'end';
    data: Readonly<{ collectionId: string; memberId: string; revision: number; after?: null; idempotencyKey: string }>;
  }>;
  phase: 'pending' | 'unknown' | 'refused' | 'confirmed' | 'done';
  reading: boolean;
  refusal?: string;
};

type CollectionPageProps = {
  page: EditableCollectionPage;
  publicExportPage?: CollectionPageResult;
  queryKey: readonly unknown[];
  refreshPage: () => Promise<EditableCollectionPage>;
  retryPublicMembers?: () => Promise<void>;
  readEditorPage?: ReadOrderPage;
  cursor: string | undefined;
  layout?: 'grid' | 'list';
  onLayoutChange?: (layout: 'grid' | 'list') => void;
  navigateReading?: (href: string) => void;
  returnTo?: string | undefined;
  search?: Record<string, string | string[]>;
  /** An enclosing read lifetime can retire this editor; it never supplies viewer authority. */
  isCurrent?: () => boolean;
};

type CollectionRestoreOffer = CollectionMemberUndo & {
  item: ReturnType<typeof removalIdentity>;
  key: string;
  purgeAfter?: string;
  uncertain?: boolean;
};

type CollectionSaveCommandResult = CollectionWriteResult | CollectionBatchResult | CollectionTransferResult;

type CapturedCollectionSaveAttempt = {
  operation: CollectionOperation;
  key: string;
  data: Readonly<Record<string, unknown>>;
  credential: string;
  send: () => Promise<CollectionSaveCommandResult>;
};

type CollectionSaveRunView = {
  plan: CollectionSaveReviewPlan;
  initial: readonly CollectionMember[];
  desired: readonly CollectionMember[];
  outcomes: readonly CollectionSaveStepOutcome[];
  receipt?: { snapshot: string; needsRead: boolean };
};

function widensAudience(before: CollectionVisibility | null, after: CollectionVisibility) {
  return (before === 'private' && after !== 'private') || (before === 'unlisted' && after === 'public');
}

function collectionSnapshot(page: EditableCollectionPage) {
  return JSON.stringify([
    page.id,
    page.revision,
    page.title,
    page.description ?? '',
    page.introduction?.about,
    page.introduction?.aboutUnavailable,
    page.following,
    page.capabilities,
    page.presentationKind,
    page.presentationKindSource,
    page.coverMediaId,
    page.visibility,
    page.memberState,
    page.members.map((member) => [member.id, member.note, memberTarget(member), member.resource?.threadId]),
  ]);
}

export function CollectionPage(props: CollectionPageProps) {
  useSession();
  const { page } = props;
  const address = JSON.stringify([
    getLocale(),
    collectionRequestVariant({ id: page.id, cursor: props.cursor, search: props.search }),
    props.queryKey,
  ]);
  const admission = useCollectionCurrentAdmission(
    address,
    JSON.stringify([page.visibility !== null, page.viewerActions]),
    props.queryKey,
  );
  function current(operation: CollectionOperation = 'collection.get') {
    const action = operation === 'collection.delete' ? 'collection:delete' : 'collection:update';
    return (
      admission.current('collection.get') &&
      admission.current(operation) &&
      (operation === 'collection.get' || admitsCollectionOperation(page.viewerActions, action, operation)) &&
      (props.isCurrent?.() ?? true)
    );
  }
  const returnOwner = useRef<CollectionAdmission['owner'] | undefined>(admission.owner);
  if (returnOwner.current !== admission.owner) returnOwner.current = undefined;
  // Layout can renew command admission. The reader's display choices belong to this window,
  // independently of any editor draft or permission episodes.
  const currentHref = useLocation({ select: (location) => location.publicHref });
  const hash = useLocation({ select: (location) => location.hash });
  const ready = (page.memberState ?? 'ready') === 'ready';
  const rows = ready ? (page.filteredMembers ?? page.members) : [];
  const readPageKey = collectionReadingPageKey(
    currentHref,
    collectionViewAddress(
      page.id,
      props.layout ?? 'list',
      props.cursor,
      props.search,
      page.capabilities?.includes('gallery'),
    ),
    page.revision,
    rows,
  );
  const reading = useCollectionReadingView(
    page.provenance?.viewerId ?? null,
    readPageKey,
    hash,
    rows,
    returnOwner.current === admission.owner && ready,
  );
  // Permission renewals retire callbacks; the owning viewer/address alone owns drafts and uncertain keys.
  return (
    <CollectionPageLifetime
      key={admission.owner}
      {...props}
      current={current}
      reading={reading}
      readPageKey={readPageKey}
      admission={admission}
      admitInitialComparisonReturn={returnOwner.current === admission.owner}
    />
  );
}

function CollectionPageLifetime({
  page,
  publicExportPage,
  queryKey,
  refreshPage,
  retryPublicMembers,
  readEditorPage,
  cursor,
  layout = 'list',
  onLayoutChange,
  navigateReading,
  returnTo,
  search,
  isCurrent: sourceCurrent,
  current,
  admission,
  reading,
  readPageKey,
  admitInitialComparisonReturn,
}: CollectionPageProps & {
  current: (operation?: CollectionOperation) => boolean;
  admission: CollectionAdmission;
  reading: ReturnType<typeof useCollectionReadingView>;
  readPageKey: string;
  admitInitialComparisonReturn: boolean;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useSession();
  const mounted = useRef(false);
  const article = useRef<HTMLElement>(null);
  usePublicCollectionRestore(article, page.provenance?.mode === 'anonymous');
  const returnToMember = useRef<string | null>(null);
  const editOrigin = useRef<string | null>(null);
  const [editedMember, setEditedMember] = useState<string | null>(null);
  const [publicOrder, setPublicOrder] = useState<{ source: EditableCollectionPage; memberId: string | null }>();
  const publicTrigger = useRef<HTMLButtonElement>(null);
  const restorePublicTrigger = useRef(false);
  const publicHeading = useRef<HTMLHeadingElement>(null);
  const currentHref = useLocation({ select: (location) => location.publicHref });
  const hash = useLocation({ select: (location) => location.hash });
  const viewerId = session.state === 'signed-in' ? (session.subject ?? null) : null;
  const viewerProjection = collectionViewerProjection(
    page.viewerFacts,
    page.provenance,
    viewerId,
    Boolean(viewerId && session.csrfToken && current() && (sourceCurrent?.() ?? true)),
  );
  const updateAdmitted = admitsCollectionOperation(page.viewerActions, 'collection:update', 'collection.update');
  // Use the current read's edit grant. The count reader checks access again and needs no editor draft.
  const followCountsHref =
    updateAdmitted && isCurrent() ? privateFollowCountsHref({ targetType: 'collection', targetId: page.id }) : null;
  // The editor also needs the loaded private metadata, independently of native action admission.
  const owner = updateAdmitted && page.visibility !== null && (page.memberState ?? 'ready') === 'ready';
  const ownerCurrent = owner && isCurrent();
  const directory = returnTo ?? (ownerCurrent && libraryIsExternal(router) ? myListsHref() : undefined);
  const back = directory && <CollectionDirectoryLink returnTo={directory} viewer={viewerId} />;
  const boundaryAdmitted =
    owner && admitsCollectionOperation(page.viewerActions, 'collection:update', 'collection_member.move');
  const addAdmitted =
    page.visibility !== null &&
    admitsCollectionOperation(page.viewerActions, 'collection:update', 'collection_member.create');
  const deleteAdmitted =
    !page.readNext && admitsCollectionOperation(page.viewerActions, 'collection:delete', 'collection.delete');
  const navigation = useCurrentLibraryNavigation(getLocale(), 100, JSON.stringify([page.id, cursor, search, queryKey]));
  const pins = navigation.data?.pins ?? { state: 'closed' as const };
  const navigationCollections = navigation.data?.collections ?? [];
  const pinActions = usePinControlActions({
    collectionId: page.id,
    pins,
    mode: 'collection',
    origin: navigation.pinsOrigin,
  });
  const [hydrated, setHydrated] = useState(false);
  const [members, setMembers] = useState(page.members);
  const [movedIds, setMovedIds] = useState<ReadonlySet<string>>(new Set());
  const orderUndoButton = useRef<HTMLButtonElement>(null);
  const [orderUndo, setOrderUndo] = useState<{
    source: EditableCollectionPage;
    before: CollectionMember[];
    after: CollectionMember[];
    movedIds: ReadonlySet<string>;
    editedMember: string | null;
  }>();
  useLayoutEffect(() => {
    if (!orderUndo) return;
    if (orderUndo.after !== members) {
      setOrderUndo(undefined);
      return;
    }
    // The filtered opener retires when its list-order page takes over the draft.
    const frame = requestAnimationFrame(() => {
      orderUndoButton.current?.focus({ preventScroll: true });
      orderUndoButton.current?.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [orderUndo, members]);
  const [savedNoteIds, setSavedNoteIds] = useState<ReadonlySet<string>>(new Set());
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [applicationMemberId, setApplicationMemberId] = useState<string>();
  const applicationsChanged = useRef(false);
  const writeKeys = useRef(new Map<string, string>());
  const commandCredentials = useRef(new Map<string, string>());
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<{ snapshot: string; id: string; title: string }>();
  const [editing, setEditing] = useState(false);
  const [validationAttempt, setValidationAttempt] = useState(0);
  const draftList = useRef<HTMLElement>(null);
  const confirmDeparture = useRef<() => Promise<boolean>>(null);
  const readingHeading = useRef<HTMLHeadingElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const pageLinks = useRef<HTMLElement>(null);
  const pageLinksId = useId();
  const addTrigger = useRef<HTMLButtonElement>(null);
  const previousTask = useRef({ adding: false, editing: false });
  useLayoutEffect(() => {
    if (!previousTask.current.editing && editing && editOrigin.current && ownerCurrent) {
      const row = Array.from(draftList.current?.querySelectorAll<HTMLElement>('[data-member]') ?? []).find(
        (item) => item.dataset.member === editOrigin.current,
      );
      const note = row?.querySelector<HTMLDetailsElement>('[data-collection-note-editor]');
      if (note) note.open = true;
      row?.focus({ preventScroll: true });
      row?.scrollIntoView?.({ block: 'center' });
    }
    if (previousTask.current.editing && !editing && ownerCurrent && !returnToMember.current)
      readingHeading.current?.focus();
    if (previousTask.current.adding && !adding && isCurrent('collection_member.create')) addTrigger.current?.focus();
    previousTask.current = { editing, adding };
  }, [editing, adding, ownerCurrent]);
  const [readingMembers, setReadingMembers] = useState(false);
  useLoadingFeedback(readingMembers);
  const membersReadActive = useRef(false);
  const [moveChoice, setMoveChoice] = useState<CollectionMoveChoice | null>(null);
  const [transfer, setTransfer] = useState<CollectionTransferReview | null>(null);
  const [chooserEpoch, setChooserEpoch] = useState(0);
  const [transferToolsOpen, setTransferToolsOpen] = useState(false);
  const [transferState, setTransferState] = useState<CollectionTransferReviewState>(null);
  const [transferReceipt, setTransferReceipt] = useState<CollectionTransferReceipt | null>(null);
  const transferReceiptHeading = useRef<HTMLHeadingElement>(null);
  const transferReviewHeading = useRef<HTMLHeadingElement>(null);
  const [bulkUnavailable, setBulkUnavailable] = useState(false);
  const [removalConfirmation, setRemovalConfirmation] = useState(false);
  const [batchRemovalIds, setBatchRemovalIds] = useState<ReadonlySet<string>>(new Set());
  const [editorMembers, setEditorMembers] = useState<CollectionMember[] | null>(null);
  const [bulkOccurrenceRemove, setBulkOccurrenceRemove] = useState<BulkOccurrenceRemoveJourney | null>(null);
  const [bulkOccurrenceRemoveRevision, setBulkOccurrenceRemoveRevision] = useState(0);
  const bulkOccurrenceRemoveRef = useRef<BulkOccurrenceRemoveJourney | null>(null);
  const [filteredRemoval, setFilteredRemoval] = useState<FilteredOccurrenceRemoval | null>(null);
  const [, refreshFilteredRemoval] = useState(0);
  const filteredRemovalRef = useRef<FilteredOccurrenceRemoval | null>(null);
  const nativeUndoKeys = useRef(new Map<string, string>());
  // The edit session owns its read revision, even if a background read replaces the reader page.
  const editorPage = useRef<EditableCollectionPage | null>(null);
  const draftPage = editorPage.current ?? page;
  const [title, setTitle] = useState(page.title);
  const [textSubmitted, setTextSubmitted] = useState(false);
  const storedKind = draftPage.presentationKindSource === 'owner' ? (draftPage.presentationKind ?? null) : null;
  const storedCapabilities = draftPage.capabilities ?? [];
  const [capabilities, setCapabilities] = useState(storedCapabilities);
  const capabilitiesChanged = capabilities.join() !== storedCapabilities.join();
  const [kind, setKind] = useState(storedKind);
  const [coverMediaId, setCoverMediaId] = useState(page.coverMediaId ?? null);
  const [undo, setUndo] = useState<CollectionRestoreOffer[]>([]);
  const [description, setDescription] = useState(page.description ?? '');
  const [introduction, setIntroduction] = useState(() => introductionDraft(page.introduction));
  const introReview = useMemo(
    () => reviewIntroduction(draftPage.introduction, introduction),
    [draftPage.introduction, introduction],
  );
  const [visibility, setVisibility] = useState<CollectionVisibility>(page.visibility ?? 'private');
  const [conflict, setConflict] = useState(false);
  const [failure, setFailure] = useState('');
  // The source refresh resets the draft. Keep the recovery instruction with the new source revision.
  const [reselectRevision, setReselectRevision] = useState<number | null>(null);
  const notice = failure || (reselectRevision === page.revision ? m.library_collection_move_reselect() : '');
  const [writing, setPending] = useState(false);
  const [saveRunView, setSaveRunView] = useState<CollectionSaveRunView | null>(null);
  const [conflictBasis, setConflictBasis] = useState<EditableCollectionPage | null>(null);
  const [conflictBasisState, setConflictBasisState] = useState<'idle' | 'reading' | 'ready' | 'unavailable'>('idle');
  const [rebaseIssue, setRebaseIssue] = useState<{
    operation: ReviewedCollectionMemberOperation;
    reason: 'member-missing' | 'anchor-missing';
  } | null>(null);
  const [boundary, setBoundary] = useState<BoundaryMove | null>(null);
  const transferIds = new Set(transfer?.memberIds ?? []);
  const saveInitialMembers = (editorMembers ?? draftPage.members).filter((member) => !transferIds.has(member.id));
  const saveDesiredMembers = (editing ? members : draftPage.members).filter((member) => !transferIds.has(member.id));
  const savePlan = buildCollectionSaveReviewPlan({
    collectionId: page.id,
    revision: draftPage.revision,
    firstPage: draftPage.firstPage,
    initial: saveInitialMembers,
    desired: saveDesiredMembers,
    movedIds,
    ...(introReview.patch ? { introduction: { current: draftPage.introduction, patch: introReview.patch } } : {}),
    before: {
      title: draftPage.title,
      description: draftPage.description,
      visibility: draftPage.visibility,
      capabilities: storedCapabilities,
      presentationKind: draftPage.presentationKindSource === 'owner' ? (draftPage.presentationKind ?? null) : null,
      coverMediaId: draftPage.coverMediaId ?? null,
    },
    after: {
      title,
      description,
      visibility,
      capabilities,
      presentationKind: kind,
      coverMediaId,
    },
    batchRemovalIds,
    transfer: transfer
      ? {
          sourceTitle: transfer.sourceTitle,
          destinationTitle: transfer.destination.title,
          memberIds: transfer.memberIds,
          anchor: transfer.anchor,
        }
      : null,
  });
  // The metadata command precedes single removals and note edits. Never widen the audience
  // of still-visible items or notes in a partially completed save.
  const widening = widensAudience(draftPage.visibility, visibility);
  const separateSharing = widening && (savePlan.operations.length > 0 || transfer !== null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const returnToSave = useRef(false);
  useLayoutEffect(() => {
    if (returnToSave.current && !separateSharing) {
      returnToSave.current = false;
      saveButton.current?.focus();
    }
  }, [separateSharing]);
  const captureSave = () => ({
    credential: admission.csrf('collection.update'),
    send: {
      updateCollection,
      batchRemoveCollectionMembers,
      transferCollectionMembers,
      removeCollectionMember,
      moveCollectionMember,
      updateMemberNote,
    },
    page: draftPage,
    members,
    editorMembers,
    transfer,
    batchRemovalIds,
    title,
    description,
    introduction: introReview.patch,
    visibility,
    kind,
    storedKind,
    capabilities,
    capabilitiesChanged,
    coverMediaId,
    plan: savePlan,
    outcomes: initialCollectionSaveOutcomes(savePlan),
    attempts: new Map<string, CapturedCollectionSaveAttempt>(),
    currentRevision: transfer?.sourceRevision ?? draftPage.revision,
    transferRevisions: null as { source: number; destination: number } | null,
  });
  const saveIntent = useRef<ReturnType<typeof captureSave> | null>(null);
  const draftFrozen = saveIntent.current !== null;
  const boundaryRef = useRef<BoundaryMove | null>(null);
  function isCurrent(operation: CollectionOperation = 'collection.get') {
    return mounted.current && current(operation);
  }

  const occurrenceAdmission = {
    context: () => admission.retained() && admission.observed() && current(),
    read: () =>
      isCurrent() && admission.current('library_operation.get') && admission.current('library_operation.outcomes'),
    preview: () => isCurrent('collection_member.batch_remove') && admission.current('library_operation.preview'),
    confirm: () => isCurrent('collection_member.batch_remove') && admission.current('library_operation.confirm'),
  };

  useEffect(
    () => () => {
      bulkOccurrenceRemoveRef.current?.retire();
      filteredRemovalRef.current?.retire();
    },
    [],
  );
  useEffect(() => {
    if (filteredRemovalRef.current?.retireIfStale()) {
      filteredRemovalRef.current = null;
      setFilteredRemoval(null);
    }
    const journey = bulkOccurrenceRemoveRef.current;
    if (!journey?.retireIfStale()) return;
    bulkOccurrenceRemoveRef.current = null;
    setBulkOccurrenceRemove((currentJourney) => (currentJourney === journey ? null : currentJourney));
  }, [current]);

  useEffect(() => {
    const journey = bulkOccurrenceRemoveRef.current;
    const capture = journey?.capture;
    const result = journey?.state.read;
    if (
      !journey ||
      journey !== bulkOccurrenceRemove ||
      !occurrenceAdmission.read() ||
      !capture ||
      result?.state !== 'ready' ||
      !matchesOccurrenceRemoval(capture, result.operation)
    )
      return;

    const removeIds = new Set<string>();
    const offers: CollectionRestoreOffer[] = [];
    for (const outcome of result.page.outcomes) {
      if (outcome.state !== 'applied' || !outcome.memberId) continue;
      const target = selectedOccurrence(capture, outcome);
      if (!target) continue;
      removeIds.add(target.memberId);
      const receipt = bulkOccurrenceRemoveUndoReceipt(capture, result.operation, outcome);
      if (!receipt) continue;
      let key = nativeUndoKeys.current.get(receipt.deletionId);
      if (!key) {
        key = crypto.randomUUID();
        nativeUndoKeys.current.set(receipt.deletionId, key);
      }
      offers.push({ ...receipt, key, item: removalIdentity(saveInitialMembers, receipt.memberId) });
    }
    if (offers.length) {
      setUndo((current) => {
        const known = new Set(current.map((item) => item.deletionId));
        const added = offers.filter((item) => !known.has(item.deletionId));
        return added.length ? [...current, ...added] : current;
      });
    }
    if (removeIds.size) {
      setMembers((current) => {
        const next = current.filter((member) => !removeIds.has(member.id));
        return next.length === current.length ? current : next;
      });
      setEditorMembers((current) => {
        if (!current) return current;
        const next = current.filter((member) => !removeIds.has(member.id));
        return next.length === current.length ? current : next;
      });
      if (editorPage.current) {
        editorPage.current = {
          ...editorPage.current,
          members: editorPage.current.members.filter((member) => !removeIds.has(member.id)),
        };
      }
      setSelectedIds((current) => {
        const next = new Set([...current].filter((id) => !removeIds.has(id)));
        return next.size === current.size ? current : next;
      });
    }
  }, [bulkOccurrenceRemove, bulkOccurrenceRemoveRevision, page.id]);
  function headers(operation: CollectionOperation, credential = admission.csrf(operation)) {
    if (!isCurrent(operation)) throw new Error('Collection authority retired');
    if (!credential) throw new Error('Collection mutation credential unavailable');
    return { 'X-CSRF-Token': credential };
  }
  function commandHeaders(operation: CollectionOperation, key: string) {
    const current = headers(operation);
    if (!commandCredentials.current.has(key)) commandCredentials.current.set(key, current['X-CSRF-Token']);
    return headers(operation, commandCredentials.current.get(key)!);
  }
  const inFlight = useRef<object | null>(null);
  const deleteInFlight = useRef<object | null>(null);
  function startRequest() {
    if (inFlight.current) return null;
    const request = {};
    inFlight.current = request;
    setPending(true);
    return request;
  }
  function finishRequest(request: object) {
    if (inFlight.current !== request) return;
    inFlight.current = null;
    // Physical progress settles even when permission is temporarily unavailable.
    if (admission.retained()) setPending(false);
  }
  const snapshot = collectionSnapshot(page);
  const confirmedSave = saveRunView?.receipt?.snapshot === snapshot ? saveRunView : null;
  const needsRead = confirmedSave?.receipt?.needsRead === true;
  const pending = writing || needsRead || (boundary !== null && boundary.phase !== 'done');
  const [deletion, setDeletion] = useState<{ collectionId: string; revision: number; idempotencyKey: string } | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);
  const [deleteFailure, setDeleteFailure] = useState('');
  // Capture the actual page and actor, not a row index that another read can reuse.
  const boundaryContext = JSON.stringify([
    snapshot,
    cursor,
    search,
    queryKey,
    page.firstPage,
    page.viewerActions,
    session.state,
    session.subject,
  ]);
  const currentBoundaryContext = useRef(boundaryContext);
  currentBoundaryContext.current = boundaryContext;
  const boundaryFenced = boundary !== null && boundary.phase !== 'done' && boundary.intent.context !== boundaryContext;

  useEffect(() => setHydrated(true), []);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (transfer && transferState === 'review') transferReviewHeading.current?.focus();
  }, [transfer?.idempotencyKey, transferState]);
  useEffect(() => {
    if (transferReceipt?.state === 'reading') transferReceiptHeading.current?.focus();
  }, [transferReceipt?.state === 'reading']);
  useEffect(() => {
    if (editing) {
      // A newer page cannot resolve a dispatched command or replace its captured revision.
      if (!saveIntent.current || !collectionSaveHasUnknown(saveIntent.current.outcomes)) setConflict(true);
      return;
    }
    // The accepted read may reach the query observer after the editor has closed.
    if (!confirmedSave) resetEditor(page);
  }, [snapshot]);

  function publicRouteChanged(source: EditableCollectionPage) {
    return navigateReading && source.visibility && !!publicExportPage !== (source.visibility !== 'private');
  }

  async function reloadCollection(purpose: 'read' | 'editor' | 'saved' = 'read', addedId?: string) {
    if (!isCurrent()) return;
    const refreshed = await refreshPage();
    if (!isCurrent()) return;
    if (refreshed.id !== page.id || (purpose !== 'read' && (refreshed.memberState ?? 'ready') !== 'ready'))
      throw new Error('Collection page is not ready');
    if (purpose === 'saved') {
      resetEditor(refreshed, 'current');
      const id = editedMember;
      if (
        id &&
        refreshed.members.some((member) => member.id === id && (member.subject || member.resource)) &&
        (document.activeElement === document.body || document.activeElement === readingHeading.current)
      )
        returnToMember.current = id;
    }
    queryClient.setQueryData(queryKey, refreshed);
    if (!isCurrent()) return;
    // Reopening an unchanged anonymous 404 remounts the private reader, losing the receipt
    // and focus on the edited occurrence. This viewer already has the acknowledged read.
    if (page.visibility === 'private' && refreshed.visibility === 'private' && !publicExportPage) return refreshed;
    // Crossing a concealed 404 replaces the route, including its local confirmation. Carry only
    // the new occurrence locator through that transition, never the note or an older duplicate.
    if (addedId && publicRouteChanged(refreshed)) {
      const target = locateAddition(refreshed, addedId);
      if (target) {
        await router.navigate({ href: target.href, replace: true });
        return;
      }
    }
    await router.invalidate();
    return isCurrent() ? refreshed : undefined;
  }

  async function retryMembers() {
    if (!retryPublicMembers) {
      await reloadFromControl();
      return;
    }
    // A visitor can re-run the public loader at the exact URL. Editor reads stay session-only.
    if (!mounted.current || membersReadActive.current) return;
    membersReadActive.current = true;
    setReadingMembers(true);
    setFailure('');
    try {
      await retryPublicMembers();
    } catch {
      if (mounted.current) setFailure(m.error_message());
    } finally {
      membersReadActive.current = false;
      if (mounted.current) setReadingMembers(false);
    }
  }

  function releaseChangedRemoval() {
    if (filteredRemovalRef.current?.state.phase === 'changed') {
      filteredRemovalRef.current.retire();
      filteredRemovalRef.current = null;
      setFilteredRemoval(null);
    }
    if (bulkOccurrenceRemoveRef.current?.state.phase === 'changed') {
      bulkOccurrenceRemoveRef.current.retire();
      bulkOccurrenceRemoveRef.current = null;
      setBulkOccurrenceRemove(null);
    }
  }

  async function reloadFromControl() {
    if (!isCurrent() || pending || draftFrozen || editing || membersReadActive.current) return false;
    const context = currentBoundaryContext.current;
    membersReadActive.current = true;
    setReadingMembers(true);
    setFailure('');
    try {
      const refreshed = await refreshPage();
      // A newer status or writer result owns the page; this old read cannot replace it.
      if (!isCurrent() || currentBoundaryContext.current !== context) return false;
      if (refreshed.id !== page.id) throw new Error('Collection response changed address');
      queryClient.setQueryData(queryKey, refreshed);
      await router.invalidate();
      if (isCurrent()) releaseChangedRemoval();
      return true;
    } catch {
      if (isCurrent() && currentBoundaryContext.current === context) setFailure(m.error_message());
      return false;
    } finally {
      membersReadActive.current = false;
      // Settle physical progress even when admission is temporarily unavailable.
      if (admission.retained()) setReadingMembers(false);
    }
  }

  async function reloadEditor() {
    if (!isCurrent() || (saveIntent.current && collectionSaveHasUnknown(saveIntent.current.outcomes))) return;
    const request = startRequest();
    if (!request) return;
    setFailure('');
    try {
      // Do not discard notes, metadata or uncertain operation identities until the read succeeds.
      const refreshed = await reloadCollection(needsRead ? 'saved' : 'editor');
      if (refreshed && !needsRead) {
        resetEditor(refreshed);
        releaseChangedRemoval();
      }
    } catch {
      if (isCurrent() && !needsRead) setFailure(m.error_message());
    } finally {
      finishRequest(request);
    }
  }

  function recordBoundary(value: BoundaryMove | null) {
    boundaryRef.current = value;
    setBoundary(value);
  }

  function boundaryIsCurrent(value: BoundaryMove) {
    return (
      isCurrent() &&
      boundaryRef.current?.intent === value.intent &&
      currentBoundaryContext.current === value.intent.context
    );
  }

  async function refreshBoundary(value: BoundaryMove) {
    if (!boundaryIsCurrent(value) || boundaryRef.current !== value || value.reading) return;
    recordBoundary({ ...value, reading: true });
    try {
      // One bounded read through the page's established callback. Its native source may restart a stale cursor once.
      const refreshed = await refreshPage();
      if (!boundaryIsCurrent(value)) return;
      if (refreshed.id !== value.intent.data.collectionId || (refreshed.memberState ?? 'ready') !== 'ready')
        throw new Error('Collection page is not ready');
      recordBoundary(value.phase === 'refused' ? null : { ...value, phase: 'done', reading: false });
      setEditing(false);
      setEditorMembers(null);
      setSelectedIds(new Set());
      setConflict(false);
      queryClient.setQueryData(queryKey, refreshed);
    } catch {
      if (boundaryIsCurrent(value)) recordBoundary({ ...value, reading: false });
    } finally {
      // A page/actor change fences the result, including an in-flight read, without abandoning its intent.
      if (admission.retained() && boundaryRef.current?.intent === value.intent && boundaryRef.current.reading)
        recordBoundary({ ...boundaryRef.current, reading: false });
    }
  }

  async function dispatchBoundary(value: BoundaryMove) {
    if (
      !boundaryIsCurrent(value) ||
      !isCurrent('collection_member.move') ||
      boundaryRef.current !== value ||
      !boundaryAdmitted
    )
      return;
    recordBoundary({ intent: value.intent, phase: 'pending', reading: false });
    let result: CollectionWriteResult;
    try {
      result = await moveCollectionMember({
        data: value.intent.data,
        headers: commandHeaders('collection_member.move', value.intent.data.idempotencyKey),
      });
    } catch {
      result = { ok: false, reason: 'unavailable' };
    }
    if (!isCurrent('collection_member.move') || boundaryRef.current?.intent !== value.intent) {
      // Release only this request's physical pending phase. Its old response cannot publish a result.
      if (
        admission.retained() &&
        boundaryRef.current?.intent === value.intent &&
        boundaryRef.current.phase === 'pending'
      )
        recordBoundary({ intent: value.intent, phase: 'unknown', reading: false });
      return;
    }
    if (result.ok) {
      const confirmed: BoundaryMove = { intent: value.intent, phase: 'confirmed', reading: false };
      recordBoundary(confirmed);
      if (boundaryIsCurrent(confirmed)) await refreshBoundary(confirmed);
    } else {
      const status = collectionSaveOutcomeStatus(result.reason, value.phase === 'unknown');
      recordBoundary({
        intent: value.intent,
        reading: false,
        phase: status === 'unknown' ? 'unknown' : 'refused',
        ...(status === 'conflict' ? { refusal: m.library_collection_conflict() } : {}),
        ...(status === 'unknown' && result.reason !== 'unavailable'
          ? { refusal: m.library_loans_unknown_refusal() }
          : {}),
      });
    }
  }

  function moveToBoundary(memberId: string, placement: 'start' | 'end') {
    if (
      !hydrated ||
      !isCurrent() ||
      pending ||
      conflict ||
      !editing ||
      !boundaryAdmitted ||
      !isCurrent('collection_member.move') ||
      draftChanged ||
      session.state !== 'signed-in' ||
      !session.subject ||
      (boundaryRef.current !== null && boundaryRef.current.phase !== 'done')
    )
      return;
    const index = members.findIndex((member) => member.id === memberId && (member.subject || member.resource));
    const member = members[index];
    if (!member) return;
    const intent = Object.freeze({
      context: boundaryContext,
      placement,
      title: m.library_member_occurrence({
        title: memberTitle(member),
        position: index + 1,
      }),
      data: Object.freeze({
        collectionId: page.id,
        memberId,
        revision: draftPage.revision,
        ...(placement === 'start' ? { after: null } : {}),
        idempotencyKey: crypto.randomUUID(),
      }),
    });
    const value: BoundaryMove = { intent, phase: 'pending', reading: false };
    recordBoundary(value);
    setFailure('');
    void dispatchBoundary(value);
  }

  async function beginEditing(memberId?: string) {
    if (!isCurrent() || pending || editing || !owner) return;
    const request = startRequest();
    if (!request) return;
    setFailure('');
    setReselectRevision(null);
    try {
      const editable = readEditorPage ? await readEditorPage() : page;
      if (!isCurrent()) return;
      if (editable.id !== page.id) throw new Error('Collection editor address changed');
      if (editable.revision !== page.revision) {
        setConflict(true);
        return;
      }
      if (
        editable.visibility === null ||
        !admitsCollectionOperation(editable.viewerActions, 'collection:update', 'collection.update') ||
        (editable.memberState ?? 'ready') !== 'ready' ||
        editable.filterStatus ||
        (memberId && !editable.members.some((member) => member.id === memberId && (member.subject || member.resource)))
      )
        throw new Error('Collection members are not ready');
      setOrderUndo(undefined);
      editorPage.current = editable;
      editOrigin.current = memberId ?? null;
      setEditedMember(null);
      writeKeys.current.clear();
      setSavedNoteIds(new Set());
      setConflict(false);
      setEditorMembers(editable.members);
      setMovedIds(new Set());
      setMembers(editable.members);
      setTitle(editable.title);
      setCapabilities(editable.capabilities ?? []);
      setKind(editable.presentationKindSource === 'owner' ? (editable.presentationKind ?? null) : null);
      setCoverMediaId(editable.coverMediaId ?? null);
      setDescription(editable.description ?? '');
      setIntroduction(introductionDraft(editable.introduction));
      setVisibility(editable.visibility);
      setSelectedIds(new Set());
      setBatchRemovalIds(new Set());
      setTransfer(null);
      setTransferState(null);
      setMoveChoice(null);
      setBulkUnavailable(false);
      setSaveRunView(null);
      setConflictBasis(null);
      setConflictBasisState('idle');
      setRebaseIssue(null);
      setTextSubmitted(false);
      setAdded(undefined);
      setEditing(true);
    } catch {
      if (isCurrent()) setFailure(m.error_message());
    } finally {
      finishRequest(request);
    }
  }

  function resetEditor(source: EditableCollectionPage, receipt?: 'current' | 'waiting') {
    setOrderUndo(undefined);
    editorPage.current = null;
    saveIntent.current = null;
    writeKeys.current.clear();
    setSavedNoteIds(new Set());
    setBatchRemovalIds(new Set());
    setTransfer(null);
    setTransferState(null);
    setMoveChoice(null);
    setBulkUnavailable(false);
    setMembers(source.members);
    setMovedIds(new Set());
    setEditorMembers(null);
    setTitle(source.title);
    setCapabilities(source.capabilities ?? []);
    setKind(source.presentationKindSource === 'owner' ? (source.presentationKind ?? null) : null);
    setCoverMediaId(source.coverMediaId ?? null);
    setDescription(source.description ?? '');
    setIntroduction(introductionDraft(source.introduction));
    setVisibility(source.visibility ?? 'private');
    setSelectedIds(new Set());
    setConflict(false);
    setFailure('');
    setEditing(false);
    setSaveRunView((view) =>
      receipt && view
        ? { ...view, receipt: { snapshot: collectionSnapshot(source), needsRead: receipt === 'waiting' } }
        : null,
    );
    setConflictBasis(null);
    setConflictBasisState('idle');
    setRebaseIssue(null);
  }

  async function cancelEditing() {
    if (!(await confirmDeparture.current?.())) return;
    if (!isCurrent() || pending || conflict || saveIntent.current !== null) return;
    returnToMember.current = editOrigin.current;
    resetEditor(page);
  }

  const draftTextInvalid = () =>
    collectionTextIssue('title', title) ||
    collectionTextIssue('summary', description) ||
    introReview.invalid ||
    introReview.pending ||
    members.some((member) => collectionTextIssue('note', member.note));

  function publishSaveRun(run: NonNullable<typeof saveIntent.current>) {
    setSaveRunView({
      plan: run.plan,
      initial: run.editorMembers ?? run.page.members,
      desired: run.members,
      outcomes: [...run.outcomes],
    });
  }

  async function readCurrentConflictBasis() {
    if (!isCurrent() || !owner) return;
    setConflictBasisState('reading');
    setConflictBasis(null);
    setRebaseIssue(null);
    try {
      const manual = page.filteredMembers && !draftPage.filteredMembers ? { cursor: draftPage.cursor } : undefined;
      const basis = await (readEditorPage ? readEditorPage(manual) : refreshPage());
      if (!isCurrent()) return;
      if (
        basis.id !== page.id ||
        (manual &&
          (basis.filteredMembers ||
            basis.firstPage !== (manual.cursor === undefined) ||
            basis.cursor !== manual.cursor)) ||
        basis.visibility === null ||
        !admitsCollectionOperation(basis.viewerActions, 'collection:update', 'collection.update') ||
        (basis.memberState ?? 'ready') !== 'ready' ||
        basis.filterStatus
      ) {
        setConflictBasisState('unavailable');
        return;
      }
      setConflictBasis(basis);
      setConflictBasisState('ready');
    } catch {
      if (isCurrent()) setConflictBasisState('unavailable');
    }
  }

  function discardDraftForCurrentBasis() {
    if (!conflictBasis || !saveIntent.current || collectionSaveHasUnknown(saveIntent.current.outcomes) || !isCurrent())
      return;
    resetEditor(conflictBasis);
  }

  function reviewRemainingAgainstCurrent(discardOperationId?: string) {
    const run = saveIntent.current;
    const basis = conflictBasis;
    if (!run || !basis || run.transfer || collectionSaveHasUnknown(run.outcomes) || !isCurrent()) return;
    const remaining = remainingCollectionMemberOperations(run.plan, run.outcomes).filter(
      (entry) => entry.id !== discardOperationId,
    );
    const rebased = rebaseRemainingCollectionDraft(basis.members, remaining, basis.firstPage);
    if (!rebased.ok) {
      setRebaseIssue({ operation: rebased.operation, reason: rebased.reason });
      return;
    }
    const metadataConfirmed = run.outcomes.some(
      (outcome) => outcome.stepId === 'metadata' && outcome.status === 'confirmed',
    );
    editorPage.current = basis;
    setEditorMembers(basis.members);
    setMovedIds(new Set(remaining.flatMap(({ operation }) => (operation.kind === 'move' ? [operation.memberId] : []))));
    setMembers(rebased.members);
    setTitle(metadataConfirmed ? basis.title : run.title);
    setDescription(metadataConfirmed ? (basis.description ?? '') : run.description);
    setIntroduction(introductionDraft(basis.introduction, metadataConfirmed ? undefined : run.introduction));
    // A remaining note was written for the reviewed audience. Never carry it into a wider one by default.
    const keepAudience =
      remaining.some(({ operation }) => operation.kind === 'note') &&
      widensAudience(run.visibility, basis.visibility ?? 'private');
    setVisibility(metadataConfirmed && !keepAudience ? (basis.visibility ?? 'private') : run.visibility);
    setKind(
      metadataConfirmed
        ? basis.presentationKindSource === 'owner'
          ? (basis.presentationKind ?? null)
          : null
        : run.kind,
    );
    setCapabilities(metadataConfirmed ? (basis.capabilities ?? []) : run.capabilities);
    setCoverMediaId(metadataConfirmed ? (basis.coverMediaId ?? null) : run.coverMediaId);
    saveIntent.current = null;
    writeKeys.current.clear();
    setSaveRunView(null);
    setConflictBasis(null);
    setConflictBasisState('idle');
    setRebaseIssue(null);
    setConflict(false);
    setFailure('');
  }

  function discardUnavailableDraftOperation() {
    if (!rebaseIssue) return;
    reviewRemainingAgainstCurrent(rebaseIssue.operation.id);
  }

  function restoreOffer(episode: CollectionMemberUndo, initial: readonly CollectionMember[]) {
    const existing = nativeUndoKeys.current.get(episode.deletionId);
    const key = existing ?? crypto.randomUUID();
    if (!existing) nativeUndoKeys.current.set(episode.deletionId, key);
    return { ...episode, key, item: removalIdentity(initial, episode.memberId) };
  }

  function saveOperation(step: CollectionSavePlanStep): CollectionOperation {
    if (step.kind === 'metadata') return 'collection.update';
    if (step.kind === 'remove-batch') return 'collection_member.batch_remove';
    if (step.kind === 'transfer') return 'collection_member.transfer';
    switch (step.operation.operation.kind) {
      case 'remove':
        return 'collection_member.delete';
      case 'move':
        return 'collection_member.move';
      case 'note':
        return 'collection_member.update';
    }
  }

  function createSaveAttempt(
    run: NonNullable<typeof saveIntent.current>,
    step: CollectionSavePlanStep,
  ): CapturedCollectionSaveAttempt {
    const operation = saveOperation(step);
    const requestHeaders = headers(operation, run.credential ?? '');
    const fingerprintKey = (operands: unknown) => {
      const fingerprint = JSON.stringify(operands);
      let key = writeKeys.current.get(fingerprint);
      if (!key) {
        key = crypto.randomUUID();
        writeKeys.current.set(fingerprint, key);
      }
      return key;
    };
    const credential = requestHeaders['X-CSRF-Token'];
    if (step.kind === 'metadata') {
      if (run.currentRevision === undefined) throw new Error('Missing Collection revision');
      const body = {
        collectionId: run.page.id,
        revision: run.currentRevision,
        title: run.title,
        description: run.description,
        ...(run.introduction ? { introduction: run.introduction } : {}),
        visibility: run.visibility,
        ...(run.capabilitiesChanged ? { capabilities: run.capabilities } : {}),
        ...(run.kind !== run.storedKind ? { presentationKind: run.kind } : {}),
        ...(run.coverMediaId !== (run.page.coverMediaId ?? null) ? { coverMediaId: run.coverMediaId } : {}),
      };
      const key = fingerprintKey(body);
      const data = { ...body, idempotencyKey: key };
      return {
        operation,
        key,
        credential,
        data,
        send: () => run.send.updateCollection({ data, headers: requestHeaders }),
      };
    }
    if (step.kind === 'remove-batch') {
      if (run.currentRevision === undefined) throw new Error('Missing Collection revision');
      const body = {
        collectionId: run.page.id,
        revision: run.currentRevision,
        memberIds: step.operations.map((entry) => entry.operation.memberId),
      };
      const key = fingerprintKey(body);
      const data = { ...body, idempotencyKey: key };
      return {
        operation,
        key,
        credential,
        data,
        send: () => run.send.batchRemoveCollectionMembers({ data, headers: requestHeaders }),
      };
    }
    if (step.kind === 'transfer') {
      if (!run.transfer) throw new Error('Missing Collection transfer capture');
      const body = {
        collectionId: run.transfer.sourceId,
        revision: run.transfer.sourceRevision,
        memberIds: run.transfer.memberIds,
        destinationCollectionId: run.transfer.destination.id,
        destinationRevision: run.transfer.destination.revision,
        after: run.transfer.after,
      };
      const key = run.transfer.idempotencyKey;
      const data = { ...body, idempotencyKey: key };
      return {
        operation,
        key,
        credential,
        data,
        send: () => run.send.transferCollectionMembers({ data, headers: requestHeaders }),
      };
    }

    const memberOperation = step.operation.operation;
    if (run.currentRevision === undefined) throw new Error('Missing Collection revision');
    const base = { collectionId: run.page.id, memberId: memberOperation.memberId, revision: run.currentRevision };
    const key = fingerprintKey([run.page.id, memberOperation, run.currentRevision]);
    if (memberOperation.kind === 'remove') {
      const data = { ...base, idempotencyKey: key };
      return {
        operation,
        key,
        credential,
        data,
        send: () => run.send.removeCollectionMember({ data, headers: requestHeaders }),
      };
    }
    if (memberOperation.kind === 'move') {
      const data = { ...base, after: memberOperation.after, idempotencyKey: key };
      return {
        operation,
        key,
        credential,
        data,
        send: () => run.send.moveCollectionMember({ data, headers: requestHeaders }),
      };
    }
    const data = { ...base, note: memberOperation.note, idempotencyKey: key };
    return {
      operation,
      key,
      credential,
      data,
      send: () => run.send.updateMemberNote({ data, headers: requestHeaders }),
    };
  }

  async function executeSaveStep(
    run: NonNullable<typeof saveIntent.current>,
    step: CollectionSavePlanStep,
  ): Promise<CollectionSaveStepOutcome | null> {
    let attempt = run.attempts.get(step.id);
    if (attempt && !isCurrent(attempt.operation)) return null;
    if (!attempt) {
      try {
        attempt = createSaveAttempt(run, step);
        run.attempts.set(step.id, attempt);
      } catch {
        if (!isCurrent()) return null;
        return { stepId: step.id, status: 'not-sent', reason: 'credential-unavailable' };
      }
    }

    let result: CollectionSaveCommandResult;
    try {
      result = await attempt.send();
    } catch {
      result = { ok: false, reason: 'unavailable' };
    }
    if (!isCurrent(attempt.operation)) return null;
    if (!result.ok) return { stepId: step.id, status: 'refused', reason: result.reason };

    const targetId = 'id' in result ? result.id : undefined;
    const revision = 'revision' in result ? result.revision : undefined;
    const undoEpisodes =
      'undo' in result ? (Array.isArray(result.undo) ? result.undo : result.undo ? [result.undo] : []) : [];
    const outcome: CollectionSaveStepOutcome = {
      stepId: step.id,
      status: 'confirmed',
      ...(targetId ? { targetId } : {}),
      ...(revision !== undefined ? { revision } : {}),
      ...(undoEpisodes.length ? { undo: undoEpisodes } : {}),
    };
    if (
      revision !== undefined &&
      (step.kind === 'metadata' ||
        step.kind === 'remove-batch' ||
        (step.kind === 'member' && step.operation.operation.kind !== 'note'))
    )
      run.currentRevision = revision;
    if (step.kind === 'transfer' && 'destinationRevision' in result) {
      run.currentRevision = result.revision;
      run.transferRevisions = { source: result.revision, destination: result.destinationRevision };
      outcome.destinationRevision = result.destinationRevision;
      setTransferState('confirmed');
    }
    if (step.kind === 'member' && step.operation.operation.kind === 'note') {
      const memberId = step.operation.operation.memberId;
      setSavedNoteIds((current) => new Set([...current, memberId]));
    }
    if (undoEpisodes.length) {
      const offers = undoEpisodes.map((episode) => restoreOffer(episode, run.editorMembers ?? run.page.members));
      setUndo((current) => {
        const known = new Set(current.map((item) => item.deletionId));
        const added = offers.filter((item) => !known.has(item.deletionId));
        return added.length ? [...current, ...added] : current;
      });
    }
    return outcome;
  }

  function publishSaveStep(
    run: NonNullable<typeof saveIntent.current>,
    step: CollectionSavePlanStep,
    outcome: CollectionSaveStepOutcome,
  ) {
    publishSaveRun(run);
    const { status, reason } = outcome;
    if (status === 'pending' || status === 'confirmed') return;
    setConflict(status !== 'unknown');
    if (status === 'not-sent') setFailure(m.collection_save_not_sent_help());
    if (status === 'refused' && reason && reason !== 'credential-unavailable') {
      setFailure(
        step.kind === 'metadata' && run.introduction?.about && reason === 'invalid'
          ? m.collection_about_invalid()
          : writeMessage({ ok: false, reason }),
      );
    }
    if (reason === 'closed' || reason === 'unavailable') setBulkUnavailable(true);
    if (step.kind === 'transfer') setTransferState(status === 'unknown' ? 'unknown' : 'refused');
    if (status !== 'unknown' && !run.transfer) void readCurrentConflictBasis();
  }

  async function save(event?: FormEvent<HTMLFormElement>, confirmed = false, confirmedTransfer = false) {
    event?.preventDefault();
    if (!isCurrent('collection.update') || !hydrated || pending || conflict || !editing || !owner) return;
    if (event && saveIntent.current !== null) return;
    if (separateSharing && saveIntent.current === null) return;
    if (transfer && !confirmedTransfer && saveIntent.current === null) return;
    if (saveIntent.current === null) {
      setTextSubmitted(true);
      if (draftTextInvalid()) {
        setValidationAttempt((previous) => previous + 1);
        return;
      }
    }
    if (!confirmed && saveIntent.current === null && removalIds.length > 0) {
      setRemovalConfirmation(true);
      return;
    }
    setRemovalConfirmation(false);
    const request = startRequest();
    if (!request) return;
    setFailure('');
    setConflict(false);
    const run = (saveIntent.current ??= captureSave());
    publishSaveRun(run);
    try {
      const progression = await runCollectionSaveSteps(
        run.plan.steps,
        run.outcomes,
        (step) => executeSaveStep(run, step),
        (step, outcome) => publishSaveStep(run, step, outcome),
      );
      if (!progression.complete || !isCurrent()) return;
      // Close the command before reading again. A failed read may only repeat the read.
      publishSaveRun(run);
      resetEditor(page, run.transferRevisions ? 'current' : 'waiting');
      if (run.transfer && run.transferRevisions) {
        const capturedTransfer = run.transfer;
        const receipt = collectionTransferReceipt(
          capturedTransfer,
          run.transferRevisions.source,
          run.transferRevisions.destination,
        );
        setTransferReceipt(receipt);
        await reconcileTransferReceipt(receipt, true);
        return;
      }
      await reloadCollection('saved');
    } catch {
      if (isCurrent() && saveIntent.current === run) setFailure(m.error_message());
    } finally {
      finishRequest(request);
    }
  }

  async function rereadRefusedTransfer() {
    if (!transfer || transferState !== 'refused' || !isCurrent() || inFlight.current) return;
    const request = startRequest();
    if (!request) return;
    setFailure('');
    try {
      const [source, target] = await Promise.all([
        refreshPage(),
        readCollectionDestination({ data: transfer.destination.id }),
      ]);
      if (!isCurrent()) return;
      if (
        source.id !== transfer.sourceId ||
        (source.memberState ?? 'ready') !== 'ready' ||
        !target ||
        target.id !== transfer.destination.id
      )
        throw new Error('Collection transfer recovery unavailable');
      await readCollectionMovePlacements({ data: { collectionId: target.id, revision: target.revision } });
      if (!isCurrent()) return;
      queryClient.setQueryData(queryKey, source);
      await router.invalidate();
      if (!isCurrent()) return;
      resetEditor(source);
      setReselectRevision(source.revision);
    } catch {
      if (isCurrent()) setFailure(m.library_collection_move_read_failed());
    } finally {
      finishRequest(request);
    }
  }

  async function reconcileTransferReceipt(receipt: CollectionTransferReceipt, closeEditor: boolean) {
    const [sourceRead, destinationRead] = await Promise.allSettled([
      refreshPage(),
      readTransferDestination(receipt.destinationId),
    ]);
    if (!isCurrent()) return;

    const readSource = sourceRead.status === 'fulfilled' ? sourceRead.value : undefined;
    const sourceReady =
      readSource && readSource.revision >= receipt.sourceRevision
        ? collectionTransferMatchedSource(receipt.sourceId, readSource)
        : undefined;
    const target = destinationRead.status === 'fulfilled' ? destinationRead.value : undefined;
    const destination = target?.destination;
    setTransferReceipt(collectionTransferReceiptUpdate(receipt, sourceReady, destination, target?.membersAdmitted));

    if (sourceReady) {
      queryClient.setQueryData(queryKey, sourceReady);
      if (closeEditor || editing) resetEditor(sourceReady, closeEditor ? 'current' : undefined);
      // Route refresh has independent failure handling. The transfer receipt has already settled from native reads.
      await router.invalidate().catch(() => {});
    }
  }

  async function rereadTransferReceipt() {
    if (!transferReceipt || transferReceipt.state !== 'unavailable' || !isCurrent() || inFlight.current) return;
    const previousReceipt = transferReceipt;
    const request = startRequest();
    if (!request) return;
    setTransferReceipt({ ...previousReceipt, state: 'reading' });
    try {
      await reconcileTransferReceipt(previousReceipt, false);
    } catch {
      if (isCurrent()) setTransferReceipt({ ...previousReceipt, state: 'unavailable' });
    } finally {
      finishRequest(request);
    }
  }

  function previewFilteredOccurrenceRemoval() {
    if (
      !owner ||
      !hasAudience(page.visibility) ||
      !occurrenceAdmission.preview() ||
      pending ||
      draftFrozen ||
      conflict ||
      memberDraftChanged ||
      transfer !== null ||
      bulkOccurrenceRemoveRef.current ||
      filteredRemovalRef.current ||
      page.filterStatus ||
      page.filterIgnored?.length ||
      (page.filterActive && !page.filter)
    )
      return;
    const viewer = session.state === 'signed-in' ? session.subject : null;
    if (!viewer) return;
    try {
      const requestHeaders = Object.fromEntries(
        new Headers({
          ...headers('collection_member.batch_remove'),
          'accept-language': getLocale(),
          'content-type': 'application/json',
        }).entries(),
      );
      const manifest = filteredOccurrenceRemovalManifest(
        { id: page.id, title: page.title, visibility: page.visibility },
        page.filter,
        viewer,
        requestHeaders,
        filteredOccurrenceRemovalSender,
      );
      const journey = new FilteredOccurrenceRemoval(
        manifest,
        occurrenceAdmission,
        (address) => readBulkOperation({ data: address }),
        () => refreshFilteredRemoval((value) => value + 1),
      );
      filteredRemovalRef.current = journey;
      setFilteredRemoval(journey);
      void journey.preview().then((ok) => {
        if (ok) void journey.read();
      });
    } catch {
      setFailure(m.library_filtered_occurrence_remove_unavailable());
    }
  }

  function previewSelectedOccurrenceRemoval() {
    if (
      !occurrenceAdmission.preview() ||
      pending ||
      draftFrozen ||
      conflict ||
      bulkUnavailable ||
      memberDraftChanged ||
      transfer !== null ||
      selectedIds.size === 0 ||
      bulkOccurrenceRemoveRef.current
    )
      return;
    const viewer = session.state === 'signed-in' ? session.subject : null;
    if (!viewer) return;
    const source = editorPage.current ?? page;
    const captured = captureBulkOccurrenceRemove(source, source.members, selectedIds);
    if (!captured.ok) {
      setFailure(m.library_collection_batch_unavailable());
      return;
    }
    const requestHeaders = Object.fromEntries(new Headers(headers('collection_member.batch_remove')).entries());
    const manifest = createBulkOccurrenceRemoveManifest(captured, requestHeaders, bulkStatusSender);
    const journey = new BulkOccurrenceRemoveJourney(
      captured,
      manifest,
      viewer,
      occurrenceAdmission,
      async (address) => receiveUndoEvidence(await readBulkOperation({ data: address })),
      () => setBulkOccurrenceRemoveRevision((revision) => revision + 1),
    );
    bulkOccurrenceRemoveRef.current = journey;
    setBulkOccurrenceRemove(journey);
    setFailure('');
    void journey.preview();
  }

  async function undoRemoval(episode: CollectionRestoreOffer) {
    if (!isCurrent('collection_member.restore') || pending || !owner) return;
    if (!bulkOccurrenceRemoveRestoreAvailable(episode.purgeAfter, true, Date.now(), episode.uncertain)) {
      setUndo((current) => current.filter((item) => item.deletionId !== episode.deletionId));
      return;
    }
    const request = startRequest();
    if (!request) return;
    setFailure('');
    try {
      const { collectionId, memberId, deletionId, revision, key } = episode;
      const result = await restoreCollectionMember({
        data: { collectionId, memberId, deletionId, revision, idempotencyKey: key },
        headers: commandHeaders('collection_member.restore', key),
      });
      if (!isCurrent()) return;
      if (result.ok || (!result.ok && result.reason === 'expired'))
        setUndo((current) => current.filter((item) => item.deletionId !== episode.deletionId));
      else
        setUndo((current) =>
          current.map((item) =>
            item.deletionId === episode.deletionId ? { ...item, uncertain: result.reason === 'unavailable' } : item,
          ),
        );
      if (result.ok) {
        const refreshed = await reloadCollection();
        if (refreshed?.members.some((member) => member.id === memberId)) returnToMember.current = memberId;
      } else setFailure(result.reason === 'expired' ? m.library_restore_expired() : writeMessage(result));
    } catch {
      if (isCurrent()) {
        setUndo((current) =>
          current.map((item) => (item.deletionId === episode.deletionId ? { ...item, uncertain: true } : item)),
        );
        setFailure(m.error_message());
      }
    } finally {
      finishRequest(request);
    }
  }

  useLayoutEffect(() => {
    if (editing || pending || !returnToMember.current) return;
    const row = Array.from(article.current?.querySelectorAll<HTMLElement>('[data-collection-member-id]') ?? []).find(
      (item) => item.dataset.collectionMemberId === returnToMember.current,
    );
    returnToMember.current = null;
    (row ?? readingHeading.current)?.focus({ preventScroll: true });
    row?.scrollIntoView?.({ block: 'center' });
  }, [editing, pending, publicOrder]);

  async function removeCollection() {
    if (
      !isCurrent('collection.delete') ||
      !deletion ||
      deleting ||
      pending ||
      deleteInFlight.current ||
      !deleteAdmitted
    )
      return;
    const request = {};
    deleteInFlight.current = request;
    setDeleting(true);
    setDeleteFailure('');
    try {
      const result = await deleteCollection({
        data: deletion,
        headers: commandHeaders('collection.delete', deletion.idempotencyKey),
      });
      if (!isCurrent()) return;
      if (!result.ok) {
        setDeleteFailure(result.reason === 'conflict' ? m.library_collection_conflict() : writeMessage(result));
        return;
      }
      const destination = directoryForCollection(router, returnTo);
      if (destination.split('?')[0] === myListsHref()) await openCollectionDirectory(router, viewerId, destination);
      else window.location.assign(destination);
    } catch {
      if (isCurrent()) setDeleteFailure(m.error_message());
    } finally {
      if (deleteInFlight.current === request) {
        deleteInFlight.current = null;
        if (admission.retained()) setDeleting(false);
      }
    }
  }

  function setMemberOrder(memberId: string, after: string | null) {
    if (!isCurrent('collection_member.move') || inFlight.current || saveIntent.current !== null) return;
    setEditedMember(memberId);
    setMovedIds((ids) => new Set(ids).add(memberId));
    setMembers((current) => reorderCollectionMembers(current, memberId, after, draftPage.firstPage));
  }

  function writeCurrentLink(href: string) {
    if (!mounted.current || !admission.observed()) throw new Error('Collection visit retired');
    return copyCollectionLink(href);
  }

  async function copyLink(href: string) {
    try {
      await writeCurrentLink(href);
    } catch {
      if (mounted.current && admission.observed()) setFailure(m.error_message());
    }
  }

  function changeNotes(notes: ReadonlyMap<string, string>) {
    if (!isCurrent('collection_member.update') || inFlight.current || saveIntent.current !== null || transfer !== null)
      return false;
    const first = members.find((member) => notes.has(member.id));
    if (!first) return false;
    setEditedMember(first.id);
    setMembers((current) =>
      current.map((member) => {
        const note = notes.get(member.id);
        return note === undefined ? member : { ...member, note: note || null };
      }),
    );
    setSavedNoteIds((current) => new Set([...current].filter((id) => !notes.has(id))));
    return true;
  }

  const visibleVisibility = page.visibility ?? page.disclosedVisibility;
  const canRemoveSelected = editing && isCurrent('collection_member.batch_remove');
  const canTransferSelected = editing && isCurrent('collection_member.transfer');
  const bulkOccurrenceCapture = bulkOccurrenceRemove?.capture;
  const fromFilter = !!page.filteredMembers && !draftPage.filteredMembers;
  const canOrder =
    editing &&
    ownerCurrent &&
    !!readEditorPage &&
    !!viewerId &&
    draftPage.provenance?.viewerId === viewerId &&
    admitsOrder(draftPage) &&
    admission.current('collection_member.list') &&
    isCurrent('collection.update') &&
    isCurrent('collection_member.move');
  const canSelect = canRemoveSelected || canTransferSelected || (canOrder && !fromFilter);
  function orderCurrent() {
    return (
      canOrder &&
      editorPage.current === draftPage &&
      !pending &&
      !conflict &&
      !transfer &&
      !filteredRemoval &&
      !bulkOccurrenceCapture &&
      !inFlight.current &&
      !saveIntent.current &&
      admission.current('collection_member.list') &&
      isCurrent('collection.update') &&
      isCurrent('collection_member.move')
    );
  }
  const assistant =
    readEditorPage && orderCurrent() && !fromFilter ? (
      <ListAssistant
        key={JSON.stringify([admission.episode, readPageKey, page.filterReleaseKey, page.filter])}
        source={draftPage}
        members={members}
        selected={selectedIds}
        current={orderCurrent}
        read={readEditorPage}
        apply={(basis, order) => {
          if (!orderCurrent() || !sameList(draftPage, basis)) return false;
          setOrderUndo({ source: draftPage, before: members, after: order.members, movedIds, editedMember });
          if (draftPage.filteredMembers) {
            editorPage.current = basis;
            setEditorMembers(basis.members);
          }
          setEditedMember(order.members.find((item) => order.moved.has(item.id))!.id);
          setMovedIds(new Set([...movedIds, ...order.moved]));
          setMembers(order.members);
          return true;
        }}
      />
    ) : null;
  const currentRestore = isCurrent('collection_member.restore');
  const visibleUndo = undo.filter((episode) =>
    bulkOccurrenceRemoveRestoreAvailable(episode.purgeAfter, currentRestore, Date.now(), episode.uncertain),
  );
  const memberDraftChanged = editing && savePlan.operations.length > 0;
  const removalIds = savePlan.operations
    .filter((entry) => entry.operation.kind === 'remove')
    .map((entry) => entry.operation.memberId);
  const transferHasIndependentDraft =
    memberDraftChanged ||
    introReview.dirty ||
    title !== draftPage.title ||
    description !== (draftPage.description ?? '') ||
    visibility !== draftPage.visibility ||
    capabilitiesChanged ||
    kind !== storedKind ||
    coverMediaId !== (draftPage.coverMediaId ?? null);
  const draftChanged = editing && (transferHasIndependentDraft || transfer !== null);
  const activeSave = saveIntent.current;
  const activePlan = activeSave?.plan ?? savePlan;
  const activeInitial = activeSave?.editorMembers ?? activeSave?.page.members ?? saveInitialMembers;
  const activeDesired = activeSave?.members ?? saveDesiredMembers;
  // A lost grant can leave an unknown step without publishing the retired response.
  const activeOutcomes = activeSave?.outcomes ?? [];
  const unknownStep = activeSave?.plan.steps.find((_, index) => activeOutcomes[index]?.status === 'unknown');
  const [copyState, setCopyState] = useState<'idle' | 'draft' | 'pending'>('idle');
  const [guideTitle, setGuideTitle] = useState<string | null>();
  const copyDirty = copyState !== 'idle';
  const draftNavigation = useCollectionDraftNavigation({
    confirmDeparture,
    dirty: draftChanged || copyDirty,
    ...(copyDirty && !editing
      ? { creation: { commandMayHaveApplied: copyState === 'pending', discard: () => setCopyState('idle') } }
      : {}),
    locked:
      editing &&
      (writing || draftFrozen || (boundary !== null && ['pending', 'unknown', 'confirmed'].includes(boundary.phase))),
    isCurrent: () => (copyDirty || owner) && isCurrent(),
  });
  const readPageReady = (page.memberState ?? 'ready') === 'ready';
  const readMembers = readPageReady ? (page.filteredMembers ?? page.members) : [];
  const shareMembers =
    page.publicMemberWindow && visibleVisibility === 'public' && readPageReady && !readingMembers
      ? {
          pageHref: collectionViewAddress(
            page.id,
            layout,
            undefined,
            undefined,
            page.capabilities?.includes('gallery'),
          ),
          copy: writeCurrentLink,
        }
      : undefined;
  const calendar = shareMembers ? (
    <ReadingCalendar
      key={readPageKey}
      collectionId={page.id}
      pageHref={shareMembers.pageHref}
      savedOnly={
        !!page.firstPage &&
        !page.next &&
        !page.filteredMembers &&
        !page.members.some((member) => readingTarget(member.note))
      }
    />
  ) : null;
  // This window already came from the anonymous membership read. Never substitute the editor's rows or count.
  const hasPublicOrder =
    !!page.publicMemberWindow &&
    (visibleVisibility === 'public' || visibleVisibility === 'unlisted') &&
    ownerCurrent &&
    readPageReady &&
    !readingMembers &&
    !editing &&
    !pending &&
    !adding;
  const showingPublicOrder = hasPublicOrder && publicOrder?.source === page;
  useLayoutEffect(() => {
    if (showingPublicOrder && !publicOrder?.memberId) {
      restorePublicTrigger.current = true;
      publicHeading.current?.focus();
    } else if (!showingPublicOrder && restorePublicTrigger.current) {
      restorePublicTrigger.current = false;
      publicTrigger.current?.focus();
    }
    if (!showingPublicOrder && publicOrder) setPublicOrder(undefined);
  }, [showingPublicOrder, publicOrder]);
  function viewPublicOrder(memberId: string | null) {
    if (!hasPublicOrder || !isCurrent()) return;
    returnToMember.current = memberId;
    setPublicOrder({ source: page, memberId });
  }
  const recentId = confirmedSave?.plan.operations.some(({ operation }) => operation.memberId === editedMember)
    ? editedMember
    : null;
  const savedItem =
    ownerCurrent &&
    confirmedSave &&
    !pending &&
    recentId &&
    confirmedSave.desired.some(
      (item) =>
        item.id === recentId &&
        page.members.some((row) => row.id === recentId && (row.subject || row.resource) && row.note === item.note),
    )
      ? { id: recentId, viewPublic: hasPublicOrder ? () => viewPublicOrder(recentId) : undefined }
      : undefined;
  const restarted = page.firstPage && (cursor !== undefined || page.cursor !== undefined);
  const readingCursor = page.firstPage ? undefined : (cursor ?? page.cursor);
  const laterMembersPage = !page.firstPage;
  const emptyMembersWindow = !editing && (laterMembersPage || page.next !== null);
  const mayContinueMembers = !editing && readPageReady && !page.filterStatus && !page.filterIgnored?.length;
  const trail = useCollectionPages({
    scope: JSON.stringify([
      page.provenance?.viewerId ?? viewerId,
      page.publicMemberWindow,
      page.revision,
      collectionViewAddress(page.id, 'list', undefined, search, page.capabilities?.includes('gallery')),
    ]),
    ready: mayContinueMembers && !readingMembers && hydrated,
    current: readingCursor ?? null,
    reset: restarted,
    next: page.next,
  });
  const showPageJump = mayContinueMembers && readMembers.length > 1 && (laterMembersPage || Boolean(page.next));
  const readPositionScope = collectionPositionScope(
    { firstPage: page.firstPage, cursor: readingCursor },
    collectionPageIsFiltered(page, search),
  );
  const reloadRemoval =
    !draftChanged && !copyDirty && !conflict && !draftFrozen && !needsRead ? (
      <Button
        className="ui-control"
        variant="outline"
        type="button"
        disabled={pending || readingMembers}
        onClick={() => void (editing ? reloadEditor() : reloadFromControl())}
      >
        {m.library_collection_reload()}
      </Button>
    ) : null;
  const filteredOccurrenceActions = (
    <>
      {ownerCurrent && occurrenceAdmission.preview() ? (
        <Button
          type="button"
          variant="outline"
          className="ui-control my-3"
          onClick={previewFilteredOccurrenceRemoval}
          disabled={
            pending ||
            draftFrozen ||
            conflict ||
            memberDraftChanged ||
            transfer !== null ||
            !!bulkOccurrenceRemove ||
            !!filteredRemoval ||
            !hasAudience(page.visibility) ||
            !!page.filterStatus ||
            !!page.filterIgnored?.length ||
            (!!page.filterActive && !page.filter)
          }
        >
          {m.library_filtered_occurrence_remove_action()}
        </Button>
      ) : null}
      {filteredRemoval && isCurrent() ? (
        <FilteredOccurrenceRemovalReview
          journey={filteredRemoval}
          canPreview={occurrenceAdmission.preview()}
          canConfirm={occurrenceAdmission.confirm()}
          canRead={occurrenceAdmission.read()}
        />
      ) : null}
      {filteredRemoval?.state.phase === 'changed' && isCurrent() ? reloadRemoval : null}
    </>
  );
  // Only navigation within this reading carries the directory return admitted by the route.
  const find = hydrated ? collectionFindTarget(`#${hash}`) : undefined;
  function readingAddress(
    nextLayout: 'grid' | 'list',
    nextCursor: string | undefined,
    clearFilters = false,
    target = find,
  ) {
    const href = collectionViewAddress(
      page.id,
      nextLayout,
      nextCursor,
      clearFilters ? undefined : search,
      page.capabilities?.includes('gallery'),
    );
    const origin = returnTo ? (href.includes('?') ? '&' : '?') + new URLSearchParams({ returnTo }).toString() : '';
    return href + origin + (target?.hash ?? '');
  }

  // Appends can land beyond this window. Follow the next admitted cursor or restart outside a filter.
  function locateAddition(source: EditableCollectionPage, id: string) {
    const target = collectionFindTarget(`#find-member-${id}`);
    if (!target) return;
    const here = source.members.some((member) => member.id === id && (member.subject || member.resource));
    const next = here ? cursor : collectionPageIsFiltered(source, search) ? undefined : (source.next ?? undefined);
    return { id: target.id, here, href: readingAddress(layout, next, !here, target) };
  }
  const addition = !editing && !adding && ownerCurrent && added?.snapshot === snapshot ? added : undefined;
  const addedTarget = addition && locateAddition(page, addition.id);

  function plainClick(event: MouseEvent<HTMLAnchorElement>) {
    return (
      !event.defaultPrevented &&
      event.button === 0 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !event.shiftKey
    );
  }
  function openPage(event: MouseEvent<HTMLAnchorElement>) {
    if (!navigateReading || !plainClick(event)) return;
    event.preventDefault();
    if (!find && event.currentTarget.closest('[data-collection-pager]')) {
      reading.departPage();
      trail.move(new URL(event.currentTarget.href).searchParams.get('cursor'));
    }
    navigateReading(event.currentTarget.getAttribute('href')!);
  }
  if (editing && !ownerCurrent)
    return (
      <>
        {back}
        <p role="status">{m.library_collection_actions_unavailable()}</p>
      </>
    );
  const publicView = showingPublicOrder ? (
    <section ref={article} className="mx-auto w-full min-w-0 max-w-4xl space-y-3" data-collection-public-order>
      <header className="space-y-1">
        <p className="text-sm text-muted-foreground">
          {m.collection_reading_public_order()} · {visibleVisibility && visibilityLabel(visibleVisibility)}
        </p>
        <h1 ref={publicHeading} tabIndex={-1} className="scroll-mt-24 text-xl font-semibold wrap-anywhere">
          {page.title}
        </h1>
      </header>
      {calendar}
      {!page.members.length ? (
        <p>{m.collection_visitor_empty()}</p>
      ) : (
        <CollectionReadMembers
          capabilities={page.capabilities}
          members={page.members}
          positionScope={readPositionScope}
          presentationLabel={page.presentationLabel}
          presentationKind={page.presentationKind}
          typeRatios={page.typeRatios}
          listPresentations={page.listPresentations}
          comparisonDefinitions={page.comparisonDefinitions}
          currentHref={collectionViewAddress(
            page.id,
            'list',
            cursor,
            undefined,
            page.capabilities?.includes('gallery'),
          )}
          returnSource={page}
          admitInitialReturn={false}
          shareMembers={shareMembers}
          onCopy={copyCollectionMemberReference}
        />
      )}
      <footer className="sticky bottom-[var(--bottom-nav-height,0px)] z-20 flex min-w-0 items-center justify-between gap-2 border-t border-border bg-background py-2">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{m.collection_reading_public_page()}</p>
          <CollectionLinkCopy
            key={page.id}
            label={m.collection_lists_copy()}
            unavailableLabel={m.collection_reading_share_from_here_failed()}
            write={() => writeCurrentLink(collectionHref(page.id))}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          className="ui-control min-w-0 text-start"
          onClick={() => {
            returnToMember.current = publicOrder.memberId;
            setPublicOrder(undefined);
          }}
        >
          <ArrowLeftIcon aria-hidden="true" />
          {m.rw_collections_back()}
        </Button>
      </footer>
    </section>
  ) : null;
  const inLibrary = !!(
    returnTo &&
    !listsReturnTo(returnTo) &&
    viewerId &&
    page.provenance?.mode !== 'anonymous' &&
    !editing &&
    !showingPublicOrder
  );
  return (
    <LibraryWorkspace
      className="w-full min-w-0 text-foreground"
      header={
        <>
          {draftNavigation}
          {inLibrary && (
            <CollectionSections
              id={page.id}
              directoryHref={returnTo}
              pins={pins}
              collections={navigationCollections}
              collectionsState={navigation.data?.collectionsState ?? 'loaded'}
            />
          )}
        </>
      }
    >
      {publicView}
      {/* Retain independent owner drafts and uncertain commands while the anonymous list is visible. */}
      <article
        hidden={showingPublicOrder}
        ref={showingPublicOrder ? undefined : article}
        className={cn(
          'mx-auto w-full min-w-0 space-y-3 sm:space-y-4',
          layout === 'grid' && !editing ? 'max-w-6xl' : 'max-w-4xl',
        )}
      >
        {!editing ? (
          <>
            {!inLibrary && back}
            <CollectionHeader
              headingRef={readingHeading}
              collection={page}
              description={page.description}
              introduction={page.introduction}
              curator={page.curator}
              curatorHref={
                page.curator?.handle ? `/${getLocale()}/@${encodeURIComponent(page.curator.handle)}` : undefined
              }
              previews={readPositionScope === 'first' ? readMembers : undefined}
              memberCount={page.memberCount}
              kindLabel={
                page.presentationKindSource === 'owner'
                  ? (page.presentationLabel ??
                    page.presentationTypes?.find((type) => type.id === page.presentationKind)?.label)
                  : page.presentationKindSource === 'mixed'
                    ? m.library_collection_mixed_label()
                    : undefined
              }
              visibility={visibleVisibility}
              updatedAt={page.updatedAt}
              designation={
                visibleVisibility === 'public' &&
                !page.readNext && (
                  <CollectionDesignationControl
                    source="collections"
                    id={page.id}
                    targetRevision={page.revision}
                    viewer={viewerId}
                    csrf={admission.csrf('collection_designation.put')}
                  />
                )
              }
              attribution={
                viewerId &&
                page.provenance?.viewerId === viewerId &&
                page.copiedFrom &&
                guideTitle !== null &&
                current() ? (
                  <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                    {collectionPrivateCopyLabels(getLocale()).copiedFrom}{' '}
                    <a
                      href={collectionHref(page.copiedFrom.id)}
                      className="ui-touch-target inline-flex items-center text-primary underline"
                    >
                      {guideTitle ?? page.copiedFrom.title}
                    </a>{' '}
                    <span className="block sm:inline">{collectionPrivateCopyLabels(getLocale()).independent}</span>
                  </p>
                ) : null
              }
              more={
                <ResourceMoreActions
                  target={{ kind: 'collection', id: page.id }}
                  labels={{ moreActions: m.library_collection_actions(), report: m.report_action() }}
                  canonicalHref={collectionHref(page.id)}
                  shareTitle={
                    visibleVisibility === 'public' || visibleVisibility === 'unlisted' ? page.title : undefined
                  }
                  sourceIsCurrent={() => mounted.current && admission.observed()}
                  extraEntries={[
                    ...(followCountsHref
                      ? [{ type: 'link' as const, label: m.rwcountshelf_followers(), href: followCountsHref }]
                      : []),
                    ...pinActions.entries,
                    ...(viewerId && !inLibrary
                      ? [
                          {
                            type: 'submenu' as const,
                            label: m.library_nav_selector(),
                            entries: libraryNavigationMenuEntries(
                              { collectionId: page.id },
                              pins,
                              navigationCollections,
                              getLocale(),
                            ),
                          },
                        ]
                      : []),
                    ...(deleteAdmitted
                      ? [
                          {
                            type: 'destructive' as const,
                            label: m.library_collection_delete(),
                            disabled: !hydrated || pending || adding,
                            onSelect: () => {
                              if (!isCurrent('collection.delete')) return;
                              setDeleteFailure('');
                              setDeletion({
                                collectionId: page.id,
                                revision: page.revision,
                                idempotencyKey: crypto.randomUUID(),
                              });
                            },
                          },
                        ]
                      : []),
                  ]}
                />
              }
              actions={
                <>
                  {addAdmitted ? (
                    <Button
                      className="ui-control"
                      ref={addTrigger}
                      type="button"
                      disabled={!hydrated || pending || adding || !isCurrent('collection_member.create')}
                      onClick={() => {
                        if (!isCurrent('collection_member.create')) return;
                        setAdded(undefined);
                        setAdding(true);
                      }}
                    >
                      {m.library_collection_add_items()}
                    </Button>
                  ) : null}
                  {ownerCurrent ? (
                    <Button
                      className="ui-control"
                      data-collection-edit
                      variant="outline"
                      type="button"
                      disabled={!hydrated || pending || adding}
                      onClick={() => void beginEditing()}
                    >
                      {m.library_collection_edit()}
                    </Button>
                  ) : null}
                  {hasPublicOrder ? (
                    <Button
                      ref={publicTrigger}
                      variant="ghost"
                      className="ui-control"
                      type="button"
                      onClick={() => viewPublicOrder(null)}
                    >
                      {m.collection_reading_public_order()}
                    </Button>
                  ) : null}
                  {!showingPublicOrder && calendar}
                  {page.visibility === null ? (
                    <CollectionFollow
                      id={page.id}
                      title={page.title}
                      following={page.following}
                      returnTo={readingAddress(layout, readingCursor)}
                    />
                  ) : null}
                  <ResourceAccessLink resourceId={page.id} />
                  <PinControlNotice notice={pinActions.notice} />
                </>
              }
            />
            {viewerId && !inLibrary ? (
              <LibraryNavigationNotice pins={pins} collectionsState={navigation.data?.collectionsState ?? 'loaded'} />
            ) : null}
          </>
        ) : null}
        {viewerId && page.provenance?.viewerId === viewerId && page.copiedFrom?.canReview ? (
          <div hidden={editing || adding}>
            <CollectionPrivateCopy
              address={JSON.stringify([page.id, cursor, search, layout])}
              windowKey={readPageKey}
              sourceId={page.copiedFrom.id}
              planId={page.id}
              onGuideTitle={setGuideTitle}
              revision={page.revision}
              members={page.members}
              sourceReady={readPageReady && !readingMembers}
              isSourceCurrent={() => current() && !editing && !adding}
              onDraftChange={setCopyState}
            />
          </div>
        ) : null}
        {page.viewerActions?.state === 'unavailable' ? (
          <p role="status">{m.library_collection_actions_unavailable()}</p>
        ) : null}
        <AlertDialog
          open={deletion !== null && isCurrent()}
          onOpenChange={(open, details) => {
            if (!isCurrent()) return;
            if (!open && deleting) {
              details.cancel();
              return;
            }
            if (!open) setDeletion(null);
          }}
        >
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>{m.library_collection_delete_title()}</AlertDialogTitle>
              <AlertDialogDescription>{m.library_collection_delete_description()}</AlertDialogDescription>
            </AlertDialogHeader>
            {deleteFailure ? <p role="alert">{deleteFailure}</p> : null}
            <AlertDialogFooter>
              <AlertDialogCancel className="ui-control" disabled={deleting}>
                {m.library_collection_cancel()}
              </AlertDialogCancel>
              <AlertDialogAction
                className="ui-control"
                variant="destructive"
                disabled={deleting || !deleteAdmitted}
                aria-busy={deleting}
                onClick={() => void removeCollection()}
              >
                {m.library_collection_delete_confirm()}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <CollectionBatchRemoveConfirmation
          open={removalConfirmation && ownerCurrent}
          members={saveInitialMembers}
          ids={removalIds}
          onOpenChange={setRemovalConfirmation}
          onConfirm={() => void save(undefined, true)}
        />

        {ownerCurrent && visibleUndo.length ? (
          <div
            role="status"
            className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/40 p-3"
            data-collection-undo
          >
            <p className="basis-full text-sm">{m.library_collection_undo_note()}</p>
            <ul className="max-h-[40dvh] min-w-0 basis-full divide-y overflow-y-auto">
              {visibleUndo.map((episode) => (
                <li key={episode.deletionId} className="flex items-center justify-between gap-3 py-2">
                  <RemovedItem item={episode.item} />
                  <Button
                    className="ui-control shrink-0"
                    variant="outline"
                    type="button"
                    disabled={pending || editing}
                    onClick={() => void undoRemoval(episode)}
                  >
                    {episode.uncertain ? m.library_bulk_occurrence_remove_retry_restore() : m.editor_undo()}
                    <span className="sr-only">{episode.item.label}</span>
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {notice && isCurrent() ? <p role="alert">{notice}</p> : null}
        {transferReceipt && isCurrent() ? (
          <CollectionTransferReceiptPanel
            receipt={transferReceipt}
            pending={pending}
            headingRef={transferReceiptHeading}
            onReread={() => void rereadTransferReceipt()}
          />
        ) : null}
        {boundary ? (
          <div role="status" className="space-y-2 rounded-xl bg-muted/40 p-3" data-collection-boundary>
            <p>
              {boundaryFenced
                ? m.library_collection_boundary_fenced()
                : boundary.phase === 'pending'
                  ? m.library_collection_boundary_pending({ title: boundary.intent.title })
                  : boundary.phase === 'unknown'
                    ? m.library_collection_boundary_unknown({ title: boundary.intent.title })
                    : boundary.phase === 'refused'
                      ? m.library_collection_boundary_refused()
                      : boundary.intent.placement === 'start'
                        ? m.library_collection_boundary_moved_start({ title: boundary.intent.title })
                        : m.library_collection_boundary_moved_end({ title: boundary.intent.title })}
            </p>
            {boundary.refusal ? <p>{boundary.refusal}</p> : null}
            {boundary.phase === 'unknown' ? (
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={boundaryFenced || !boundaryAdmitted}
                onClick={() => void dispatchBoundary(boundary)}
              >
                {m.library_collection_boundary_retry()}
              </Button>
            ) : null}
            {boundary.phase === 'confirmed' || boundary.phase === 'refused' ? (
              <>
                {boundary.phase === 'confirmed' && !boundary.reading && !boundaryFenced ? (
                  <p>{m.library_collection_boundary_refresh_failed()}</p>
                ) : null}
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={boundaryFenced || boundary.reading}
                  aria-busy={boundary.reading}
                  onClick={() => void refreshBoundary(boundary)}
                >
                  {m.library_collection_boundary_refresh()}
                </Button>
              </>
            ) : null}
          </div>
        ) : null}
        {(conflict || (needsRead && !writing)) && ownerCurrent ? (
          <p role="alert">
            {needsRead ? m.collection_save_basis_unavailable() : m.library_collection_conflict()}{' '}
            <Button
              variant="link"
              className="ui-control px-0"
              type="button"
              disabled={writing || (!needsRead && pending)}
              onClick={() => void reloadEditor()}
            >
              {m.library_collection_reload()}
            </Button>
          </p>
        ) : null}

        {addition ? (
          <div
            className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-muted/50 px-3 py-2 text-sm"
            data-collection-added
          >
            <p role="status" className="flex min-w-0 flex-1 basis-56 items-center gap-2">
              <CheckIcon className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 wrap-anywhere">
                {m.library_subject_collection_added()} <bdi className="font-medium">{addition.title}</bdi>
              </span>
            </p>
            {addedTarget ? (
              <a
                href={addedTarget.href}
                className="ui-control inline-flex items-center gap-2 font-medium underline underline-offset-4"
                onClick={(event) => {
                  if (!plainClick(event)) return;
                  const row = article.current?.querySelector<HTMLElement>(`#collection-member-${addedTarget.id}`);
                  if (!addedTarget.here || !row) return openPage(event);
                  if (find) openPage(event);
                  else event.preventDefault();
                  row.focus({ preventScroll: true });
                  row.scrollIntoView({ block: 'center' });
                }}
              >
                {m.library_subject_chooser_find()}
                <ArrowRightIcon aria-hidden className="size-4 rtl:rotate-180" />
              </a>
            ) : null}
          </div>
        ) : null}
        {adding && page.visibility ? (
          <CollectionAddMembers
            key={page.id}
            collectionId={page.id}
            title={page.title}
            visibility={page.visibility}
            onReview={async () => {
              // Refresh this viewer's read only. Replacing an anonymous 404 with a public loader
              // (or the reverse) remounts the route and would discard the note before review.
              const refreshed = await refreshPage();
              if (refreshed.id !== page.id || !refreshed.visibility || !isCurrent('collection_member.create'))
                throw new Error('Collection is no longer editable');
              queryClient.setQueryData(queryKey, refreshed);
              return refreshed.visibility;
            }}
            isCurrent={() => isCurrent('collection_member.create')}
            onAdded={async (item) => {
              const refreshed = await reloadCollection('read', item?.id);
              if (item && refreshed && isCurrent('collection_member.create'))
                setAdded({ ...item, snapshot: collectionSnapshot(refreshed) });
            }}
            onClose={() => {
              if (!isCurrent()) return;
              setAdding(false);
              if (publicRouteChanged(page)) void router.invalidate();
            }}
          />
        ) : null}

        {!editing ? (
          <CollectionReadingToolbar
            searchId={readPageReady ? page.id : undefined}
            value={layout}
            toolbarRef={toolbar}
            href={(next) => readingAddress(next, readingCursor)}
            onValueChange={onLayoutChange}
            order={
              readPageReady && readMembers.length > 1
                ? {
                    value: reading.order,
                    change: reading.changeOrder,
                  }
                : undefined
            }
          >
            {page.filterProperties && page.filterParams ? (
              <CollectionFilters
                id={page.id}
                type={page.filterType}
                properties={page.filterProperties}
                params={page.filterParams}
                navigateReading={navigateReading}
                {...(page.filterReleaseKey ? { filterReleaseKey: page.filterReleaseKey } : {})}
                viewerKey={session.state === 'signed-in' ? (session.subject ?? 'signed-in') : 'anonymous'}
              />
            ) : null}
            {ownerCurrent && !editing ? (
              <CollectionApplicationFilter
                compact
                collectionId={page.id}
                positions={new Map(page.members.map((member, index) => [member.id, index + 1]))}
                titles={
                  new Map(
                    page.members.flatMap((member) =>
                      member.subject && member.subjectId
                        ? [
                            [
                              member.subjectId,
                              pageText(libraryTitleValue(member.subject.label), getLocale()).text,
                            ] as const,
                          ]
                        : [],
                    ),
                  )
                }
              />
            ) : null}
            {showPageJump ? (
              <Button
                type="button"
                variant="ghost"
                className="ui-control sr-only focus:not-sr-only focus:px-3"
                aria-controls={pageLinksId}
                onClick={() => {
                  pageLinks.current?.focus({ preventScroll: true });
                  pageLinks.current?.scrollIntoView?.({ block: 'center' });
                }}
              >
                {memberPageLabel(m.rwshelfspot_page_links())}
                <ArrowDownIcon aria-hidden="true" />
              </Button>
            ) : null}
          </CollectionReadingToolbar>
        ) : null}
        {restarted && mayContinueMembers ? (
          <p role="status" className="text-sm text-muted-foreground">
            {m.library_collections_cursor_reset()}
          </p>
        ) : null}
        {mayContinueMembers && (laterMembersPage || trail.next) ? (
          <CollectionPageTrail
            trail={trail}
            link={(target, label, content) => (
              <a
                aria-label={label}
                onClick={openPage}
                href={readingAddress(layout, target ?? undefined)}
                className={buttonVariants({ variant: 'ghost', className: 'ui-control min-w-11 px-3' })}
              >
                {content}
              </a>
            )}
          />
        ) : null}
        <CollectionFilterFeedback
          id={page.id}
          {...(page.filter === undefined ? {} : { filter: page.filter })}
          {...(page.filterIgnored === undefined ? {} : { ignored: page.filterIgnored })}
          {...(page.filterStatus === undefined ? {} : { status: page.filterStatus })}
          {...(page.filterType === undefined ? {} : { filterType: page.filterType })}
          empty={readPageReady && !editing && readMembers.length === 0}
          emptyWindow={emptyMembersWindow}
          unavailable={page.memberState === 'unavailable'}
          emptyLabel={m.library_collection_empty()}
        />
        <CollectionAuthoringWorkspace
          editing={editing && ownerCurrent}
          title={draftPage.title}
          shared={visibility !== 'private'}
          selectionSize={selectedIds.size}
          leaveDisabled={pending || conflict || draftFrozen}
          onLeave={cancelEditing}
          validationAttempt={validationAttempt}
          memberCanvas={
            <section
              ref={draftList}
              className="min-w-0"
              aria-labelledby={editing ? 'collection-member-canvas-heading' : undefined}
              data-collection-member-canvas
            >
              <div className={editing ? 'mb-1 flex flex-wrap items-center justify-between gap-2' : 'contents'}>
                <h2
                  id="collection-member-canvas-heading"
                  tabIndex={editing ? -1 : undefined}
                  className={editing ? 'scroll-mt-24 text-lg font-semibold' : 'sr-only'}
                >
                  {m.library_collection_members()}
                </h2>
                {!draftPage.filteredMembers && !selectedIds.size && assistant}
              </div>
              {editing && members.length > 0 ? (
                <p className="mb-1 max-w-prose text-sm leading-relaxed text-muted-foreground">
                  {isCurrent('collection_member.move') && members.length > (draftPage.firstPage ? 1 : 2)
                    ? m.rw_collections_place_hint()
                    : m.collection_workbench_members_help()}
                </p>
              ) : null}

              {editing && draftPage.filteredMembers ? (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">
                    {assistant ? m.ai_handoff_list_filter_help() : m.rw_collections_filtered()}
                  </p>
                  {assistant}
                  <a className={buttonClass} href={readingAddress(layout, undefined, true)}>
                    {m.collection_filter_clear()}
                  </a>
                </div>
              ) : editing && members.length === 0 ? (
                <p className="text-sm text-muted-foreground">{m.library_collection_empty()}</p>
              ) : null}
              {editing && fromFilter && (
                <p className="text-sm text-muted-foreground">{m.ai_handoff_list_return_filter()}</p>
              )}
              {orderUndo?.after === members && orderCurrent() && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <p role="status">{m.ai_handoff_list_applied()}</p>
                  <Button
                    type="button"
                    ref={orderUndoButton}
                    variant="link"
                    className="ui-control"
                    onClick={() => {
                      if (!orderCurrent()) return;
                      editorPage.current = orderUndo.source;
                      setEditorMembers(orderUndo.source.members);
                      setEditedMember(orderUndo.editedMember);
                      setMovedIds(orderUndo.movedIds);
                      setMembers(orderUndo.before);
                      if (orderUndo.source.filteredMembers) setSelectedIds(new Set());
                      setOrderUndo(undefined);
                      draftList.current?.querySelector<HTMLElement>('#collection-member-canvas-heading')?.focus();
                    }}
                  >
                    {m.ai_handoff_list_undo()}
                  </Button>
                </div>
              )}
              {editing && ownerCurrent && members.length ? (
                <div className="mb-2 flex min-w-0 flex-wrap items-center gap-2" data-collection-page-selection>
                  {members.length > 1 ? (
                    <CollectionMemberFinder
                      listPresentations={page.listPresentations}
                      comparisonDefinitions={page.comparisonDefinitions}
                      items={members.map((member, index) => ({
                        position: index + 1,
                        member,
                        title: memberTitle(member),
                      }))}
                      target={(index) => draftList.current?.querySelectorAll<HTMLElement>('[data-member]')[index]}
                    />
                  ) : null}
                  {isCurrent('collection.update') &&
                    isCurrent('collection_member.update') &&
                    !draftPage.filteredMembers && (
                      <ReadingShift
                        key={draftPage.revision}
                        members={members}
                        selected={selectedIds}
                        disabled={pending || conflict || draftFrozen || transfer !== null || !!bulkOccurrenceCapture}
                        onApply={(notes) => isCurrent('collection.update') && changeNotes(notes)}
                      />
                    )}
                  {canSelect ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-control"
                      disabled={
                        pending ||
                        draftFrozen ||
                        transfer !== null ||
                        members.length === 0 ||
                        selectedIds.size === members.length
                      }
                      onClick={() => {
                        if (!isCurrent() || inFlight.current || saveIntent.current !== null || transfer !== null)
                          return;
                        setSelectedIds(new Set(members.slice(0, 100).map((member) => member.id)));
                      }}
                    >
                      {m.collection_workbench_select_page()}
                    </Button>
                  ) : null}
                  {selectedIds.size > 0 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="ui-control"
                      disabled={pending || draftFrozen || transfer !== null}
                      onClick={() => {
                        if (!isCurrent() || inFlight.current || saveIntent.current !== null || transfer !== null)
                          return;
                        setSelectedIds(new Set());
                      }}
                    >
                      {m.collection_workbench_clear_selection()}
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {editing && ownerCurrent && (selectedIds.size > 0 || transfer !== null || !!bulkOccurrenceCapture) ? (
                <div
                  className="mb-3 flex min-w-0 flex-wrap items-end gap-2 border-y border-border py-3"
                  data-collection-selection
                  role="group"
                  aria-labelledby="collection-selection-heading"
                >
                  <h3
                    id="collection-selection-heading"
                    tabIndex={-1}
                    className="me-auto scroll-mt-24 self-center text-sm font-medium"
                  >
                    {m.library_collection_selection_count({ count: selectedIds.size })}
                  </h3>
                  {selectedIds.size >= 2 && assistant}
                  {canRemoveSelected ? (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        className="ui-control text-start"
                        disabled={
                          pending ||
                          draftFrozen ||
                          conflict ||
                          bulkUnavailable ||
                          selectedIds.size === 0 ||
                          transfer !== null
                        }
                        onClick={() => {
                          if (
                            !isCurrent('collection_member.batch_remove') ||
                            inFlight.current ||
                            saveIntent.current !== null ||
                            transfer !== null
                          )
                            return;
                          setBatchRemovalIds((current) => new Set([...current, ...selectedIds]));
                          setMembers((current) => current.filter((member) => !selectedIds.has(member.id)));
                          setSelectedIds(new Set());
                        }}
                      >
                        {m.library_collection_remove_selected()}
                      </Button>
                      {occurrenceAdmission.preview() ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="ui-control text-start"
                          disabled={
                            pending ||
                            draftFrozen ||
                            conflict ||
                            bulkUnavailable ||
                            memberDraftChanged ||
                            transfer !== null ||
                            selectedIds.size === 0 ||
                            !hasAudience(draftPage.visibility) ||
                            !!bulkOccurrenceRemove
                          }
                          onClick={previewSelectedOccurrenceRemoval}
                        >
                          {m.library_bulk_occurrence_remove_preview()}
                        </Button>
                      ) : null}
                    </>
                  ) : null}
                  {canTransferSelected || transfer ? (
                    <details
                      className="min-w-0 basis-full"
                      data-collection-transfer-tools
                      open={transferToolsOpen}
                      onToggle={(event) => setTransferToolsOpen(event.currentTarget.open)}
                    >
                      <LibraryDisclosureSummary>{m.library_collection_move_selected()}</LibraryDisclosureSummary>
                      <div className="space-y-3 pt-3">
                        <CollectionMoveChooser
                          key={chooserEpoch}
                          sourceId={page.id}
                          disabled={
                            pending || draftFrozen || conflict || transfer !== null || transferHasIndependentDraft
                          }
                          focusHeadingOnMount={chooserEpoch > 0}
                          current={() => isCurrent('collection_member.transfer') && transfer === null}
                          onChange={(choice) => {
                            if (isCurrent('collection_member.transfer') && transfer === null) setMoveChoice(choice);
                          }}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          className="ui-control"
                          disabled={
                            pending ||
                            conflict ||
                            bulkUnavailable ||
                            draftFrozen ||
                            transferHasIndependentDraft ||
                            !moveChoice ||
                            selectedIds.size === 0 ||
                            transfer !== null
                          }
                          onClick={() => {
                            if (
                              !isCurrent('collection_member.transfer') ||
                              inFlight.current ||
                              saveIntent.current !== null ||
                              !moveChoice
                            )
                              return;
                            const source = editorPage.current ?? page;
                            const sourceMembers = editorMembers ?? page.members;
                            const selected = sourceMembers.filter((member) => selectedIds.has(member.id));
                            if (
                              source.id !== page.id ||
                              !Number.isSafeInteger(source.revision) ||
                              selected.length !== selectedIds.size ||
                              moveChoice.destination.id === source.id
                            ) {
                              setFailure(m.library_collection_move_read_failed());
                              return;
                            }
                            const positions = new Map(source.members.map((member, index) => [member.id, index + 1]));
                            const occurrences = selected.map((member) => ({
                              id: member.id,
                              note: member.note,
                              position: positions.get(member.id)!,
                              title:
                                member.subject || member.resource
                                  ? memberTitle(member)
                                  : m.library_collection_move_occurrence_unavailable(),
                            }));
                            setTransfer({
                              ...moveChoice,
                              sourceId: source.id,
                              sourceTitle: source.title,
                              sourceRevision: source.revision,
                              sourceHref: collectionViewAddress(
                                source.id,
                                layout,
                                cursor,
                                search,
                                source.capabilities?.includes('gallery'),
                              ),
                              destinationHref: collectionViewAddress(moveChoice.destination.id, 'list', undefined),
                              occurrences,
                              memberIds: selected.map((member) => member.id),
                              idempotencyKey: crypto.randomUUID(),
                            });
                            setTransferState('review');
                            setFailure('');
                          }}
                        >
                          {m.library_collection_move_review_button()}
                        </Button>
                      </div>
                    </details>
                  ) : null}
                  {transfer ? (
                    <CollectionTransferReviewPanel
                      transfer={transfer}
                      transferState={transferState}
                      pending={pending}
                      conflict={conflict}
                      draftFrozen={draftFrozen}
                      canWrite={isCurrent('collection_member.transfer')}
                      canRead={isCurrent()}
                      headingRef={transferReviewHeading}
                      refusal={failure}
                      onConfirm={() => void save(undefined, false, true)}
                      onRetryExact={() => void save(undefined, false, true)}
                      onReread={() => void rereadRefusedTransfer()}
                      onCancel={() => {
                        if (!isCurrent() || saveIntent.current !== null) return;
                        setTransfer(null);
                        setTransferState(null);
                        setMoveChoice(null);
                        setTransferToolsOpen(true);
                        setChooserEpoch((value) => value + 1);
                        setFailure('');
                      }}
                    />
                  ) : null}
                  {transferHasIndependentDraft && !transfer ? (
                    <p className="basis-full text-sm text-muted-foreground">{m.library_collection_move_save_first()}</p>
                  ) : null}
                  {bulkUnavailable ? (
                    <p className="basis-full text-sm text-muted-foreground">
                      {m.library_collection_batch_unavailable()}
                    </p>
                  ) : null}
                  {bulkOccurrenceCapture && bulkOccurrenceRemove && isCurrent() ? (
                    <div className="basis-full space-y-3">
                      <BulkOccurrenceRemoveReview capture={bulkOccurrenceCapture} members={members} />
                      <BulkOccurrenceRemoveJourneyControls
                        state={bulkOccurrenceRemove.state}
                        source={bulkOccurrenceCapture.source}
                        canPreview={occurrenceAdmission.preview()}
                        canConfirm={occurrenceAdmission.confirm()}
                        canRead={occurrenceAdmission.read()}
                        onPreview={() => void bulkOccurrenceRemove.preview()}
                        onRetryPreview={() => void bulkOccurrenceRemove.preview(true)}
                        onConfirm={() =>
                          void bulkOccurrenceRemove.confirm().then((confirmed) => {
                            if (confirmed) void bulkOccurrenceRemove.read();
                          })
                        }
                        onRetryConfirm={() =>
                          void bulkOccurrenceRemove.confirm(true).then((confirmed) => {
                            if (confirmed) void bulkOccurrenceRemove.read();
                          })
                        }
                        onRead={() => void bulkOccurrenceRemove.read()}
                        onReadMore={(cursor) => void bulkOccurrenceRemove.read(cursor)}
                      />
                      {bulkOccurrenceRemove.state.phase === 'changed' ? reloadRemoval : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
              <CollectionMembersStatus
                state={page.memberState ?? 'ready'}
                headingLevel={3}
                recovery={{
                  retrying: readingMembers,
                  disabled: pending || draftFrozen || editing,
                  onRetry: () => void retryMembers(),
                }}
              />
              {showingPublicOrder ? null : !editing ? (
                <PrivateReading
                  page={page}
                  viewer={viewerId}
                  admission={admission}
                  allowed={() =>
                    ownerCurrent && !pending && !adding && !editing && isCurrent('collection_member.update')
                  }
                  reload={() => reloadCollection()}
                >
                  <CollectionReadMembers<CollectionReadMember>
                    capabilities={page.capabilities}
                    members={readMembers}
                    savedItem={savedItem}
                    editItem={
                      ownerCurrent &&
                      !pending &&
                      !adding &&
                      !page.filteredMembers &&
                      (isCurrent('collection_member.update') || isCurrent('collection_member.move'))
                        ? (id) => void beginEditing(id)
                        : undefined
                    }
                    find={
                      mayContinueMembers && find
                        ? {
                            ...find,
                            next: page.next ? readingAddress(layout, page.next) : null,
                            navigate: openPage,
                          }
                        : undefined
                    }
                    presentationLabel={page.presentationLabel}
                    order={reading.order}
                    typeSelection={reading.typeSelection}
                    layout={layout}
                    pageReady={readPageReady}
                    pageKey={readPageKey}
                    positionScope={readPositionScope}
                    currentHref={currentHref}
                    returnSource={page}
                    admitInitialReturn={admitInitialComparisonReturn}
                    onReferenceNavigate={(anchor) => {
                      reading.depart(anchor);
                      setSelectedIds(new Set());
                    }}
                    viewerProjection={viewerProjection}
                    presentationKind={page.presentationKind}
                    typeRatios={page.typeRatios}
                    listPresentations={page.listPresentations}
                    comparisonDefinitions={page.comparisonDefinitions}
                    shareMembers={shareMembers}
                    onCopy={copyCollectionMemberReference}
                  />
                </PrivateReading>
              ) : (
                <CollectionMemberList
                  textSubmitted={textSubmitted}
                  members={members}
                  typeRatios={page.typeRatios}
                  listPresentations={page.listPresentations}
                  comparisonDefinitions={page.comparisonDefinitions}
                  editing={editing && ownerCurrent}
                  firstPage={draftPage.firstPage}
                  canMove={isCurrent('collection_member.move')}
                  canRemove={isCurrent('collection_member.delete')}
                  canEditNote={isCurrent('collection_member.update')}
                  busy={pending || draftFrozen || transfer !== null}
                  selectedIds={selectedIds}
                  savedNoteIds={savedNoteIds}
                  selectable={canSelect}
                  onSelectionChange={(memberId, selected) => {
                    if (!isCurrent() || inFlight.current || saveIntent.current !== null || transfer !== null) return;
                    setSelectedIds((current) => {
                      const next = new Set(current);
                      if (selected && next.size < 100 && members.some((member) => member.id === memberId))
                        next.add(memberId);
                      else next.delete(memberId);
                      return next;
                    });
                  }}
                  onMove={(memberId, after) => {
                    if (transfer === null) setMemberOrder(memberId, after);
                  }}
                  onBoundaryMove={boundaryAdmitted ? moveToBoundary : undefined}
                  openApplications={isCurrent('collection_member.update') ? setApplicationMemberId : undefined}
                  renderApplications={
                    isCurrent('collection_member.update')
                      ? (memberId, context, menu) =>
                          applicationMemberId === memberId ? (
                            <SubjectApplicationsEditor
                              key={memberId}
                              context={context}
                              finalFocus={menu}
                              target={{ scope: 'collection', collectionId: page.id, memberId }}
                              csrf={() =>
                                isCurrent('collection_member.update')
                                  ? admission.csrf('collection_member.update')
                                  : null
                              }
                              onSaved={() => {
                                applicationsChanged.current = true;
                              }}
                              onClose={() => {
                                setApplicationMemberId(undefined);
                                if (applicationsChanged.current && !draftChanged) void reloadEditor();
                                applicationsChanged.current = false;
                              }}
                            />
                          ) : null
                      : undefined
                  }
                  boundaryBlocked={draftChanged || conflict || session.state !== 'signed-in' || !session.subject}
                  onNoteChange={(memberId, note) => changeNotes(new Map([[memberId, note]]))}
                  onRemove={(memberId) => {
                    if (
                      !isCurrent('collection_member.delete') ||
                      inFlight.current ||
                      saveIntent.current !== null ||
                      transfer !== null
                    )
                      return;
                    setMembers((current) => current.filter((member) => member.id !== memberId));
                    setSelectedIds((current) => new Set([...current].filter((id) => id !== memberId)));
                  }}
                  onCopy={(memberId) => {
                    const member = members.find((row) => row.id === memberId);
                    const href = member && memberHref(member, getLocale(), true);
                    if (href) copyLink(href);
                  }}
                />
              )}
              {editing ? filteredOccurrenceActions : null}
            </section>
          }
          preview={
            editing &&
            ownerCurrent &&
            !draftPage.filteredMembers && (
              <CollectionDraftPreview
                page={draftPage}
                capabilities={capabilities}
                title={title}
                description={description}
                introduction={introReview.value}
                disabled={introReview.invalid || introReview.pending}
                visibility={visibility}
                members={saveDesiredMembers}
              />
            )
          }
          metadata={
            editing && ownerCurrent ? (
              <aside
                id="collection-edit-details"
                tabIndex={-1}
                className="min-w-0 scroll-mt-4 text-sm"
                aria-labelledby="collection-metadata-heading"
                data-collection-authoring-details
              >
                <h3 id="collection-metadata-heading" className="sr-only">
                  {m.library_collection_details()}
                </h3>
                <CollectionMetadataEditor
                  curated
                  textSubmitted={textSubmitted}
                  title={title}
                  description={description}
                  disabled={pending || draftFrozen || transfer !== null || !isCurrent('collection.update')}
                  onSubmit={(event) => void save(event)}
                  onTitleChange={(value) => {
                    if (
                      isCurrent('collection.update') &&
                      !inFlight.current &&
                      saveIntent.current === null &&
                      transfer === null
                    )
                      setTitle(value);
                  }}
                  onDescriptionChange={(value) => {
                    if (
                      isCurrent('collection.update') &&
                      !inFlight.current &&
                      saveIntent.current === null &&
                      transfer === null
                    )
                      setDescription(value);
                  }}
                >
                  <details className="min-w-0 border-t border-border pt-1" data-collection-presentation-settings>
                    <LibraryDisclosureSummary>{m.collection_capabilities_heading()}</LibraryDisclosureSummary>
                    <div className="space-y-4 pt-3">
                      <CollectionCapabilityFields
                        value={capabilities}
                        disabled={pending || draftFrozen || transfer !== null || !isCurrent('collection.update')}
                        onChange={(value) => {
                          if (
                            isCurrent('collection.update') &&
                            !inFlight.current &&
                            saveIntent.current === null &&
                            transfer === null
                          )
                            setCapabilities(value);
                        }}
                      />
                      <CollectionPresentationFields
                        types={draftPage.presentationTypes}
                        savedKind={storedKind}
                        savedCoverMediaId={draftPage.coverMediaId ?? null}
                        savedCover={draftPage.cover ?? null}
                        savedCoverSource={draftPage.coverSource}
                        listPresentations={draftPage.listPresentations}
                        typeRatios={draftPage.typeRatios}
                        comparisonDefinitions={draftPage.comparisonDefinitions}
                        firstPage={draftPage.firstPage}
                        kind={kind}
                        onKindChange={(value) => {
                          if (
                            isCurrent('collection.update') &&
                            !inFlight.current &&
                            saveIntent.current === null &&
                            transfer === null
                          )
                            setKind(value);
                        }}
                        coverMediaId={coverMediaId}
                        onCoverChange={(value) => {
                          if (
                            isCurrent('collection.update') &&
                            !inFlight.current &&
                            saveIntent.current === null &&
                            transfer === null
                          )
                            setCoverMediaId(value);
                        }}
                        members={saveDesiredMembers}
                        disabled={pending || draftFrozen || transfer !== null || !isCurrent('collection.update')}
                      />
                    </div>
                  </details>
                </CollectionMetadataEditor>
                <CollectionIntroductionFields
                  draft={introduction}
                  review={introReview}
                  submitted={textSubmitted}
                  unavailable={!!draftPage.introduction?.aboutUnavailable}
                  disabled={pending || draftFrozen || transfer !== null || !isCurrent('collection.update')}
                  onChange={(changes) => {
                    if (
                      isCurrent('collection.update') &&
                      !inFlight.current &&
                      saveIntent.current === null &&
                      transfer === null
                    )
                      setIntroduction((current) => ({ ...current, ...changes }));
                  }}
                />
                <details className="min-w-0 border-t border-border" data-collection-advanced-settings>
                  <LibraryDisclosureSummary className="font-semibold">
                    {m.collection_workbench_secondary()}
                  </LibraryDisclosureSummary>
                  <div className="space-y-4 pt-3">
                    {draftPage.readNext ? (
                      <p className="text-sm">
                        <strong>{m.library_visibility_private()}</strong> {m.library_visibility_private_note()}
                      </p>
                    ) : (
                      <VisibilityField
                        onChange={(value) => {
                          if (
                            isCurrent('collection.update') &&
                            !inFlight.current &&
                            saveIntent.current === null &&
                            transfer === null
                          )
                            setVisibility(value);
                        }}
                        value={visibility}
                        disabled={pending || draftFrozen || transfer !== null || !isCurrent('collection.update')}
                      />
                    )}
                    {visibility !== 'private' && <p className="text-sm">{m.collection_sharing_notes()}</p>}
                    <p className="text-sm text-muted-foreground">{m.library_collection_independent_writes()}</p>
                    <CollectionMetadataHistory
                      collectionId={page.id}
                      isCurrent={() => isCurrent('collection.update')}
                    />
                  </div>
                </details>
              </aside>
            ) : undefined
          }
          review={
            editing && ownerCurrent && (draftChanged || transfer || activeSave) ? (
              <CollectionSaveReview
                plan={activePlan}
                initial={activeInitial}
                desired={activeDesired}
                types={page.presentationTypes}
                outcomes={activeOutcomes}
                basisState={conflictBasisState}
                currentBasis={conflictBasis}
                rebaseIssue={rebaseIssue}
                recoverCurrent={!activeSave?.transfer}
                {...(activeSave && transferState !== 'unknown'
                  ? {
                      onRetry: () => void save(undefined, true, Boolean(activeSave.transfer)),
                      retryDisabled: Boolean(unknownStep && !isCurrent(saveOperation(unknownStep))),
                    }
                  : {})}
                {...(activeSave && !activeSave.transfer
                  ? {
                      onReadCurrent: () => void readCurrentConflictBasis(),
                      onDiscard: discardDraftForCurrentBasis,
                      onReviewCurrent: () => reviewRemainingAgainstCurrent(),
                    }
                  : {})}
                {...(activeSave && !activeSave.transfer && rebaseIssue
                  ? { onDiscardUnavailable: discardUnavailableDraftOperation }
                  : {})}
              />
            ) : undefined
          }
          saveActions={
            editing && ownerCurrent ? (
              <section
                className="flex min-w-0 flex-wrap items-center justify-end gap-2"
                data-collection-save
                aria-labelledby="collection-save-heading"
              >
                <h3 id="collection-save-heading" className="sr-only">
                  {m.library_collection_save()}
                </h3>
                {separateSharing && draftPage.visibility && !draftFrozen ? (
                  <div className="flex w-full flex-wrap items-center gap-x-3 text-sm" role="status">
                    <span className="min-w-0 flex-1 basis-52">{m.collection_share_separately()}</span>
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-control"
                      disabled={pending || conflict || transfer !== null || !isCurrent('collection.update')}
                      onClick={(event) => {
                        if (
                          inFlight.current ||
                          saveIntent.current !== null ||
                          !draftPage.visibility ||
                          !isCurrent('collection.update')
                        )
                          return;
                        returnToSave.current = event.detail === 0;
                        setVisibility(draftPage.visibility);
                      }}
                    >
                      {m.settings_privacy_use_current()}
                    </Button>
                  </div>
                ) : null}
                <span className="me-auto text-sm text-muted-foreground">
                  {draftPage.visibility && draftPage.visibility !== visibility && (
                    <>{visibilityLabel(draftPage.visibility)} → </>
                  )}
                  {visibilityLabel(visibility)}
                </span>
                <Button
                  id="collection-primary-save"
                  ref={saveButton}
                  className="ui-control min-w-0 flex-1 scroll-mt-4 sm:flex-none"
                  type="submit"
                  form="collection-edit-form"
                  disabled={
                    separateSharing ||
                    !draftChanged ||
                    introReview.pending ||
                    !hydrated ||
                    pending ||
                    conflict ||
                    draftFrozen ||
                    transfer !== null
                  }
                >
                  {writing ? m.library_collection_save_pending() : m.library_collection_save()}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  disabled={pending || conflict || draftFrozen}
                  onClick={cancelEditing}
                >
                  {m.library_collection_cancel()}
                </Button>
              </section>
            ) : undefined
          }
        />
        {!editing && ownerCurrent && confirmedSave ? (
          <CollectionSaveReview
            plan={confirmedSave.plan}
            initial={confirmedSave.initial}
            desired={confirmedSave.desired}
            types={page.presentationTypes}
            outcomes={confirmedSave.outcomes}
            complete
            recoverCurrent={false}
          />
        ) : null}
        {mayContinueMembers && (laterMembersPage || page.next || readMembers.length > 1) ? (
          <nav
            data-collection-pager
            ref={pageLinks}
            id={pageLinksId}
            tabIndex={showPageJump ? -1 : undefined}
            aria-label={memberPageLabel(m.rwshelfspot_page_links())}
            aria-description={
              readMembers.length > 1
                ? `${page.title} · ${collectionPositionScopeMessage(readPositionScope)}`
                : undefined
            }
            className="flex min-w-0 flex-wrap items-center gap-2 border-t border-border pt-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {laterMembersPage ? (
              <a
                onClick={openPage}
                href={readingAddress(layout, undefined)}
                className={buttonClass}
                aria-label={memberPageLabel(m.library_dynamic_page_reader_first_page())}
              >
                <ChevronsLeftIcon aria-hidden="true" />
                <span className="max-sm:sr-only">{m.library_dynamic_page_reader_first_page()}</span>
              </a>
            ) : null}
            {trail.previous != null ? (
              <a
                onClick={openPage}
                href={readingAddress(layout, trail.previous)}
                className={buttonClass}
                aria-label={memberPageLabel(m.library_collections_previous())}
              >
                <ArrowLeftIcon aria-hidden="true" />
                {m.library_collections_previous()}
              </a>
            ) : null}
            {laterMembersPage || trail.next ? (
              <span className="text-sm text-muted-foreground">
                {trail.start === null
                  ? m.collection_member_pages()
                  : memberPageLabel(m.subject_connections_page_status({ page: trail.start + trail.index }))}
              </span>
            ) : null}
            {trail.next ? (
              <a
                onClick={openPage}
                href={readingAddress(layout, trail.next)}
                className={buttonClass}
                aria-label={memberPageLabel(m.library_next_page())}
              >
                {m.library_next_page()}
                <ArrowRightIcon aria-hidden="true" />
              </a>
            ) : null}
            {readMembers.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                className="ui-control"
                onClick={() => {
                  const control = toolbar.current?.querySelector<HTMLElement>('button:not(:disabled)');
                  control?.focus({ preventScroll: true });
                  control?.scrollIntoView?.({ block: 'center' });
                }}
              >
                <ArrowUpIcon aria-hidden="true" />
                {m.rw_collections_start()}
              </Button>
            ) : null}
          </nav>
        ) : null}
        {viewerId && !page.copiedFrom?.canReview ? (
          <CollectionPrivateCopy
            address={JSON.stringify([page.id, cursor, search, layout])}
            windowKey={readPageKey}
            sourceId={page.id}
            revision={page.revision}
            members={page.members}
            sourceReady={!editing && shareMembers !== undefined}
            isSourceCurrent={() => admission.retained() && (sourceCurrent?.() ?? true)}
            onRefresh={reloadFromControl}
            onDraftChange={setCopyState}
          />
        ) : null}
        {viewerId && !editing ? (
          <CollectionReadingTools
            actions={
              <>
                {filteredOccurrenceActions}
                <CollectionFilteredActions
                  page={page}
                  address={JSON.stringify([page.id, cursor, search, queryKey])}
                  removalBoundary={JSON.stringify([page.visibility, cursor, search, queryKey])}
                  readReady={readPageReady}
                  isCurrent={() => admission.retained() && (sourceCurrent?.() ?? true)}
                  isRemovalCurrent={() => isCurrent()}
                />
              </>
            }
          />
        ) : null}
        {!editing ? (
          <CollectionExport
            page={page}
            {...(publicExportPage && visibleVisibility !== 'private' ? { publicPage: publicExportPage } : {})}
            context={{ origin: collectionPublicOrigin(), locale: getLocale() }}
            laterPage={cursor !== undefined}
          />
        ) : null}
        {!editing ? <CoverSources cover={page.cover} locale={getLocale()} /> : null}
      </article>
    </LibraryWorkspace>
  );
}
