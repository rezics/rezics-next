import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, type CursorPage } from '../search/visited-pages';
import { ResourceDetailsDialog } from '../resource-details';
import { fullDateTime } from '../threads/byline-time';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from 'react';
import type { DocumentNode, DocumentSnapshot } from '@rezics/document';
import { PreferredRichTextEditor as RichTextEditor } from '../editor/preferred-rich-text-editor';
import { ActivityTime } from '@rezics/ui/relative-time';
import { Button } from '@rezics/ui/shadcn/button';
import { ActionBar, ToolbarButton } from '@rezics/ui/toolbar';
import { cn } from '@rezics/ui/utils';
import { Eye, History, PenLine, X } from 'lucide-react';
import { WritingTitle, ScrolledTitle } from './writing-title';
import { DraftPanel, useDraftTools } from '../editor/draft-tools';
import { writingControlsCopy } from './writing-controls-copy';
import { Input } from '@rezics/ui/shadcn/input';
import { PostReadingBody } from '../threads/post-reading-body';
import { uploadDraftImage } from '../threads/studio-image-upload';
import { UploadRefusal } from '../threads/upload-vocabulary';
import { studioBlocksEditor } from './blocks-editor';
import { sameExact, type BookOrganizerPort, type StudioInput, type StudioPort, type StudioPresentation } from './contract';
import { StudioController, type WorkingDocument } from './controller';
import { NativeDraftComposer, type DraftPresentation, type DraftChoices } from './native-draft-composer';
import { useDraftEditPosition } from './draft-edit-position';
import { editorWordTarget, useDraftWordTarget } from './draft-word-target';
import { workspaceEditorLabels, workspaceFailureMessage } from './workspace-language';
import { BookOrganizer } from './book-organizer';
import type { HostedOwnedBook } from './hosted-contract';
import { BookOutlineImport } from './book-outline-import-view';
import { BookCatalogueSubjects } from './book-catalogue-subjects';
import { outlineHeadingBlocks, type OutlineReviewRow } from './book-outline-import';
import { studioDraftChoices, StudioDraftNavigation } from './studio-draft-navigation';
import {
  BookOrganizationCanvas,
  sameOrganizationRequest,
  useBookOrganization,
  type BookOrganizationRequest,
} from './book-organization-canvas';
import { ExactVersionDetails, StudioRevisionConflict, StudioVersions } from './revisions';
import { revisionConflictCopy } from './revision-conflict-copy';
import { StudioPublication } from './publication';
import {
  AuthoringDepartureBoundary,
  useAuthoringDeparture,
  type AuthoringLocation,
} from '../threads/authoring-departure';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import type { HostedHistoryBinding } from './hosted-history';
import {
  HostedBookStart,
  savedOpeningForBook,
  type HostedBookStartBinding,
  type HostedBookStartState,
} from './hosted-book-start';
import { HostedBookStartAction } from './hosted-book-start-action';
import { HostedDraftPickerView } from './hosted-draft-picker-view';
import type { HostedDraftPicker } from './hosted-draft-picker';
import { HostedReleaseReaderLink } from './hosted-release-reader-link-action';
import type { HostedReleaseReaderBinding } from './hosted-release-reader-link';
import { WorkbenchRegion, useAuthoringSelection, visibleWorkbenchTarget } from './workbench-region';
import { DeviceDraftControl, type StudioDeviceDraftViewer } from './device-draft-control';
import { previewStudioExtension, StudioDraftPreview } from './draft-preview';
import type { ChoiceOutline } from './narrata-choice';
import { chapterEditor } from './chapter-editor';
import { TrialActions, TrialHost } from './narrata-trial-entry';
import { WorkspaceSectionButton } from '../shell/workspace-section';
import { ShellContextNavigation, useShellContextNavigationSelection } from '../shell/contextual-navigation';
import { workbenchCopy } from './workbench-copy';
import './studio.css';

export { HostedBookInventory } from './hosted-inventory-view';

const noBookStart: HostedBookStartState = { kind: 'idle' };
const noSubscribe = () => () => {};
const noSnapshot = () => noBookStart;

type CanvasDestination =
  | { kind: 'create' }
  | { kind: 'document'; post: string; title?: string | undefined }
  | { kind: 'organize'; request: BookOrganizationRequest };

export type StudioWorkspaceProps = {
  startCreating?: boolean;
  draftChoices?: DraftChoices;
  manuscriptHref?: string;
  input: StudioInput;
  port: StudioPort;
  bookPort?: BookOrganizerPort;
  chapterLanguageOwner?: HostedOwnedBook;
  bookHistory?: HostedHistoryBinding;
  draftPicker?: HostedDraftPicker;
  hostedReleaseReader?: HostedReleaseReaderBinding;
  /** Only the account-draft route supplies this capability; other document workspaces cannot start Books. */
  bookStart?: HostedBookStartBinding;
  /** A bounded chapter visit can read the draft outline without opening the full organizer. */
  chapterOutline?: ChoiceOutline;
  chapterOccurrenceId?: string;
  chapterCsrfToken?: string;
  presentation?: StudioPresentation;
  articlePresentation?: Parameters<typeof StudioPublication>[0]['articlePresentation'];
  /** Route-owned preparation links belong beside the deliberate publication controls. */
  publicationTools?: ReactNode;
  /** Opening authority changed. Keep the outline mounted and finish any outstanding release command. */
  refreshPublication?: boolean;
  deviceDraftViewer?: StudioDeviceDraftViewer;
};

/** Production composition surface. No route, generated-operation binding or public authority is inferred here. */
export function StudioWorkspace(props: StudioWorkspaceProps) {
  if (!props.port.isCurrent()) return <p role="status">{m.studio_workspace_ended({}, { locale: getLocale() })}</p>;
  return <StudioVisit key={`${props.input.visitKey}:${getLocale()}`} {...props} />;
}
function StudioVisit(props: StudioWorkspaceProps) {
  const [controller] = useState(
    () => new StudioController(props.input, props.port, props.bookPort, Boolean(props.draftPicker)),
  );
  return <StudioWorkbench {...props} controller={controller} />;
}

function studioNavigationContext({ pathname, search }: AuthoringLocation) {
  const path = pathname.replace(/\/$/, '');
  if (!path.endsWith('/studio')) return pathname;
  return JSON.stringify([
    path,
    search.catalogueId,
    search.postId,
    search.books,
    search.section,
    search.chapter,
    search.outlineRevision,
    search.append,
    search.points,
    search.prepare,
    search.import,
    search.stageId,
    search.ownerAccount,
    search.ownerEpoch,
    search.cursor,
    search.draftCursor,
  ]);
}

type WorkbenchProps = StudioWorkspaceProps & { controller: StudioController };

/** The installed workbench can also resume an already prepared visit without duplicating its view. */
export function StudioWorkbench(props: WorkbenchProps) {
  return (
    <AuthoringDepartureBoundary sessionBound={false} navigationMessages={workbenchCopy[getLocale()].departure}>
      <StudioWorkbenchVisit {...props} />
    </AuthoringDepartureBoundary>
  );
}

function StudioWorkbenchVisit({
  controller,
  startCreating = false,
  draftChoices,
  manuscriptHref,
  input,
  port,
  bookHistory,
  chapterLanguageOwner,
  draftPicker,
  hostedReleaseReader,
  bookStart,
  chapterOutline,
  chapterOccurrenceId,
  chapterCsrfToken,
  presentation = {},
  articlePresentation,
  publicationTools,
  refreshPublication,
  deviceDraftViewer,
}: WorkbenchProps) {
  const chapterOnly = input.profile.kind === 'book' && input.profile.structure === null;
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  const [starter] = useState(() =>
    bookStart
      ? new HostedBookStart(bookStart, () =>
          controller.hasUnresolvedCommand() ? null : savedOpeningForBook(controller.snapshot()),
        )
      : null,
  );
  const startState = useSyncExternalStore(
    starter?.subscribe ?? noSubscribe,
    starter?.snapshot ?? noSnapshot,
    starter?.snapshot ?? noSnapshot,
  );
  const startingBook = starter?.locked() ?? false;
  const [view, setView] = useState<'write' | 'preview'>('write');
  const preparedHistory = Boolean(state.versions || state.historical || state.versionNavigation.staged);
  const [historyOpen, setHistoryOpen] = useState(preparedHistory);
  const [historyVisited, setHistoryVisited] = useState(preparedHistory);
  const [returnToAuthoring, setReturnToAuthoring] = useState(false);
  const [focusHistory, setFocusHistory] = useState(false);
  const [draftFilter, setDraftFilter] = useState('');
  const writingCanvas = useRef<HTMLElement>(null);
  const writingSurface = useRef<HTMLDivElement>(null);
  const revealPublication = useRef<(() => void) | null>(null);
  const previewCanvas = useRef<HTMLDivElement>(null);
  const focusPreview = useRef(false);
  const appendOutlineBlocks = useRef<(reviewed: DocumentSnapshot, blocks: readonly DocumentNode[]) => boolean>(null);
  const historyHeading = useRef<HTMLHeadingElement>(null);
  const draftListHeading = useRef<HTMLHeadingElement>(null);
  const retryDraftPage = useRef<HTMLButtonElement>(null);
  const draftPageFocus = useRef<{ pages: CursorPage[]; trigger: HTMLButtonElement } | null>(null);
  const enterCreation = startCreating && input.canCreateDraft && !input.initialSelection;
  const [canvas, setCanvas] = useState<'document' | 'create' | 'organize'>(enterCreation ? 'create' : 'document');
  const [creationVisited, setCreationVisited] = useState(enterCreation);
  const [pendingOpen, setPendingOpen] = useState<CanvasDestination | null>(null);
  const organization = useBookOrganization(controller, state);
  const [pendingOrganization, setPendingOrganization] = useState<CanvasDestination | null>(null);
  const organizationCanvas = useRef<HTMLElement>(null);
  const switchReview = useRef<HTMLElement>(null);
  const pendingDestination = useRef(pendingOpen);
  pendingDestination.current = pendingOpen;
  const creationCanvas = useRef<HTMLElement>(null);
  const [focusCanvas, setFocusCanvas] = useState(false);
  const focusCreated = useRef(false);
  const creationLabels = useRef<DraftPresentation | null>(null);
  const acknowledgeDraft = useCallback((labels: DraftPresentation) => {
    creationLabels.current = labels;
  }, []);
  const created = useCallback(() => {
    focusCreated.current = true;
    setCanvas('document');
    setFocusCanvas(true);
  }, []);
  const [discard, setDiscard] = useState(false);
  const [reviewingConflict, setReviewingConflict] = useState<string | null>(null);
  const conflictButton = useRef<HTMLButtonElement>(null);
  const [nativeDraftRisk, setNativeDraftRisk] = useState(false);
  const [nativeCreationPending, setNativeCreationPending] = useState(false);
  const readOnlyTitle = useRef<HTMLParagraphElement>(null);
  const editorHeading = useRef<HTMLHeadingElement>(null);
  const selectNavigation = useShellContextNavigationSelection(controller);
  const id = useId();
  const locale = getLocale();
  const options = { locale };
  const copy = workbenchCopy[locale];
  const conflictCopy = revisionConflictCopy[locale];
  const selected = state.selected;
  const exact = selected?.source.revision.exact;
  const releaseLinks =
    !refreshPublication && hostedReleaseReader ? (
      <HostedReleaseReaderLink
        binding={hostedReleaseReader}
        openingInWorkspace={Boolean(manuscriptHref)}
        publication={state.currentBookPublication}
        receipt={Boolean(state.published && chapterLanguageOwner)}
        selected={exact}
      />
    ) : null;
  const editorPresentation = selected ? presentation.editor?.(selected.source.revision.exact) : undefined;
  const editorLabels = useMemo(
    () => ({ ...workspaceEditorLabels(locale), ...editorPresentation?.labels }),
    [locale, editorPresentation?.labels],
  );
  const documentTitle = selected?.title.trim() || m.own_drafts_no_title({}, options);
  const discussion = input.nativeDrafts && input.profile.kind === 'articles' && !input.profile.seriesTitle;
  const publishedDiscussion = discussion && selected?.source.visibility === 'published';
  const creatingDiscussion = discussion && canvas === 'create';
  const creatingNative = input.nativeDrafts && canvas === 'create';
  const localProgress =
    (canvas === 'document' && selected && state.operation === 'save') ||
    (creatingNative && state.operation === 'native-create');
  const bookDocument = input.profile.kind === 'book' && canvas === 'document' && selected;
  const postBook = Boolean(bookDocument && !manuscriptHref);
  const readOnlyDocument = Boolean((bookDocument || publishedDiscussion) && !selected?.source.permissions.edit);
  const previewAction =
    view === 'preview'
      ? readOnlyDocument
        ? m.studio_workspace_preview_close({}, options)
        : m.studio_workspace_write({}, options)
      : m.studio_workspace_preview({}, options);
  const publishingUnavailable = !input.canPublish || Boolean(input.publicationUnavailableReason);
  const showPublishingLimit = bookDocument && !chapterOnly && publishingUnavailable;
  const publishingLimit = input.publicationUnavailableReason ?? m.studio_release_unavailable({}, options);
  const workTitle = input.title.trim() || m.own_drafts_no_title({}, options);
  const draftHeading =
    input.profile.kind === 'book'
      ? m.studio_workspace_drafts({}, options)
      : discussion
        ? m.rw_studio_discussion_drafts({}, options)
        : m.studio_workspace_articles({}, options);
  const postId = selected?.source.revision.exact.postId ?? null;
  function switchHeading(destination: CanvasDestination) {
    return destination.kind === 'document' && destination.title
      ? m.studio_book_switch_to({ title: destination.title }, options)
      : m.studio_workspace_switch_heading({}, options);
  }
  const previousPost = useRef(postId);
  const draftDocuments = useMemo(() => {
    const placedPosts = new Set(
      state.structure?.placements.flatMap((placement) =>
        placement.target.kind === 'chapter' && 'postId' in placement.target.document
          ? [placement.target.document.postId]
          : [],
      ),
    );
    return studioDraftChoices(state.documents.items.filter((document) => !placedPosts.has(document.postId)), locale);
  }, [state.structure, state.documents.items, locale]);
  const selectedDraft = discussion && selected?.source.native
    ? draftDocuments.find(({ row }) => row.postId === postId && row.revisionId === exact?.revisionId &&
      row.destination?.boardId === selected.source.native?.boardId)
    : undefined;
  const distinction = [selectedDraft?.date, selectedDraft?.reference].filter(Boolean).join(' · ');
  const draftQuery = input.nativeDrafts ? draftFilter.trim().normalize('NFC').toLocaleLowerCase(locale) : '';
  const visibleDrafts = draftQuery
    ? draftDocuments.filter(
        ({ row: document }) =>
          document.state === 'draft' &&
          document.openable !== false &&
          document.title.normalize('NFC').toLocaleLowerCase(locale).includes(draftQuery),
      )
    : draftDocuments;
  const editorGeneration = selected?.editorGeneration ?? 0;
  const conflictKey = selected?.conflicted && canvas === 'document' ? `${postId}:${editorGeneration}` : null;
  const conflictOpen = conflictKey !== null && reviewingConflict === conflictKey;
  const authoringSelection = useAuthoringSelection(writingSurface, `${postId}:${editorGeneration}`);
  const [deviceNotice, setDeviceNotice] = useState<string | null>(null);
  const tools = useDraftTools(copy.draftActions, `${postId}:${editorGeneration}`, () => {
    if (readOnlyTitle.current) readOnlyTitle.current.focus();
    else authoringSelection.restore();
  });
  const editorCurrent = () => postId !== null && controller.isEditorCurrent(postId, editorGeneration);
  const draftDeviceAccount = port.draftDeviceAccount?.();
  const draftDeviceIdentity =
    draftDeviceAccount && postId && selected?.source.visibility === 'draft' && selected.source.permissions.edit
      ? { accountId: draftDeviceAccount, postId }
      : null;
  const draftDeviceCurrent = () => {
    const live = controller.snapshot().selected;
    return (
      draftDeviceIdentity !== null &&
      port.draftDeviceAccount?.() === draftDeviceIdentity.accountId &&
      live?.source.revision.exact.postId === draftDeviceIdentity.postId &&
      live.editorGeneration === editorGeneration &&
      live.source.visibility === 'draft' &&
      live.source.permissions.edit
    );
  };
  const editPosition = useDraftEditPosition(draftDeviceIdentity, draftDeviceCurrent);
  const wordTarget = useDraftWordTarget(draftDeviceIdentity, draftDeviceCurrent);
  const positionVisit = draftDeviceIdentity ? JSON.stringify([draftDeviceAccount, postId, editorGeneration]) : null;
  const [positionUnavailable, setPositionUnavailable] = useState<string | null>(null);
  const uploadThreadId =
    input.nativeDrafts && selected?.source.permissions.edit ? selected.source.native?.threadId : null;
  const upload =
    editorPresentation?.upload ??
    (uploadThreadId
      ? (file: File, signal: AbortSignal) => {
          if (!editorCurrent()) throw new UploadRefusal('unavailable');
          return uploadDraftImage(uploadThreadId, file, signal);
        }
      : undefined);
  const unresolved = controller.hasUnresolvedCommand();
  const pendingLanguage = controller.pendingLanguageChange();
  const pendingDraftBlock = controller.hasPendingDraftBlock();
  const disconnect = useRef<(() => void) | null>(null);
  function unresolvedDeparture() {
    const { operation } = controller.snapshot();
    const bookStartState = starter?.snapshot();
    const writing =
      operation === 'create' ||
      operation === 'native-create' ||
      operation === 'save' ||
      operation === 'reapply-block' ||
      operation === 'organize' ||
      operation === 'publish' ||
      operation === 'withdraw';
    return Boolean(
      writing ||
      controller.hasUnresolvedCommand() ||
      organization.pending ||
      (starter?.locked() && bookStartState?.kind !== 'ready'),
    );
  }
  function departureRisk() {
    const draft = controller.snapshot().selected;
    return (
      port.isCurrent() &&
      Boolean(
        organization.dirty ||
        nativeDraftRisk ||
        draft?.dirty ||
        draft?.snapshotPending ||
        draft?.uploading ||
        unresolvedDeparture(),
      )
    );
  }
  useAuthoringDeparture(
    departureRisk,
    unresolvedDeparture,
    input.visitKey,
    undefined,
    () => disconnect.current?.(),
    undefined,
    undefined,
    studioNavigationContext,
  );
  const blocked = Boolean(state.operation) || unresolved || startingBook;
  const canImportOutline = Boolean(
    selected?.source.permissions.edit &&
    selected.body.profile === 'blocks' &&
    (selected.source.visibility === undefined || selected.source.visibility === 'draft'),
  );
  const outline = state.structure ?? chapterOutline;
  const language =
    editorPresentation?.lang ??
    state.structure?.placements.find(
      ({ target }) => target.kind === 'chapter' && 'postId' in target.document && target.document.postId === postId,
    )?.defaultLanguage ??
    locale;
  const placements =
    outline && 'placements' in outline
      ? outline.placements.filter(
          ({ target }) => target.kind === 'chapter' && 'postId' in target.document && target.document.postId === postId,
        )
      : [];
  const trialViewer = deviceDraftViewer ?? chapterLanguageOwner?.viewer;
  const activeOccurrenceId = chapterOccurrenceId ?? (placements.length === 1 ? placements[0]?.occurrenceId : undefined);
  const extensions = useMemo(() => {
    if (
      input.profile.kind !== 'book' ||
      !postId ||
      !outline ||
      outline.catalogueId !== input.projectId ||
      (chapterLanguageOwner?.item.threadId && chapterLanguageOwner.item.catalogueId === postId)
    )
      return studioBlocksEditor;
    return chapterEditor({
      outline,
      language,
      locale,
      current: controller.current,
      viewer: deviceDraftViewer ?? chapterLanguageOwner?.viewer,
      occurrenceId: activeOccurrenceId,
      documentId: () => postId,
      csrfToken: chapterCsrfToken,
      body() {
        const live = controller.snapshot();
        const draft = live.selected;
        return controller.isEditorCurrent(postId, editorGeneration) &&
          !live.operation &&
          !controller.hasUnresolvedCommand() &&
          draft?.source.permissions.edit &&
          !draft.conflicted &&
          !draft.snapshotPending &&
          !draft.invalid &&
          !draft.uploading
          ? draft.body
          : null;
      },
    });
  }, [
    activeOccurrenceId,
    chapterCsrfToken,
    chapterLanguageOwner,
    controller,
    deviceDraftViewer,
    editorGeneration,
    input.profile.kind,
    input.projectId,
    language,
    locale,
    outline,
    postId,
  ]);

  function importOutline(reviewed: DocumentSnapshot, rows: readonly OutlineReviewRow[]) {
    const live = controller.snapshot();
    const draft = live.selected;
    if (
      !editorCurrent() ||
      canvas !== 'document' ||
      view !== 'write' ||
      historyOpen ||
      startingBook ||
      nativeCreationPending ||
      live.operation ||
      controller.hasUnresolvedCommand() ||
      !draft?.source.permissions.edit ||
      (draft.source.visibility !== undefined && draft.source.visibility !== 'draft') ||
      draft.conflicted ||
      draft.snapshotPending ||
      draft.invalid ||
      draft.uploading ||
      draft.body !== reviewed
    )
      return 'stale';
    return appendOutlineBlocks.current?.(reviewed, outlineHeadingBlocks(rows)) ? 'applied' : 'invalid';
  }
  const navigationFocus = useCallback(
    (target: HTMLElement | null) => (controller.current() && visibleWorkbenchTarget(target) ? target : null),
    [controller],
  );
  const revealNavigationFocus = useCallback(
    (target: HTMLElement | null) => {
      const current = navigationFocus(target);
      current?.scrollIntoView?.({ block: 'start' });
      return current;
    },
    [navigationFocus],
  );

  function loadDraftPage(pages: CursorPage[], trigger: HTMLButtonElement, keyboard: boolean) {
    if (blocked || !controller.current() || controller.snapshot().documentPages !== state.documentPages) return;
    draftPageFocus.current = keyboard ? { pages, trigger } : null;
    void controller.loadDocuments(pages);
  }
  useLayoutEffect(() => {
    const pending = draftPageFocus.current;
    if (!pending || state.operation) return;
    if (state.documentPages !== pending.pages && state.failedDocumentPages !== pending.pages) return;
    draftPageFocus.current = null;
    const active = pending.trigger.ownerDocument.activeElement;
    if (active !== pending.trigger && active !== pending.trigger.ownerDocument.body) return;
    if (state.documentPages === pending.pages) revealNavigationFocus(draftListHeading.current)?.focus();
    else if (state.failedDocumentPages === pending.pages) navigationFocus(retryDraftPage.current)?.focus();
  }, [state.documentPages, state.failedDocumentPages, state.operation, navigationFocus, revealNavigationFocus]);

  useEffect(() => {
    const closeController = controller.connect();
    const closeStarter = starter?.connect();
    const closePicker = draftPicker?.connect();
    const close = () => {
      if (disconnect.current !== close) return;
      disconnect.current = null;
      closeController();
      closeStarter?.();
      closePicker?.();
    };
    disconnect.current = close;
    return close;
  }, [controller, starter, draftPicker]);
  useEffect(() => {
    if (!state.operation) draftPicker?.retainSelection(selected?.source ?? null);
  }, [draftPicker, selected?.source, state.operation]);
  useEffect(() => {
    const save = (event: KeyboardEvent) => {
      if (
        !event.defaultPrevented &&
        !event.isComposing &&
        event.keyCode !== 229 &&
        !event.getModifierState('AltGraph') &&
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 's' &&
        event.target instanceof window.HTMLTextAreaElement &&
        writingCanvas.current?.contains(event.target) &&
        event.target.dataset.studioTitle === 'true'
      ) {
        event.preventDefault();
        if (!startingBook && canvas === 'document') void controller.save();
      }
    };
    window.addEventListener('keydown', save);
    return () => window.removeEventListener('keydown', save);
  }, [controller, startingBook, canvas]);
  useEffect(() => {
    if (
      canvas !== 'document' ||
      !selected?.dirty ||
      selected.conflicted ||
      selected.snapshotPending ||
      selected.invalid ||
      selected.uploading ||
      !selected.source.permissions.edit ||
      pendingOpen ||
      blocked ||
      state.deviceNativeBlocked ||
      state.deviceAutosaveSuspended ||
      state.issue
    )
      return;
    const timer = window.setTimeout(() => void controller.save(), 1200);
    return () => window.clearTimeout(timer);
  }, [controller, selected, pendingOpen, blocked, state.deviceNativeBlocked, state.deviceAutosaveSuspended, state.issue, canvas]);
  useEffect(() => {
    if (postId && previousPost.current !== postId) {
      setView('write');
      setHistoryOpen(false);
      setHistoryVisited(false);
      setFocusHistory(false);
      setReturnToAuthoring(false);
      setDiscard(false);
      if (canvas === 'document' && controller.isEditorCurrent(postId, editorGeneration))
        navigationFocus(editorHeading.current)?.focus();
    }
    previousPost.current = postId;
  }, [postId, canvas, controller, editorGeneration, navigationFocus]);

  useLayoutEffect(() => {
    if (canvas !== 'document' || !returnToAuthoring || historyOpen || view !== 'write') return;
    if (postId && controller.isEditorCurrent(postId, editorGeneration)) {
      if (readOnlyTitle.current) readOnlyTitle.current.focus();
      else authoringSelection.restore();
    }
    setReturnToAuthoring(false);
  }, [returnToAuthoring, historyOpen, view, authoringSelection, canvas, controller, postId, editorGeneration]);

  useLayoutEffect(() => {
    if (!focusPreview.current) return;
    focusPreview.current = false;
    if (canvas === 'document' && view === 'preview' && !historyOpen) previewCanvas.current?.focus();
  }, [view, canvas, historyOpen]);

  function closePreview() {
    setView('write');
    setReturnToAuthoring(true);
  }
  function closeHistory() {
    setHistoryOpen(false);
    setFocusHistory(false);
    setView('write');
    setReturnToAuthoring(true);
  }
  function showHistory(keyboard: boolean) {
    setHistoryVisited(true);
    setHistoryOpen(true);
    // A request belongs to this deliberate action, never to a render or an effect.
    if (!state.versions && !state.historical && !state.versionNavigation.staged)
      void controller.navigateVersions('first');
    if (keyboard) setFocusHistory(true);
  }
  useLayoutEffect(() => {
    if (!focusHistory || !historyOpen) return;
    navigationFocus(historyHeading.current)?.focus();
    setFocusHistory(false);
  }, [focusHistory, historyOpen, navigationFocus]);

  useLayoutEffect(() => {
    if (!focusCanvas) return;
    if (canvas === 'create') navigationFocus(creationCanvas.current)?.focus();
    else if (canvas === 'organize') navigationFocus(organizationCanvas.current)?.focus();
    else if (focusCreated.current) navigationFocus(editorHeading.current)?.focus();
    else if (
      !historyOpen &&
      view === 'write' &&
      selected &&
      postId &&
      controller.isEditorCurrent(postId, editorGeneration)
    )
      authoringSelection.restore();
    else navigationFocus(document.getElementById(`${id}-document`))?.focus();
    setFocusCanvas(false);
    focusCreated.current = false;
  }, [
    focusCanvas,
    canvas,
    historyOpen,
    view,
    selected,
    authoringSelection,
    id,
    controller,
    postId,
    editorGeneration,
    navigationFocus,
  ]);

  useEffect(() => {
    if (canvas === 'organize' && !organization.draft) returnToDocument();
  }, [canvas, organization.draft]);

  function showCreation() {
    setCreationVisited(true);
    setCanvas('create');
    setFocusCanvas(!creationVisited);
  }
  function returnToDocument() {
    setCanvas('document');
    setFocusCanvas(true);
  }
  function returnToCurrentDraft() {
    setCanvas('document');
    selectNavigation(port.isCurrent(), () => {
      if (!editorCurrent()) return null;
      if (!historyOpen && view === 'write') return authoringSelection.restore({ preventScroll: true });
      return navigationFocus(document.getElementById(`${id}-document`));
    });
  }
  function newDraft() {
    if (blocked && !nativeCreationPending) return;
    if (organization.dirty) {
      reviewOrganizationSwitch({ kind: 'create' });
      return;
    }
    beginCreation();
  }
  function beginCreation() {
    if ((blocked && !nativeCreationPending) || !input.canCreateDraft) return;
    if (nativeCreationPending) {
      showCreation();
      return;
    }
    if (selected?.dirty || selected?.snapshotPending || selected?.uploading) {
      setPendingOpen({ kind: 'create' });
      selectNavigation(true, () =>
        revealNavigationFocus(switchReview.current?.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? null),
      );
      return;
    }
    showCreation();
  }
  function reviewOrganizationSwitch(target: CanvasDestination) {
    setPendingOrganization(target);
    selectNavigation(true, () => revealNavigationFocus(document.getElementById(`${id}-organization-switch`)));
  }
  function openOrganization(request: BookOrganizationRequest) {
    const same = organization.draft && sameOrganizationRequest(organization.draft.request, request);
    const recovering = same && (organization.pending || (request.kind === 'language' && pendingLanguage));
    if (blocked && !recovering) return;
    if (recovering) {
      showOrganization(request);
      return;
    }
    if (organization.dirty && !same) {
      reviewOrganizationSwitch({ kind: 'organize', request });
      return;
    }
    beginOrganization(request);
  }
  function beginOrganization(request: BookOrganizationRequest) {
    const live = controller.snapshot().selected;
    if (live?.dirty || live?.snapshotPending || live?.uploading) {
      setPendingOpen({ kind: 'organize', request });
      selectNavigation(true, () =>
        revealNavigationFocus(switchReview.current?.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? null),
      );
      return;
    }
    showOrganization(request);
  }
  function showOrganization(request: BookOrganizationRequest) {
    organization.open(request);
    setCanvas('organize');
    setFocusCanvas(true);
    selectNavigation(true, () => revealNavigationFocus(organizationCanvas.current));
  }
  function discardOrganizationAndSwitch() {
    const target = pendingOrganization;
    if (!target || blocked || organization.pending) return;
    organization.discard();
    setPendingOrganization(null);
    if (target.kind === 'create') beginCreation();
    else if (target.kind === 'organize') beginOrganization(target.request);
    else openDocument(target.post, target.title);
  }
  function open(post: string, title?: string) {
    if (post === postId) {
      returnToCurrentDraft();
      return;
    }
    if (blocked) return;
    if (organization.dirty) {
      reviewOrganizationSwitch({ kind: 'document', post, title });
      return;
    }
    openDocument(post, title);
  }
  function openDocument(post: string, title?: string) {
    if (blocked) return;
    organization.discard();
    const before = controller.snapshot();
    if (post === postId) {
      returnToCurrentDraft();
      return;
    }
    if (selected?.dirty || selected?.snapshotPending || selected?.uploading) {
      setPendingOpen({ kind: 'document', post, title });
      selectNavigation(!blocked && port.isCurrent(), () =>
        revealNavigationFocus(switchReview.current?.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? null),
      );
      return;
    }
    returnToDocument();
    setView('write');
    setHistoryOpen(false);
    void controller.open(post);
    selectNavigation(!blocked && !before.operation && controller.snapshot().operation === 'open');
  }
  async function continueToDraft(save: boolean) {
    const target = pendingOpen;
    if (!target) return;
    if (save) {
      if (!(await controller.save()) || controller.snapshot().selected?.dirty) return;
    } else controller.discard();
    if (pendingDestination.current !== target) return;
    const live = controller.snapshot().selected;
    if (!controller.current() || live?.dirty || live?.snapshotPending || live?.uploading) return;
    if (target.kind === 'create') {
      setPendingOpen(null);
      showCreation();
    } else if (target.kind === 'organize') {
      setPendingOpen(null);
      beginOrganization(target.request);
    } else if (await controller.open(target.post)) {
      setPendingOpen(null);
      returnToDocument();
      setView('write');
      setHistoryOpen(false);
    }
  }
  if (!port.isCurrent()) return <p role="status">{m.studio_workspace_ended({}, { locale: getLocale() })}</p>;
  return (
    <section
      data-book-tools={
        manuscriptHref && !selected && !state.issue && !state.operation && !state.review && !state.published
          ? ''
          : undefined
      }
      className={discussion ? 'studio-workspace studio-discussion' : 'studio-workspace'}
      aria-label={m.studio_workspace_region({ title: workTitle }, options)}
    >
      <header
        className={
          discussion || manuscriptHref
            ? 'flex flex-wrap items-center justify-between gap-2'
            : bookDocument
              ? 'studio-header studio-book-header max-md:pb-1!'
              : 'studio-header'
        }
      >
        <div
          className={cn(
            manuscriptHref ? 'hidden' : discussion ? 'sr-only' : 'studio-work-heading',
            postBook && 'max-md:basis-32!',
          )}
        >
          <p className={postBook ? 'sr-only' : state.structure ? 'studio-eyebrow hidden md:block' : 'studio-eyebrow'}>
            {input.profile.kind === 'book'
              ? m.studio_workspace_book_profile({}, options)
              : input.profile.seriesTitle
                ? copy.column
                : discussion
                  ? m.own_drafts_discussion({}, options)
                  : m.studio_workspace_articles({}, options)}
          </p>
          {postBook && state.structure ? (
            <div className="group/book">
              <h1 className="max-md:group-has-[button]/book:sr-only">{workTitle}</h1>
              <WorkspaceSectionButton label={m.studio_book_outline_heading({}, options)} current={workTitle} />
            </div>
          ) : (
            <h1>{workTitle}</h1>
          )}
          {input.profile.kind === 'articles' && input.profile.seriesTitle ? (
            <p className="studio-help">{input.profile.seriesTitle}</p>
          ) : null}
        </div>
        {discussion && (canvas === 'document' && selectedDraft?.row.destination ? (
          <div className="grid min-w-0 gap-0.5 wrap-anywhere">
            <bdi className="font-semibold">{selectedDraft.row.destination.label}</bdi>
            {distinction && <bdi className="text-xs text-muted-foreground tabular-nums">{distinction}</bdi>}
          </div>
        ) : <span className="font-semibold">{m.own_drafts_discussion({}, options)}</span>)}
        <div className="studio-header-actions">
          {state.structure && !postBook ? (
            <WorkspaceSectionButton label={m.studio_book_outline_heading({}, options)} current={workTitle} compact />
          ) : null}
          {input.canCreateDraft && canvas !== 'create' ? (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={blocked && !nativeCreationPending}
              onClick={newDraft}
            >
              {copy.newDraft}
            </Button>
          ) : null}
          {canvas === 'document' &&
          selected &&
          !chapterOnly &&
          input.canPublish &&
          !input.publicationUnavailableReason ? (
            <Button type="button" variant="ghost" className="ui-control" onClick={() => revealPublication.current?.()}>
              {m.studio_release_region({}, options)}
            </Button>
          ) : null}
          {creatingDiscussion &&
          (selected || draftDocuments.length || state.documents.nextCursor || state.documentPages.at(-1)?.cursor) ? (
            <Button
              type="button"
              variant="ghost"
              className="ui-control"
              disabled={startingBook}
              onClick={returnToDocument}
            >
              {copy.returnToDocument}
            </Button>
          ) : null}
          {organization.draft ? (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              aria-pressed={canvas === 'organize'}
              onClick={() => openOrganization(organization.draft!.request)}
            >
              {m.studio_book_organize({}, options)}
            </Button>
          ) : null}
          <a
            className="sr-only focus:not-sr-only focus:underline"
            href={`#${id}-${canvas === 'create' ? 'creation' : canvas === 'organize' ? 'organization' : 'document'}`}
          >
            {m.studio_workspace_skip({}, options)}
          </a>
        </div>
      </header>
      {showPublishingLimit ? (
        <p className={postBook ? 'studio-help mb-2' : 'studio-help mb-3'} role="status">
          {selected?.source.permissions.edit ? <>{m.studio_book_draft_effect({}, options)} </> : null}
          <span>{publishingLimit}</span>
        </p>
      ) : null}
      <div className="studio-status" aria-live="polite" aria-atomic="true">
        {!localProgress &&
        (state.busy ||
          (state.result !== 'article-published' &&
            !(canvas === 'document' && selected && state.result === 'saved') &&
            !(chapterLanguageOwner && state.published) &&
            state.message)) ? (
          <p role="status">{state.busy || state.message}</p>
        ) : null}
        {state.issue &&
        !state.issue.gamebook &&
        !(chapterLanguageOwner && ((unresolved && state.review) || state.issue.replacedPublicationId)) &&
        !(selected?.conflicted && state.issue.kind === 'stale') ? (
          <div role="alert" className="studio-stack">
            <p>
              {state.issue.withdrawalChanged
                ? m.studio_book_stale({}, options)
                : workspaceFailureMessage(state.issue.kind, locale)}
            </p>
            {!state.issue.withdrawalChanged &&
            state.issue.message !== workspaceFailureMessage(state.issue.kind, locale) ? (
              <p>{state.issue.message}</p>
            ) : null}
            {pendingLanguage ? (
              canvas !== 'organize' ? (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={Boolean(state.operation)}
                  onClick={() => showOrganization({ kind: 'language', occurrenceId: pendingLanguage.occurrenceId })}
                >
                  {m.studio_book_language_heading({}, options)}
                </Button>
              ) : null
            ) : unresolved && !(creatingNative && nativeCreationPending) ? (
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={Boolean(state.operation)}
                onClick={() => void controller.retry()}
              >
                {m.studio_workspace_retry({}, options)}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {pendingOrganization ? (
        <section
          id={`${id}-organization-switch`}
          tabIndex={-1}
          className="studio-organization-switch studio-stack"
          aria-label={m.studio_book_organize({}, options)}
        >
          <h2>{switchHeading(pendingOrganization)}</h2>
          <p>
            {m.studio_workspace_unsaved({}, options)}: {m.studio_book_organize({}, options)}
          </p>
          <div className="studio-action-row">
            <Button
              className="ui-control"
              type="button"
              variant="destructive"
              disabled={blocked || organization.pending}
              onClick={discardOrganizationAndSwitch}
            >
              {m.studio_workspace_discard_switch({}, options)}
            </Button>
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              onClick={() => {
                setPendingOrganization(null);
                setCanvas('organize');
                setFocusCanvas(true);
              }}
            >
              {m.studio_workspace_keep_changes({}, options)}
            </Button>
          </div>
        </section>
      ) : null}
      {pendingOpen ? (
        <section
          ref={switchReview}
          className="studio-navigation-confirm studio-stack"
          aria-label={m.studio_workspace_switch_region({}, options)}
        >
          <h2>{switchHeading(pendingOpen)}</h2>
          <p>{m.studio_workspace_switch_help({}, options)}</p>
          <div className="studio-action-row">
            <Button
              className="ui-control"
              type="button"
              disabled={
                blocked ||
                Boolean(selected?.conflicted || selected?.snapshotPending || selected?.invalid || selected?.uploading)
              }
              onClick={() => void continueToDraft(true)}
            >
              {m.studio_workspace_save_switch({}, options)}
            </Button>
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={blocked || Boolean(selected?.uploading)}
              onClick={() => void continueToDraft(false)}
            >
              {m.studio_workspace_discard_switch({}, options)}
            </Button>
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              onClick={() => {
                setPendingOpen(null);
                pendingDestination.current = null;
                setFocusCanvas(true);
                selectNavigation(true);
              }}
            >
              {m.studio_workspace_keep_editing({}, options)}
            </Button>
          </div>
        </section>
      ) : null}
      <ShellContextNavigation workspace label={m.studio_workspace_navigation({}, options)}>
        <fieldset className="studio-context-navigation studio-stack" disabled={startingBook}>
          {state.structure ? (
            <BookOrganizer
              controller={controller}
              state={state}
              onOpen={open}
              manuscriptHref={manuscriptHref}
              onOrganize={openOrganization}
              {...(bookHistory ? { history: bookHistory } : {})}
            />
          ) : null}
          {!chapterOnly ? (
            <section aria-label={draftHeading} className="studio-stack">
              <h2 ref={draftListHeading} tabIndex={-1}>{draftHeading}</h2>
              {input.profile.kind === 'book' && !manuscriptHref ? (
                <p className="studio-help">{m.studio_workspace_book_drafts_help({}, options)}</p>
              ) : null}
              {input.nativeDrafts && (draftDocuments.length > 0 || draftQuery) ? (
                <div className="grid min-w-0 gap-2">
                  <label htmlFor={`${id}-draft-filter`}>{copy.draftFilter}</label>
                  <Input
                    id={`${id}-draft-filter`}
                    type="search"
                    maxLength={512}
                    value={draftFilter}
                    onChange={(event) => setDraftFilter(event.currentTarget.value)}
                  />
                </div>
              ) : null}
              {draftPicker ? (
                <HostedDraftPickerView
                  picker={draftPicker}
                  disabled={departureRisk() || Boolean(selected?.invalid)}
                  onSelect={open}
                />
              ) : null}
              <StudioDraftNavigation
                choices={visibleDrafts}
                activePostId={canvas === 'document' ? postId : null}
                disabled={blocked}
                onOpen={open}
              />
              {!manuscriptHref &&
                !visibleDrafts.length &&
                (draftQuery ? (
                  <p role="status">{copy.noMatchingDrafts}</p>
                ) : (
                  <p>{m.studio_workspace_empty_page({}, options)}</p>
                ))}
              <VisitedPageNavigation
                section={draftHeading}
                busy={blocked}
                locale={locale}
                {...cursorPageNavigation(state.documentPages, state.documents.nextCursor, loadDraftPage)}
              />
              {state.failedDocumentPages ? (
                <Button
                  ref={retryDraftPage}
                  type="button"
                  variant="outline"
                  className="ui-control"
                  disabled={blocked}
                  onClick={(event) => {
                    if (state.failedDocumentPages)
                      loadDraftPage(state.failedDocumentPages, event.currentTarget, !event.detail);
                  }}
                >
                  {m.own_drafts_retry({}, options)}
                </Button>
              ) : null}
            </section>
          ) : null}
        </fieldset>
      </ShellContextNavigation>
      <fieldset className="studio-layout min-w-0" disabled={startingBook}>
        {organization.draft ? (
          <section
            id={`${id}-organization`}
            ref={organizationCanvas}
            hidden={canvas !== 'organize'}
            inert={canvas !== 'organize'}
            tabIndex={-1}
            aria-label={m.studio_book_organize({}, options)}
            className="studio-organization-canvas studio-stack"
          >
            <Button className="ui-control" type="button" variant="outline" onClick={returnToDocument}>
              {copy.returnToDocument}
            </Button>
            <BookOrganizationCanvas
              organization={organization}
              chapterLanguageOwner={chapterLanguageOwner}
              active={canvas === 'organize' && !pendingOrganization && !pendingOpen}
              disabled={blocked || !controller.canOrganize()}
              onCancel={() => {
                organization.discard();
                returnToDocument();
              }}
            />
          </section>
        ) : null}
        {creationVisited ? (
          <section
            id={`${id}-creation`}
            ref={creationCanvas}
            hidden={canvas !== 'create'}
            inert={canvas !== 'create'}
            tabIndex={-1}
            aria-label={copy.newDraft}
            className="studio-creation-canvas studio-stack"
          >
            {!discussion ? (
              <Button className="ui-control" type="button" variant="outline" onClick={returnToDocument}>
                {copy.returnToDocument}
              </Button>
            ) : null}
            {input.nativeDrafts ? (
              <NativeDraftComposer
                choices={draftChoices}
                viewer={draftDeviceAccount ?? null}
                onAcknowledged={acknowledgeDraft}
                key={`${input.visitKey}:${locale}`}
                controller={controller}
                active={canvas === 'create'}
                disabled={
                  !input.canCreateDraft ||
                  blocked ||
                  Boolean(selected?.dirty || selected?.snapshotPending || selected?.uploading)
                }
                onDepartureRiskChange={setNativeDraftRisk}
                onCommandPendingChange={setNativeCreationPending}
                onCreated={created}
              />
            ) : (
              <NewDraft
                controller={controller}
                active={canvas === 'create'}
                disabled={blocked || Boolean(selected?.dirty || selected?.snapshotPending || selected?.uploading)}
                onDepartureRiskChange={setNativeDraftRisk}
                onCommandPendingChange={setNativeCreationPending}
                onCreated={created}
              />
            )}
          </section>
        ) : null}
        <div
          id={`${id}-document`}
          className={postBook ? 'studio-document gap-2!' : 'studio-document'}
          hidden={canvas !== 'document'}
          inert={canvas !== 'document'}
          tabIndex={-1}
        >
          {selected ? (
            <TrialHost
              editor={writingCanvas}
              restore={() => authoringSelection.restore({ preventScroll: true })}
              bookHref={manuscriptHref}
              opening={state.gamebookEntryId}
              disabled={
                blocked || selected.conflicted || selected.snapshotPending || selected.uploading || !!selected.invalid
              }
              binding={
                activeOccurrenceId && outline && trialViewer && exact && selected.source.permissions.edit
                  ? {
                      locale,
                      viewer: trialViewer,
                      outline,
                      current: controller.current,
                      local: {
                        occurrenceId: activeOccurrenceId,
                        language: placements[0]?.defaultLanguage ?? editorPresentation?.lang ?? null,
                        exact,
                        body: selected.body,
                        title: selected.title,
                        dirty: selected.dirty,
                      },
                    }
                  : null
              }
            >
              <div className="studio-document-toolbar">
                <ActionBar label={documentTitle} className="py-1!">
                  {view === 'write' && !historyOpen && !readOnlyDocument ? (
                    <ScrolledTitle key={postId} canvas={writingCanvas} title={selected.title} />
                  ) : null}
                  <div className="min-w-0 flex-[1_0_6rem]">
                    <h2
                      ref={editorHeading}
                      tabIndex={-1}
                      className={historyOpen ? 'studio-toolbar-current' : 'sr-only'}
                    >
                      {documentTitle}
                    </h2>
                    {!selected.source.permissions.edit && !publishedDiscussion ? (
                      <p role="status">{m.studio_workspace_readonly({}, options)}</p>
                    ) : null}
                    <p className="studio-help" role="status">
                      {state.operation === 'save' ? (
                        m.studio_workspace_saving({}, options)
                      ) : selected.conflicted ? (
                        conflictCopy.retained
                      ) : unresolved && state.issue ? (
                        workspaceFailureMessage(state.issue.kind, locale)
                      ) : selected.invalid ? (
                        m.studio_workspace_snapshot_error({}, options)
                      ) : selected.uploading ? (
                        m.studio_workspace_upload_pending({}, options)
                      ) : selected.snapshotPending ? (
                        m.studio_workspace_snapshot_pending({}, options)
                      ) : deviceNotice && view === 'write' && !historyOpen && !tools.panel.open ? (
                        <button type="button" className="text-start underline underline-offset-2" onClick={tools.show}>
                          {deviceNotice}
                        </button>
                      ) : selected.dirty ? (
                        m.studio_workspace_unsaved({}, options)
                      ) : publishedDiscussion ? (
                        m.studio_workspace_published_document({}, options)
                      ) : (
                        <span className="max-sm:text-xs">
                          {m.studio_workspace_saved({}, options)}{' '}
                          <ActivityTime value={selected.source.revision.savedAt} locale={locale} inspect />
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-1">
                    <div
                      role="group"
                      className="flex min-w-0 flex-wrap items-center gap-1"
                      aria-label={m.studio_workspace_views({}, options)}
                    >
                      {!historyOpen ? (
                        <ToolbarButton
                          className="max-sm:min-h-11 max-sm:min-w-11"
                          icon={view === 'write' ? <Eye /> : readOnlyDocument ? <X /> : <PenLine />}
                          compact
                          label={previewAction}
                          key="preview"
                          type="button"
                          aria-controls={`${id}-canvas`}
                          disabled={view === 'write' && Boolean(selected.snapshotPending || selected.uploading)}
                          onClick={() => {
                            if (view === 'preview') return closePreview();
                            focusPreview.current = true;
                            setView('preview');
                          }}
                        />
                      ) : null}
                      {!historyOpen && view === 'write' ? <TrialActions /> : null}
                      <ToolbarButton
                        className="max-sm:min-h-11 max-sm:min-w-11"
                        icon={historyOpen ? <X /> : <History />}
                        compact
                        label={historyOpen ? copy.closeHistory : m.studio_workspace_versions({}, options)}
                        key="history"
                        type="button"
                        variant="ghost"
                        aria-expanded={historyOpen}
                        aria-controls={`${id}-history`}
                        disabled={!historyOpen && (blocked || selected.snapshotPending || selected.uploading)}
                        onClick={(event) =>
                          historyOpen
                            ? closeHistory()
                            : showHistory(event.detail === 0 && document.activeElement === event.currentTarget)
                        }
                      />
                    </div>
                    {!historyOpen && view === 'write' ? tools.trigger : null}
                    {conflictKey ? (
                      <Button
                        className="ui-control"
                        ref={conflictButton}
                        type="button"
                        variant="outline"
                        aria-haspopup="dialog"
                        aria-expanded={conflictOpen}
                        onClick={() => setReviewingConflict(conflictOpen ? null : conflictKey)}
                      >
                        {conflictCopy.review}
                      </Button>
                    ) : null}
                    {!readOnlyDocument ? (
                      <Button
                        className="ui-control"
                        type="button"
                        disabled={
                          !selected.source.permissions.edit ||
                          state.deviceNativeBlocked ||
                          selected.conflicted ||
                          Boolean(state.operation) ||
                          (unresolved && state.issue?.kind !== 'uncertain' && state.issue?.kind !== 'unavailable') ||
                          selected.snapshotPending ||
                          selected.invalid ||
                          selected.uploading ||
                          !selected.title.trim() ||
                          (!selected.dirty && !unresolved)
                        }
                        onClick={() => void controller.save()}
                      >
                        {m.studio_workspace_save({}, options)}
                      </Button>
                    ) : null}
                  </div>
                </ActionBar>
                <div hidden={view !== 'write' || historyOpen}>{tools.ribbon}</div>
              </div>
              <ResourceDetailsDialog
                label={conflictCopy.review}
                triggerRef={conflictButton}
                locale={locale}
                open={conflictOpen}
                onOpenChange={(open) => {
                  if (!open) setReviewingConflict(null);
                }}
              >
                {conflictOpen ? (
                  <StudioRevisionConflict
                    key={conflictKey}
                    controller={controller}
                    selected={selected}
                    onCancel={() => {
                      setReviewingConflict(null);
                    }}
                  />
                ) : null}
              </ResourceDetailsDialog>
              {/* Visibility never replaces the editor, its selection, undo or upload owners. */}
              <section
                id={`${id}-canvas`}
                ref={writingCanvas}
                hidden={view !== 'write' || historyOpen}

                aria-label={m.studio_workspace_write_region({}, options)}
                className={
                  postBook ? 'studio-writing-canvas studio-stack gap-2!' : 'studio-writing-canvas studio-stack'
                }
              >
                <div className="editor-draft-layout">
                  <DraftPanel {...tools.panel}>
                    {selected.source.native && controller.canEditBookCatalogueSubjects() ? (
                      <BookCatalogueSubjects
                        key={`book-catalogue-subjects:${postId}:${editorGeneration}`}
                        subjectIds={selected.source.native.subjectIds}
                        disabled={
                          blocked ||
                          selected.conflicted ||
                          selected.snapshotPending ||
                          selected.invalid ||
                          selected.uploading ||
                          state.deviceNativeBlocked ||
                          state.deviceAutosaveSuspended
                        }
                        save={controller.saveBookCatalogueSubjects}
                      />
                    ) : null}
                    {canImportOutline ? (
                      <BookOutlineImport
                        key={`outline:${postId}:${editorGeneration}`}
                        body={selected.body}
                        disabled={
                          canvas !== 'document' ||
                          blocked ||
                          nativeCreationPending ||
                          selected.conflicted ||
                          selected.snapshotPending ||
                          selected.invalid ||
                          selected.uploading
                        }
                        apply={importOutline}
                      />
                    ) : null}
                    {deviceDraftViewer ? (
                      <DeviceDraftControl
                        controller={controller}
                        viewer={deviceDraftViewer}
                        selected={selected}
                        onNotice={setDeviceNotice}
                      />
                    ) : null}
                    <ExactVersionDetails exact={selected.source.revision.exact} />
                    <div className="studio-action-row">
                      {discard ? (
                        <>
                          <p>{m.studio_workspace_discard_prompt({}, options)}</p>
                          <Button
                            className="ui-control"
                            type="button"
                            variant="destructive"
                            disabled={blocked || selected.uploading}
                            onClick={() => {
                              controller.discard();
                              setDiscard(false);
                            }}
                          >
                            {m.studio_workspace_discard({}, options)}
                          </Button>
                          <Button
                            className="ui-control"
                            type="button"
                            variant="outline"
                            onClick={() => setDiscard(false)}
                          >
                            {m.studio_workspace_keep_changes({}, options)}
                          </Button>
                        </>
                      ) : (
                        <Button
                          className="ui-control"
                          type="button"
                          variant="outline"
                          disabled={blocked || !selected.dirty || selected.uploading}
                          onClick={() => setDiscard(true)}
                        >
                          {m.studio_workspace_discard_review({}, options)}
                        </Button>
                      )}
                      <Button
                        className="ui-control"
                        type="button"
                        variant="outline"
                        disabled={blocked || selected.dirty || selected.snapshotPending || selected.uploading}
                        onClick={() => void controller.open(selected.source.revision.exact.postId)}
                      >
                        {m.studio_workspace_reload({}, options)}
                      </Button>
                    </div>
                  </DraftPanel>
                  <div
                    ref={writingSurface}
                    className="editor-draft-page studio-stack"
                    onBlurCapture={(event) => authoringSelection.remember(event.target)}
                  >
                    {readOnlyDocument ? (
                      <p ref={readOnlyTitle} tabIndex={-1} className="text-xl font-semibold">
                        {documentTitle}
                      </p>
                    ) : (
                      <WritingTitle
                        data-studio-title="true"
                        label={m.studio_workspace_title({}, options)}
                        id={`${id}-title`}
                        value={selected.title}
                        disabled={
                          !selected.source.permissions.edit ||
                          nativeCreationPending ||
                          startingBook ||
                          state.operation === 'publish' ||
                          state.operation === 'withdraw' ||
                          pendingDraftBlock ||
                          (unresolved && Boolean(state.review))
                        }
                        onTitle={(title) => controller.changeTitle(title)}
                      />
                    )}
                    {draftDeviceIdentity && editPosition.hasPosition ? (
                      <div className="studio-action-row">
                        <Button
                          className="ui-control-sm"
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={blocked}
                          onClick={() => {
                            if (!editorCurrent() || !visibleWorkbenchTarget(writingCanvas.current)) return;
                            setPositionUnavailable(editPosition.resume() ? null : positionVisit);
                          }}
                        >
                          {m.studio_workspace_resume_editing({}, options)}
                        </Button>
                        {positionUnavailable === positionVisit ? (
                          <p role="status">{m.studio_workspace_edit_position_unavailable({}, options)}</p>
                        ) : null}
                      </div>
                    ) : null}
                    <RichTextEditor
                      {...extensions}
                      {...editorPresentation}
                      {...(upload ? { upload } : {})}
                      labels={editorLabels}
                      lang={language}
                      key={`${postId}:${selected.editorGeneration}`}
                      value={selected.body}
                      appendBlocksRef={appendOutlineBlocks}
                      label={
                        input.profile.kind === 'book'
                          ? m.studio_workspace_chapter_document({}, options)
                          : m.studio_workspace_article_document({}, options)
                      }
                      className="studio-rich-text"
                      toolbar="always"
                      toolbarHost={tools.toolbarHost}
                      placeholder={writingControlsCopy(locale).placeholder}
                      readOnly={!selected.source.permissions.edit || startingBook}
                      disabled={
                        nativeCreationPending ||
                        startingBook ||
                        state.operation === 'publish' ||
                        state.operation === 'withdraw' ||
                        pendingDraftBlock ||
                        (unresolved && Boolean(state.review))
                      }
                      {...(draftDeviceIdentity
                        ? {
                            onEditPosition: editPosition.record,
                            editPositionRef: editPosition.restoreRef,
                            outlineWordTarget: editorWordTarget(wordTarget, locale),
                          }
                        : {})}
                      onChange={(body) => {
                        if (editorCurrent()) controller.changeBody(body);
                      }}
                      onSnapshotPending={() => {
                        if (editorCurrent()) controller.snapshotPending();
                      }}
                      onSnapshotError={() => {
                        if (editorCurrent()) controller.snapshotError();
                      }}
                      onUploadState={(uploadState) => {
                        if (editorCurrent()) controller.uploadState(uploadState !== 'ready');
                      }}
                      onSave={() => {
                        if (editorCurrent()) void controller.save();
                      }}
                    />
                  </div>
                </div>
              </section>
              {canvas === 'document' && view === 'preview' && !historyOpen ? (
                <div
                  className="outline-hidden"
                  ref={previewCanvas}
                  tabIndex={-1}
                  onKeyDown={(event) => {
                    if (
                      event.key === 'Escape' &&
                      !event.defaultPrevented &&
                      event.currentTarget.contains(event.target as Node)
                    ) {
                      event.preventDefault();
                      closePreview();
                    }
                  }}
                >
                  <WorkingPreview
                    controller={controller}
                    selected={selected}
                    presentation={presentation}
                    workspaceVisit={input.visitKey}
                    title={documentTitle}
                    locale={locale}
                  />
                </div>
              ) : null}
              <section
                id={`${id}-history`}
                hidden={!historyOpen}
                className="studio-history-canvas studio-stack"
                aria-label={m.studio_workspace_versions({}, options)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && !event.defaultPrevented) {
                    event.preventDefault();
                    closeHistory();
                  }
                }}
              >
                {historyVisited ? (
                  <StudioVersions
                    key={postId}
                    controller={controller}
                    state={state}
                    presentation={presentation}
                    active={canvas === 'document' && historyOpen}
                    headingRef={historyHeading}
                    workingHelp={copy.historyHelp}
                  />
                ) : null}
              </section>
            </TrialHost>
          ) : manuscriptHref ? null : (
            <section className="studio-empty">
              <h2>{draftHeading}</h2>
              <p>
                {input.canCreateDraft
                  ? m.studio_workspace_empty_create({}, options)
                  : m.studio_workspace_empty_open({}, options)}
              </p>
            </section>
          )}
          {refreshPublication && !unresolved && !state.busy ? (
            publicationTools
          ) : !chapterOnly ? (
            <div className="studio-publication-region">
              {!showPublishingLimit && publishingUnavailable ? (
                <p className="studio-help" role="status">
                  {publishingLimit}
                </p>
              ) : null}
              {!input.publicationUnavailableReason || publicationTools || hostedReleaseReader ? (
                <WorkbenchRegion
                  title={
                    state.published?.readbackSelection ? m.studio_article_acknowledged({}, options) : copy.publication
                  }
                  initiallyOpen={Boolean(chapterLanguageOwner && state.currentBookPublication && !selected)}
                  revealRef={revealPublication}
                  attention={
                    Boolean(state.review || state.published || state.issue?.replacedPublicationId) ||
                    state.operation === 'review' ||
                    state.operation === 'withdraw-review'
                  }
                >
                  {!discussion && !chapterLanguageOwner ? (
                    <p className="studio-help">{m.studio_workspace_private_help({}, options)}</p>
                  ) : null}
                  {!input.publicationUnavailableReason ? (
                    <StudioPublication
                      controller={controller}
                      state={state}
                      articlePresentation={(review) => ({
                        ...creationLabels.current?.(review),
                        ...articlePresentation?.(review),
                        ...(distinction && exact && review.target.kind === 'article' &&
                          review.articleSnapshot?.boardId === selectedDraft?.row.destination?.boardId &&
                          sameExact(exact, review.target.document)
                          ? { distinction } : {}),
                      })}
                      bookOwner={chapterLanguageOwner}
                      manuscriptHref={manuscriptHref}
                      releaseLinks={releaseLinks}
                    />
                  ) : (
                    releaseLinks
                  )}
                  {publicationTools}
                </WorkbenchRegion>
              ) : null}
            </div>
          ) : null}
        </div>
      </fieldset>
      {starter ? (
        <div className="studio-book-start-region" hidden={canvas !== 'document'} inert={canvas !== 'document'}>
          <HostedBookStartAction
            state={startState}
            eligible={Boolean(savedOpeningForBook(state)) && !unresolved && starter.isCurrent()}
            start={starter.start}
            retry={starter.retry}
          />
        </div>
      ) : null}
    </section>
  );
}

/** The working snapshot is independent of saved-version readers and never owns an editor or a body copy. */
function WorkingPreview({
  controller,
  selected,
  presentation,
  workspaceVisit,
  title,
  locale,
}: {
  controller: StudioController;
  selected: WorkingDocument;
  presentation: StudioPresentation;
  workspaceVisit: string;
  title: string;
  locale: Locale;
}) {
  const { source, body, editorGeneration, snapshotPending, invalid } = selected;
  const { postId, revisionId, sha256 } = source.revision.exact;
  const options = { locale };
  // Titles and upload status do not replace structured content. A save acknowledgement does replace its source.
  const readerIdentity = useMemo(
    () => ({}),
    [controller, workspaceVisit, locale, source, body, editorGeneration, snapshotPending, invalid],
  );
  const visitKey = `studio-working:${workspaceVisit}:${locale}:${postId}:${editorGeneration}:${revisionId}:${sha256}`;
  const isReaderCurrent = () => {
    const live = controller.snapshot().selected;
    return (
      getLocale() === locale &&
      controller.isEditorCurrent(postId, editorGeneration) &&
      live?.source === source &&
      live.body === body &&
      !live.snapshotPending &&
      !live.invalid
    );
  };
  return (
    <StudioDraftPreview heading="h2" title={title} unsaved={selected.dirty} locale={locale}>
      {invalid || snapshotPending ? (
        <p role="status">
          {invalid ? m.studio_workspace_snapshot_error({}, options) : m.studio_workspace_snapshot_pending({}, options)}
        </p>
      ) : (
        <PostReadingBody
          renderExtension={previewStudioExtension}
          {...presentation.reader?.(source.revision.exact)}
          document={selected.dirty ? body : source.revision.body}
          readerIdentity={readerIdentity}
          isReaderCurrent={isReaderCurrent}
          visitKey={visitKey}
          wideVisitKey={visitKey}
          locale={locale}
        />
      )}
      <div className="studio-preview-source" role="group" aria-label={m.studio_revision_current({}, options)}>
        <p className="studio-help">
          {m.studio_revision_current({}, options)} ·{' '}
          <time dateTime={source.revision.savedAt} title={source.revision.savedAt}>
            {m.studio_workspace_saved_at({ savedAt: fullDateTime(source.revision.savedAt, locale) }, options)}
          </time>
        </p>
        <ExactVersionDetails exact={source.revision.exact} />
      </div>
    </StudioDraftPreview>
  );
}

function NewDraft({
  controller,
  active,
  disabled,
  onDepartureRiskChange,
  onCommandPendingChange,
  onCreated,
}: {
  controller: StudioController;
  active: boolean;
  disabled: boolean;
  onDepartureRiskChange: (atRisk: boolean) => void;
  onCommandPendingChange: (pending: boolean) => void;
  onCreated: () => void;
}) {
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  const [form, setForm] = useState({ title: '', version: 0 });
  const currentForm = useRef(form);
  const submitted = useRef<typeof form | null>(null);
  const [pending, setPending] = useState(false);
  const formElement = useRef<HTMLFormElement>(null);
  const selection = useAuthoringSelection(formElement, String(form.version));
  const previouslyActive = useRef(active);
  const options = { locale: getLocale() };
  const id = useId();
  useLayoutEffect(() => {
    if (active && !previouslyActive.current) selection.restore();
    previouslyActive.current = active;
  }, [active, selection]);
  useEffect(() => {
    onDepartureRiskChange(Boolean(form.title || pending));
    return () => onDepartureRiskChange(false);
  }, [form, pending, onDepartureRiskChange]);
  useEffect(() => {
    onCommandPendingChange(pending);
    return () => onCommandPendingChange(false);
  }, [pending, onCommandPendingChange]);
  useEffect(() => {
    const attempt = submitted.current;
    if (!attempt || state.operation || !controller.current()) return;
    if (state.result === 'created') {
      submitted.current = null;
      setPending(false);
      if (currentForm.current.version === attempt.version) {
        const empty = { title: '', version: attempt.version + 1 };
        currentForm.current = empty;
        setForm(empty);
        onCreated();
      }
    } else if (state.issue && !controller.hasUnresolvedCommand()) {
      submitted.current = null;
      setPending(false);
    }
  }, [controller, state.operation, state.result, state.issue, onCreated]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!active || disabled || submitted.current || !currentForm.current.title.trim()) return;
    const attempt = currentForm.current;
    submitted.current = attempt;
    setPending(true);
    await controller.createDraft(attempt.title);
    if (!controller.hasUnresolvedCommand() && controller.snapshot().result !== 'created') {
      submitted.current = null;
      setPending(false);
    }
  }
  return (
    <form
      ref={formElement}
      className="studio-new-draft studio-stack"
      aria-label={workbenchCopy[getLocale()].newDraft}
      onBlurCapture={(event) => selection.remember(event.target)}
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') {
          event.preventDefault();
          event.stopPropagation();
          formElement.current?.requestSubmit();
        }
      }}
      onSubmit={(event) => void submit(event)}
    >
      <label htmlFor={id}>{m.studio_workspace_new_title({}, options)}</label>
      <Input
        id={id}
        value={form.title}
        required
        disabled={disabled && !pending}
        onChange={(event) => {
          const next = { title: event.target.value, version: currentForm.current.version + 1 };
          currentForm.current = next;
          setForm(next);
        }}
      />
      <Button className="ui-control" type="submit" disabled={disabled || pending || !form.title.trim()}>
        {m.studio_workspace_create({}, options)}
      </Button>
      {disabled ? <p className="studio-help">{m.studio_workspace_create_wait({}, options)}</p> : null}
    </form>
  );
}
