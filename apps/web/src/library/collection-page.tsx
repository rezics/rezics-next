import { CollectionApplicationFilter, SubjectApplicationsEditor } from './collection-applications';
import { cn } from '@rezics/ui/utils';
import { CollectionLayoutSelect } from './collection-layout-select';
import { CollectionPresentationSummary } from './showcase-collection/presentation';
import { CollectionEditReview } from './showcase-collection/edit-review';
import { collectionComparisonHref } from './collection-comparison/model';
import type { CollectionComparisonDefinitions } from './collection-comparison/model';
import { useCollectionComparisonReturn } from './collection-comparison/return';
import { FilteredLibraryRemovalControl } from './bulk-filtered-library-removal-view';
import { CollectionFilteredStatus } from './bulk-filtered-status-view';
import { collectionTextIssue } from './collection-text-input';
import {
  batchRemoveCollectionMembers,
  transferCollectionMembers,
  type CollectionBatchResult,
  type CollectionTransferResult,
} from './collection-commands';
import { CollectionBatchRemoveConfirmation } from './collection-batch-remove';
import { useCollectionDraftNavigation } from './collection-draft-navigation';
import { CollectionMoveChooser, type CollectionMoveChoice } from './collection-move-chooser';
import { readCollectionDestination } from './collection-read';
import { readCollectionMovePlacements } from './collection-move-read';
import {
  collectionTransferDestinationRead,
  collectionTransferMatchedSource,
  collectionTransferReceipt,
  collectionTransferReceiptUpdate,
  type CollectionTransferReceipt,
  type CollectionTransferReview,
  type CollectionTransferReviewState,
} from './collection-placement-journey/transfer';
import { CollectionTransferReceiptPanel } from './collection-transfer-receipt';
import { CollectionTransferReviewPanel } from './collection-transfer-review';
import { CollectionAddMembers } from './collection-add-members';
import {
  CollectionMemberOccurrenceDetails,
  CollectionMemberSummary,
  CollectionMemberActionEvidence,
  collectionPositionScopeMessage,
  type CollectionMemberShare,
  type CollectionReadMember,
} from './collection-member-details';
import {
  collectionPageIsFiltered,
  collectionPositionScope,
  collectionPositionScopeFromAddress,
  collectionReadingPageKey,
} from './collection-public-reading/position';
import type { CollectionPositionScope } from './collection-public-reading/position';
import { CollectionDescriptionReader } from './collection-description-reader';
import { CollectionPrivateCopy } from './collection-private-copy-view';
import { collectionPrivateCopyLabels } from './collection-private-copy-labels';
import { ResourceAccessLink } from '../accounts/resource-access/link';
import { Cover } from '@rezics/ui/cover';
import { CoverGrid } from '@rezics/ui/cover-card';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { MemberReadingItem, MemberReadingDetail } from '@rezics/ui/list-presentation';
import { EmptyState } from '@rezics/ui/empty-state';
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
import { MetaLine } from '@rezics/ui/meta-line';
import { RelativeTime } from '@rezics/ui/relative-time';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session';
import {
  useCollectionCurrentAdmission,
  type CollectionAdmission,
  type CollectionOperation,
} from './collection-current-admission';
import { AccountRef } from './account-ref';
import { coverSrc } from '../media/cover-src';
import { subjectHref } from '../subject/subject-href';
import { pageText } from '../features/pages/shared';
import { libraryTitleValue } from './title';
import {
  deleteCollection,
  moveCollectionMember,
  removeCollectionMember,
  restoreCollectionMember,
  updateCollection,
  updateMemberNote,
  type CollectionWriteResult,
} from './collection-edit';
import { collectionRequestVariant, type CollectionPageResult, type EditableCollectionPage } from './collection-load';
import { admitsCollectionOperation, type CollectionMemberUndo } from './collection-records';
import type { CollectionMember, CollectionVisibility } from './reads';
import { LibraryNavigationNotice, libraryNavigationMenuEntries } from './library-nav';
import { useCurrentLibraryNavigation } from './pins-current';
import { PinControlNotice, usePinControlActions } from './pin-control';
import { CollectionFilterFeedback, CollectionFilters } from './collection-filters';
import { EllipsisIcon, Share2Icon } from 'lucide-react';
import {
  collectionMemberRatio,
  collectionPageAddress,
  reorderCollectionMembers,
  type CollectionListPresentations,
} from './collection-presentation';
import { FollowTargetControl } from './follow-target-control';
import { CollectionExport } from './collection-export';
import {
  collectionMemberReturnAddress,
  collectionViewerActionHref,
  collectionViewerFactForMember,
  collectionViewerHasPersonalAction,
  collectionViewerProjection,
  completedBookPositions,
  type CollectionViewerProjection,
} from './collection-viewer/model';
import { BulkFilteredAdd } from './bulk-filtered-add-view';
import {
  BulkOccurrenceRemoveJourney,
  bulkOccurrenceRemoveRestoreAvailable,
  bulkOccurrenceRemoveUndoReceipt,
  captureBulkOccurrenceRemove,
  createBulkOccurrenceRemoveManifest,
} from './bulk-occurrence-remove';
import { BulkOccurrenceRemoveJourneyControls, BulkOccurrenceRemoveReview } from './bulk-occurrence-remove-review';
import { bulkStatusSender } from './bulk-status';
import { FilteredOccurrenceRemoval, filteredOccurrenceRemovalManifest } from './bulk-filtered-occurrence-removal';
import { filteredOccurrenceRemovalSender } from './bulk-filtered-occurrence-removal-server';
import { FilteredOccurrenceRemovalReview } from './bulk-filtered-occurrence-removal-view';
import { readBulkOperation } from './bulk-operation-recovery-server';
import { receiveUndoEvidence } from './bulk-operation-undo-evidence';
import { CollectionMemberList, CollectionMetadataEditor, CollectionPresentationFields } from './collection-editor';
import { CollectionAuthoringWorkspace } from './collection-authoring-workspace';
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
} from './collection-member-edit-plan';
import { CollectionMetadataHistory } from './collection-metadata-history-view';
import { collectionPublicOrigin } from './collection-page-head';
import { VisibilityField, visibilityLabel } from './collection-visibility-field';

export { collectionPageHead } from './collection-page-head';
export { VisibilityField } from './collection-visibility-field';

export { fieldClass } from './collection-editor';
export const buttonClass = buttonVariants({ variant: 'outline' });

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
) {
  return collectionPageAddress(getLocale(), id, cursor, search, layout);
}

type BoundaryMove = {
  intent: Readonly<{
    context: string;
    title: string;
    placement: 'start' | 'end';
    data: Readonly<{ collectionId: string; memberId: string; after?: null; idempotencyKey: string }>;
  }>;
  phase: 'pending' | 'unknown' | 'refused' | 'confirmed' | 'done';
  reading: boolean;
  refusal?: string;
};

/** Members read recovery shares the active editor's fence, but never starts a writer. */
export function CollectionMembersStatus({
  state,
  retrying,
  disabled,
  onRetry,
}: {
  state: NonNullable<EditableCollectionPage['memberState']>;
  retrying: boolean;
  disabled: boolean;
  onRetry: () => void;
}) {
  if (state === 'ready') return null;
  return (
    <div className="space-y-3" aria-busy={retrying}>
      <EmptyState
        title={
          state === 'preparing'
            ? m.library_dynamic_preparing()
            : state === 'unavailable'
              ? m.library_dynamic_unavailable()
              : m.error_message()
        }
        density="compact"
        headingLevel={3}
        role={state === 'preparing' ? 'status' : 'alert'}
        tone={state === 'preparing' ? 'default' : 'attention'}
        actions={
          <Button type="button" variant="outline" disabled={disabled || retrying} onClick={onRetry}>
            {m.library_collection_reload()}
          </Button>
        }
      />
    </div>
  );
}

type CollectionPageProps = {
  page: EditableCollectionPage;
  publicExportPage?: CollectionPageResult;
  queryKey: readonly unknown[];
  refreshPage: () => Promise<EditableCollectionPage>;
  readEditorPage?: () => Promise<EditableCollectionPage>;
  cursor: string | undefined;
  layout?: 'grid' | 'list';
  onLayoutChange?: (layout: 'grid' | 'list') => void;
  search?: Record<string, string | string[]>;
  /** An enclosing read lifetime can retire this editor; it never supplies viewer authority. */
  isCurrent?: () => boolean;
};

type CollectionRestoreOffer = CollectionMemberUndo & { key: string; purgeAfter?: string; uncertain?: boolean };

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
  complete: boolean;
  recoverCurrent: boolean;
};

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
  // Permission renewals retire callbacks; the owning viewer/address alone owns drafts and uncertain keys.
  return (
    <CollectionPageLifetime
      key={admission.owner}
      {...props}
      current={current}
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
  readEditorPage,
  cursor,
  layout = 'list',
  onLayoutChange,
  search,
  isCurrent: sourceCurrent,
  current,
  admission,
  admitInitialComparisonReturn,
}: CollectionPageProps & {
  current: (operation?: CollectionOperation) => boolean;
  admission: CollectionAdmission;
  admitInitialComparisonReturn: boolean;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useSession();
  const mounted = useRef(false);
  const currentHref = useLocation({ select: (location) => location.publicHref });
  const viewerId = session.state === 'signed-in' ? (session.subject ?? null) : null;
  const viewerProjection = collectionViewerProjection(
    page.viewerFacts,
    page.provenance,
    viewerId,
    Boolean(viewerId && session.csrfToken && current() && (sourceCurrent?.() ?? true)),
  );
  const updateAdmitted = admitsCollectionOperation(page.viewerActions, 'collection:update', 'collection.update');
  // The editor also needs the loaded private metadata, independently of native action admission.
  const owner = updateAdmitted && page.visibility !== null && (page.memberState ?? 'ready') === 'ready';
  const ownerCurrent = owner && isCurrent();
  const boundaryAdmitted =
    owner && admitsCollectionOperation(page.viewerActions, 'collection:update', 'collection_member.move');
  const addAdmitted =
    page.visibility !== null &&
    admitsCollectionOperation(page.viewerActions, 'collection:update', 'collection_member.create');
  const deleteAdmitted = admitsCollectionOperation(page.viewerActions, 'collection:delete', 'collection.delete');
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
  const [savedNoteIds, setSavedNoteIds] = useState<ReadonlySet<string>>(new Set());
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [applicationMemberId, setApplicationMemberId] = useState<string>();
  const applicationsChanged = useRef(false);
  const writeKeys = useRef(new Map<string, string>());
  const commandCredentials = useRef(new Map<string, string>());
  const [editing, setEditing] = useState(false);
  const [saveConfirmed, setSaveConfirmed] = useState(false);
  const [readingMembers, setReadingMembers] = useState(false);
  const membersReadActive = useRef(false);
  const [adding, setAdding] = useState(false);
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
  const [kind, setKind] = useState(storedKind);
  const [coverMediaId, setCoverMediaId] = useState(page.coverMediaId ?? null);
  const [undo, setUndo] = useState<CollectionRestoreOffer[]>([]);
  const [description, setDescription] = useState(page.description ?? '');
  const [visibility, setVisibility] = useState<CollectionVisibility>(page.visibility ?? 'private');
  const [conflict, setConflict] = useState(false);
  const [failure, setFailure] = useState('');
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
  const saveDesiredMembers = members.filter((member) => !transferIds.has(member.id));
  const savePlan = buildCollectionSaveReviewPlan({
    collectionId: page.id,
    revision: draftPage.revision,
    firstPage: draftPage.firstPage,
    initial: saveInitialMembers,
    desired: saveDesiredMembers,
    before: {
      title: draftPage.title,
      description: draftPage.description,
      visibility: draftPage.visibility,
      presentationKind: draftPage.presentationKindSource === 'owner' ? (draftPage.presentationKind ?? null) : null,
      coverMediaId: draftPage.coverMediaId ?? null,
    },
    after: {
      title,
      description,
      visibility,
      presentationKind: kind,
      coverMediaId,
    },
    batchRemovalIds,
    transfer: transfer
      ? {
          sourceTitle: transfer.sourceTitle,
          destinationTitle: transfer.destination.title,
          memberIds: transfer.memberIds,
          after: transfer.after,
        }
      : null,
  });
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
    visibility,
    kind,
    storedKind,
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
      !capture ||
      result?.state !== 'ready' ||
      result.operation.action !== 'remove_from_collection' ||
      result.operation.selectionKind !== 'occurrences' ||
      result.operation.collectionId !== capture.source.id
    )
      return;

    const removeIds = new Set<string>();
    const offers: CollectionRestoreOffer[] = [];
    for (const outcome of result.page.outcomes) {
      if (outcome.state !== 'applied' || !outcome.memberId) continue;
      const target = capture.targets.find(
        (selected) => selected.memberId === outcome.memberId && selected.subjectId === outcome.subjectId,
      );
      if (!target) continue;
      removeIds.add(target.memberId);
      const receipt = bulkOccurrenceRemoveUndoReceipt(capture, result.operation, outcome);
      if (!receipt) continue;
      let key = nativeUndoKeys.current.get(receipt.deletionId);
      if (!key) {
        key = crypto.randomUUID();
        nativeUndoKeys.current.set(receipt.deletionId, key);
      }
      offers.push({ ...receipt, key });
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
  const pending = writing || (boundary !== null && boundary.phase !== 'done');
  const [deletion, setDeletion] = useState<{ collectionId: string; revision: number; idempotencyKey: string } | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);
  const [deleteFailure, setDeleteFailure] = useState('');
  const snapshot = [
    page.id,
    page.revision,
    page.title,
    page.description ?? '',
    page.following,
    page.presentationKind,
    page.presentationKindSource,
    page.coverMediaId,
    page.visibility,
    page.memberState,
    JSON.stringify(page.members.map((member) => [member.id, member.note, member.subject?.id ?? null])),
  ].join('\n');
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
      setConflict(true);
      return;
    }
    resetEditor(page);
  }, [snapshot]);

  async function reloadCollection(requireReady = false) {
    if (!isCurrent()) return;
    const refreshed = await refreshPage();
    if (!isCurrent()) return;
    if (refreshed.id !== page.id || (requireReady && (refreshed.memberState ?? 'ready') !== 'ready'))
      throw new Error('Collection page is not ready');
    queryClient.setQueryData(queryKey, refreshed);
    if (!isCurrent()) return;
    await router.invalidate();
    return isCurrent() ? refreshed : undefined;
  }

  async function reloadFromControl() {
    if (!isCurrent() || pending || draftFrozen || editing || membersReadActive.current) return;
    const context = currentBoundaryContext.current;
    membersReadActive.current = true;
    setReadingMembers(true);
    setFailure('');
    try {
      const refreshed = await refreshPage();
      // A newer status or writer result owns the page; this old read cannot replace it.
      if (!isCurrent() || currentBoundaryContext.current !== context) return;
      if (refreshed.id !== page.id) throw new Error('Collection response changed address');
      queryClient.setQueryData(queryKey, refreshed);
      await router.invalidate();
    } catch {
      if (isCurrent() && currentBoundaryContext.current === context) setFailure(m.error_message());
    } finally {
      membersReadActive.current = false;
      // Settle physical progress even when admission is temporarily unavailable.
      if (admission.retained()) setReadingMembers(false);
    }
  }

  async function reloadEditor() {
    if (!isCurrent()) return;
    const request = startRequest();
    if (!request) return;
    setFailure('');
    try {
      // Do not discard notes, metadata or uncertain operation identities until the read succeeds.
      const refreshed = await reloadCollection(true);
      if (refreshed) resetEditor(refreshed);
    } catch {
      if (isCurrent()) setFailure(m.error_message());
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
    recordBoundary({ ...value, phase: 'pending' });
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
        recordBoundary({ ...value, phase: 'unknown', reading: false });
      return;
    }
    if (result.ok) {
      const confirmed: BoundaryMove = { ...value, phase: 'confirmed', reading: false };
      recordBoundary(confirmed);
      if (boundaryIsCurrent(confirmed)) await refreshBoundary(confirmed);
    } else {
      recordBoundary({
        ...value,
        phase: result.reason === 'unavailable' ? 'unknown' : 'refused',
        ...(result.reason === 'conflict' ? { refusal: m.library_collection_conflict() } : {}),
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
    const index = members.findIndex((member) => member.id === memberId && member.subject !== null);
    const member = members[index];
    if (!member?.subject) return;
    const intent = Object.freeze({
      context: boundaryContext,
      placement,
      title: m.library_member_occurrence({
        title: pageText(libraryTitleValue(member.subject.label), getLocale()).text,
        position: index + 1,
      }),
      data: Object.freeze({
        collectionId: page.id,
        memberId,
        ...(placement === 'start' ? { after: null } : {}),
        idempotencyKey: crypto.randomUUID(),
      }),
    });
    const value: BoundaryMove = { intent, phase: 'pending', reading: false };
    recordBoundary(value);
    setFailure('');
    void dispatchBoundary(value);
  }

  async function beginEditing() {
    if (!isCurrent() || pending || editing || !owner) return;
    const request = startRequest();
    if (!request) return;
    setFailure('');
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
        editable.filterStatus
      )
        throw new Error('Collection members are not ready');
      editorPage.current = editable;
      writeKeys.current.clear();
      setSavedNoteIds(new Set());
      setConflict(false);
      setEditorMembers(editable.members);
      setMembers(editable.members);
      setTitle(editable.title);
      setKind(editable.presentationKindSource === 'owner' ? (editable.presentationKind ?? null) : null);
      setCoverMediaId(editable.coverMediaId ?? null);
      setDescription(editable.description ?? '');
      setVisibility(editable.visibility);
      setSelectedIds(new Set());
      setBatchRemovalIds(new Set());
      setTransfer(null);
      setTransferState(null);
      setMoveChoice(null);
      setBulkUnavailable(false);
      setSaveConfirmed(false);
      setSaveRunView(null);
      setConflictBasis(null);
      setConflictBasisState('idle');
      setRebaseIssue(null);
      setEditing(true);
    } catch {
      if (isCurrent()) setFailure(m.error_message());
    } finally {
      finishRequest(request);
    }
  }

  function resetEditor(source: EditableCollectionPage, preserveSaveResult = false) {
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
    setEditorMembers(null);
    setTitle(source.title);
    setKind(source.presentationKindSource === 'owner' ? (source.presentationKind ?? null) : null);
    setCoverMediaId(source.coverMediaId ?? null);
    setDescription(source.description ?? '');
    setVisibility(source.visibility ?? 'private');
    setSelectedIds(new Set());
    setConflict(false);
    setFailure('');
    setEditing(false);
    if (!preserveSaveResult) {
      setSaveRunView(null);
      setConflictBasis(null);
      setConflictBasisState('idle');
      setRebaseIssue(null);
    }
  }

  function cancelEditing() {
    if (!isCurrent() || pending || conflict || saveIntent.current !== null) return;
    resetEditor(page);
  }

  const draftTextInvalid = () =>
    collectionTextIssue('title', title) ||
    collectionTextIssue('description', description) ||
    members.some((member) => collectionTextIssue('note', member.note));

  function publishSaveRun(run: NonNullable<typeof saveIntent.current>, complete = false) {
    setSaveRunView({
      plan: run.plan,
      initial: run.editorMembers ?? run.page.members,
      desired: run.members,
      outcomes: run.outcomes.map((outcome) => ({ ...outcome, ...(outcome.undo ? { undo: [...outcome.undo] } : {}) })),
      complete,
      recoverCurrent: run.transfer === null,
    });
  }

  async function readCurrentConflictBasis() {
    if (!isCurrent() || !owner) return;
    setConflictBasisState('reading');
    setConflictBasis(null);
    setRebaseIssue(null);
    try {
      const basis = await (readEditorPage ? readEditorPage() : refreshPage());
      if (!isCurrent()) return;
      if (
        basis.id !== page.id ||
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
    setMembers(rebased.members);
    setTitle(metadataConfirmed ? basis.title : run.title);
    setDescription(metadataConfirmed ? (basis.description ?? '') : run.description);
    setVisibility(metadataConfirmed ? (basis.visibility ?? 'private') : run.visibility);
    setKind(
      metadataConfirmed
        ? basis.presentationKindSource === 'owner'
          ? (basis.presentationKind ?? null)
          : null
        : run.kind,
    );
    setCoverMediaId(metadataConfirmed ? (basis.coverMediaId ?? null) : run.coverMediaId);
    saveIntent.current = null;
    writeKeys.current.clear();
    setSaveRunView(null);
    setConflictBasis(null);
    setConflictBasisState('idle');
    setRebaseIssue(null);
    setConflict(false);
    setSaveConfirmed(false);
    setFailure('');
  }

  function discardUnavailableDraftOperation() {
    if (!rebaseIssue) return;
    reviewRemainingAgainstCurrent(rebaseIssue.operation.id);
  }

  function restoreOffer(episode: CollectionMemberUndo) {
    const existing = nativeUndoKeys.current.get(episode.deletionId);
    const key = existing ?? crypto.randomUUID();
    if (!existing) nativeUndoKeys.current.set(episode.deletionId, key);
    return { ...episode, key };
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
        visibility: run.visibility,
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
    const base = { collectionId: run.page.id };
    if (memberOperation.kind === 'remove') {
      if (run.currentRevision === undefined) throw new Error('Missing Collection revision');
      const body = { ...base, memberId: memberOperation.memberId, revision: run.currentRevision };
      const key = fingerprintKey([run.page.id, memberOperation, run.currentRevision]);
      const data = { ...body, idempotencyKey: key };
      return {
        operation,
        key,
        credential,
        data,
        send: () => run.send.removeCollectionMember({ data, headers: requestHeaders }),
      };
    }
    if (memberOperation.kind === 'move') {
      const body = { ...base, memberId: memberOperation.memberId, after: memberOperation.after };
      const key = fingerprintKey([run.page.id, memberOperation, run.currentRevision]);
      const data = { ...body, idempotencyKey: key };
      return {
        operation,
        key,
        credential,
        data,
        send: () => run.send.moveCollectionMember({ data, headers: requestHeaders }),
      };
    }
    const body = { ...base, memberId: memberOperation.memberId, note: memberOperation.note };
    const key = fingerprintKey([run.page.id, memberOperation, run.currentRevision]);
    const data = { ...body, idempotencyKey: key };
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
    if (!attempt) {
      try {
        attempt = createSaveAttempt(run, step);
        run.attempts.set(step.id, attempt);
      } catch {
        if (!isCurrent()) return null;
        setConflict(true);
        setFailure(m.collection_save_not_sent_help());
        setConflictBasisState('reading');
        void readCurrentConflictBasis();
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
    if (!result.ok) {
      const status = collectionSaveOutcomeStatus(result.reason);
      setConflict(status !== 'unknown');
      setFailure(
        status === 'unknown'
          ? m.collection_save_unknown_help()
          : status === 'conflict'
            ? m.library_collection_conflict()
            : writeMessage(result),
      );
      if (result.reason === 'closed' || result.reason === 'unavailable') setBulkUnavailable(true);
      if (step.kind === 'transfer') setTransferState(status === 'unknown' ? 'unknown' : 'refused');
      if (status !== 'unknown' && !run.transfer) {
        setConflictBasisState('reading');
        void readCurrentConflictBasis();
      }
      return { stepId: step.id, status, reason: result.reason };
    }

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
        (step.kind === 'member' && step.operation.operation.kind === 'remove'))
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
      const offers = undoEpisodes.map((episode) => restoreOffer(episode));
      setUndo((current) => {
        const known = new Set(current.map((item) => item.deletionId));
        const added = offers.filter((item) => !known.has(item.deletionId));
        return added.length ? [...current, ...added] : current;
      });
    }
    return outcome;
  }

  async function save(event?: FormEvent<HTMLFormElement>, confirmed = false, confirmedTransfer = false) {
    event?.preventDefault();
    if (!isCurrent('collection.update') || !hydrated || pending || conflict || !editing || !owner) return;
    if (transfer && !confirmedTransfer && saveIntent.current === null) return;
    if (saveIntent.current === null) {
      setTextSubmitted(true);
      if (draftTextInvalid()) return;
    }
    if (!confirmed && saveIntent.current === null && removalCount > 0) {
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
        () => publishSaveRun(run),
      );
      if (!progression.complete || !isCurrent()) return;
      publishSaveRun(run, true);
      saveIntent.current = null;
      setSaveConfirmed(true);
      setConflict(false);
      setFailure('');
      setConflictBasis(null);
      setConflictBasisState('idle');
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
      const refreshed = await reloadCollection(true);
      if (!isCurrent()) return;
      resetEditor(refreshed ?? run.page, true);
    } catch {
      if (!isCurrent()) return;
      setFailure(m.error_message());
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
      setFailure(m.library_collection_move_reselect());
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
      if (closeEditor || editing) resetEditor(sourceReady, closeEditor);
      // Route refresh has independent failure handling. The transfer receipt has already settled from native reads.
      await router.invalidate().catch(() => {});
    } else if (closeEditor) {
      resetEditor(page, true);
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
      !isCurrent('collection_member.batch_remove') ||
      !admission.current('library_operation.preview') ||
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
        { id: page.id, title: page.title },
        page.filter,
        viewer,
        requestHeaders,
        filteredOccurrenceRemovalSender,
      );
      const journey = new FilteredOccurrenceRemoval(
        manifest,
        {
          context: () => admission.retained() && admission.observed() && current(),
          read: () =>
            isCurrent() &&
            admission.current('library_operation.get') &&
            admission.current('library_operation.outcomes'),
          preview: () => isCurrent('collection_member.batch_remove') && admission.current('library_operation.preview'),
          confirm: () => isCurrent('collection_member.batch_remove') && admission.current('library_operation.confirm'),
        },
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
      !isCurrent('collection_member.batch_remove') ||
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
    const captured = captureBulkOccurrenceRemove({ id: source.id, title: source.title }, source.members, selectedIds);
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
      {
        context: () => admission.retained() && admission.observed() && current(),
        read: () => isCurrent(),
        write: () => isCurrent('collection_member.batch_remove'),
      },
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
      if (result.ok) await reloadCollection();
      else setFailure(result.reason === 'expired' ? m.library_restore_expired() : writeMessage(result));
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
      window.location.assign(`/${getLocale()}/library/collections`);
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
    setMembers((current) => reorderCollectionMembers(current, memberId, after, draftPage.firstPage));
  }

  function writeCurrentLink(href: string) {
    if (!mounted.current || !admission.observed()) throw new Error('Collection visit retired');
    return navigator.clipboard.writeText(`${window.location.origin}${href}`);
  }

  async function copyLink(href: string) {
    try {
      await writeCurrentLink(href);
    } catch {
      if (mounted.current && admission.observed()) setFailure(m.error_message());
    }
  }

  const visibleVisibility = page.visibility ?? page.disclosedVisibility;
  const bulkOccurrenceCapture = bulkOccurrenceRemove?.capture;
  const currentRestore = isCurrent('collection_member.restore');
  const visibleUndo = undo.filter((episode) =>
    bulkOccurrenceRemoveRestoreAvailable(episode.purgeAfter, currentRestore, Date.now(), episode.uncertain),
  );
  const memberDraftChanged = editing && savePlan.operations.length > 0;
  const removalCount = savePlan.operations.filter((entry) => entry.operation.kind === 'remove').length;
  const transferHasIndependentDraft =
    memberDraftChanged ||
    title !== draftPage.title ||
    description !== (draftPage.description ?? '') ||
    visibility !== draftPage.visibility ||
    kind !== storedKind ||
    coverMediaId !== (draftPage.coverMediaId ?? null);
  const draftChanged =
    editing &&
    (memberDraftChanged ||
      transfer !== null ||
      title !== draftPage.title ||
      description !== (draftPage.description ?? '') ||
      visibility !== draftPage.visibility ||
      kind !== storedKind ||
      coverMediaId !== (draftPage.coverMediaId ?? null));
  const activeSave = saveIntent.current;
  const activePlan = activeSave?.plan ?? savePlan;
  const activeInitial = activeSave?.editorMembers ?? activeSave?.page.members ?? saveInitialMembers;
  const activeDesired = activeSave?.members ?? saveDesiredMembers;
  const activeOutcomes = activeSave?.outcomes ?? [];
  const draftNavigation = useCollectionDraftNavigation({
    dirty: draftChanged && !saveConfirmed,
    locked:
      editing &&
      !saveConfirmed &&
      (writing || draftFrozen || (boundary !== null && ['pending', 'unknown', 'confirmed'].includes(boundary.phase))),
    isCurrent: () => owner && isCurrent(),
  });
  const readPageReady = (page.memberState ?? 'ready') === 'ready';
  const readMembers = readPageReady ? (page.filteredMembers ?? page.members) : [];
  const shareMembers =
    page.publicMemberWindow && visibleVisibility === 'public' && readPageReady && !readingMembers
      ? {
          pageHref: collectionViewAddress(page.id, layout, page.firstPage ? undefined : page.cursor),
          copy: writeCurrentLink,
        }
      : undefined;
  const laterMembersPage = cursor !== undefined || page.cursor !== undefined || !page.firstPage;
  const emptyMembersWindow = !editing && (laterMembersPage || page.next !== null);
  const mayContinueMembers = !editing && readPageReady && !page.filterStatus && !page.filterIgnored?.length;
  const readPositionScope = collectionPositionScope(
    { firstPage: page.firstPage, cursor: cursor ?? page.cursor },
    collectionPageIsFiltered(page, search),
  );
  const readPageKey = collectionReadingPageKey(
    currentHref,
    collectionViewAddress(page.id, layout, cursor, search),
    page.revision,
    readMembers,
  );
  const filteredOccurrenceActions = (
    <>
      {ownerCurrent && isCurrent('collection_member.batch_remove') && admission.current('library_operation.preview') ? (
        <Button
          type="button"
          variant="outline"
          className="my-3"
          onClick={previewFilteredOccurrenceRemoval}
          disabled={
            pending ||
            draftFrozen ||
            conflict ||
            memberDraftChanged ||
            transfer !== null ||
            !!bulkOccurrenceRemove ||
            !!filteredRemoval ||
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
          canPreview={isCurrent('collection_member.batch_remove') && admission.current('library_operation.preview')}
          canConfirm={isCurrent('collection_member.batch_remove') && admission.current('library_operation.confirm')}
        />
      ) : null}
    </>
  );
  return (
    <div className="w-full min-w-0 text-foreground">
      {draftNavigation}
      <article className="w-full min-w-0 space-y-4 sm:space-y-5">
        <header data-slot="collection-hero" className="min-w-0 space-y-3 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="w-16 shrink-0 sm:w-24" data-collection-cover-source={page.coverSource}>
              <Cover
                subject={{ id: page.id, title: page.title, types: [] }}
                cover={page.cover ?? null}
                size="fill"
                src={coverSrc}
                decorative
                ratio={collectionMemberRatio(
                  page.presentationKind ? { type: page.presentationKind } : null,
                  page.typeRatios,
                  page.listPresentations,
                )}
              />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <h1 className="text-2xl leading-tight font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">
                {page.title}
              </h1>
              <div className="flex min-w-0 text-sm text-muted-foreground" data-collection-owner>
                {page.curator?.handle ? (
                  <a
                    href={`/${getLocale()}/@${encodeURIComponent(page.curator.handle)}`}
                    className="min-w-0 [overflow-wrap:anywhere] hover:text-foreground"
                  >
                    <AccountRef account={page.curator} avatar />
                  </a>
                ) : (
                  <AccountRef account={page.curator} avatar />
                )}
              </div>
            </div>
          </div>
          <MetaLine
            className="block text-sm leading-5 text-muted-foreground"
            items={[
              page.memberCount == null ? null : m.library_member_count({ count: page.memberCount }),
              visibleVisibility ? visibilityLabel(visibleVisibility) : null,
              <span>
                {m.library_collection_updated()} <RelativeTime value={page.updatedAt} locale={getLocale()} />
              </span>,
            ]}
          />
          {!editing ? <CollectionDescriptionReader description={page.description} /> : null}
          {!editing && viewerId && page.provenance?.viewerId === viewerId && page.copiedFrom && current() ? (
            <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
              {collectionPrivateCopyLabels(getLocale()).copiedFrom}{' '}
              <a href={collectionHref(page.copiedFrom.id)} className="text-primary underline">
                {page.copiedFrom.title}
              </a>
            </p>
          ) : null}
          <div data-slot="collection-actions" className="flex min-w-0 flex-wrap items-center gap-2">
            <ResourceAccessLink resourceId={page.id} />
            {addAdmitted ? (
              <Button
                type="button"
                disabled={!hydrated || pending || editing || adding}
                onClick={() => {
                  if (isCurrent('collection_member.create')) setAdding(true);
                }}
              >
                {m.library_collection_add_items()}
              </Button>
            ) : null}
            {page.visibility === null ? <FollowTargetControl targetId={page.id} following={page.following} /> : null}
            <CollectionReadActions
              onShare={() => copyLink(collectionHref(page.id))}
              primaryShare={!addAdmitted}
              entries={[
                ...(ownerCurrent
                  ? [
                      {
                        type: 'item' as const,
                        label: m.library_collection_edit(),
                        onSelect: beginEditing,
                        disabled: !hydrated || pending || editing || adding,
                      },
                    ]
                  : []),
                ...pinActions.entries,
                {
                  type: 'submenu',
                  label: m.library_nav_selector(),
                  entries: libraryNavigationMenuEntries({ collectionId: page.id }, pins, navigationCollections),
                },
                ...(deleteAdmitted
                  ? [
                      {
                        type: 'destructive' as const,
                        label: m.library_collection_delete(),
                        disabled: !hydrated || pending || editing || adding,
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
            <PinControlNotice notice={pinActions.notice} />
          </div>
        </header>
        <LibraryNavigationNotice pins={pins} collectionsState={navigation.data?.collectionsState ?? 'loaded'} />
        {page.viewerActions?.state === 'unavailable' ? (
          <p role="status">{m.library_collection_actions_unavailable()}</p>
        ) : null}
        {editing ? filteredOccurrenceActions : null}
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
              <AlertDialogCancel disabled={deleting}>{m.library_collection_cancel()}</AlertDialogCancel>
              <AlertDialogAction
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
          count={removalCount}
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
            {visibleUndo.map((episode, index) => (
              <Button
                key={episode.deletionId}
                variant="outline"
                type="button"
                disabled={pending || editing}
                onClick={() => void undoRemoval(episode)}
              >
                {episode.uncertain ? m.library_bulk_occurrence_remove_retry_restore() : m.editor_undo()}{' '}
                {visibleUndo.length > 1 ? index + 1 : ''}
              </Button>
            ))}
          </div>
        ) : null}
        {failure && isCurrent() ? <p role="alert">{failure}</p> : null}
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
        {conflict && ownerCurrent ? (
          <p role="alert">
            {m.library_collection_conflict()}{' '}
            <Button
              variant="link"
              className="h-auto min-h-7 px-0 whitespace-normal"
              type="button"
              disabled={pending}
              onClick={() => void reloadEditor()}
            >
              {m.library_collection_reload()}
            </Button>
          </p>
        ) : null}

        {adding ? (
          <CollectionAddMembers
            key={page.id}
            collectionId={page.id}
            pasteAllowed={page.visibility === 'private'}
            isCurrent={() => isCurrent('collection_member.create')}
            onAdded={async () => {
              await reloadCollection();
            }}
            onClose={() => {
              if (isCurrent()) setAdding(false);
            }}
          />
        ) : null}

        {!editing ? (
          <div data-slot="collection-toolbar" className="flex min-w-0 items-center justify-between gap-2">
            {page.filterProperties && page.filterParams ? (
              <CollectionFilters
                id={page.id}
                type={page.filterType}
                properties={page.filterProperties}
                params={page.filterParams}
                {...(page.filterReleaseKey ? { filterReleaseKey: page.filterReleaseKey } : {})}
                viewerKey={session.state === 'signed-in' ? (session.subject ?? 'signed-in') : 'anonymous'}
              />
            ) : null}
            <CollectionLayoutSelect
              value={layout}
              href={(next) => collectionViewAddress(page.id, next, cursor, search)}
              onValueChange={onLayoutChange}
            />
          </div>
        ) : null}
        <CollectionFilterFeedback
          id={page.id}
          {...(page.filter === undefined ? {} : { filter: page.filter })}
          {...(page.filterIgnored === undefined ? {} : { ignored: page.filterIgnored })}
          {...(page.filterStatus === undefined ? {} : { status: page.filterStatus })}
          {...(page.filterType === undefined ? {} : { filterType: page.filterType })}
          empty={readPageReady && (editing ? members : readMembers).length === 0}
          emptyWindow={emptyMembersWindow}
          unavailable={page.memberState === 'unavailable'}
          emptyLabel={m.library_collection_empty()}
        />
        <CollectionAuthoringWorkspace
          editing={editing && ownerCurrent}
          heading={
            editing && ownerCurrent ? (
              <section className="min-w-0 space-y-2 border-b border-border pb-4" data-collection-authoring-heading>
                <h2 className="text-xl font-semibold tracking-tight">{m.collection_workbench_heading()}</h2>
                <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
                  {m.collection_workbench_help()}
                </p>
                <nav className="flex flex-wrap gap-2" aria-label={m.collection_workbench_heading()}>
                  <a
                    className={cn(
                      buttonVariants({ variant: 'outline' }),
                      'h-auto min-h-7 max-w-full whitespace-normal',
                    )}
                    href="#collection-member-canvas-heading"
                  >
                    {m.library_collection_members()}
                  </a>
                  <a
                    className={cn(
                      buttonVariants({ variant: 'outline' }),
                      'h-auto min-h-7 max-w-full whitespace-normal',
                    )}
                    href="#collection-edit-details-trigger"
                  >
                    {m.library_collection_details()}
                  </a>
                  <a
                    className={cn(
                      buttonVariants({ variant: 'outline' }),
                      'h-auto min-h-7 max-w-full whitespace-normal',
                    )}
                    href="#collection-primary-save"
                  >
                    {m.library_collection_save()}
                  </a>
                </nav>
              </section>
            ) : undefined
          }
          memberCanvas={
            <section
              className="min-w-0"
              aria-labelledby="collection-member-canvas-heading"
              data-collection-member-canvas
            >
              <h3
                id="collection-member-canvas-heading"
                tabIndex={editing ? -1 : undefined}
                className={editing ? 'mb-2 scroll-mt-4 text-lg font-semibold' : 'sr-only'}
              >
                {m.library_collection_members()}
              </h3>
              {editing ? (
                <p className="mb-4 max-w-prose text-sm leading-relaxed text-muted-foreground">
                  {m.collection_workbench_members_help()}
                </p>
              ) : null}

              {editing && ownerCurrent ? (
                <div className="mb-4 flex min-w-0 flex-wrap gap-2" data-collection-page-selection>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-auto min-h-7 max-w-full whitespace-normal"
                    disabled={
                      pending ||
                      draftFrozen ||
                      transfer !== null ||
                      members.length === 0 ||
                      selectedIds.size === members.length
                    }
                    onClick={() => {
                      if (!isCurrent() || inFlight.current || saveIntent.current !== null || transfer !== null) return;
                      setSelectedIds(new Set(members.slice(0, 100).map((member) => member.id)));
                    }}
                  >
                    {m.collection_workbench_select_page()}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto min-h-7 max-w-full whitespace-normal"
                    disabled={pending || draftFrozen || transfer !== null || selectedIds.size === 0}
                    onClick={() => {
                      if (!isCurrent() || inFlight.current || saveIntent.current !== null || transfer !== null) return;
                      setSelectedIds(new Set());
                    }}
                  >
                    {m.collection_workbench_clear_selection()}
                  </Button>
                </div>
              ) : null}
              {editing && ownerCurrent && boundaryAdmitted ? (
                <div className="mb-3 space-y-1 text-sm text-muted-foreground" data-collection-boundary-guidance>
                  <p>{m.library_collection_boundary_help()}</p>
                  {draftChanged ? <p role="status">{m.library_collection_move_save_first()}</p> : null}
                </div>
              ) : null}
              {editing &&
              ownerCurrent &&
              (selectedIds.size > 0 || batchRemovalIds.size > 0 || transfer !== null || !!bulkOccurrenceCapture) ? (
                <div
                  className="mb-3 flex flex-wrap items-end gap-2 rounded-xl bg-muted/40 p-3"
                  data-collection-selection
                  role="group"
                  aria-labelledby="collection-selection-heading"
                >
                  <h4 id="collection-selection-heading" className="me-auto self-center text-sm text-muted-foreground">
                    {m.library_collection_selection_count({ count: selectedIds.size })}
                  </h4>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-auto min-h-7 max-w-full whitespace-normal text-start [overflow-wrap:anywhere]"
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
                  <Button
                    type="button"
                    variant="outline"
                    className="h-auto min-h-7 max-w-full whitespace-normal text-start [overflow-wrap:anywhere]"
                    disabled={
                      pending ||
                      draftFrozen ||
                      conflict ||
                      bulkUnavailable ||
                      memberDraftChanged ||
                      transfer !== null ||
                      selectedIds.size === 0 ||
                      !isCurrent('collection_member.batch_remove') ||
                      !!bulkOccurrenceRemove
                    }
                    onClick={previewSelectedOccurrenceRemoval}
                  >
                    {m.library_bulk_occurrence_remove_preview()}
                  </Button>
                  <details
                    className="min-w-0 basis-full rounded-lg border border-border bg-card p-3"
                    data-collection-transfer-tools
                    open={transferToolsOpen}
                    onToggle={(event) => setTransferToolsOpen(event.currentTarget.open)}
                  >
                    <summary className="cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                      {m.library_collection_move_selected()}
                    </summary>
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
                        className="max-w-full whitespace-normal break-words [overflow-wrap:anywhere]"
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
                          const occurrences = selected.map((member) => ({
                            id: member.id,
                            title: member.subject
                              ? pageText(libraryTitleValue(member.subject.label), getLocale()).text
                              : m.library_collection_move_occurrence_unavailable(),
                          }));
                          setTransfer({
                            ...moveChoice,
                            sourceId: source.id,
                            sourceTitle: source.title,
                            sourceRevision: source.revision,
                            sourceHref: collectionViewAddress(source.id, layout, cursor, search),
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
                      <BulkOccurrenceRemoveReview capture={bulkOccurrenceCapture} />
                      <BulkOccurrenceRemoveJourneyControls
                        state={bulkOccurrenceRemove.state}
                        canWrite={isCurrent('collection_member.batch_remove')}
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
                    </div>
                  ) : null}
                </div>
              ) : null}
              {ownerCurrent && !editing ? (
                <CollectionApplicationFilter
                  collectionId={page.id}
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
              <CollectionMembersStatus
                state={page.memberState ?? 'ready'}
                retrying={readingMembers}
                disabled={pending || draftFrozen || editing || readingMembers}
                onRetry={() => void reloadFromControl()}
              />
              {viewerId ? (
                <CollectionPrivateCopy
                  address={JSON.stringify([page.id, cursor, search, layout])}
                  windowKey={readPageKey}
                  sourceId={page.id}
                  revision={page.revision}
                  members={page.members}
                  sourceReady={!editing && shareMembers !== undefined}
                  isSourceCurrent={() => admission.retained() && (sourceCurrent?.() ?? true)}
                  onRefresh={() => void reloadFromControl()}
                />
              ) : null}
              {!editing ? (
                <CollectionReadMembers<CollectionReadMember>
                  members={readMembers}
                  layout={layout}
                  pageReady={readPageReady}
                  pageKey={readPageKey}
                  positionScope={readPositionScope}
                  currentHref={currentHref}
                  returnSource={page}
                  admitInitialReturn={admitInitialComparisonReturn}
                  onReferenceNavigate={() => setSelectedIds(new Set())}
                  viewerProjection={viewerProjection}
                  viewerActionHref={(member: CollectionReadMember) => {
                    const row = collectionViewerFactForMember(viewerProjection, member);
                    if (
                      viewerProjection.state !== 'current' ||
                      !member.subject ||
                      !member.subjectId ||
                      !collectionViewerHasPersonalAction(row, viewerProjection.question)
                    )
                      return undefined;
                    const title = pageText(libraryTitleValue(member.subject.label), getLocale()).text;
                    const subject = subjectHref({ id: member.subjectId, label: title }, getLocale()).href;
                    return collectionViewerActionHref(subject, collectionMemberReturnAddress(currentHref, member.id));
                  }}
                  presentationKind={page.presentationKind}
                  typeRatios={page.typeRatios}
                  listPresentations={page.listPresentations}
                  comparisonDefinitions={page.comparisonDefinitions}
                  shareMembers={shareMembers}
                  onCopy={(member) => {
                    if (member.subject)
                      return navigator.clipboard.writeText(
                        new URL(
                          collectionComparisonHref(
                            member.subject.id,
                            pageText(libraryTitleValue(member.subject.label), getLocale()).text,
                            getLocale(),
                            currentHref,
                            member.id,
                          ),
                          location.origin,
                        ).href,
                      );
                  }}
                />
              ) : (
                <CollectionMemberList
                  textSubmitted={textSubmitted}
                  members={members}
                  typeRatios={page.typeRatios}
                  listPresentations={page.listPresentations}
                  comparisonDefinitions={page.comparisonDefinitions}
                  editing={editing && ownerCurrent}
                  firstPage={page.firstPage}
                  busy={pending || draftFrozen || transfer !== null}
                  selectedIds={selectedIds}
                  savedNoteIds={savedNoteIds}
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
                  renderApplications={
                    isCurrent('collection_member.update')
                      ? (memberId) =>
                          applicationMemberId === memberId ? (
                            <SubjectApplicationsEditor
                              key={memberId}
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
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              disabled={
                                applicationMemberId !== undefined || pending || draftFrozen || transfer !== null
                              }
                              onClick={() => setApplicationMemberId(memberId)}
                            >
                              {m.collection_applications()}
                            </Button>
                          )
                      : undefined
                  }

                  boundaryBlocked={draftChanged || conflict || session.state !== 'signed-in' || !session.subject}
                  onNoteChange={(memberId, note) => {
                    if (
                      !isCurrent('collection_member.update') ||
                      inFlight.current ||
                      saveIntent.current !== null ||
                      transfer !== null
                    )
                      return;
                    setMembers((current) =>
                      current.map((member) => (member.id === memberId ? { ...member, note: note || null } : member)),
                    );
                    setSavedNoteIds((current) => {
                      if (!current.has(memberId)) return current;
                      const next = new Set(current);
                      next.delete(memberId);
                      return next;
                    });
                  }}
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
                    const subject = members.find((member) => member.id === memberId)?.subject;
                    if (subject)
                      copyLink(
                        subjectHref(
                          { id: subject.id, label: pageText(libraryTitleValue(subject.label), getLocale()).text },
                          getLocale(),
                        ).href,
                      );
                  }}
                />
              )}
            </section>
          }
          metadata={
            editing && ownerCurrent ? (
              <aside
                id="collection-edit-details"
                tabIndex={-1}
                className="min-w-0 scroll-mt-4 space-y-4"
                aria-labelledby="collection-metadata-heading"
                data-collection-authoring-details
              >
                <h3 id="collection-metadata-heading" className="sr-only">
                  {m.library_collection_details()}
                </h3>
                <CollectionMetadataEditor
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
                  <details className="min-w-0 border-t border-border pt-3" data-collection-presentation-settings>
                    <summary className="cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                      {m.collection_choice_heading()}
                    </summary>
                    <div className="pt-3">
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
                        saveConfirmed={saveConfirmed}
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
                  <details className="min-w-0 border-t border-border pt-3" data-collection-advanced-settings>
                    <summary className="cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                      {m.collection_workbench_secondary()}
                    </summary>
                    <div className="space-y-4 pt-3">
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
                      <p className="text-sm text-muted-foreground">{m.library_collection_independent_writes()}</p>
                      <CollectionMetadataHistory
                        collectionId={page.id}
                        isCurrent={() => isCurrent('collection.update')}
                      />
                    </div>
                  </details>
                </CollectionMetadataEditor>
              </aside>
            ) : undefined
          }
          review={
            editing && ownerCurrent && (draftChanged || transfer || activeSave) ? (
              <CollectionEditReview
                plan={activePlan}
                initial={activeInitial}
                desired={activeDesired}
                types={page.presentationTypes}
                outcomes={activeOutcomes}
                basisState={conflictBasisState}
                currentBasis={conflictBasis}
                rebaseIssue={rebaseIssue}
                recoverCurrent={!activeSave?.transfer}
                {...(activeSave ? { onRetry: () => void save(undefined, true, Boolean(activeSave.transfer)) } : {})}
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
                className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 xl:sticky xl:bottom-3 xl:z-20"
                data-collection-save
                aria-labelledby="collection-save-heading"
              >
                <h3 id="collection-save-heading" className="sr-only">
                  {m.library_collection_save()}
                </h3>
                <Button
                  id="collection-primary-save"
                  className="h-auto min-h-7 max-w-full min-w-0 flex-1 scroll-mt-4 whitespace-normal sm:flex-none"
                  type="submit"
                  form="collection-edit-form"
                  disabled={!hydrated || pending || conflict || transfer !== null}
                >
                  {writing ? m.library_collection_save_pending() : m.library_collection_save()}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto min-h-7 max-w-full whitespace-normal"
                  disabled={pending || conflict || draftFrozen}
                  onClick={cancelEditing}
                >
                  {m.library_collection_cancel()}
                </Button>
                <p
                  className="basis-full min-w-0 text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]"
                  data-collection-save-help
                >
                  {m.collection_workbench_save_help()}
                </p>
                {!saveConfirmed && (memberDraftChanged || transfer) ? (
                  <span role="status" className="text-sm text-muted-foreground">
                    {m.library_collection_unsaved_members()}
                  </span>
                ) : null}
              </section>
            ) : undefined
          }
        />
        {!editing && ownerCurrent && saveRunView?.complete ? (
          <CollectionEditReview
            plan={saveRunView.plan}
            initial={saveRunView.initial}
            desired={saveRunView.desired}
            types={page.presentationTypes}
            outcomes={saveRunView.outcomes}
            complete
            recoverCurrent={false}
          />
        ) : null}
        {mayContinueMembers && (laterMembersPage || page.next) ? (
          <nav aria-label={m.library_collection_members()} className="flex min-w-0 flex-wrap gap-2">
            {laterMembersPage ? (
              <a href={collectionViewAddress(page.id, layout, undefined, search)} className={buttonClass}>
                {m.library_dynamic_page_reader_first_page()}
              </a>
            ) : null}
            {page.next ? (
              <a href={collectionViewAddress(page.id, layout, page.next, search)} className={buttonClass}>
                {m.library_collection_more()}
              </a>
            ) : null}
          </nav>
        ) : null}
        {!editing ? (
          <CollectionReadingTools
            actions={
              <>
                {filteredOccurrenceActions}
                <BulkFilteredAdd
                  source={{ id: page.id, ...(page.filter === undefined ? {} : { filter: page.filter }) }}
                  address={JSON.stringify([page.id, cursor, search, queryKey])}
                  disabled={
                    page.filterStatus !== undefined ||
                    (page.filterIgnored?.length ?? 0) > 0 ||
                    (page.memberState ?? 'ready') !== 'ready'
                  }
                  isCurrent={() => admission.retained() && (sourceCurrent?.() ?? true)}
                />
                <FilteredLibraryRemovalControl
                  source={{ id: page.id, ...(page.filter === undefined ? {} : { filter: page.filter }) }}
                  boundary={JSON.stringify([page.visibility, cursor, search, queryKey])}
                  eligible={
                    (page.memberState ?? 'ready') === 'ready' && !page.filterStatus && !page.filterIgnored?.length
                  }
                  isCurrent={() => isCurrent()}
                />
                <CollectionFilteredStatus
                  page={page}
                  address={JSON.stringify([page.id, cursor, search, queryKey])}
                  ready={(page.memberState ?? 'ready') === 'ready'}
                  isCurrent={() => admission.retained() && (sourceCurrent?.() ?? true)}
                />
              </>
            }
            details={
              <CollectionPresentationSummary
                layout={layout}
                kind={page.presentationKindSource === 'owner' ? page.presentationKind : null}
                types={page.presentationTypes}
              />
            }
          />
        ) : null}
        {!editing ? (
          <CollectionExport
            page={page}
            {...(publicExportPage ? { publicPage: publicExportPage } : {})}
            context={{ origin: collectionPublicOrigin(), locale: getLocale() }}
            laterPage={cursor !== undefined}
          />
        ) : null}
      </article>
    </div>
  );
}

/** Native disclosures keep command owners mounted, including drafts and uncertain original intents. */
export function CollectionReadingTools({ actions, details }: { actions: ReactNode; details: ReactNode }) {
  return (
    <div className="min-w-0 space-y-2 border-t border-border pt-3" data-collection-reading-tools>
      <details className="min-w-0" data-collection-reading-disclosure="actions">
        <summary className="cursor-pointer text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          {m.collection_reading_bulk_actions()}
        </summary>
        <div className="min-w-0 space-y-4 pb-3 pt-2">{actions}</div>
      </details>
      <details className="min-w-0" data-collection-reading-disclosure="details">
        <summary className="cursor-pointer text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          {m.collection_reading_view_details()}
        </summary>
        <div className="min-w-0 pb-3 pt-2">{details}</div>
      </details>
    </div>
  );
}

/** Current product actions only; missing Collection social producers never become pin/follow writes. */
export function CollectionReadActions({
  onShare,
  entries = [],
  primaryShare = true,
}: {
  primaryShare?: boolean;
  onShare: () => void | Promise<void>;
  entries?: MenuEntry[];
}) {
  return (
    <>
      {primaryShare ? (
        <Button type="button" variant="outline" onClick={onShare}>
          <Share2Icon aria-hidden="true" />
          {m.library_collection_share()}
        </Button>
      ) : null}
      {entries.length || !primaryShare ? (
        <Menu
          title={m.library_collection_actions()}
          backLabel={m.library_collection_cancel()}
          trigger={
            <Button type="button" aria-label={m.library_collection_actions()} size="icon" variant="ghost">
              <EllipsisIcon aria-hidden="true" />
            </Button>
          }
          entries={
            primaryShare
              ? entries
              : [{ type: 'item', label: m.library_collection_share(), onSelect: onShare }, ...entries]
          }
        />
      ) : null}
    </>
  );
}

/** Read presentation is separate from the occurrence editor and performs no enrichment reads. */
export function CollectionReadMembers<Member extends CollectionReadMember>({
  members,
  layout = 'list',
  pageReady = true,
  pageKey: suppliedPageKey,
  positionScope: suppliedPositionScope,
  presentationKind,
  typeRatios,
  listPresentations,
  comparisonDefinitions,
  currentHref,
  returnSource,
  admitInitialReturn,
  onReferenceNavigate,
  viewerProjection,
  viewerActionHref,
  collection,
  shareMembers,
  onCopy,
}: {
  members: readonly Member[];
  layout?: 'grid' | 'list';
  pageReady?: boolean;
  pageKey?: string;
  positionScope?: CollectionPositionScope;
  presentationKind?: string | null | undefined;
  typeRatios?: Readonly<Record<string, string>> | undefined;
  listPresentations?: CollectionListPresentations | undefined;
  comparisonDefinitions?: CollectionComparisonDefinitions | undefined;
  currentHref?: string | undefined;
  returnSource?: object | undefined;
  admitInitialReturn?: boolean | undefined;
  onReferenceNavigate?: (() => void) | undefined;
  viewerProjection?: CollectionViewerProjection;
  viewerActionHref?: (member: Member) => string | undefined;
  collection?: { builtinKind?: string | null };
  shareMembers?: CollectionMemberShare | undefined;
  onCopy: (member: Member) => void | Promise<void>;
}) {
  const locale = getLocale();
  const pageKey = suppliedPageKey ?? collectionReadingPageKey(currentHref, currentHref ?? '/', 0, members);
  const positionScope = suppliedPositionScope ?? collectionPositionScopeFromAddress(currentHref);
  const completedPositions = completedBookPositions(pageReady ? viewerProjection : undefined, members);
  const [finishedFilter, setFinishedFilter] = useState<{
    pageKey: string;
    source: object | undefined;
    rows: Extract<CollectionViewerProjection, { state: 'current' }>['rows'];
  }>();
  const hideFinished =
    pageReady &&
    viewerProjection?.state === 'current' &&
    finishedFilter !== undefined &&
    finishedFilter.pageKey === pageKey &&
    finishedFilter.source === returnSource &&
    finishedFilter.rows === viewerProjection.rows;
  useEffect(() => {
    if (!hideFinished) setFinishedFilter(undefined);
  }, [hideFinished]);
  const { admitReferenceReturn, missingOccurrence } = useCollectionComparisonReturn(
    members,
    currentHref,
    returnSource,
    admitInitialReturn,
    pageReady,
  );
  const detailId = useId();
  const [selection, setSelection] = useState<{
    key: string;
    pageKey: string;
    members: readonly Member[];
    source: object | undefined;
    locale: string;
    layout: 'list' | 'grid';
    opener: HTMLButtonElement;
  }>();
  const selectionCurrent =
    selection &&
    selection.pageKey === pageKey &&
    selection.members === members &&
    selection.source === returnSource &&
    selection.locale === locale &&
    selection.layout === layout &&
    pageReady;
  const selectedIndex = selectionCurrent
    ? members.findIndex(
        (member, index) => (member.id ? `occurrence:${member.id}` : `display-only:${index}`) === selection.key,
      )
    : -1;
  const selected = selectedIndex >= 0 ? members[selectedIndex] : undefined;
  useEffect(() => {
    if (!selectionCurrent) {
      // Replacement retires only focus still owned by the previous inspection.
      if (selection && selection.opener.ownerDocument.activeElement === selection.opener) selection.opener.blur();
      setSelection(undefined);
    }
  }, [selectionCurrent]);

  const visibleMemberCount = members.length - (hideFinished ? completedPositions.size : 0);
  const items = members.map((member, index) => {
    if (hideFinished && completedPositions.has(index)) return null;
    const subject = member.subject;
    // Render-only keys never create native occurrence identity for a filtered projection.
    const key = member.id ? `occurrence:${member.id}` : `display-only:${index}`;
    const titleValue = subject?.label ? pageText(libraryTitleValue(subject.label), locale) : undefined;
    const title = titleValue?.text || (subject ? m.subject_value_unlabelled() : m.library_subject_unavailable());
    const presentation = subject && listPresentations?.[subject.type];
    return (
      <MemberReadingItem
        key={key}
        layout={layout}
        {...(subject
          ? {
              href: collectionComparisonHref(subject.id, title, locale, currentHref, member.id),
              cover: {
                subject: { id: subject.id, title, types: [subject.type] },
                cover: subject.cover,
                src: coverSrc,
                ratio: collectionMemberRatio(subject, typeRatios, listPresentations),
                ...(presentation ? { listPresentation: presentation } : {}),
              },
            }
          : {})}
        title={title}
        {...(titleValue?.lang ? { titleLang: titleValue.lang } : {})}
        {...(member.id ? { occurrenceId: member.id } : {})}
        occurrenceLabel={m.library_member_occurrence({ title, position: index + 1 })}
        position={m.library_collection_position_on_page({ position: index + 1 })}
        metadata={
          <CollectionMemberSummary
            member={member}
            listPresentations={listPresentations}
            comparisonDefinitions={comparisonDefinitions}
          />
        }
        evidence={
          layout === 'grid' ? (
            <CollectionMemberActionEvidence
              member={member}
              viewerProjection={viewerProjection}
              actionHref={viewerActionHref?.(member)}
              collection={collection}
            />
          ) : null
        }
        detail={
          selected && selectionCurrent && selection.key === key ? (
            <MemberReadingDetail
              key={`${pageKey}:${key}`}
              id={detailId}
              title={m.library_member_occurrence({ title, position: index + 1 })}
              closeLabel={m.collection_reading_close()}
              opener={selection.opener}
              onClose={() => setSelection(undefined)}
            >
              {layout === 'list' && (
                <CollectionMemberActionEvidence
                  member={selected}
                  viewerProjection={viewerProjection}
                  actionHref={viewerActionHref?.(selected)}
                  collection={collection}
                />
              )}
              <CollectionMemberOccurrenceDetails
                member={selected}
                currentHref={currentHref}
                listPresentations={listPresentations}
                comparisonDefinitions={comparisonDefinitions}
                share={shareMembers}
                onCopy={onCopy}
                onReferenceNavigate={(anchor) => {
                  admitReferenceReturn(anchor);
                  onReferenceNavigate?.();
                }}
              />
            </MemberReadingDetail>
          ) : null
        }
        detailId={detailId}
        expanded={Boolean(selected && selection?.key === key)}
        inspectLabel={m.collection_reading_inspect()}
        onClose={() => setSelection(undefined)}
        onInspect={(opener) => setSelection({ key, pageKey, members, source: returnSource, locale, layout, opener })}
      />
    );
  });

  const onReadNavigate = (event: MouseEvent<HTMLElement>) => {
    const anchor = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (anchor && new URL(anchor.href).searchParams.has('via')) {
      // The compact item owns the exact occurrence anchor independently of its opened detail.
      admitReferenceReturn(anchor);
      onReferenceNavigate?.();
    }
  };

  if (!visibleMemberCount && !missingOccurrence && !completedPositions.size) return null;

  return (
    <section aria-label={m.library_collection_members()} data-slot="collection-reading-region" className="space-y-3">
      {completedPositions.size > 0 && viewerProjection?.state === 'current' ? (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={hideFinished}
            onChange={(event) => {
              setFinishedFilter(
                event.currentTarget.checked
                  ? { pageKey, source: returnSource, rows: viewerProjection.rows }
                  : undefined,
              );
              if (event.currentTarget.checked && completedPositions.has(selectedIndex)) setSelection(undefined);
            }}
          />
          {m.library_collection_hide_finished_books()}
        </label>
      ) : null}
      {hideFinished && !visibleMemberCount ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.library_collection_all_finished_hidden()}
        </p>
      ) : null}
      {missingOccurrence ? (
        <p role="status" data-collection-return="missing-occurrence" className="text-sm text-muted-foreground">
          {m.library_collection_return_missing_occurrence()}
        </p>
      ) : null}
      {visibleMemberCount ? (
        <p data-slot="collection-reading-position-scope" className="text-sm text-muted-foreground">
          {collectionPositionScopeMessage(positionScope)}
        </p>
      ) : null}
      {visibleMemberCount === 0 ? null : layout === 'grid' ? (
        <div
          role="list"
          className="min-w-0"
          data-collection-members
          data-collection-layout={layout}
          onClickCapture={onReadNavigate}
        >
          <CoverGrid
            ratio={collectionMemberRatio(
              presentationKind ? { type: presentationKind } : null,
              typeRatios,
              listPresentations,
            )}
          >
            {items}
          </CoverGrid>
        </div>
      ) : (
        <ul
          className="min-w-0 divide-y divide-border [&_[data-slot=list-row]]:max-w-none [&_[data-slot=member-list-row-cover]]:max-w-[28vw] sm:[&_[data-slot=member-list-row-cover]]:max-w-none"
          data-collection-members
          data-collection-layout={layout}
          onClickCapture={onReadNavigate}
        >
          {items}
        </ul>
      )}
      {!selected && <div id={detailId} hidden />}
    </section>
  );
}
