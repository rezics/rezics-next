import { firstCursorPage } from '../search/visited-pages';
import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useReadingAction } from './activity/reading-finish/action';
import { bookReading } from './activity/reading-finish/target';
import { EditionReadRetry, EditionReceipt } from './subject-entry-state-review/edition-result';
import { ReadingFeedbackAction } from './reading-signals/action';
import { audienceLabel } from './record-audience';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { useSecondaryAction } from '@rezics/ui/secondary-action';
import { BookReadActionContext } from '../books/reader/book-read-action-context';
import { SavedChapterLink } from '../books/reader/saved-chapter-link';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import type { LibraryRestoreInput, LibraryRestoreReceipt } from './shelf/entries-read';
import type { SubjectLabelStep } from './subject-label-step';
import { SubjectLabelMore } from './subject-labels.tsx';
import { labelReadMessage, SubjectLabelReadNotice } from './subject-labels.tsx';
import { EntryUndoForm, EntryRemoveForm, EntryRestoreFeedback } from './shelf/entry-undo';
import { refreshWorkAudience } from './mine-following-refresh';
import { Exposure, operationIsAdmitted, useOperation } from '../kernel/exposure';
import { undoToast } from '@rezics/ui/undo-toast';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useQueryClient } from '@tanstack/react-query';
import { LikeAction } from '../threads/like-action';
import { dismissMenuForNavigation, Menu } from '@rezics/ui/menu';
import { SubjectCollectionCreation } from './subject-collection-journey/create';
import {
  lazy,
  Suspense,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Link, useLocation, useRouter } from '@tanstack/react-router';
import { gameShelfType } from './playlog';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { SubjectLabelNotice } from './subject-labels.tsx';
import { subjectHref } from '../subject/subject-href';
import { shelfHref } from './shelf/shelf-params';
import { subjectProgressEntryLocationState, subjectSlotReturnTo } from './subject-slot-return-context';
import { AccountActionDialog } from '../session/account-action-dialog';
import { useSession } from '../session';
import type { SubjectReference } from './subject-ref';
import type { SubjectFrameData } from '../features/pages/subject-identity-frame';
import {
  mutateSubjectLabelAction,
  mutateSubjectLibrarySlot,
  readSubjectLibraryCollections,
  readSubjectPublicCollections,
  searchSubjectLabelsAction,
  restoreSubjectLibrarySlot,
} from './subject-slot-actions';
import { CollectionChooserPanel, CollectionReceipt } from './subject-collection-journey/chooser';
import { PublicCollectionsPanel } from './subject-collection-journey/public';
import { publicCountOf, type CapturedChooserTarget } from './subject-collection-journey/model';
import type {
  SubjectLabelDocument,
  SubjectLabelUndo,
  SubjectLibraryMutation,
  SubjectLibraryMutationResponse,
  SubjectLibrarySlotData,
} from './subject-slot-contract';
import {
  SubjectEntryStateReview,
  SubjectEntryTrigger,
  captureEntryStateBasis,
  entryStateBasisMatches,
  type EntryStateConflictIntent,
  type ReviewedEntryState,
} from './subject-entry-state-review/review';
import {
  SubjectEntryRemovalReview,
  captureEntryRemovalReview,
  entryRemovalReviewMatches,
  type ReviewedEntryRemoval,
} from './subject-entry-removal-review/review';
import { SubjectLabelOptions } from './subject-label-options';
import { normalizeLibraryLabelName } from './subject-label-name';
import { subjectLabelInputIssue } from './subject-label-input.ts';
import { SubjectLabelInput } from './subject-label-input.tsx';
import { SubjectLabelAssignmentReview } from './subject-label-assignment-review/review-panel';
import {
  captureSubjectLabelReview,
  subjectLabelReviewIsCurrent as subjectLabelUnassignmentIsCurrent,
  SubjectLabelUnassignmentReview,
  type ReviewedSubjectLabel,
} from './subject-label-unassignment-review/review';
import {
  resolveSubjectLabelReviewChoice,
  selectSubjectLabelReviewChoice,
  subjectLabelContinuation,
  subjectLabelAssignmentsKey,
  subjectLabelOptionsKey,
  subjectLabelReviewAlreadyAssigned,
  subjectLabelReviewIsCurrent,
  type SubjectLabelReview,
  type SubjectLabelReviewChoice,
  type SubjectLabelReviewOrigin,
  type SubjectLabelReviewTrigger,
} from './subject-label-assignment-review/choice';
import type {
  LibraryLabelSummary,
  SubjectLabel,
  SubjectLabelMutationInput,
  SubjectLabelMutationResult,
} from './subject-labels.ts';
import { useSubjectLibraryObservation, type SlotLifetime } from './subject-library-current-origin';
import { ReadingStatusTransfer } from './reading-status-transfer';
import { EntryStateHistory } from './entry-state-history/view';
import { WishList } from './wish-list';
import { assetVersionDetail } from './asset-version';
import { assetShelfHref, isAssetShelf } from './asset-shelf';
import { RelativeTime } from '@rezics/ui/relative-time';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Folders,
  HeartIcon,
  History,
  LockKeyhole,
  ListTodo,
  Plus,
  Settings2,
  Trash2,
} from 'lucide-react';
import { entryTargetScope, libraryEntryTitle } from './entry-title';
import { visibilityLabel } from './collections/editor/collection-visibility-field';
import { shortenIdentifier } from '@rezics/ui/short-identifier';

const BookPrivacy = lazy(() =>
  import('./subject-entry-state-review/book-privacy').then(({ BookPrivacy }) => ({ default: BookPrivacy })),
);

/** Carry the page's disclosed identity into the picker without changing links or personal records. */
export function subjectSlotName(frame: SubjectFrameData | undefined, locale: string) {
  const version =
    frame &&
    assetVersionDetail(
      {
        id: frame.id,
        type: frame.type,
        description: frame.summary?.id === frame.id ? frame.summary.description : undefined,
      },
      frame.title,
      locale,
    );
  return {
    label: frame?.title.text || m.subject_value_unlabelled({}, { locale: locale as never }),
    detail: version ?? frame?.date ?? frame?.original?.text,
  };
}

type SubjectSlotProps = {
  subject: SubjectReference & { detail?: string | undefined };
  locale: string;
  data: SubjectLibrarySlotData;
  documentLabels?: SubjectLabelDocument | undefined;
  editionFacts?: string[] | undefined;
  onRecheck?: () => Promise<void>;
  allowLike?: boolean;
  presentation?: 'book' | 'detail' | 'watch' | 'save' | 'manage';
};

// The reading or state action takes the primary treatment.
const buttonClass = buttonVariants({ variant: 'outline', className: 'ui-control' });
const primaryClass = buttonVariants({ variant: 'default', className: 'ui-control' });
const personalLinkClass = cn(
  buttonVariants({ variant: 'outline', size: 'sm' }),
  'ui-control-sm h-auto min-w-0 flex-[1_1_7rem] py-1 text-center text-balance whitespace-normal wrap-anywhere focus-visible:ring-2 focus-visible:ring-ring',
);
const labelButtonClass = 'ui-control min-w-0';
const subscribe = () => () => {};
type SlotAdmission = {
  signature: string;
  lifetime: SlotLifetime;
  seen: Set<string>;
  retired: Set<string>;
  episode?: string;
};
type SubjectLabelOperationCustody = {
  input: SubjectLabelMutationInput;
  step?: SubjectLabelStep;
  seed: string;
  originKey: string;
  csrfToken: string;
  send: typeof mutateSubjectLabelAction;
  label?: LibraryLabelSummary | SubjectLabel;
  running: boolean;
  response?: SubjectLabelMutationResult | undefined;
};

/** The shared owner observes the browser even when a direct Subject or Zone host retains its old props. */
export function SubjectLibrarySlot(props: SubjectSlotProps) {
  const session = useSession();
  const observation = useSubjectLibraryObservation(props.subject, props.locale);
  const observedScope = observation.value.scope;
  const browser = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const currentHref = useLocation({ select: (location) => location.publicHref });
  const returnTo = subjectSlotReturnTo(currentHref, props.subject, props.locale);
  const labelWriteCustody = useRef<SubjectLabelOperationCustody | null>(null);
  const entryGet = useOperation('library_entry.get');
  const assignments = useOperation('library_label.assignment_list');
  const collectionList = useOperation('collection.list');
  const admissions = useRef<Partial<Record<'entry' | 'labels' | 'collections', SlotAdmission>>>({});
  const scope = JSON.stringify([
    props.subject.id,
    props.subject.type,
    props.locale,
    returnTo,
    browser ? session.state : 'presentation',
    browser ? session.subject : null,
    observation.owner,
    browser ? observedScope : 0,
  ]);
  const scopeSequence = useRef({ scope, value: 0 });
  if (scopeSequence.current.scope !== scope) scopeSequence.current = { scope, value: scopeSequence.current.value + 1 };
  const documentLabels = browser ? undefined : props.documentLabels;
  const data = documentLabels?.data ?? props.data;
  const provenance = data.provenance;
  const actualIdentity =
    !browser ||
    (observation.value.sessionReady &&
      session.state === 'signed-in' &&
      observation.value.viewer === session.subject &&
      observation.value.credential === session.csrfToken &&
      !!session.subject &&
      data.session === 'signed-in' &&
      provenance?.viewer === session.subject &&
      provenance.csrfToken === session.csrfToken &&
      provenance.subjectId === props.subject.id &&
      !!provenance.readId &&
      (!data.entry || data.entry.subjectId === props.subject.id) &&
      (!data.undo || data.undo.subjectId === props.subject.id) &&
      (!data.restore ||
        !('entry' in data.restore) ||
        !data.restore.entry ||
        data.restore.entry.subjectId === props.subject.id));
  // Separate native operation admissions. Changing a label gate cannot retire a healthy entry or Collection read.
  const families = {
    entry: {
      admitted: entryGet && data.entryAvailable && (!browser || observation.value.entryAdmitted),
      revision: observation.value.entry,
      seed: observation.value.entrySeed,
    },
    labels: {
      admitted: assignments && data.labels !== null && (!browser || observation.value.labelsAdmitted),
      revision: observation.value.labels,
      seed: observation.value.labelsSeed,
    },
    collections: {
      admitted: collectionList && (!browser || observation.value.collectionsAdmitted),
      revision: observation.value.collections,
      seed: observation.value.collectionsSeed,
    },
  };
  const ready = { entry: false, labels: false, collections: false };
  for (const family of ['entry', 'labels', 'collections'] as const) {
    let observed = admissions.current[family];
    const revision = families[family].revision;
    const isCurrent = (...operations: Parameters<SlotLifetime['current']>) => {
      const current = observation.read();
      return (
        !browser ||
        (observation.isMounted() &&
          current.sessionReady &&
          current.scope === observedScope &&
          current[family] === revision &&
          operations.every((operation) => operationIsAdmitted(operation, current.admitted)))
      );
    };
    const signature = JSON.stringify([scope, browser ? families[family].seed : 0]);
    if (!observed || observed.signature !== signature) {
      const retired = observed?.retired ?? new Set<string>();
      for (const id of observed?.seen ?? []) retired.add(id);
      if (observed) observed.lifetime.active = false;
      observed = {
        signature,
        lifetime: { seed: signature, active: false, current: () => false },
        seen: new Set(),
        retired,
      };
      admissions.current[family] = observed;
    }
    const accepted =
      actualIdentity &&
      families[family].admitted &&
      (!browser || (!!provenance && !observed.retired.has(provenance.readId)));
    // The dispatch episode changes on every actual observation. Private read retirement is independent
    // of healthy credential/admission refreshes so uncertain native intent is not silently replaced.
    const episode = `${signature}:${revision}:${accepted}:${provenance?.readId}`;
    if (observed.episode !== episode) {
      observed.lifetime.active = false;
      const lifetime = {
        seed: signature,
        active: accepted,
        current: (...operations: Parameters<SlotLifetime['current']>) => lifetime.active && isCurrent(...operations),
      };
      observed.episode = episode;
      observed.lifetime = lifetime;
    }
    if (provenance) observed.seen.add(provenance.readId);
    ready[family] = accepted;
  }
  const memberResult =
    data.result === 'added' ||
    data.result === 'collection-full' ||
    data.result === 'dynamic' ||
    data.result === 'destination-changed';
  const current: SubjectLibrarySlotData = !browser
    ? data
    : {
        session:
          session.state === 'signed-out'
            ? 'signed-out'
            : actualIdentity && session.state === 'signed-in' && (ready.entry || ready.labels || ready.collections)
              ? 'signed-in'
              : 'unavailable',
        csrfToken: session.csrfToken,
        ...(provenance ? { provenance } : {}),
        entryAvailable: ready.entry && data.entryAvailable,
        entry: ready.entry ? data.entry : null,
        stateOptions: ready.entry ? (data.stateOptions ?? []) : [],
        ...(ready.entry && data.entryStateLabel ? { entryStateLabel: data.entryStateLabel } : {}),
        ...(ready.entry && data.undo ? { undo: data.undo } : {}),
        ...(ready.entry && data.restore ? { restore: data.restore } : {}),
        publicCollections: data.publicCollections,
        publicCollectionsNext: data.publicCollectionsNext,
        ...(data.publicCollectionsCount ? { publicCollectionsCount: data.publicCollectionsCount } : {}),
        collectionsLoaded: ready.collections && data.collectionsLoaded,
        collections: ready.collections ? data.collections : null,
        ...(ready.collections && data.collectionsNext !== undefined ? { collectionsNext: data.collectionsNext } : {}),
        labels: ready.labels ? data.labels : null,
        ...(ready.labels
          ? {
              ...(data.labelCreateKey ? { labelCreateKey: data.labelCreateKey } : {}),
              ...(data.labelAssignKey ? { labelAssignKey: data.labelAssignKey } : {}),
              ...(data.labelRemoveKeys ? { labelRemoveKeys: data.labelRemoveKeys } : {}),
              ...(data.labelUndoKey ? { labelUndoKey: data.labelUndoKey } : {}),
              ...(data.labelUndo ? { labelUndo: data.labelUndo } : {}),
              ...(data.labelResult ? { labelResult: data.labelResult } : {}),
            }
          : {}),
        ...(data.result && (memberResult ? ready.collections : ready.entry) ? { result: data.result } : {}),
      };
  return (
    <SubjectLibrarySlotView
      key={scopeSequence.current.value}
      {...props}
      data={current}
      allowLike={!!props.allowLike && browser && observation.value.sessionReady && !!session.csrfToken}
      documentLabelOperations={documentLabels?.admitted}
      entryIdentity={scope}
      entryObservation={observation.value.entry}
      entryLifetime={admissions.current.entry!.lifetime}
      entryHistoryAdmissions={{
        list: operationIsAdmitted('library_entry_state_history.list', observation.value.admitted),
        review: operationIsAdmitted('library_entry_state_history.review', observation.value.admitted),
        restore: operationIsAdmitted('library_entry_state_history.restore', observation.value.admitted),
      }}
      labelLifetime={admissions.current.labels!.lifetime}
      labelWriteCustody={labelWriteCustody}
      collectionLifetime={admissions.current.collections!.lifetime}
      collectionList={collectionList}
    />
  );
}

/** One entry lifetime across the Subject shortcut, explicit save and private management page. */
function SubjectLibrarySlotView({
  subject,
  locale,
  data,
  presentation,
  editionFacts,
  onRecheck,
  allowLike,
  documentLabelOperations,
  entryLifetime,
  entryHistoryAdmissions,
  entryIdentity,
  entryObservation,
  labelLifetime,
  labelWriteCustody,
  collectionLifetime,
  collectionList,
}: SubjectSlotProps & {
  collectionList: boolean;
  documentLabelOperations?: readonly string[] | undefined;
  entryLifetime: SlotLifetime;
  entryHistoryAdmissions: { list: boolean; review: boolean; restore: boolean };
  entryIdentity: string;
  entryObservation: number;
  labelLifetime: SlotLifetime;
  labelWriteCustody: { current: SubjectLabelOperationCustody | null };
  collectionLifetime: SlotLifetime;
}) {
  const reading = useContext(BookReadActionContext);
  const watch = presentation === 'watch';
  const saveOnly = presentation === 'save';
  const editionReview = saveOnly && subject.type === 'bf:Instance';
  const managing = presentation === 'manage';
  const quick = !managing && !saveOnly;
  const bookLayout = !!presentation || reading !== null;
  const asset = quick && isAssetShelf(subject.type);
  const collectionSubject = subject.detail ? { ...subject, label: `${subject.label} · ${subject.detail}` } : subject;
  const queryClient = useQueryClient();
  const action = subjectHref({ id: subject.id, label: subject.label }, locale).href;
  const currentHref = useLocation({ select: (location) => location.publicHref });
  const managementReturn = useLocation({ select: (location) => location.state.librarySubjectReturnTo });
  const returnTo = subjectSlotReturnTo(managing ? managementReturn : currentHref, subject, locale);
  const router = useRouter();
  const [hydrated, setHydrated] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const privacyOpener = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState(false);
  const [actionResult, setActionResult] = useState(data.result);
  const [savedEntry, setSavedEntry] = useState<SubjectLibraryMutationResponse['entry']>();
  const focusedSave = useRef<SubjectLibraryMutationResponse['entry']>(undefined);
  const [memberResult, setMemberResult] = useState<SubjectLibrarySlotData['result']>();
  const entryFlight = useRef(false);
  const memberFlight = useRef(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [assetPanelOpen, setAssetPanelOpen] = useState(false);
  const labelSection = useRef<HTMLDivElement>(null);
  const [wishHost, setWishHost] = useState<HTMLDivElement | null>(null);
  const [memberPending, setMemberPending] = useState(false);
  const pickerVisit = useRef(0);
  const labelFlight = useRef(false);
  // Explicit retry owns the original sender, credential and exact native command across read recovery.
  const uncertainEntry = useRef<{
    input: SubjectLibraryMutation;
    csrfToken: string;
    send: typeof mutateSubjectLibrarySlot;
    previous: string;
    review?: ReviewedEntryState;
    running: boolean;
    response?: SubjectLibraryMutationResponse | undefined;
  } | null>(null);
  const uncertainMember = useRef<{
    input: SubjectLibraryMutation;
    csrfToken: string;
    send: typeof mutateSubjectLibrarySlot;
    running: boolean;
    response?: SubjectLibraryMutationResponse | undefined;
  } | null>(null);
  const uncertainLabel = labelWriteCustody;
  const initialEntry =
    data.restore?.ok || data.restore?.reason === 'occupied' ? (data.restore.entry ?? null) : data.entry;
  const [entry, setEntry] = useState(initialEntry);
  const [entryStateLabel, setEntryStateLabel] = useState(data.entryStateLabel ?? m.library_other());
  const [entryConflict, setEntryConflict] = useState<EntryStateConflictIntent | null>(null);
  const [removalReview, setRemovalReview] = useState<ReviewedEntryRemoval | null>(null);
  const [removalNotice, setRemovalNotice] = useState<'changed' | 'unavailable' | null>(null);
  const slotSection = useRef<HTMLElement | null>(null);
  const removalReviewTrigger = useRef<HTMLElement | null>(null);
  const removalFocusReturn = useRef(false);
  const removalConflictObservation = useRef<number | null>(null);
  const [removeKey] = useState(() => crypto.randomUUID());
  const [collections, setCollections] = useState(data.collections);
  const [collectionsLoaded, setCollectionsLoaded] = useState(data.collectionsLoaded);
  const [collectionsNext, setCollectionsNext] = useState(data.collectionsNext ?? null);
  const [collectionsProblem, setCollectionsProblem] = useState<'closed' | 'unavailable' | 'expired' | null>(null);
  const [chooserTarget, setChooserTarget] = useState<CapturedChooserTarget | null>(null);
  const [creatingCollection, setCreatingCollection] = useState(false);
  const chooserTargetRef = useRef<CapturedChooserTarget | null>(null);
  const [restoreMessage, setRestoreMessage] = useState<string | null>(null);
  const captureRestore = (receipt: LibraryRestoreReceipt): LibraryRestoreInput => ({
    ...receipt,
    idempotencyKey: receipt.idempotencyKey ?? crypto.randomUUID(),
  });
  const [entryUndo, setEntryUndo] = useState(() => (data.undo ? captureRestore(data.undo) : undefined));
  const uncertainRestore = useRef<{
    input: LibraryRestoreInput;
    headers: Headers;
    send: typeof restoreSubjectLibrarySlot;
    running: boolean;
    response?: Awaited<ReturnType<typeof restoreSubjectLibrarySlot>> | undefined;
  } | null>(null);
  const restoreIdentity = useRef(entryIdentity);
  if (restoreIdentity.current !== entryIdentity) {
    restoreIdentity.current = entryIdentity;
    uncertainRestore.current = null;
    setEntryUndo(undefined);
  }
  const memberCreateAdmitted = useOperation('collection_member.create');
  const restoreAdmitted = useOperation('library_entry.restore');
  const entryPutAdmitted = useOperation('library_entry.put');
  const entryDeleteAdmitted = useOperation('library_entry.delete');
  const assignmentsAdmitted = useOperation('library_label.assignment_list');
  const labelListAdmitted = useOperation('library_label.list');
  const labelAssignAdmitted = useOperation('library_label.assign');
  const labelCreateAdmitted = useOperation('library_label.create');
  const documentPickerAdmitted =
    documentLabelOperations === undefined ||
    (operationIsAdmitted('library_label.assign', documentLabelOperations) &&
      operationIsAdmitted('library_label.create', documentLabelOperations));
  const [labels, setLabels] = useState(data.labels ?? []);
  const [labelQuery, setLabelQuery] = useState('');
  const [labelNameSubmitted, setLabelNameSubmitted] = useState(false);
  const labelInputIssue = subjectLabelInputIssue(labelQuery, !labelNameSubmitted);
  const [labelPages, setLabelPages] = useState(() => firstCursorPage());
  const [labelNext, setLabelNext] = useState<string | null>(null);
  const [labelReadReason, setLabelReadReason] = useState<string>();
  const [labelChoices, setLabelChoices] = useState<LibraryLabelSummary[]>([]);
  const [labelReview, setLabelReview] = useState<SubjectLabelReview | null>(null);
  const labelReviewRef = useRef<SubjectLabelReview | null>(null);
  const [labelReviewDraft, setLabelReviewDraft] = useState<SubjectLabelReviewChoice | null>(null);
  const [labelReviewNotice, setLabelReviewNotice] = useState<'stale' | undefined>();
  const labelOptionRevision = useRef(0);
  const labelNameInput = useRef<HTMLInputElement>(null);
  const labelChoiceElements = useRef(new Map<string, HTMLButtonElement>());
  const labelCreateElement = useRef<HTMLButtonElement>(null);
  const labelSubmitElement = useRef<HTMLButtonElement>(null);
  const labelReviewFocus = useRef<SubjectLabelReviewTrigger | null>(null);
  const appliedLabelReview = useRef<SubjectLabelReview | null>(null);
  const [labelSearchState, setLabelSearchState] = useState<'idle' | 'loaded' | 'closed' | 'unavailable' | 'signed-out'>(
    'idle',
  );
  const [labelPickerOpen, setLabelPickerOpen] = useState(false);
  const labelPickerTrigger = useRef<HTMLElement>(null);
  const [labelPending, setLabelPending] = useState(false);
  const [changedLabelName, setChangedLabelName] = useState<string>();
  const [labelNotice, setLabelNotice] = useState<string | undefined>(data.labelResult);
  const labelUndoStatusId = useId();
  const memberRetryMessageId = useId();
  const memberReceipt = useRef<HTMLParagraphElement>(null);
  const memberRetryFocus = useRef(false);
  const memberRetryButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (memberPending || !memberRetryFocus.current) return;
    memberRetryFocus.current = false;
    if (document.activeElement === document.body) (memberReceipt.current ?? memberRetryButton.current)?.focus();
  }, [memberPending, memberResult]);
  const labelRetryMessageId = useId();
  const labelResultFocus = useRef<'undo' | 'retry' | { assignmentId: string } | null>(null);
  const [labelUndo, setLabelUndo] = useState<(SubjectLabelUndo & { removedName?: string }) | undefined>(data.labelUndo);
  const [labelUnassignmentReview, setLabelUnassignmentReview] = useState<ReviewedSubjectLabel | null>(null);
  const labelUnassignmentAction = useRef<HTMLButtonElement | null>(null);
  const labelUnassignmentTrigger = useRef<HTMLButtonElement | null>(null);
  const focusLabelUnassignmentAction = useRef(false);
  const restoreLabelUnassignmentFocus = useRef(false);
  const labelUndoKeys = useRef(new Map<string, string>());
  const restoredLabelEpisodes = useRef(new Set<string>());
  const usedLabelKeys = useRef(new Set<string>());
  const labelEpisode = (assignmentId: string, revision: number) => `${assignmentId}:${revision}`;
  function labelUndoKeyFor(assignmentId: string, revision: number) {
    const episode = labelEpisode(assignmentId, revision);
    let key = labelUndoKeys.current.get(episode);
    if (!key) {
      key =
        data.labelUndo?.assignmentId === assignmentId && data.labelUndo.revision === revision
          ? (data.labelUndoKey ?? crypto.randomUUID())
          : crypto.randomUUID();
      labelUndoKeys.current.set(episode, key);
    }
    return key;
  }
  const latestLabelQuery = useRef('');
  const searchOrigin = useRef({ query: labelQuery, open: labelPickerOpen, sequence: 0 });
  if (searchOrigin.current.query !== labelQuery || searchOrigin.current.open !== labelPickerOpen)
    searchOrigin.current = { query: labelQuery, open: labelPickerOpen, sequence: searchOrigin.current.sequence + 1 };
  const searchSequence = searchOrigin.current.sequence;
  const labelUnassignmentOrigin = JSON.stringify([
    subject.id,
    subject.type,
    asset ? collectionSubject.label : subject.label,
    locale,
    data.provenance?.viewer ?? null,
    data.provenance?.csrfToken ?? null,
    data.provenance?.readId ?? null,
    labelLifetime.seed,
  ]);
  // A native outcome stays readable across list refreshes, but retires with its exact private reader.
  const labelDisclosureOrigin = JSON.stringify([
    subject.id,
    subject.type,
    locale,
    data.provenance?.viewer ?? null,
    data.provenance?.csrfToken ?? null,
    labelLifetime.seed,
  ]);
  // Review belongs to one private read. Once submitted, an exact retry can survive
  // a fresh read of that same viewer, visit and label admission using the original credentials.
  const labelCommandOrigin = JSON.stringify([
    subject.id,
    subject.type,
    subject.label,
    locale,
    data.provenance?.viewer ?? null,
    labelLifetime.seed,
  ]);
  const [labelDisclosureSource, setLabelDisclosureSource] = useState(labelDisclosureOrigin);
  if (labelDisclosureSource !== labelDisclosureOrigin) {
    setLabelDisclosureSource(labelDisclosureOrigin);
    labelResultFocus.current = null;
    setLabelUndo(undefined);
    setLabelNotice(undefined);
    labelUndoKeys.current.clear();
    restoredLabelEpisodes.current.clear();
  }
  const currentLabelReviewOrigin = (): SubjectLabelReviewOrigin => ({
    subjectId: subject.id,
    locale,
    lifetimeSeed: labelLifetime.seed,
    query: labelQuery,
    pickerSequence: searchSequence,
    optionRevision: labelOptionRevision.current,
    optionsKey: subjectLabelOptionsKey(labelChoices),
    assignmentsKey: subjectLabelAssignmentsKey(labels),
  });
  const isCurrentLabelReview = (review: SubjectLabelReview) =>
    labelPickerOpen &&
    labelListAdmitted &&
    labelSearchState === 'loaded' &&
    labelLifetime.current('library_label.assignment_list', 'library_label.list') &&
    subjectLabelReviewIsCurrent(review, currentLabelReviewOrigin());
  const currentLabelReview = labelReview && isCurrentLabelReview(labelReview) ? labelReview : null;
  const reviewedLabelId = currentLabelReview?.choice.kind === 'existing' ? currentLabelReview.choice.label.id : null;
  const reviewedAssignment = labels.find((label) => label.labelId === reviewedLabelId);
  if (labelReview && !currentLabelReview) {
    // Fence callbacks and hide the private choice in this render. State cleanup runs after commit below.
    labelReviewRef.current = null;
    appliedLabelReview.current = null;
  }
  const currentLabelUnassignmentReview =
    labelUnassignmentReview &&
    subjectLabelUnassignmentIsCurrent(labelUnassignmentReview, {
      subject,
      locale,
      assignments: labels,
      originKey: labelUnassignmentOrigin,
      lifetime: labelLifetime,
    })
      ? labelUnassignmentReview
      : null;
  if (labelUnassignmentReview && !currentLabelUnassignmentReview) {
    setLabelUnassignmentReview(null);
    focusLabelUnassignmentAction.current = false;
    restoreLabelUnassignmentFocus.current = false;
    labelUnassignmentTrigger.current = null;
  }
  const labelOperation = uncertainLabel.current;
  const labelRetryCurrent =
    !!labelOperation &&
    labelOperation.originKey === labelCommandOrigin &&
    labelCommandAllowed(labelOperation.input, labelOperation);
  const labelWritePendingElsewhere = !!labelOperation && !labelRetryCurrent;
  const labelActionBlocked = labelPending || !!labelOperation;
  const [entryOrigin, setEntryOrigin] = useState(entryLifetime);
  const [labelOrigin, setLabelOrigin] = useState(labelLifetime);
  const [collectionVisit, setCollectionVisit] = useState(0);
  const [collectionOrigin, setCollectionOrigin] = useState(collectionLifetime);
  // Render-time retirement prevents a stale private value from surviving even one committed replacement render.
  if (entryOrigin !== entryLifetime) {
    if (entryOrigin.seed !== entryLifetime.seed) {
      setEntryUndo(undefined);
    }
    setEntryOrigin(entryLifetime);
    setEntry(initialEntry);
    setEntryStateLabel(data.entryStateLabel ?? m.library_other());
    setEntryConflict(null);
    setRemovalReview(null);
    setRemovalNotice(null);
    removalReviewTrigger.current = null;
    removalFocusReturn.current = false;
    removalConflictObservation.current = null;
    setPending(false);
    setActionResult(undefined);
    setSavedEntry(undefined);
    setRestoreMessage(null);
    if (uncertainEntry.current) uncertainEntry.current.response = undefined;
    entryFlight.current = false;
  }
  if (labelOrigin !== labelLifetime) {
    if (labelOrigin.seed !== labelLifetime.seed) {
      setLabelsOpen(false);
      if (
        uncertainLabel.current?.step ||
        uncertainLabel.current?.input.intent === 'create-and-assign' ||
        uncertainLabel.current?.input.intent === 'capture-assign'
      )
        uncertainLabel.current = null;
      setLabelUndo(undefined);
      labelUndoKeys.current.clear();
      restoredLabelEpisodes.current.clear();
    }
    setLabelOrigin(labelLifetime);
    labelReviewRef.current = null;
    setLabelReview(null);
    setLabelReviewDraft(null);
    setLabelReviewNotice(undefined);
    labelReviewFocus.current = null;
    appliedLabelReview.current = null;
    labelOptionRevision.current++;
    setLabels(data.labels ?? []);
    setLabelPickerOpen(false);
    setLabelQuery('');
    setLabelNameSubmitted(false);
    latestLabelQuery.current = '';
    setLabelChoices([]);
    setLabelNext(null);
    setLabelReadReason(undefined);
    setLabelSearchState('idle');
    setLabelPending(false);
    setLabelNotice(undefined);
    labelFlight.current = false;
  }
  if (collectionOrigin !== collectionLifetime) {
    if (collectionOrigin.seed !== collectionLifetime.seed) {
      setCreatingCollection(false);
      setChooserTarget(null);
      chooserTargetRef.current = null;
      setMemberResult(undefined);
    }
    setCollectionVisit(collectionVisit + 1);
    setCollectionOrigin(collectionLifetime);
    setCollections(data.collections);
    setCollectionsLoaded(data.collectionsLoaded);
    setCollectionsNext(data.collectionsNext ?? null);
    setCollectionsProblem(null);
    memberFlight.current = false;
    setMemberPending(false);
    pickerVisit.current++;
  }
  const stateOptions = data.stateOptions ?? [];
  const entryProvenance = data.provenance?.csrfToken ? data.provenance : null;
  // A healthy refresh of the same permissions must not tear down an open status picker.
  // Every review and write still belongs to the exact observation that produced it.
  const entryPickerKey = JSON.stringify([
    entryLifetime.seed,
    data.provenance?.viewer,
    data.provenance?.readId,
    data.entryAvailable,
    subject.id,
    subject.type,
    subject.label,
    subject.typeLabel,
    locale,
    stateOptions.map(({ id, label }) => [id, label.text, label.lang]),
  ]);
  const entryReviewOrigin = JSON.stringify([entryPickerKey, entryObservation]);
  if (removalConflictObservation.current !== null && entryObservation !== removalConflictObservation.current) {
    removalConflictObservation.current = null;
  }
  if (removalReview && removalReview.originKey !== entryReviewOrigin) {
    setRemovalReview(null);
    setRemovalNotice(null);
    removalReviewTrigger.current = null;
    removalFocusReturn.current = false;
  } else if (removalReview && !entryStateBasisMatches(removalReview.basis, entry)) {
    setRemovalReview(null);
    setRemovalNotice(entry ? 'changed' : 'unavailable');
    removalReviewTrigger.current = null;
    removalFocusReturn.current = false;
  }
  useEffect(() => setHydrated(true), []);
  useEffect(() => {
    if (!labelReview || labelOrigin.seed !== labelLifetime.seed || isCurrentLabelReview(labelReview)) return;
    setLabelReview(null);
    setLabelReviewDraft(null);
    setLabelReviewNotice('stale');
    labelReviewFocus.current = { kind: 'input' };
  }, [
    labelReview,
    labelOrigin.seed,
    labelLifetime.seed,
    labelPickerOpen,
    labelListAdmitted,
    labelSearchState,
    labelQuery,
    labelChoices,
    labels,
    subject.id,
    locale,
    searchSequence,
  ]);
  useEffect(() => {
    if (!entryLifetime.current()) return;
    const loadedEntry =
      data.restore?.ok || data.restore?.reason === 'occupied' ? (data.restore.entry ?? null) : data.entry;
    setEntry(loadedEntry);
    setEntryStateLabel((current) => {
      if (entryStateBasisMatches(captureEntryStateBasis(loadedEntry), entry)) return current;
      return loadedEntry
        ? (stateOptions.find(({ id }) => id === loadedEntry.state)?.label.text ?? m.library_other())
        : m.library_other();
    });
    if (data.undo && !uncertainRestore.current)
      setEntryUndo((current) =>
        current?.deletionId === data.undo!.deletionId && current.revision === data.undo!.revision
          ? current
          : captureRestore(data.undo!),
      );
  }, [data.entry, data.restore, data.undo, entryLifetime]);
  useLayoutEffect(() => {
    if (removalReview || !removalFocusReturn.current) return;
    removalFocusReturn.current = false;
    const trigger = removalReviewTrigger.current;
    removalReviewTrigger.current = null;
    if (trigger?.isConnected && entryLifetime.current('library_entry.get', 'library_entry.delete')) trigger.focus();
  }, [removalReview, entryLifetime]);
  useLayoutEffect(() => {
    if (focusLabelUnassignmentAction.current && currentLabelUnassignmentReview) {
      focusLabelUnassignmentAction.current = false;
      labelUnassignmentAction.current?.focus();
      labelUnassignmentAction.current?.closest('section')?.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    if (!restoreLabelUnassignmentFocus.current || labelUnassignmentReview) return;
    restoreLabelUnassignmentFocus.current = false;
    const trigger = labelUnassignmentTrigger.current;
    labelUnassignmentTrigger.current = null;
    if (trigger?.isConnected && labelLifetime.current('library_label.assignment_list', 'library_label.unassign'))
      trigger.focus();
  }, [labelUnassignmentReview, currentLabelUnassignmentReview, labelLifetime]);
  useEffect(() => {
    if (!collectionLifetime.current()) return;
    setCollections(data.collections);
    setCollectionsLoaded(data.collectionsLoaded);
    setCollectionsNext(data.collectionsNext ?? null);
  }, [data.collections, data.collectionsLoaded, data.collectionsNext, collectionLifetime]);
  useEffect(() => {
    if (labelLifetime.current()) setLabels(data.labels ?? []);
  }, [data.labels, labelLifetime]);
  useEffect(() => {
    if (!labelLifetime.current()) return;
    setLabelNotice(data.labelResult);
    if (
      data.labelUndo &&
      restoredLabelEpisodes.current.has(labelEpisode(data.labelUndo.assignmentId, data.labelUndo.revision))
    )
      return;
    if (!data.labelUndo && labelUndo) return;
    setLabelUndo(data.labelUndo);
  }, [data.labelResult, data.labelUndo, labelLifetime]);
  useEffect(() => {
    if (
      !hydrated ||
      (bookLayout && !panelOpen && !assetPanelOpen) ||
      !labelPickerOpen ||
      !labelAssignAdmitted ||
      !labelListAdmitted ||
      !labelLifetime.current('library_label.assignment_list', 'library_label.list')
    )
      return;
    let current = true;
    const query = labelQuery;
    const currentSearch = () =>
      current &&
      labelLifetime.current('library_label.assignment_list', 'library_label.list') &&
      searchOrigin.current.sequence === searchSequence;
    setLabelNext(null);
    setLabelPages(firstCursorPage());
    invalidateLabelReview();
    labelOptionRevision.current++;
    setLabelChoices([]);
    setLabelSearchState('idle');
    setLabelReadReason(undefined);
    if (subjectLabelInputIssue(query, true)) return;
    const timeout = setTimeout(() => {
      if (!currentSearch()) return;
      void searchSubjectLabelsAction({ data: { query } })
        .then((response) => {
          if (!currentSearch() || latestLabelQuery.current !== query) return;
          if (
            response.provenance?.viewer !== data.provenance?.viewer ||
            !response.provenance ||
            response.provenance.query !== query ||
            response.provenance.cursor !== undefined
          ) {
            setLabelSearchState('unavailable');
            return;
          }
          setLabelNext(response.next ?? null);
          labelOptionRevision.current++;
          setLabelChoices(response.labels);
          setLabelReadReason(response.reason);
          if (labelReadMessage(response.reason)) {
            setLabelSearchState('idle');
            return;
          }
          setLabelSearchState(response.state);
        })
        .catch(() => {
          if (currentSearch() && latestLabelQuery.current === query) setLabelSearchState('unavailable');
        });
    }, 250);
    return () => {
      current = false;
      clearTimeout(timeout);
    };
  }, [
    labelLifetime,
    labelListAdmitted,
    labelAssignAdmitted,
    hydrated,
    bookLayout,
    panelOpen,
    assetPanelOpen,
    labelPickerOpen,
    labelQuery,
    searchSequence,
  ]);
  useEffect(() => {
    if (labelReview || !labelReviewFocus.current) return;
    const focus = labelReviewFocus.current;
    labelReviewFocus.current = null;
    const target =
      focus.kind === 'input'
        ? labelNameInput.current
        : focus.kind === 'submit'
          ? labelSubmitElement.current
          : focus.kind === 'existing'
            ? labelChoiceElements.current.get(focus.id)
            : labelCreateElement.current;
    target?.focus();
  }, [labelReview, labelPickerOpen, labelQuery, labelChoices, labelReviewDraft]);
  useLayoutEffect(() => {
    const focus = labelResultFocus.current;
    if (!focus || labelPending) return;
    labelResultFocus.current = null;
    // Apply, Remove and Retry can lose their trigger. Never take focus back from another control.
    const slot = labelSection.current;
    if (!slot || !labelLifetime.current()) return;
    // Base UI restores focus to the enclosing popup when the active form control disappears.
    const active = slot.ownerDocument.activeElement;
    if (active !== slot.ownerDocument.body && active !== slot.closest('[role="dialog"]')) return;
    const target =
      focus === 'undo'
        ? slot.querySelector<HTMLButtonElement>('[data-label-undo] button')
        : focus === 'retry'
          ? slot.querySelector<HTMLButtonElement>('[data-subject-label-retry]')
          : Array.from(slot.querySelectorAll<HTMLAnchorElement>('[data-subject-label-target]')).find(
              (link) => link.dataset.subjectLabelTarget === focus.assignmentId,
            );
    target?.focus();
  }, [labelPending, labelLifetime, labels, labelUndo, labelNotice]);
  const result = memberResult ?? actionResult ?? data.result;
  const savedState =
    result === 'saved' &&
    !pending &&
    data.session === 'signed-in' &&
    data.entryAvailable &&
    savedEntry?.subjectId === subject.id &&
    entryStateBasisMatches(captureEntryStateBasis(savedEntry), entry) &&
    entryLifetime.current('library_entry.get')
      ? stateOptions.find(({ id }) => id === savedEntry.state)
      : undefined;
  useLayoutEffect(() => {
    if (!savedState || focusedSave.current === savedEntry) return;
    focusedSave.current = savedEntry;
    // A disabled trigger can lose focus while a save is pending.
    if (document.activeElement === document.body)
      slotSection.current?.querySelector<HTMLButtonElement>('[data-entry-state-trigger]')?.focus();
  }, [savedEntry, savedState]);
  const resultText =
    result === 'saved'
      ? m.library_subject_saved()
      : result === 'cleared'
        ? m.library_subject_cleared()
        : result === 'added'
          ? m.library_subject_collection_added()
          : result === 'collection-full'
            ? m.library_subject_collection_full()
            : result === 'dynamic'
              ? m.library_subject_collection_dynamic()
              : result === 'closed'
                ? m.library_subject_closed()
                : result === 'unsupported_library_profile'
                  ? m.library_entry_profile_unsupported()
                  : result === 'conflict'
                    ? m.library_conflict()
                    : result === 'unavailable'
                      ? m.library_subject_unavailable()
                      : result === 'destination-changed'
                        ? m.library_subject_add_destination_changed()
                        : null;
  const entryRemovalMessage =
    uncertainEntry.current?.input.action === 'clear'
      ? m.library_entry_removal_unconfirmed()
      : result === 'cleared' && !entryUndo
        ? m.library_entry_removal_no_undo()
        : result === 'cleared' && entryUndo && !restoreAdmitted
          ? m.library_entry_removal_undo_unavailable()
          : null;
  const removalNoticeText =
    removalNotice === 'changed'
      ? m.library_entry_removal_changed()
      : removalNotice === 'unavailable'
        ? m.library_entry_removal_unavailable()
        : null;

  const discardRestore = () => {
    uncertainRestore.current = null;
    setEntryUndo(undefined);
    setRestoreMessage(null);
  };
  useAuthoringDeparture(
    () => uncertainRestore.current !== null,
    () => uncertainRestore.current !== null,
    `${entryLifetime.seed}:${entryUndo?.idempotencyKey}:${restoreMessage}`,
    discardRestore,
    discardRestore,
  );

  async function restoreEntry(input: LibraryRestoreInput) {
    if (
      !hydrated ||
      entryFlight.current ||
      uncertainEntry.current ||
      !entryLifetime.current('library_entry.get', 'library_entry.restore') ||
      !restoreAdmitted
    )
      return;
    if (!uncertainRestore.current && !data.csrfToken) return;
    const operation: NonNullable<typeof uncertainRestore.current> = uncertainRestore.current ?? {
      input: { ...input },
      headers: new Headers({ 'X-CSRF-Token': data.csrfToken! }),
      send: restoreSubjectLibrarySlot,
      running: false,
    };
    if (operation.running) return;
    uncertainRestore.current = operation;
    operation.running = true;
    setPending(true);
    try {
      const restored =
        operation.response ??
        (await operation.send({
          data: { ...operation.input },
          headers: new Headers(operation.headers),
        }));
      operation.response =
        restored.ok ||
        (restored.reason !== 'unavailable' && restored.reason !== 'closed' && restored.reason !== 'signed-out')
          ? restored
          : undefined;
      if (!entryLifetime.current() || uncertainRestore.current !== operation) return;
      if ('entry' in restored && restored.entry && restored.entry.subjectId !== subject.id) return;
      void queryClient.invalidateQueries({ queryKey: ['subject-library', subject.id, locale] });
      if (operation.response) {
        uncertainRestore.current = null;
        setEntryUndo(undefined);
        setActionResult(undefined);
      }
      if (restored.ok) {
        if (entryProvenance) refreshWorkAudience(queryClient, entryProvenance.viewer, subject.id);
        setEntry(restored.entry);
        setSavedEntry(restored.entry);
        setEntryStateLabel(stateOptions.find(({ id }) => id === restored.entry.state)?.label.text ?? m.library_other());
        setEntryConflict(null);
        setActionResult('saved');
        setRestoreMessage(null);
      } else if (restored.reason === 'occupied') {
        if (restored.entry) {
          setEntry(restored.entry);
          setEntryStateLabel(
            stateOptions.find(({ id }) => id === restored.entry!.state)?.label.text ?? m.library_other(),
          );
        }
        setRestoreMessage(m.library_restore_occupied());
      } else if (restored.reason === 'stale') setRestoreMessage(m.library_restore_stale());
      else if (restored.reason === 'expired') setRestoreMessage(m.library_restore_expired());
      else if (restored.reason === 'closed') setRestoreMessage(m.platform_closed_message());
      else setRestoreMessage(m.library_subject_unavailable());
    } catch {
      if (entryLifetime.current()) setRestoreMessage(m.library_entry_restore_unconfirmed());
    } finally {
      operation.running = false;
      if (entryLifetime.current()) setPending(false);
    }
  }

  function applyEntryResult(response: SubjectLibraryMutationResponse) {
    if (!entryLifetime.current() || (response.entry && response.entry.subjectId !== subject.id)) return;
    if (response.result === 'saved' && response.entry) {
      setEntryUndo(undefined);
      setRestoreMessage(null);
      setEntry(response.entry);
      setEntryStateLabel(stateOptions.find(({ id }) => id === response.entry!.state)?.label.text ?? m.library_other());
      setEntryConflict(null);
      setActionResult('saved');
      return;
    }
    if (response.result === 'cleared') {
      setEntry(null);
      setEntryStateLabel(m.library_other());
      setEntryConflict(null);
      setActionResult('cleared');
      const receipt = response.undo ? captureRestore({ subjectId: subject.id, ...response.undo }) : undefined;
      if (receipt) setEntryUndo(receipt);
      if (receipt && restoreAdmitted) {
        undoToast(
          m.library_removed(),
          () => {
            if (!entryLifetime.current('library_entry.get', 'library_entry.restore') || !restoreAdmitted) return;
            void restoreEntry(receipt);
          },
          { undo: m.editor_undo() },
        );
      }
      return;
    }
    if (response.result === 'conflict' && 'entry' in response) {
      setEntry(response.entry ?? null);
      setEntryStateLabel(stateOptions.find(({ id }) => id === response.entry?.state)?.label.text ?? m.library_other());
      setActionResult('conflict');
      return;
    }
    setActionResult(response.result);
  }

  async function writeEntry(
    input: SubjectLibraryMutation,
    previous: string,
    review?: ReviewedEntryState,
  ): Promise<SubjectLibraryMutationResponse | undefined> {
    if (
      !entryLifetime.current(
        'library_entry.get',
        input.action === 'clear' ? 'library_entry.delete' : 'library_entry.put',
      ) ||
      entryFlight.current ||
      uncertainEntry.current?.running ||
      (input.action === 'clear' ? !entryDeleteAdmitted : !entryPutAdmitted)
    )
      return;
    let operation = uncertainEntry.current;
    if (!operation) {
      if (!entryProvenance || !data.csrfToken) return;
      operation = {
        input: { ...input, expectedReader: entryProvenance.viewer, expectedCredential: data.csrfToken },
        csrfToken: data.csrfToken,
        send: mutateSubjectLibrarySlot,
        previous,
        ...(review ? { review } : {}),
        running: false,
      };
      uncertainEntry.current = operation;
    }
    entryFlight.current = true;
    operation.running = true;
    setPending(true);
    setSavedEntry(undefined);
    setMemberResult(undefined);
    try {
      const response =
        operation.response ??
        (await operation.send({
          data: operation.input,
          headers: { 'X-CSRF-Token': operation.csrfToken },
        }));
      operation.response = response.result === 'unavailable' || response.result === 'closed' ? undefined : response;
      if (!entryLifetime.current()) {
        operation.response = undefined;
        return;
      }
      if (response.entry && response.entry.subjectId !== subject.id) {
        setActionResult('unavailable');
        return;
      }
      if (operation.response) uncertainEntry.current = null;
      if (response.result === 'conflict' && operation.input.action !== 'clear' && operation.input.state) {
        const choice = stateOptions.find(({ id }) => id === operation.input.state);
        setEntryConflict({
          state: operation.input.state,
          ...(operation.input.audience ? { audience: operation.input.audience } : {}),
          stateLabel: choice?.label.text ?? operation.review?.stateLabel ?? m.library_other(),
          stateLabelLanguage: choice?.label.lang ?? operation.review?.stateLabelLanguage ?? locale,
          originKey: entryReviewOrigin,
          hasAcceptedBasis: 'entry' in response,
          ...('entry' in response ? { acceptedEntry: response.entry ?? null } : {}),
        });
      }
      if (response.result === 'conflict' && operation.input.action === 'clear' && !('entry' in response)) {
        removalConflictObservation.current = entryObservation;
      }
      applyEntryResult(response);
      if (operation.review && response.result === 'saved' && response.entry?.state === operation.review.state)
        setSavedEntry(response.entry);
      if (
        response.result === 'saved' ||
        response.result === 'cleared' ||
        (response.result === 'conflict' && 'entry' in response)
      ) {
        // Update only the same private observation. Other readers and addresses own independent data.
        const nextEntry = response.entry ?? null;
        const submitted = operation.input;
        if (submitted.expectedReader) refreshWorkAudience(queryClient, submitted.expectedReader, subject.id);
        queryClient.setQueriesData<SubjectLibrarySlotData>(
          { queryKey: ['subject-library', subject.id, locale] },
          (current) => {
            if (
              !current?.provenance ||
              current.provenance.readId !== entryProvenance?.readId ||
              current.provenance.viewer !== submitted.expectedReader ||
              current.provenance.csrfToken !== submitted.expectedCredential ||
              current.provenance.subjectId !== subject.id ||
              !entryStateBasisMatches(captureEntryStateBasis(entry), current.entry)
            )
              return undefined;
            return {
              ...current,
              entry: nextEntry,
              entryStateLabel: stateOptions.find(({ id }) => id === nextEntry?.state)?.label.text ?? m.library_other(),
            };
          },
        );
      }
      return response;
    } catch {
      if (!entryLifetime.current()) return;
      setActionResult('unavailable');
      return;
    } finally {
      operation.running = false;
      if (entryLifetime.current()) {
        entryFlight.current = false;
        setPending(false);
      }
    }
  }

  function openEntryRemovalReview() {
    if (
      !managing ||
      !hydrated ||
      pending ||
      uncertainEntry.current ||
      removalReview ||
      removalConflictObservation.current !== null ||
      uncertainRestore.current ||
      entryConflict ||
      !entry ||
      !data.csrfToken ||
      !entryLifetime.current('library_entry.get', 'library_entry.delete') ||
      !entryDeleteAdmitted
    )
      return;
    const stateLabel =
      stateOptions.find(({ id }) => id === entry.state)?.label.text ??
      (entryStateLabel !== m.library_other() ? entryStateLabel : m.library_entry_removal_state_unknown());
    const review = captureEntryRemovalReview({
      subject,
      entry,
      stateLabel,
      originKey: entryReviewOrigin,
      lifetime: entryLifetime,
    });
    if (!review) return;
    if (typeof document !== 'undefined') {
      const stateTrigger = slotSection.current?.querySelector<HTMLElement>('[data-entry-removal-trigger]');
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      removalReviewTrigger.current = stateTrigger ?? active;
    }
    removalFocusReturn.current = false;
    setRemovalNotice(null);
    setRemovalReview(review);
  }

  function keepEntryFromRemovalReview() {
    removalFocusReturn.current = true;
    setRemovalReview(null);
    setRemovalNotice(null);
  }

  function confirmEntryRemoval(review: ReviewedEntryRemoval) {
    if (
      !hydrated ||
      pending ||
      uncertainEntry.current ||
      !data.csrfToken ||
      !entryDeleteAdmitted ||
      !entryRemovalReviewMatches(review, {
        subject,
        entry,
        originKey: entryReviewOrigin,
        lifetime: entryLifetime,
      })
    )
      return;
    const input: SubjectLibraryMutation = {
      subjectId: review.subjectId,
      intent: 'entry',
      action: 'clear',
      revision: review.basis.revision,
      ...(review.basis.incarnationId === undefined ? {} : { incarnationId: review.basis.incarnationId }),
      idempotencyKey: crypto.randomUUID(),
    };
    removalFocusReturn.current = false;
    removalReviewTrigger.current = null;
    setRemovalReview(null);
    setRemovalNotice(null);
    setActionResult(undefined);
    void writeEntry(input, review.basis.state);
  }

  async function saveReviewedEntry(review: ReviewedEntryState) {
    if (
      !hydrated ||
      pending ||
      uncertainEntry.current ||
      !data.csrfToken ||
      removalReview ||
      uncertainRestore.current ||
      (review.state === entry?.state && review.audience === (entry.audience ?? 'private')) ||
      review.subjectId !== subject.id ||
      review.subjectLabel !== subject.label ||
      review.originKey !== entryReviewOrigin ||
      review.lifetime !== entryLifetime ||
      !entryLifetime.current('library_entry.get', 'library_entry.put') ||
      !entryPutAdmitted ||
      !entryStateBasisMatches(review.basis, entry)
    )
      return;
    const choice = stateOptions.find(
      ({ id, label }) =>
        id === review.state && label.text === review.stateLabel && label.lang === review.stateLabelLanguage,
    );
    if (!choice) return;
    const input: SubjectLibraryMutation = {
      subjectId: review.subjectId,
      intent: 'entry',
      action: 'save',
      ...(editionReview && { exactSubject: true as const }),
      state: review.state,
      audience: review.audience,
      ...(review.basis
        ? {
            revision: review.basis.revision,
            ...(review.basis.incarnationId === undefined ? {} : { incarnationId: review.basis.incarnationId }),
          }
        : {}),
      idempotencyKey: crypto.randomUUID(),
    };
    setEntryConflict(null);
    setActionResult(undefined);
    setPending(true);
    return writeEntry(input, review.basis?.state ?? '', review);
  }

  async function mutate(input: SubjectLibraryMutation) {
    if (
      !hydrated ||
      !collectionLifetime.current('collection.list', 'collection_member.create') ||
      memberFlight.current ||
      uncertainMember.current?.running
    )
      return;
    if (!uncertainMember.current && !data.csrfToken) return;
    memberFlight.current = true;
    setMemberPending(true);
    const operation: NonNullable<typeof uncertainMember.current> = uncertainMember.current ?? {
      input,
      csrfToken: data.csrfToken!,
      send: mutateSubjectLibrarySlot,
      running: false,
    };
    uncertainMember.current = operation;
    operation.running = true;
    try {
      const response =
        operation.response ??
        (await operation.send({
          data: operation.input,
          headers: { 'X-CSRF-Token': operation.csrfToken },
        }));
      operation.response = response.result === 'unavailable' || response.result === 'closed' ? undefined : response;
      if (!collectionLifetime.current()) return;
      if (operation.response) uncertainMember.current = null;
      const target = chooserTargetRef.current;
      if (response.result === 'added' && response.addedMemberId && target && target.id === input.collectionId) {
        setChooserTarget({ ...target, addedMemberId: response.addedMemberId });
      }
      setMemberResult(response.result);
      await queryClient.invalidateQueries({ queryKey: ['subject-library', subject.id, locale] });
    } catch {
      if (collectionLifetime.current()) setMemberResult('unavailable');
    } finally {
      operation.running = false;
      if (collectionLifetime.current()) {
        memberFlight.current = false;
        setMemberPending(false);
      }
    }
  }

  function retryMember() {
    if (collectionLifetime.current() && uncertainMember.current) void mutate(uncertainMember.current.input);
  }

  function addToCollection(collectionId: string) {
    const target = chooserTargetRef.current;
    if (
      !collectionLifetime.current('collection.list', 'collection_member.create') ||
      uncertainMember.current ||
      !data.provenance?.viewer ||
      !data.csrfToken ||
      target?.id !== collectionId ||
      !target.visibility
    )
      return;
    return mutate({
      subjectId: subject.id,
      intent: 'member',
      collectionId,
      expectedVisibility: target.visibility,
      expectedReader: data.provenance.viewer,
      expectedCredential: data.csrfToken,
      idempotencyKey: crypto.randomUUID(),
    });
  }

  async function readChooserPage(cursor?: string, title?: string) {
    if (!hydrated || !data.csrfToken || !collectionLifetime.current('collection.list'))
      return { state: 'unavailable' as const, collections: null, next: null };
    const visit = ++pickerVisit.current;
    try {
      const response = await readSubjectLibraryCollections({
        headers: { 'X-CSRF-Token': data.csrfToken },
        data: {
          subjectId: subject.id,
          subjectType: subject.type,
          ...(cursor ? { cursor } : {}),
          ...(title ? { title } : {}),
        },
      });
      if (visit !== pickerVisit.current || !collectionLifetime.current())
        return { state: 'unavailable' as const, collections: null, next: null };
      if (
        !response.provenance ||
        response.provenance.viewer !== data.provenance?.viewer ||
        response.provenance.csrfToken !== data.csrfToken
      ) {
        setCollections(null);
        setCollectionsLoaded(false);
        setCollectionsNext(null);
        setCollectionsProblem('unavailable');
        return { state: 'unavailable' as const, collections: null, next: null };
      }
      setCollections(response.collections);
      setCollectionsLoaded(response.state === 'loaded');
      setCollectionsNext(response.next ?? null);
      setCollectionsProblem(response.state === 'loaded' ? null : response.state);
      return { collections: response.collections, next: response.next ?? null, state: response.state };
    } catch {
      if (visit === pickerVisit.current && collectionLifetime.current()) setCollectionsProblem('unavailable');
      return { state: 'unavailable' as const, collections: null, next: null };
    }
  }

  async function readPublicPage(cursor?: string) {
    const response = await readSubjectPublicCollections({
      data: { subjectId: subject.id, ...(cursor ? { cursor } : {}) },
    });
    return response;
  }

  function updateLabelReview(review: SubjectLabelReview | null) {
    labelReviewRef.current = review;
    setLabelReview(review);
  }

  function invalidateLabelReview() {
    const hadReview = labelReviewRef.current !== null;
    updateLabelReview(null);
    setLabelReviewDraft(null);
    appliedLabelReview.current = null;
    if (hadReview) {
      setLabelReviewNotice('stale');
      labelReviewFocus.current = { kind: 'input' };
    }
  }

  function startLabelReview(choice: SubjectLabelReviewChoice, trigger: SubjectLabelReviewTrigger) {
    if (
      !labelPickerOpen ||
      labelSearchState !== 'loaded' ||
      !labelListAdmitted ||
      !labelLifetime.current('library_label.assignment_list', 'library_label.list') ||
      uncertainLabel.current
    )
      return;
    if (choice.kind === 'proposed') {
      setLabelNameSubmitted(true);
      if (subjectLabelInputIssue(choice.name)) {
        labelNameInput.current?.focus();
        return;
      }
    }
    const exactChoice =
      choice.kind === 'existing'
        ? selectSubjectLabelReviewChoice(choice.label, labelChoices, choice.rawName)
        : resolveSubjectLabelReviewChoice(choice.name, labelChoices);
    if (!exactChoice) return;
    const review: SubjectLabelReview = {
      choice: exactChoice,
      origin: currentLabelReviewOrigin(),
      trigger:
        exactChoice.kind === 'existing' && choice.kind === 'proposed'
          ? { kind: 'existing', id: exactChoice.label.id }
          : trigger,
    };
    labelReviewFocus.current = null;
    setLabelReviewNotice(undefined);
    setLabelReviewDraft(exactChoice);
    updateLabelReview(review);
  }

  function labelReviewCanApply(review: SubjectLabelReview): boolean {
    if (!isCurrentLabelReview(review) || !data.csrfToken || labelPending || uncertainLabel.current) return false;
    if (review.choice.kind === 'existing')
      return labelAssignAdmitted && labelLifetime.current('library_label.assignment_list', 'library_label.assign');
    return (
      labelCreateAdmitted &&
      labelAssignAdmitted &&
      labelLifetime.current(
        'library_label.assignment_list',
        'library_label.list',
        'library_label.create',
        'library_label.assign',
      )
    );
  }

  function editLabelReview(review: SubjectLabelReview) {
    if (!isCurrentLabelReview(review)) {
      invalidateLabelReview();
      return;
    }
    setLabelReviewDraft(review.choice);
    labelReviewFocus.current =
      review.choice.kind === 'existing' ? { kind: 'existing', id: review.choice.label.id } : { kind: 'input' };
    updateLabelReview(null);
  }

  function discardLabelReview(review: SubjectLabelReview) {
    if (!isCurrentLabelReview(review)) {
      invalidateLabelReview();
      return;
    }
    setLabelReviewDraft(null);
    setLabelReviewNotice(undefined);
    labelReviewFocus.current = review.trigger;
    updateLabelReview(null);
  }

  function applyLabelReview(review: SubjectLabelReview) {
    if (!labelReviewCanApply(review)) return;
    if (subjectLabelReviewAlreadyAssigned(review, labels)) {
      setLabelReviewNotice(undefined);
      setLabelReviewDraft(review.choice);
      return;
    }
    appliedLabelReview.current = review;
    updateLabelReview(null);
    if (review.choice.kind === 'existing') {
      void writeLabel({ intent: 'assign', label: review.choice.label });
    } else {
      void writeLabel({ intent: 'create-and-assign', name: review.choice.name });
    }
  }

  function labelReviewApplyAction(review: SubjectLabelReview) {
    const button = (
      <Button
        type="button"
        variant="default"
        aria-description={
          review.choice.kind === 'proposed'
            ? m.library_subject_label_review_proposed({ name: review.choice.name })
            : review.choice.label.name
        }
        disabled={!labelReviewCanApply(review)}
        className="ui-control"
        onClick={() => applyLabelReview(review)}
        data-subject-label-review-apply
      >
        {m.library_subject_label_review_apply()}
      </Button>
    );
    return review.choice.kind === 'existing' ? (
      <Exposure operation="library_label.assign">{button}</Exposure>
    ) : (
      <Exposure operation="library_label.create">
        <Exposure operation="library_label.assign">{button}</Exposure>
      </Exposure>
    );
  }

  function labelFailure(reason: string, intent: SubjectLabelMutationInput['intent'], created: boolean) {
    if (!labelLifetime.current()) return;
    if (reason === 'restore-stale') {
      setLabelNotice('label-restore-stale');
      return;
    }
    if (reason === 'conflict') setLabelNotice(intent === 'unassign' ? 'label-unassign-conflict' : 'label-conflict');
    else if (reason === 'capacity') setLabelNotice(created ? 'label-created-capacity' : 'label-capacity');
    else if (reason === 'restore-expired') setLabelNotice('label-restore-expired');
    else if (reason === 'restore-occupied') setLabelNotice('label-restore-occupied');
    else if (reason === 'restore-capacity') setLabelNotice('label-restore-capacity');
    else if (reason === 'closed') setLabelNotice('closed');
    else setLabelNotice('unavailable');
  }

  function labelCommandAllowed(input: SubjectLabelMutationInput, operation: SubjectLabelOperationCustody) {
    return input.intent === 'unassign'
      ? labelLifetime.current('library_label.assignment_list', 'library_label.unassign')
      : input.intent === 'create-and-assign'
        ? labelLifetime.current(
            'library_label.assignment_list',
            'library_label.list',
            'library_label.create',
            'library_label.assign',
          )
        : input.intent === 'label-step' && operation.step?.kind === 'create'
          ? operation.seed === labelLifetime.seed &&
            labelLifetime.current('library_label.assignment_list', 'library_label.create')
          : labelLifetime.current('library_label.assignment_list', 'library_label.assign');
  }

  async function performLabel(command: SubjectLabelMutationInput, label?: LibraryLabelSummary | SubjectLabel) {
    if (uncertainLabel.current && command !== uncertainLabel.current.input) return;
    if (uncertainLabel.current && uncertainLabel.current.originKey !== labelCommandOrigin) return;
    if (!uncertainLabel.current && !data.csrfToken) return;
    const operation: NonNullable<typeof uncertainLabel.current> = uncertainLabel.current ?? {
      input: command,
      seed: labelLifetime.seed,
      originKey: labelCommandOrigin,
      csrfToken: data.csrfToken!,
      send: mutateSubjectLabelAction,
      ...(label ? { label } : {}),
      running: false,
    };
    let input = operation.input;
    const allowed = () => labelCommandAllowed(input, operation);
    if (!hydrated || !data.csrfToken || !allowed() || labelFlight.current || operation.running) return;
    if (!uncertainLabel.current && input.intent !== 'restore' && input.intent !== 'label-step') {
      const freshKey = (preferred: string) => {
        const key = usedLabelKeys.current.has(preferred) ? crypto.randomUUID() : preferred;
        usedLabelKeys.current.add(key);
        return key;
      };
      input = {
        ...input,
        idempotencyKey: freshKey(input.idempotencyKey),
        ...(input.intent === 'create-and-assign' && input.createKey ? { createKey: freshKey(input.createKey) } : {}),
      };
      operation.input = input;
    }
    uncertainLabel.current = operation;
    operation.running = true;
    labelFlight.current = true;
    setLabelPending(true);
    setChangedLabelName(undefined);
    setLabelNotice(undefined);
    try {
      let response: SubjectLabelMutationResult;
      while (true) {
        response =
          operation.response ??
          (await operation.send({
            data: input,
            headers: { 'X-CSRF-Token': operation.csrfToken },
          }));
        // Capture the next native operands before checking whether this UI can still advance.
        // A retired response may be retained, but never dispatches its next command automatically.
        if (!response.ok && response.reason === 'continue') {
          // A name may have been claimed since review. An existing ID needs its own explicit review.
          if (input.intent === 'create-and-assign' && response.step.kind === 'assign' && !response.step.created) {
            if (uncertainLabel.current !== operation || !labelLifetime.current() || !allowed()) return;
            uncertainLabel.current = null;
            appliedLabelReview.current = null;
            setLabelNotice('label-conflict');
            restartLabelSearch();
            return;
          }
          operation.step = response.step;
          operation.input = input = {
            intent: 'label-step',
            subjectId: response.step.subjectId,
            token: response.step.token,
          };
          operation.response = undefined;
          if (uncertainLabel.current !== operation || !labelLifetime.current() || !allowed()) return;
          continue;
        }
        break;
      }
      // Keep a dispatched native outcome even if its originating UI episode has since retired.
      operation.response =
        !response.ok &&
        (response.reason === 'unavailable' || response.reason === 'closed' || response.reason === 'signed-out')
          ? undefined
          : response;
      if (!labelLifetime.current()) return;
      if (!response.ok) {
        if (operation.response) {
          uncertainLabel.current = null;
          if (input.intent !== 'unassign' && input.intent !== 'restore') {
            const rejectedReview = appliedLabelReview.current;
            appliedLabelReview.current = null;
            if (response.reason === 'conflict') {
              setChangedLabelName(response.currentLabelName);
              updateLabelReview(null);
              setLabelReviewDraft(null);
              restartLabelSearch();
            } else if (operation.step?.created) {
              // The first command succeeded. Retain the draft but retire its pre-create choices.
              setLabelReviewDraft(null);
              setLabelChoices([]);
              setLabelNext(null);
              setLabelSearchState('idle');
              searchOrigin.current.sequence++;
              labelReviewFocus.current = { kind: 'input' };
            } else if (rejectedReview && isCurrentLabelReview(rejectedReview)) {
              setLabelReviewDraft(rejectedReview.choice);
              updateLabelReview(rejectedReview);
            } else {
              setLabelReviewDraft(null);
            }
          }
        } else if (input.intent !== 'unassign' && input.intent !== 'restore') {
          appliedLabelReview.current = null;
        }
        labelFailure(response.reason, input.intent, !!operation.step?.created);
        if (response.reason === 'conflict' && input.intent === 'unassign')
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ['subject-library', subject.id, locale] }),
            router.invalidate(),
          ]);
        return;
      }
      uncertainLabel.current = null;
      labelResultFocus.current = input.intent === 'unassign' ? 'undo' : { assignmentId: response.assignment.id };
      if (input.intent === 'unassign') {
        const removedInput = input;
        setLabelUnassignmentReview(null);
        focusLabelUnassignmentAction.current = false;
        restoreLabelUnassignmentFocus.current = false;
        labelUnassignmentTrigger.current = null;
        setLabels((current) =>
          current.filter(
            (row) =>
              row.id !== removedInput.assignmentId ||
              row.labelId !== removedInput.labelId ||
              row.revision !== removedInput.revision,
          ),
        );
        const revision = response.restoreRevision;
        if (revision === undefined) {
          setLabelNotice('unavailable');
          return;
        }
        setLabelUndo({
          labelId: removedInput.labelId,
          assignmentId: removedInput.assignmentId,
          revision,
          ...(operation.label?.name ? { removedName: operation.label.name } : {}),
        });
      } else {
        if (input.intent === 'restore') {
          restoredLabelEpisodes.current.add(labelEpisode(input.assignmentId, input.revision));
          setLabelUndo(undefined);
        } else {
          appliedLabelReview.current = null;
          updateLabelReview(null);
          setLabelReviewDraft(null);
          setLabelReviewNotice(undefined);
        }
        const applied = response.label?.name ? response.label : operation.label;
        if (applied?.name) {
          const labelId = 'labelId' in applied && typeof applied.labelId === 'string' ? applied.labelId : applied.id;
          // A fresh assignment can replace the one whose removal we could undo.
          setLabelUndo((receipt) => (receipt?.labelId === labelId ? undefined : receipt));
          setLabels((current) => [
            ...current.filter((row) =>
              input.intent === 'restore' ? row.id !== response.assignment.id : row.labelId !== labelId,
            ),
            { id: response.assignment.id, labelId, name: applied.name, revision: response.assignment.revision },
          ]);
        }
        if (input.intent !== 'restore') {
          setLabelPickerOpen(false);
          setLabelQuery('');
          setLabelNameSubmitted(false);
          latestLabelQuery.current = '';
          labelOptionRevision.current++;
          setLabelChoices([]);
        }
      }
      // Reloading a Zone remounts its personal slot and discards the exact Undo receipt.
      // A subsequent visit reads Members afresh. Refresh the active private Library views here.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['subject-library', subject.id, locale] }),
        asset
          ? queryClient.invalidateQueries({ queryKey: ['personal-assets', data.provenance?.viewer] })
          : router.invalidate(),
      ]);
    } catch {
      appliedLabelReview.current = null;
      if (labelLifetime.current()) setLabelNotice('unavailable');
    } finally {
      operation.running = false;
      if (labelLifetime.current()) {
        if (uncertainLabel.current === operation) labelResultFocus.current = 'retry';
        labelFlight.current = false;
        setLabelPending(false);
      }
    }
  }

  async function writeLabel(input: {
    intent: 'assign' | 'create-and-assign' | 'restore';
    label?: LibraryLabelSummary | SubjectLabel;
    name?: string;
    assignment?: SubjectLabel;
    revision?: number;
  }) {
    if (!labelLifetime.current()) return;
    if (input.intent === 'create-and-assign') {
      setLabelNameSubmitted(true);
      if (subjectLabelInputIssue(input.name ?? '')) return;
    }
    if (input.intent === 'assign' && (!input.label || 'labelId' in input.label)) return;
    const labelId = input.label && 'labelId' in input.label ? input.label.labelId : (input.label?.id ?? '');
    const command: SubjectLabelMutationInput =
      input.intent === 'create-and-assign'
        ? {
            intent: input.intent,
            subjectId: subject.id,
            name: input.name ?? '',
            createKey: data.labelCreateKey ?? crypto.randomUUID(),
            idempotencyKey: data.labelAssignKey ?? crypto.randomUUID(),
          }
        : input.intent === 'assign'
          ? {
              intent: 'capture-assign',
              expectedLabelRevision: input.label!.revision,
              subjectId: subject.id,
              labelId,
              idempotencyKey: data.labelAssignKey ?? crypto.randomUUID(),
            }
          : {
              intent: input.intent,
              subjectId: subject.id,
              labelId,
              assignmentId: input.assignment?.id ?? '',
              revision: input.revision ?? 0,
              idempotencyKey: labelUndoKeyFor(input.assignment?.id ?? '', input.revision ?? 0),
            };
    await performLabel(command, input.label);
  }

  function restartLabelSearch() {
    if (!labelLifetime.current('library_label.assignment_list', 'library_label.list')) return;
    searchOrigin.current.sequence++;
    setLabelSearchState('idle');
    setLabelChoices([]);
    setLabelNext(null);
    setLabelPages(firstCursorPage());
    setLabelReadReason(undefined);
    labelNameInput.current?.focus();
  }

  function submitLabelName(event: FormEvent<HTMLFormElement>) {
    if (!hydrated) return;
    event.preventDefault();
    if (!labelLifetime.current() || uncertainLabel.current) return;
    setLabelNameSubmitted(true);
    if (subjectLabelInputIssue(labelQuery)) {
      labelNameInput.current?.focus();
      return;
    }
    if (
      !labelLifetime.current('library_label.assignment_list', 'library_label.list') ||
      !labelListAdmitted ||
      labelSearchState !== 'loaded'
    )
      return;
    const choice = resolveSubjectLabelReviewChoice(labelQuery, labelChoices);
    if (!choice || (choice.kind === 'proposed' && !labelCreateAdmitted)) return;
    const active = document.activeElement;
    const trigger: SubjectLabelReviewTrigger =
      active === labelSubmitElement.current ? { kind: 'submit' } : { kind: 'input' };
    startLabelReview(choice, trigger);
  }

  async function removeLabel(review: ReviewedSubjectLabel) {
    await performLabel(
      {
        intent: 'unassign',
        subjectId: review.subjectId,
        labelId: review.labelId,
        assignmentId: review.assignmentId,
        revision: review.revision,
        idempotencyKey: data.labelRemoveKeys?.[review.assignmentId] ?? crypto.randomUUID(),
      },
      {
        id: review.assignmentId,
        labelId: review.labelId,
        name: review.labelName,
        revision: review.revision,
      },
    );
  }

  function reviewLabelRemoval(label: SubjectLabel, trigger: HTMLButtonElement | null) {
    if (
      !hydrated ||
      !data.csrfToken ||
      labelActionBlocked ||
      !labelLifetime.current('library_label.assignment_list', 'library_label.unassign')
    )
      return;
    const received = labels.find(
      (assignment) =>
        assignment.id === label.id && assignment.labelId === label.labelId && assignment.revision === label.revision,
    );
    if (!received) return;
    const review = captureSubjectLabelReview(
      asset ? collectionSubject : subject,
      locale,
      received,
      labelUnassignmentOrigin,
      labelLifetime,
    );
    if (
      !subjectLabelUnassignmentIsCurrent(review, {
        subject,
        locale,
        assignments: labels,
        originKey: labelUnassignmentOrigin,
        lifetime: labelLifetime,
      })
    )
      return;
    labelUnassignmentTrigger.current = trigger;
    restoreLabelUnassignmentFocus.current = false;
    focusLabelUnassignmentAction.current = true;
    setLabelUnassignmentReview(review);
  }

  function cancelLabelUnassignmentReview() {
    restoreLabelUnassignmentFocus.current =
      !!labelUnassignmentReview &&
      subjectLabelUnassignmentIsCurrent(labelUnassignmentReview, {
        subject,
        locale,
        assignments: labels,
        originKey: labelUnassignmentOrigin,
        lifetime: labelLifetime,
      });
    focusLabelUnassignmentAction.current = false;
    setLabelUnassignmentReview(null);
  }

  function confirmLabelUnassignment() {
    const review = labelUnassignmentReview;
    if (
      !review ||
      labelActionBlocked ||
      !data.csrfToken ||
      !subjectLabelUnassignmentIsCurrent(review, {
        subject,
        locale,
        assignments: labels,
        originKey: labelUnassignmentOrigin,
        lifetime: labelLifetime,
      })
    ) {
      setLabelUnassignmentReview(null);
      focusLabelUnassignmentAction.current = false;
      restoreLabelUnassignmentFocus.current = false;
      labelUnassignmentTrigger.current = null;
      return;
    }
    setLabelUnassignmentReview(null);
    focusLabelUnassignmentAction.current = false;
    restoreLabelUnassignmentFocus.current = false;
    labelUnassignmentTrigger.current = null;
    if (currentLabelReview && reviewedAssignment?.id === review.assignmentId) {
      updateLabelReview(null);
      setLabelReviewDraft(null);
      setLabelReviewNotice(undefined);
    }
    void removeLabel(review);
  }

  const book = bookReading(subject.type);
  const completeAdmitted = useOperation('progress_session.complete');
  const finish = useReadingAction({
    admitted: completeAdmitted,
    subject: book && data.session === 'signed-in' ? subject : null,
    editionFacts,
    current: () =>
      hydrated && entryLifetime.current('library_entry.get') && !entryFlight.current && !uncertainEntry.current,
    refresh: (saved) => {
      if (saved) {
        applyEntryResult({ result: 'saved', entry: saved });
        setSavedEntry(saved);
      }
      if (entryProvenance) refreshWorkAudience(queryClient, entryProvenance.viewer, subject.id);
      void queryClient.invalidateQueries({ queryKey: ['subject-library', subject.id, locale] });
    },
  });
  const canChooseState =
    data.session === 'signed-in' && data.entryAvailable && stateOptions.length > 0 && entryPutAdmitted;
  const readAction =
    reading &&
    (reading.kind === 'resume' ? (
      <SavedChapterLink href={reading.href} saved={reading.saved} locale={locale as Locale} />
    ) : (
      <a
        data-book-action="read"
        href={reading.href}
        onClick={reading.onClick}
        className={cn(
          primaryClass,
          'h-auto min-h-11 w-full min-w-0 py-2 text-center whitespace-normal wrap-anywhere focus-visible:ring-2 focus-visible:ring-ring',
        )}
      >
        <BookOpen aria-hidden className="size-4" />
        {reading.kind === 'contents' ? m.book_reader_contents() : m.book_subject_read()}
      </a>
    ));
  const showChooser =
    quick && data.session === 'signed-in' && (!hydrated || collectionLifetime.current('collection.list'));
  const grouped = quick && bookLayout;
  const labelAccess =
    quick &&
    data.session === 'signed-in' &&
    assignmentsAdmitted &&
    (data.labels === null ||
      labels.length > 0 ||
      labelListAdmitted ||
      !!labelUndo ||
      !!labelOperation ||
      !!labelNotice);
  const offerWish =
    hydrated && labelAccess && data.labels !== null && labelListAdmitted && !!data.csrfToken && !!data.provenance;
  const assetWish = asset && offerWish;
  const labelsInPanel = grouped && hydrated && labelAccess && !assetWish;
  const showPanel = quick && (showChooser || allowLike || labelsInPanel);
  const showingLabels = labelsInPanel && labelsOpen;
  // A guest can ask to sign in, never open a private chooser or submit a default.
  const guest = quick && data.session === 'signed-out';
  const guestPanel = guest && collectionList;
  const guestEntry = guest && entryPutAdmitted;
  const saved = data.session === 'signed-in' && data.entryAvailable && !!entry;
  const startProgress = useOperation('progress_session.create');
  const historyAvailable = useOperation('progress_session.list');
  const copies = useOperation('copy.list');
  const records = saved && historyAvailable;
  const chapter = subject.type === 'schema:Chapter';
  const progressLabel = chapter
    ? m.library_subject_chapter_progress()
    : records
      ? m.library_progress_index_list_heading()
      : m.library_subject_start_progress();
  const progressAction = (compact: boolean) =>
    (records || startProgress) && (
      <Link
        data-slot="button"
        to="/library/progress"
        search={{ subjectId: subject.id }}
        state={subjectProgressEntryLocationState(returnTo) as never}
        preload={false}
        className={
          compact
            ? cn(
                buttonVariants({ variant: reading ? 'ghost' : 'default' }),
                'relative h-auto min-h-11 min-w-11 max-w-[52%] border-0 px-3 text-center whitespace-normal focus-visible:ring-2 focus-visible:ring-ring before:absolute before:inset-y-2.5 before:start-0 before:w-px before:bg-current/25',
                reading && 'hover:bg-input/50',
              )
            : personalLinkClass
        }
        aria-description={asset ? collectionSubject.label : subject.label}
        aria-label={compact ? progressLabel : undefined}
        title={compact ? progressLabel : undefined}
      >
        {compact && <History aria-hidden className="size-4 shrink-0" />}
        <span className={compact ? 'hidden min-w-0 wrap-anywhere @[21rem]:inline' : undefined}>{progressLabel}</span>
      </Link>
    );
  const copiesLink = copies && (
    <Link
      to="/library/copies"
      search={{ subjectId: subject.id }}
      preload={false}
      className={personalLinkClass}
      aria-description={asset ? collectionSubject.label : subject.label}
    >
      {chapter ? m.library_subject_chapter_copies() : m.library_subject_your_copies()}
    </Link>
  );
  const shelfLinks = (data.session === 'signed-in' || allowLike) && (records || startProgress || copies) && (
    <nav
      data-library-subject-links
      aria-label={m.library_subject_more_options()}
      className="flex min-w-0 max-w-full flex-wrap items-stretch gap-2 empty:hidden max-sm:w-full"
    >
      {progressAction(false)}
      {copiesLink}
    </nav>
  );
  const publicCollectionList = (inline: boolean, current: () => boolean) => (
    <>
      {data.publicCollections !== null || data.publicCollectionsCount ? (
        <Exposure operation="subject_collection.list">
          <PublicCollectionsPanel
            subjectId={subject.id}
            inline={inline}
            addedId={memberResult === 'added' && chooserTarget?.visibility === 'public' ? chooserTarget.id : null}
            key={`${subject.id}:${locale}`}
            locale={locale}
            collections={data.publicCollections}
            next={data.publicCollectionsNext}
            count={data.publicCollectionsCount ?? publicCountOf(undefined)}
            current={current}
            readPage={readPublicPage}
          />
        </Exposure>
      ) : null}
    </>
  );
  const publicCollections = publicCollectionList(!!showPanel, () => true);
  const openCollections = useSecondaryAction((button) => {
    if (!panelOpen && !button.disabled) button.click();
  }, !showPanel);
  const collectionsTitle =
    subject.type === 'schema:MusicRecording' || subject.type === 'schema:MusicComposition'
      ? m.library_subject_music_collections()
      : m.library_subject_add_collection();
  const collectionsTrigger = (
    <Button
      {...(showPanel ? openCollections : {})}
      aria-keyshortcuts={showPanel ? 'Shift+F10' : undefined}
      data-library-sign-in={guestPanel ? 'collection' : undefined}
      data-add-to-collection={showChooser ? '' : undefined}
      data-subject-label-access={labelsInPanel ? '' : undefined}
      data-book-action={bookLayout ? 'collection' : undefined}
      type="button"
      variant={watch ? 'ghost' : 'outline'}
      className={cn(
        'h-auto min-w-0 justify-center px-3 py-2 text-center whitespace-normal',
        watch
          ? 'ui-control min-h-10 gap-1.5 rounded-full bg-muted'
          : ['min-h-11 gap-2 border-border bg-background', bookLayout && 'w-full'],
      )}
    >
      <Folders aria-hidden className="size-4" />
      <span className="min-w-0 wrap-anywhere">{watch ? m.video_watch_save() : collectionsTitle}</span>
    </Button>
  );
  function leaveLabels() {
    setLabelsOpen(false);
    // A dismissal keeps the draft and any dispatched command. A new search needs an explicit opening.
    setLabelPickerOpen(false);
    if (currentLabelReview) {
      updateLabelReview(null);
      setLabelReviewDraft(null);
      setLabelReviewNotice(undefined);
    }
    if (currentLabelUnassignmentReview) setLabelUnassignmentReview(null);
  }

  const labelTitle = (
    <>
      {m.library_labels_heading()}
      {offerWish && <> · {m.library_wishlist()}</>}
    </>
  );
  // The shared Menu unmounts its content on dismissal. Keep Wish list setup and retry with this reader.
  const wishControl = offerWish && data.provenance && (
    <WishList
      host={assetWish ? undefined : wishHost}
      locale={locale}
      viewer={data.provenance.viewer}
      choice={{
        subjectId: subject.id,
        subjectType: subject.type,
        assignments: labels,
        panel: assetWish
          ? {
              onOpenChange: (open) => {
                if (open) leaveLabels();
                setAssetPanelOpen(open);
              },
              render: (wish, assignmentId) => (
                <div className="max-h-[70dvh] min-w-0 space-y-2 overflow-y-auto p-1 text-sm wrap-anywhere sm:w-96">
                  <p className="text-base font-semibold">{collectionSubject.label}</p>
                  {renderLabelControls(wish, assignmentId)}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {manageLabels}
                    <a
                      className="ui-control-sm inline-flex items-center text-destination hover:underline"
                      href={assetShelfHref(locale)}
                    >
                      {m.library_asset_library()}
                    </a>
                  </div>
                </div>
              ),
            }
          : undefined,
        blocked: !data.csrfToken || labelActionBlocked || labelPickerOpen || !!currentLabelUnassignmentReview,
        add: (label) => {
          if (labelLifetime.current('library_label.assignment_list', 'library_label.list', 'library_label.assign'))
            void writeLabel({ intent: 'assign', label });
        },
        remove: reviewLabelRemoval,
      }}
    />
  );
  const manageLabels = hydrated && labelListAdmitted && (
    <Link
      to="/library/labels"
      preload={false}
      className="ui-control-sm inline-flex items-center gap-1 font-medium text-destination hover:underline"
    >
      {m.library_labels_manage()}
      <ChevronRight aria-hidden className="size-4 rtl:rotate-180" />
    </Link>
  );
  const entryScope =
    !saveOnly && (entry || uncertainEntry.current) ? entryTargetScope(subject, editionFacts) : undefined;
  const scopeNote = entryScope ? (
    <p className="mb-1 w-full text-sm text-muted-foreground wrap-anywhere">
      <bdi>{entryScope}</bdi>
    </p>
  ) : null;
  const memberInput = uncertainMember.current?.input;
  const memberRetry =
    hydrated &&
    !memberPending &&
    memberInput?.subjectId === subject.id &&
    memberInput.expectedReader === data.provenance?.viewer &&
    collectionLifetime.current('collection.list', 'collection_member.create')
      ? memberInput
      : null;
  const outsideReceipt =
    !panelOpen && memberResult === 'added' && collectionLifetime.current('collection.list') ? chooserTarget : null;
  const collectionPanel = (like: ReactNode, onOpenChange?: (open: boolean) => void) => (
    <Menu
      title={collectionsTitle}
      closeOnNavigation
      navigationAddress={currentHref}
      onOpenChange={(open) => {
        onOpenChange?.(open);
        setPanelOpen(open);
        // Keep the focused field mounted through dismissal so Menu can return focus to its trigger.
        if (open && labelsOpen) leaveLabels();
        if (!open) {
          pickerVisit.current++;
          setCollectionsLoaded(false);
          setCollections(null);
          setCollectionsNext(null);
          setCollectionsProblem(null);
          if (!uncertainMember.current && memberResult !== 'added') {
            setChooserTarget(null);
            chooserTargetRef.current = null;
            setMemberResult(undefined);
          }
        }
      }}
      trigger={collectionsTrigger}
      content={
        <div className="max-h-[70dvh] w-full min-w-0 overflow-y-auto px-1 py-1 text-sm wrap-anywhere sm:w-96 sm:py-0">
          <p className="mb-1 text-base font-semibold">{collectionSubject.label}</p>
          <div hidden={showingLabels}>{like}</div>
          {labelsInPanel && (
            <>
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2">
                <Button
                  data-subject-private-tools
                  type="button"
                  variant="ghost"
                  aria-expanded={showingLabels}
                  className={cn(
                    'ui-control h-auto min-h-11 min-w-0 justify-start gap-2 px-1 text-start whitespace-normal',
                    !showingLabels && 'w-full text-base',
                  )}
                  onClick={() => (showingLabels ? leaveLabels() : setLabelsOpen(true))}
                >
                  {showingLabels ? <ChevronLeft aria-hidden className="rtl:rotate-180" /> : <LockKeyhole aria-hidden />}
                  {showingLabels ? m.library_menu_back() : labelTitle}
                  {!showingLabels && (labelPending || labelRetryCurrent || labelUndo) && (
                    <span className="ms-auto text-xs text-muted-foreground">
                      {labelPending
                        ? m.library_collection_save_pending()
                        : labelRetryCurrent
                          ? m.library_selection_retry()
                          : m.library_subject_label_undo()}
                    </span>
                  )}
                  {!showingLabels && <ChevronRight aria-hidden className="ms-auto rtl:rotate-180" />}
                </Button>
                {showingLabels && manageLabels}
              </div>
              {showingLabels && renderLabelControls()}
            </>
          )}
          <div hidden={showingLabels}>
            {showChooser && (
              <Exposure operation="collection.list">
                <CollectionChooserPanel
                  createAction={
                    <Exposure operation="collection.create">
                      <a
                        href={`/${encodeURIComponent(locale)}/collections/new`}
                        data-menu-navigation-selection
                        aria-disabled={memberPending || !!uncertainMember.current || undefined}
                        onClick={(event) => {
                          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
                            return;
                          if (memberPending || uncertainMember.current) {
                            event.preventDefault();
                            return;
                          }
                          if (!hydrated || !memberCreateAdmitted || !data.csrfToken) return;
                          event.preventDefault();
                          if (
                            !collectionLifetime.current(
                              'collection.list',
                              'collection.create',
                              'collection_member.create',
                            )
                          )
                            return;
                          dismissMenuForNavigation(event.currentTarget);
                          setCreatingCollection(true);
                        }}
                        className="flex min-h-11 items-center gap-1 px-1 font-medium text-primary"
                      >
                        <Plus aria-hidden className="size-4" />
                        {m.library_collection_new()}
                      </a>
                    </Exposure>
                  }
                  visit={collectionVisit}
                  subject={collectionSubject}
                  locale={locale}
                  action={action}
                  readerHref={returnTo}
                  csrfToken={data.csrfToken}
                  admitted={memberCreateAdmitted}
                  hydrated={hydrated}
                  loaded={collectionsLoaded}
                  collections={collections}
                  next={collectionsNext}
                  problem={collectionsProblem}
                  pending={memberPending}
                  retry={uncertainMember.current && !memberPending ? retryMember : undefined}
                  addedId={memberResult === 'added' ? (chooserTarget?.id ?? null) : null}
                  receipt={chooserTarget}
                  publicRows={data.publicCollections}
                  destinationChanged={memberResult === 'destination-changed'}
                  notice={
                    memberRetry && memberResult === 'unavailable'
                      ? null
                      : memberResult && memberResult !== 'added'
                        ? resultText
                        : null
                  }
                  current={() => panelOpen && collectionLifetime.current('collection.list')}
                  readPage={readChooserPage}
                  onSelect={(target) => {
                    if (uncertainMember.current) return;
                    setMemberResult(undefined);
                    chooserTargetRef.current = target;
                    setChooserTarget(target);
                  }}
                  onConfirm={(collectionId) => void addToCollection(collectionId)}
                />
              </Exposure>
            )}
            <div
              data-slot="subject-library-options"
              className="mt-2 grid min-w-0 border-t pt-2 empty:hidden sm:mt-0 sm:pt-0"
            >
              {publicCollections}
              {watch ? (
                <>
                  {manageLink}
                  {shelfLinks}
                </>
              ) : (
                canChooseState && copiesLink
              )}
            </div>
          </div>
        </div>
      }
    />
  );

  function openManagement() {
    if (!quick || !entryLifetime.current('library_entry.get') || entryFlight.current || uncertainEntry.current) return;
    void router.navigate({
      to: '/library/entries/$subjectId',
      params: { subjectId: subject.id },
      state: { librarySubjectReturnTo: returnTo },
    });
  }

  const needsRefresh =
    !!(entryConflict && !entryConflict.hasAcceptedBasis) || removalConflictObservation.current !== null;
  const manageLink = (quick || editionReview) && data.session === 'signed-in' && data.entryAvailable && (
    <Link
      to="/library/entries/$subjectId"
      params={{ subjectId: subject.id }}
      state={{ librarySubjectReturnTo: returnTo }}
      className="inline-flex min-h-10 items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline"
    >
      <Settings2 aria-hidden="true" className="size-4" />
      {libraryEntryTitle(subject.type, locale)}
    </Link>
  );
  const showBookPrivacy = (current: () => boolean, close: () => void) => (
    <Suspense fallback={<p role="status">{m.save_to_rezics_loading()}</p>}>
      <BookPrivacy
        subject={subject}
        locale={locale}
        allowLike={!!allowLike}
        publicCollections={publicCollectionList(true, current)}
        current={current}
        close={close}
      />
    </Suspense>
  );
  // A reader may still withdraw other records when this visit has no editable status menu.
  const separatePrivacy = book &&
    (!quick || !canChooseState) &&
    hydrated &&
    data.session === 'signed-in' &&
    entryLifetime.current('library_entry.get') && (
      <>
        <Button
          ref={privacyOpener}
          type="button"
          variant="outline"
          className="ui-control h-auto max-w-full whitespace-normal"
          aria-haspopup="dialog"
          onClick={() => setPrivacyOpen(true)}
        >
          {m.reading_finish_review()}
        </Button>
        <ResponsiveDialog
          open={privacyOpen}
          onOpenChange={setPrivacyOpen}
          title={m.reading_finish_review()}
          description={[subject.label, entryTargetScope(subject, editionFacts)].filter(Boolean).join(' · ')}
          closeLabel={m.library_entry_reading_close()}
          finalFocus={() => privacyOpener.current ?? false}
          className="sm:max-w-lg"
        >
          {privacyOpen && (
            <div className="grid min-w-0 gap-3 pb-2 text-sm">
              {entry?.audience && (
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  <span>
                    {entryStateLabel} · {audienceLabel(entry.audience)}
                  </span>
                  {manageLink}
                </div>
              )}
              {showBookPrivacy(
                () => entryLifetime.current('library_entry.get'),
                () => setPrivacyOpen(false),
              )}
            </div>
          )}
        </ResponsiveDialog>
      </>
    );
  const stateControl = (locked: boolean) =>
    canChooseState ? (
      <Exposure operation="library_entry.put">
        <form
          method="get"
          action={action}
          onSubmit={(event) => event.preventDefault()}
          className={bookLayout ? 'min-w-0 w-full' : 'flex min-w-0 max-w-full flex-wrap items-center gap-2'}
        >
          {scopeNote}
          <input type="hidden" name="subjectId" value={subject.id} />
          {entry ? <input type="hidden" name="revision" value={entry.revision} /> : null}
          {typeof entry?.incarnationId === 'string' ? (
            <input type="hidden" name="incarnationId" value={entry.incarnationId} />
          ) : null}
          <SubjectEntryStateReview
            subject={subject}
            entry={entry}
            receivedLabel={entryStateLabel}
            targetScope={entryScope}
            bookLayout={bookLayout}
            withReader={!!reading}
            progressAction={grouped && progressAction(true)}
            stateOptions={stateOptions}
            mode={managing ? 'manage' : saveOnly ? 'save' : 'quick'}
            locale={locale}
            {...(quick ? { onManage: openManagement, pickerKey: entryPickerKey } : {})}
            originKey={entryReviewOrigin}
            lifetime={entryLifetime}
            disabled={
              !hydrated ||
              !data.csrfToken ||
              !entryPutAdmitted ||
              locked ||
              !!removalReview ||
              !!uncertainRestore.current ||
              needsRefresh
            }
            busy={pending}
            uncertain={uncertainEntry.current !== null}
            conflict={entryConflict}
            onReading={finish?.start}
            privacy={quick && book ? showBookPrivacy : undefined}
            onSave={saveReviewedEntry}
            onDismissConflict={() => {
              setEntryConflict(null);
              setActionResult(undefined);
            }}
          />
        </form>
      </Exposure>
    ) : null;
  if (editionReview && !pending && data.entryAvailable && data.session === 'signed-in' && onRecheck) {
    if (uncertainEntry.current || needsRefresh) return <EditionReadRetry onRecheck={onRecheck} />;
    if (entry)
      return (
        <>
          <EditionReceipt entry={entry} stateLabel={entryStateLabel} locale={locale} manage={manageLink} />
          {finish && (
            <Button
              type="button"
              variant="outline"
              className="ui-control h-auto whitespace-normal"
              onClick={(event) => finish.start(event.currentTarget)}
            >
              {m.reading_finish_action()}
            </Button>
          )}
          {finish?.dialog}
          {separatePrivacy}
        </>
      );
  }
  const feedback = (
    <>
      {savedState && (
        <div
          data-slot="book-library-save-result"
          className="flex flex-wrap items-center justify-center gap-x-2 text-sm"
        >
          <p role="status" className="text-sm text-muted-foreground wrap-anywhere">
            <span>{m.library_subject_state_saved({ state: savedState.label.text })}</span>
            {savedEntry?.audience && <span className="whitespace-nowrap"> · {audienceLabel(savedEntry.audience)}</span>}
          </p>
          {quick && (
            <Exposure operation="library_entry.list">
              <a
                className="ui-touch-target inline-flex items-center font-medium text-destination underline underline-offset-4"
                href={gameShelfType(subject.type) ? shelfHref(locale, { type: subject.type }) : `/${locale}/library`}
              >
                {gameShelfType(subject.type) ? m.library_playlog() : m.library_history_open_library()}
              </a>
            </Exposure>
          )}
        </div>
      )}
      {savedState?.role === 'dropped' && (subject.type === 'schema:Book' || subject.type === 'bf:Instance') && (
        <ReadingFeedbackAction subjectId={subject.id} title={subject.label} />
      )}
      {result === 'conflict' && (
        <div role="alert" className="space-y-1 text-sm">
          <p>{needsRefresh ? m.library_entry_management_stale() : m.library_conflict()}</p>
          {quick && canChooseState && needsRefresh ? manageLink : null}
          {!quick && needsRefresh && (
            <Button type="button" variant="outline" onClick={() => void router.invalidate()}>
              {m.library_entry_management_refresh()}
            </Button>
          )}
        </div>
      )}
      {hydrated &&
      !pending &&
      uncertainEntry.current &&
      entryLifetime.current(
        'library_entry.get',
        uncertainEntry.current.input.action === 'clear' ? 'library_entry.delete' : 'library_entry.put',
      ) &&
      (uncertainEntry.current.input.action === 'clear' ? entryDeleteAdmitted : entryPutAdmitted) ? (
        <div className="grid min-w-0 basis-full justify-items-start gap-2 text-sm wrap-anywhere">
          {uncertainEntry.current.review ? (
            <p role="alert">
              {m.library_entry_review_proposed()} · <bdi>{uncertainEntry.current.review.stateLabel}</bdi>
              {' · '}
              {audienceLabel(uncertainEntry.current.review.audience)}
            </p>
          ) : null}
          <Button
            className="ui-control h-auto max-w-full whitespace-normal"
            type="button"
            variant="outline"
            data-entry-state-retry={uncertainEntry.current.input.action === 'save' ? true : undefined}
            data-entry-removal-retry={uncertainEntry.current.input.action === 'clear' ? true : undefined}
            disabled={pending}
            onClick={() => {
              const original = uncertainEntry.current;
              if (
                original &&
                entryLifetime.current(
                  'library_entry.get',
                  original.input.action === 'clear' ? 'library_entry.delete' : 'library_entry.put',
                ) &&
                (original.input.action === 'clear' ? entryDeleteAdmitted : entryPutAdmitted)
              )
                void writeEntry(original.input, original.previous);
            }}
          >
            {uncertainEntry.current.input.action === 'save'
              ? m.library_entry_review_retry()
              : m.library_entry_removal_retry()}
          </Button>
        </div>
      ) : null}
    </>
  );
  const statusTransfer =
    hydrated &&
    managing &&
    !pending &&
    !removalReview &&
    !entryConflict &&
    !uncertainEntry.current &&
    !uncertainRestore.current &&
    removalConflictObservation.current === null &&
    data.session === 'signed-in' &&
    data.entryAvailable &&
    entry &&
    entryProvenance ? (
      <ReadingStatusTransfer
        key={entryReviewOrigin}
        subject={subject}
        entry={entry}
        choices={stateOptions}
        lifetime={entryLifetime}
      />
    ) : null;
  const undoReceipt = uncertainRestore.current?.input ?? entryUndo;
  const renderEditor = (locked: boolean) => (
    <section className="min-w-0 space-y-4 border-t pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="text-lg font-semibold">{m.library_entry_management_current()}</h2>
        {entry?.updatedAt && Number.isFinite(Date.parse(entry.updatedAt)) && (
          <p className="text-sm text-muted-foreground">
            {m.library_entry_management_updated()}{' '}
            <RelativeTime value={entry.updatedAt} locale={locale} timeZone="UTC" />
          </p>
        )}
      </div>
      {!canChooseState && scopeNote}
      <p className="font-medium wrap-anywhere" data-library-entry-state="">
        {entry ? entryStateLabel : m.library_entry_management_empty()}
      </p>
      {stateControl(locked)}
      {feedback}
    </section>
  );
  const otherActions = (
    <section className="min-w-0 space-y-3 border-t pt-6 [&:has(>h2:only-child)]:hidden">
      <h2 className="text-lg font-semibold">{m.library_entry_management_other()}</h2>
      {shelfLinks}
      {statusTransfer}
      {entry && entryDeleteAdmitted && (
        <Button
          className={cn('ui-control text-destructive hover:text-destructive', removalReview && 'hidden')}
          type="button"
          variant="outline"
          data-entry-removal-trigger
          disabled={
            !hydrated ||
            !data.csrfToken ||
            pending ||
            !!uncertainEntry.current ||
            !!uncertainRestore.current ||
            !!removalReview ||
            !!entryConflict ||
            needsRefresh
          }
          onClick={openEntryRemovalReview}
        >
          <Trash2 aria-hidden="true" className="size-4" />
          {m.library_entry_management_remove()}
        </Button>
      )}
      {removalReview ? (
        <Exposure operation="library_entry.delete">
          <SubjectEntryRemovalReview
            review={removalReview}
            valid={entryRemovalReviewMatches(removalReview, {
              subject,
              entry,
              originKey: entryReviewOrigin,
              lifetime: entryLifetime,
            })}
            busy={pending || uncertainEntry.current !== null}
            onConfirm={confirmEntryRemoval}
            onKeep={keepEntryFromRemovalReview}
          />
        </Exposure>
      ) : null}
    </section>
  );
  return (
    <section
      ref={slotSection}
      aria-label={m.library_subject_heading()}
      className={
        managing
          ? 'grid min-w-0 grid-cols-1 gap-7'
          : watch
            ? 'flex min-w-0 max-w-full flex-wrap items-center gap-2'
            : bookLayout
              ? 'grid min-w-0 w-full gap-3'
              : 'flex min-w-0 max-w-full flex-wrap items-center gap-2 max-sm:w-full'
      }
    >
      {undoReceipt && data.entryAvailable ? (
        <div
          onSubmit={(event) => {
            if (!hydrated) return;
            event.preventDefault();
            if (undoReceipt.subjectId === subject.id) void restoreEntry(undoReceipt);
          }}
        >
          <fieldset disabled={pending || (!data.csrfToken && !uncertainRestore.current)}>
            <EntryUndoForm
              undo={undoReceipt}
              locale={locale}
              csrfToken={uncertainRestore.current?.headers.get('x-csrf-token') ?? data.csrfToken}
              retry={!!uncertainRestore.current}
              returnTo={returnTo}
            />
          </fieldset>
        </div>
      ) : null}
      {data.restore ? <EntryRestoreFeedback restore={data.restore} locale={locale} /> : null}
      {managing && entry && entryDeleteAdmitted && data.session === 'signed-in' && data.csrfToken ? (
        <noscript>
          <NativeDisclosure label={m.library_entry_management_remove()}>
            <p>{m.library_entry_removal_scope()}</p>
            <EntryRemoveForm
              subjectId={subject.id}
              revision={entry.revision}
              {...(entry.incarnationId === undefined ? {} : { incarnationId: entry.incarnationId })}
              idempotencyKey={removeKey}
              locale={locale}
              csrfToken={data.csrfToken}
              returnTo={returnTo}
            />
          </NativeDisclosure>
        </noscript>
      ) : null}
      {managing ? (
        data.session === 'signed-in' && data.entryAvailable ? (
          hydrated &&
          entry &&
          entryProvenance &&
          entryHistoryAdmissions.list &&
          entryLifetime.current('library_entry.get', 'library_entry_state_history.list') ? (
            <EntryStateHistory
              key={entryReviewOrigin}
              locale={locale}
              renderEditor={renderEditor}
              currentEntryActions={otherActions}
              entry={entry}
              stateOptions={stateOptions}
              provenance={entryProvenance}
              lifetime={entryLifetime}
              canReview={entryHistoryAdmissions.review && !needsRefresh}
              canRestore={
                entryHistoryAdmissions.restore &&
                !pending &&
                !uncertainEntry.current &&
                !uncertainRestore.current &&
                !removalReview &&
                !entryConflict &&
                !needsRefresh
              }
              canReceiveCurrent={() =>
                !entryFlight.current &&
                !uncertainEntry.current &&
                !uncertainRestore.current &&
                !removalReview &&
                !entryConflict &&
                !needsRefresh
              }
              onReadback={(current) => {
                if (!entryLifetime.current('library_entry.get', 'library_entry_state_history.list')) return;
                setEntry(current);
                refreshWorkAudience(queryClient, entryProvenance.viewer, subject.id);
                setSavedEntry(undefined);
                setActionResult(undefined);
                void queryClient.invalidateQueries({ queryKey: ['subject-library', subject.id, locale] });
                setEntryStateLabel(
                  stateOptions.find(({ id }) => id === current.state)?.label.text ?? m.library_other(),
                );
                setEntryConflict(null);
              }}
              onRefresh={() => void router.invalidate()}
            />
          ) : (
            <>
              {renderEditor(false)}
              {otherActions}
            </>
          )
        ) : (
          <p role="status">{m.library_subject_unavailable()}</p>
        )
      ) : (
        <div
          data-slot="library-primary-actions"
          className={bookLayout && !watch ? 'grid min-w-0 grid-cols-1 items-start gap-2 empty:hidden' : 'contents'}
        >
          {watch ? (
            allowLike ? (
              <LikeAction target={{ kind: 'subject', id: subject.id }} inline />
            ) : guest ? (
              <AccountActionDialog
                returnTo={returnTo}
                action={{ label: m.reaction_like(), target: subject.label }}
                trigger={
                  <Button
                    type="button"
                    variant="ghost"
                    className="ui-control h-auto min-h-10 min-w-0 max-w-full gap-1.5 rounded-full bg-muted px-3 whitespace-normal"
                  >
                    <HeartIcon aria-hidden className="size-4" />
                    {m.reaction_like()}
                  </Button>
                }
              />
            ) : null
          ) : (
            <div
              className={
                reading && (guestEntry || canChooseState) ? 'grid min-w-0 grid-cols-1 rounded-3xl bg-muted' : 'contents'
              }
            >
              {readAction}
              {guestEntry ? (
                <SubjectEntryTrigger
                  bookLayout={bookLayout}
                  withReader={!!reading}
                  guest={{
                    returnTo: editionFacts ? `${action}?slot=save` : returnTo,
                    target: subject.label,
                    type: subject.type,
                    editionFacts,
                  }}
                />
              ) : (
                stateControl(false)
              )}
            </div>
          )}
          {!watch && !canChooseState && saved && (
            <div data-library-entry className="grid min-w-0 justify-items-center gap-1">
              {scopeNote}
              <span data-library-entry-state className="min-w-0 wrap-anywhere">
                {entryStateLabel}
              </span>
              {manageLink}
            </div>
          )}
          {feedback}
          {assetWish && wishControl}
          {asset && guest && assignmentsAdmitted && labelListAdmitted && (
            <AccountActionDialog
              returnTo={returnTo}
              action={{ label: m.library_wishlist(), target: collectionSubject.label }}
              trigger={
                <Button type="button" variant="outline" className="h-auto min-h-11 min-w-0 w-full whitespace-normal">
                  <ListTodo aria-hidden className="size-4" />
                  {m.library_wishlist()}
                </Button>
              }
            />
          )}
          {quick && !watch && !canChooseState && shelfLinks}
          {watch && !showPanel && (
            <>
              {manageLink}
              {shelfLinks}
            </>
          )}
          {quick && !watch && canChooseState && !showPanel && copiesLink}
          {showPanel ? (
            allowLike && !watch ? (
              <LikeAction target={{ kind: 'subject', id: subject.id }} collectionPanel={collectionPanel} />
            ) : (
              collectionPanel(null)
            )
          ) : guestPanel ? (
            <AccountActionDialog
              returnTo={returnTo}
              action={{ label: m.library_subject_sign_in(), target: subject.label }}
              trigger={collectionsTrigger}
            />
          ) : null}
        </div>
      )}
      {finish?.dialog}
      {creatingCollection && showChooser && data.csrfToken && (
        <Exposure operation="collection.create">
          <SubjectCollectionCreation
            csrfToken={data.csrfToken}
            title={subject.label}
            onReturn={(created) => {
              setCreatingCollection(false);
              if (!collectionLifetime.current('collection.list')) return;
              if (created) {
                chooserTargetRef.current = created;
                setChooserTarget(created);
                setMemberResult(undefined);
              }
              slotSection.current?.querySelector<HTMLButtonElement>('[data-add-to-collection]')?.click();
            }}
          />
        </Exposure>
      )}
      {outsideReceipt ? (
        <CollectionReceipt
          addedId={outsideReceipt.id}
          receipt={outsideReceipt}
          locale={locale}
          subjectId={subject.id}
          receiptStatus={memberReceipt}
        />
      ) : null}
      {!panelOpen && memberRetry?.collectionId ? (
        <div className="grid min-w-0 basis-full justify-items-start gap-2 text-sm wrap-anywhere">
          <p id={memberRetryMessageId} role="alert" className="grid gap-1">
            <bdi>{collectionSubject.label}</bdi>
            <span className="font-medium">
              <bdi>
                {chooserTarget?.id === memberRetry.collectionId
                  ? (chooserTarget.distinction ?? chooserTarget.title)
                  : shortenIdentifier(memberRetry.collectionId)}
              </bdi>
              {memberRetry.expectedVisibility && <> · {visibilityLabel(memberRetry.expectedVisibility)}</>}
            </span>
            {m.library_subject_add_unconfirmed()}
          </p>
          <Button
            className="ui-control h-auto max-w-full whitespace-normal"
            type="button"
            variant="outline"
            ref={memberRetryButton}
            aria-describedby={memberRetryMessageId}
            onClick={(event) => {
              memberRetryFocus.current = event.currentTarget === document.activeElement;
              retryMember();
            }}
          >
            {m.library_subject_retry_add()}
          </Button>
        </div>
      ) : null}

      {separatePrivacy}
      {quick && !showPanel && publicCollections}
      {!assetWish && wishControl}
      {quick && !assetWish && data.session === 'signed-in' && (!hydrated || (!grouped && labelAccess)) && (
        <Exposure operation="library_label.assignment_list" documentAdmitted={documentLabelOperations}>
          <details
            data-subject-label-disclosure
            className="min-w-0 basis-full"
            open={!!data.labelResult || !!data.labelUndo}
          >
            <NativeDisclosureSummary className="ui-control flex items-center gap-2 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <LockKeyhole aria-hidden className="size-4 shrink-0" />
                {labelTitle}
              </span>
            </NativeDisclosureSummary>
            {manageLabels}
            {renderLabelControls()}
          </details>
        </Exposure>
      )}
      {entryRemovalMessage ? (
        <p role="status" aria-live="polite" className="basis-full text-sm text-muted-foreground">
          {entryRemovalMessage}
        </p>
      ) : null}
      {!savedState &&
      !entryRemovalMessage &&
      !outsideReceipt &&
      !(panelOpen && memberResult) &&
      !(memberRetry && memberResult === 'unavailable') &&
      resultText &&
      result !== 'cleared' &&
      result !== 'conflict' ? (
        <p role="alert" className="basis-full text-sm text-muted-foreground">
          {resultText}
        </p>
      ) : null}
      {removalNoticeText ? (
        <p role="status" aria-live="polite" className="basis-full text-sm text-muted-foreground">
          {removalNoticeText}
        </p>
      ) : null}
      {restoreMessage ? (
        <p role="status" className="basis-full text-sm text-muted-foreground">
          {restoreMessage}
        </p>
      ) : null}
    </section>
  );

  function renderLabelControls(wish?: ReactNode, wishAssignment?: string) {
    if (data.labels === null)
      return (
        <p role="alert" className="text-sm text-muted-foreground">
          {m.library_subject_label_unavailable()}
        </p>
      );
    const remaining = wishAssignment ? labels.filter(({ id }) => id !== wishAssignment) : labels;
    return (
      <div ref={labelSection} data-subject-labels className="min-w-0 max-w-full space-y-2 pb-1">
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <LockKeyhole aria-hidden className="size-4 shrink-0" />
          {m.library_labels_private()}
        </p>
        <SubjectLabelUnassignmentReview
          review={currentLabelUnassignmentReview}
          canConfirm={!!currentLabelUnassignmentReview && hydrated && !!data.csrfToken && !labelActionBlocked}
          actionRef={labelUnassignmentAction}
          onConfirm={confirmLabelUnassignment}
          onCancel={cancelLabelUnassignmentReview}
        />
        {labelWritePendingElsewhere ? (
          <p role="status" data-subject-label-pending-origin className="text-sm text-muted-foreground">
            {m.library_subject_label_pending_origin()}
          </p>
        ) : null}
        {labelRetryCurrent && labelPending ? (
          <p role="status" className="text-sm text-muted-foreground">
            {m.library_collection_save_pending()}
          </p>
        ) : labelRetryCurrent && labelNotice === 'unavailable' ? (
          <p id={labelRetryMessageId} role="alert" className="text-sm wrap-anywhere text-muted-foreground">
            {labelOperation.step?.created
              ? m.library_subject_label_steps_assignment_unknown({ name: labelOperation.step.name })
              : m.library_subject_label_steps_retry()}
          </p>
        ) : labelNotice === 'label-created-capacity' ? (
          <>
            <p role="status" className="text-sm text-muted-foreground">
              {m.library_subject_label_steps_created()}
            </p>
            <SubjectLabelNotice result="label-capacity" />
          </>
        ) : (
          <>
            <SubjectLabelNotice {...(labelNotice !== undefined ? { result: labelNotice } : {})} />
            {labelNotice === 'label-conflict' && changedLabelName && (
              <p className="text-sm wrap-anywhere">{m.library_labels_current_name({ name: changedLabelName })}</p>
            )}
          </>
        )}
        {labelRetryCurrent && !labelPending ? (
          <Button
            type="button"
            variant="outline"
            data-subject-label-retry
            className={labelButtonClass}
            aria-describedby={labelNotice === 'unavailable' ? labelRetryMessageId : undefined}
            onClick={() => {
              if (labelRetryCurrent && uncertainLabel.current === labelOperation)
                void performLabel(labelOperation.input);
            }}
          >
            {m.library_subject_label_retry_original()}
          </Button>
        ) : null}
        {labelUndo ? (
          <form
            data-label-undo
            method="post"
            action={action}
            className="flex flex-wrap items-center gap-2 text-sm"
            onSubmit={(event) => {
              if (!hydrated) return;
              event.preventDefault();
              if (!labelLifetime.current()) return;
              void writeLabel({
                intent: 'restore',
                label: { id: labelUndo.labelId, name: labelUndo.removedName ?? '', revision: 1 },
                assignment: {
                  id: labelUndo.assignmentId,
                  labelId: labelUndo.labelId,
                  name: '',
                  revision: labelUndo.revision,
                },
                revision: labelUndo.revision,
              });
            }}
          >
            <input type="hidden" name="intent" value="restore" />
            <input type="hidden" name="subjectId" value={subject.id} />
            <input type="hidden" name="labelId" value={labelUndo.labelId} />
            <input type="hidden" name="assignmentId" value={labelUndo.assignmentId} />
            <input
              type="hidden"
              name="idempotencyKey"
              value={labelUndoKeyFor(labelUndo.assignmentId, labelUndo.revision)}
            />
            <input type="hidden" name="revision" value={labelUndo.revision} />
            <input type="hidden" name="csrf_token" value={data.csrfToken ?? ''} />
            <span id={labelUndoStatusId} role="status" aria-live="polite" className="min-w-0 wrap-anywhere">
              {labelUndo.removedName
                ? m.library_subject_label_removed({ name: labelUndo.removedName })
                : m.library_subject_label_removed_status()}
            </span>
            <Button
              type="submit"
              variant="outline"
              disabled={!data.csrfToken || labelActionBlocked || (hydrated && !labelAssignAdmitted)}
              aria-describedby={labelUndoStatusId}
              className="ui-control"
            >
              {m.library_subject_label_undo()}
            </Button>
          </form>
        ) : null}
        <div className="min-w-0 space-y-2">
          {wish ?? (offerWish && <div ref={setWishHost} className="min-w-0 max-w-full empty:hidden" />)}
          {(!hydrated || labelAssignAdmitted) && (
            <Exposure
              operation="library_label.list"
              documentAdmitted={documentPickerAdmitted ? documentLabelOperations : []}
            >
              <details
                data-subject-label-picker-details
                hidden={!!labelOperation}
                open={labelPickerOpen}
                onToggle={(event) => {
                  if (hydrated && !labelLifetime.current()) return;
                  const open = event.currentTarget.open;
                  if (!open) {
                    setLabelNameSubmitted(false);
                    invalidateLabelReview();
                  }
                  if (searchOrigin.current.open !== open)
                    searchOrigin.current = {
                      ...searchOrigin.current,
                      open,
                      sequence: searchOrigin.current.sequence + 1,
                    };
                  setLabelPickerOpen(open);
                }}
                className="min-w-0 max-w-md"
              >
                <NativeDisclosureSummary
                  ref={labelPickerTrigger}
                  role="button"
                  aria-expanded={hydrated ? labelPickerOpen : undefined}
                  className={`${buttonClass} ${labelButtonClass}`}
                >
                  {m.library_subject_label_add()}
                </NativeDisclosureSummary>
                {/* Keep the no-script form; hydrated closed pickers have no inactive required controls. */}
                {(!hydrated || labelPickerOpen) && !uncertainLabel.current ? (
                  currentLabelReview ? (
                    <div hidden={currentLabelUnassignmentReview?.labelId === reviewedLabelId}>
                      <SubjectLabelAssignmentReview
                        review={currentLabelReview}
                        subjectName={subject.label}
                        alreadyAssigned={!!reviewedAssignment}
                        applyAction={labelReviewApplyAction(currentLabelReview)}
                        removalAction={
                          reviewedAssignment ? (
                            <Exposure operation="library_label.unassign">
                              <Button
                                type="button"
                                variant="outline"
                                disabled={!data.csrfToken || labelActionBlocked}
                                className="ui-control"
                                onClick={(event) => {
                                  if (
                                    labelReviewRef.current === currentLabelReview &&
                                    isCurrentLabelReview(currentLabelReview)
                                  )
                                    reviewLabelRemoval(reviewedAssignment, event.currentTarget);
                                }}
                              >
                                {m.library_subject_label_unassign_review_heading()}
                              </Button>
                            </Exposure>
                          ) : null
                        }
                        onEdit={() => editLabelReview(currentLabelReview)}
                        onDiscard={() => discardLabelReview(currentLabelReview)}
                      />
                    </div>
                  ) : (
                    <form
                      data-subject-label-picker
                      method="post"
                      action={action}
                      onSubmit={(event) => void submitLabelName(event)}
                      className="mt-2 space-y-2 rounded-lg border bg-background p-3"
                    >
                      <input type="hidden" name="intent" value="assign-by-name" />
                      <input type="hidden" name="idempotencyKey" value={data.labelAssignKey} />
                      <input type="hidden" name="createKey" value={data.labelCreateKey} />
                      <input type="hidden" name="subjectId" value={subject.id} />
                      <input type="hidden" name="csrf_token" value={data.csrfToken ?? ''} />
                      {labels.length >= 32 && !labelNotice && (
                        <p role="status" className="text-sm text-muted-foreground">
                          {m.library_subject_label_capacity()}
                        </p>
                      )}
                      <SubjectLabelInput
                        value={labelQuery}
                        issue={labelInputIssue}
                        inputRef={labelNameInput}
                        onChange={(value) => {
                          if (!labelLifetime.current()) return;
                          invalidateLabelReview();
                          labelOptionRevision.current++;
                          searchOrigin.current = {
                            ...searchOrigin.current,
                            query: value,
                            sequence: searchOrigin.current.sequence + 1,
                          };
                          setLabelNameSubmitted(false);
                          if (labelNotice === 'label-created-capacity') setLabelNotice(undefined);
                          setLabelChoices([]);
                          setLabelNext(null);
                          setLabelSearchState('idle');
                          setLabelReadReason(undefined);
                          latestLabelQuery.current = value;
                          setLabelQuery(value);
                        }}
                      />
                      <SubjectLabelReadNotice {...(labelReadReason !== undefined ? { reason: labelReadReason } : {})} />
                      {labelReviewNotice === 'stale' ? (
                        <p role="status" className="text-sm text-muted-foreground" data-label-review-stale>
                          {m.library_subject_label_review_stale()}
                        </p>
                      ) : null}
                      {labelSearchState === 'loaded' ? (
                        <SubjectLabelOptions
                          choices={labelChoices}
                          query={labelQuery}
                          assignments={labels}
                          draft={labelReviewDraft}
                          buttons={labelChoiceElements}
                          createButton={labelCreateElement}
                          disabled={!data.csrfToken || labelActionBlocked || !labelAssignAdmitted}
                          canCreate={labelCreateAdmitted}
                          onReview={(choice) =>
                            startLabelReview(
                              choice,
                              choice.kind === 'existing'
                                ? { kind: 'existing', id: choice.label.id }
                                : { kind: 'proposed' },
                            )
                          }
                        />
                      ) : labelSearchState === 'closed' ? (
                        <p role="status">{m.library_subject_label_closed()}</p>
                      ) : labelSearchState === 'signed-out' ? (
                        <p role="status">{m.library_sign_in()}</p>
                      ) : labelSearchState === 'unavailable' ? (
                        <>
                          <p role="alert">{m.library_subject_label_unavailable()}</p>
                          <Button
                            type="button"
                            variant="outline"
                            className={labelButtonClass}
                            onClick={restartLabelSearch}
                          >
                            {m.library_label_retry_page()}
                          </Button>
                        </>
                      ) : hydrated && !labelInputIssue && !labelReadReason ? (
                        <p role="status" className="text-sm text-muted-foreground">
                          {m.library_selected_labels_loading()}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap gap-2">
                        {labelSearchState === 'loaded' && (
                          <SubjectLabelMore
                            key={searchSequence}
                            pages={labelPages}
                            query={labelQuery}
                            next={labelNext}
                            isCurrent={() =>
                              labelLifetime.current('library_label.assignment_list', 'library_label.list') &&
                              searchOrigin.current.sequence === searchSequence &&
                              searchOrigin.current.open
                            }
                            acceptPage={(page, request) =>
                              !!page.provenance &&
                              page.provenance.viewer === data.provenance?.viewer &&
                              page.provenance.query === request.query &&
                              page.provenance.cursor === request.cursor
                            }
                            onPage={(page, pages) => {
                              if (!labelLifetime.current() || searchOrigin.current.sequence !== searchSequence) return;
                              invalidateLabelReview();
                              labelOptionRevision.current++;
                              setLabelNext(page.next ?? null);
                              const later = !!page.provenance?.cursor;
                              setLabelPages(pages);
                              const choices = later
                                ? subjectLabelContinuation(labelQuery, labelChoices, page.labels)
                                : page.labels;
                              const first = page.labels[0];
                              labelReviewFocus.current = first ? { kind: 'existing', id: first.id } : { kind: 'input' };
                              setLabelChoices(choices);
                              setLabelSearchState(page.state);
                            }}
                          />
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(!hydrated || !normalizeLibraryLabelName(labelQuery)) && (
                          <Exposure operation="library_label.create" documentAdmitted={documentLabelOperations}>
                            <Button
                              type="submit"
                              variant="outline"
                              ref={labelSubmitElement}
                              disabled={!data.csrfToken || (hydrated && labelActionBlocked)}
                              className={labelButtonClass}
                            >
                              {m.library_subject_label_add()}
                            </Button>
                          </Exposure>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          className={labelButtonClass}
                          onClick={() => {
                            if (!labelLifetime.current()) return;
                            invalidateLabelReview();
                            labelOptionRevision.current++;
                            searchOrigin.current = {
                              query: '',
                              open: false,
                              sequence: searchOrigin.current.sequence + 1,
                            };
                            setLabelPickerOpen(false);
                            setLabelQuery('');
                            setLabelNameSubmitted(false);
                            latestLabelQuery.current = '';
                            setLabelReviewNotice(undefined);
                            labelPickerTrigger.current?.focus();
                          }}
                        >
                          {m.library_collection_cancel()}
                        </Button>
                      </div>
                    </form>
                  )
                ) : null}
              </details>
            </Exposure>
          )}
        </div>
        {remaining.length ? (
          <ul className="flex flex-wrap items-center gap-2">
            {remaining.map((label) => (
              <li
                key={label.id}
                data-subject-label-chip
                className="inline-flex min-w-0 max-w-full items-center rounded-2xl border bg-muted/60 pe-1 text-sm"
              >
                <a
                  data-subject-label-target={label.id}
                  href={shelfHref(locale, { label: label.labelId })}
                  className="ui-control inline-flex min-w-0 items-center rounded-2xl ps-3 pe-2 text-primary underline-offset-4 [overflow-wrap:anywhere] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {label.name}
                </a>
                <Exposure operation="library_label.unassign" documentAdmitted={documentLabelOperations}>
                  <form
                    data-subject-label-remove
                    method="post"
                    action={action}
                    onSubmit={(event) => {
                      if (!hydrated) return;
                      event.preventDefault();
                      const trigger = event.currentTarget.querySelector<HTMLButtonElement>('button[type="submit"]');
                      reviewLabelRemoval(label, trigger);
                    }}
                    className="m-0 shrink-0"
                  >
                    <input type="hidden" name="intent" value="unassign" />
                    <input type="hidden" name="subjectId" value={subject.id} />
                    <input type="hidden" name="labelId" value={label.labelId} />
                    <input type="hidden" name="assignmentId" value={label.id} />
                    <input type="hidden" name="idempotencyKey" value={data.labelRemoveKeys?.[label.id] ?? ''} />
                    <input type="hidden" name="revision" value={label.revision} />
                    <input type="hidden" name="csrf_token" value={data.csrfToken ?? ''} />
                    <Button
                      className="ui-touch-target"
                      type="submit"
                      variant="ghost"
                      size="icon-sm"
                      disabled={!data.csrfToken || (hydrated && labelActionBlocked)}
                      aria-label={m.library_subject_label_remove({ name: label.name })}
                    >
                      ×
                    </Button>
                  </form>
                </Exposure>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }
}
