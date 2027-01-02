import { useRouter } from '@tanstack/react-router';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import type { PassageEditReader } from '@rezics/editor';
import { PassageHandoff } from '../ai/passage-handoff';
import { ManuscriptBylinePicker } from './manuscript-byline';
import { bylineCopy } from './manuscript-byline-copy';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import type { SceneInsertion } from './history-scene-view';
import { ShareOpening } from './manuscript-opening-share';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { HostedPublicationPointLink } from './hosted-publication-point-link';
import { RevisionReference } from './version-reference';
import { WritingTitle } from './writing-title';
import { DocumentBar, DocumentBarHost } from '../shell/document-bar';
import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import type { MenuEntry } from '@rezics/ui/menu';
import { writingControlsCopy } from './writing-controls-copy';
import { checkpointCopy } from './chapter-checkpoint-copy';
import { ManuscriptMenus, WritingCounts, WritingInspector } from './manuscript-controls';
import './manuscript-desk.css';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronRight,
  Eye,
  FileDiff,
  FileJson,
  FileText,
  HardDriveDownload,
  History,
  LockKeyhole,
  Maximize2,
  Minimize2,
  PanelRight,
  Pencil,
  Plus,
  X,
} from 'lucide-react';
import { ActionBar, ToolbarButton } from '@rezics/ui/toolbar';
import { WorkspaceSectionButton } from '../shell/workspace-section';
import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { hasDocumentContent } from '@rezics/document';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel, FieldTitle } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { DocumentBody } from '../document-body';
import { previewStudioExtension, StudioDraftPreview } from './draft-preview';
import { useAuthoringSelection, visibleWorkbenchTarget } from './workbench-region';
import { OpeningReaderLink, OpeningReviewContent, openingDecision } from './manuscript-editor-opening';
import { PreferredRichTextEditor } from '../editor/preferred-rich-text-editor';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { studioBlocksEditor } from './blocks-editor';
import { chapterEditor } from './chapter-editor';
import type { chapterDestinations } from './narrata-choice';
import { readDraftPointLocation } from './hosted-draft-point-location';
import { translationAttachmentHelp } from './gamebook-release-copy';
import { focusStoryBlock, sourceMarker } from './narrata-source-address';
import { TrialHost } from './narrata-trial-entry';
import {
  hostedBookNative,
  hostedDraftPointNative,
  hostedOutlineWindowNative,
  hostedRootAppendNative,
} from './hosted-actions';
import {
  sameHostedTarget,
  sameHostedViewer,
  type HostedOwnedBook,
  type HostedBookNative,
  type HostedDraftPointNative,
  type HostedRootAppendNative,
} from './hosted-contract';
import { manuscriptBookLink, manuscriptDraftLink } from './book-toc';
import { ShellPathLink } from '../shell/path-link';
import { hostedOwnerBookHref, hostedOwnerBookSearch } from './hosted-inventory';
import { manuscriptNative } from './manuscript-actions';
import type { ManuscriptView } from './manuscript-contract';
import type { DraftHit, DraftReturn } from './manuscript-find';
import { MarkerContext } from './manuscript-marker';
import { useDraftReview, type ReviewRoute } from './manuscript-find-review';
import { findCopy } from './manuscript-find-copy';
import { useManuscriptProgress } from './manuscript-progress';
import { writingDeskCopy } from './writing-desk-copy';
import { releaseCopy } from './hosted-release-preparation-copy';
import { manuscriptCopy } from './manuscript-editor-copy';
import { ManuscriptList, ManuscriptReadOnly, ManuscriptVersions } from './manuscript-editor-history';
import { ManuscriptReference } from './manuscript-reference';
import { sceneCopy } from './chapter-scene-copy';
import { referenceCopy } from './manuscript-reference-copy';
import { ChapterReturn } from './manuscript-return-view';
import { useChapterRecovery } from './use-chapter-recovery';
import { ChapterCheckpoint, ChapterRecoveryIssue } from './chapter-checkpoint-view';
import { intakeCopy } from './manuscript-intake-copy';
import { ManuscriptIntake } from './manuscript-intake-view';
import { ManuscriptPaste } from './manuscript-editor-paste';
import type { ManuscriptSubjectReturn } from './manuscript-subject-return';
import { ManuscriptSubjects } from './manuscript-editor-subjects';
import { returnCopy } from './manuscript-return-copy';
import { chapterEditsCopy } from './chapter-edits-copy';
import { ManuscriptRecovery, type ChapterDecision } from './manuscript-editor-recovery';
import { manuscriptImagesAvailable, manuscriptUploader, useManuscriptImages } from './manuscript-editor-media';
import {
  exactTarget,
  ManuscriptEditorVisit,
  validManuscriptTitle,
  type ManuscriptBinding,
  type ManuscriptSelection,
  type OpeningReview,
} from './manuscript-editor-visit';
import { workbenchCopy } from './workbench-copy';
import { workspaceEditorLabels } from './workspace-language';

export type OpeningSummary = Pick<ManuscriptView, 'title' | 'visibility' | 'openingChanged' | 'publishedRevisionId'>;
export type OpeningObservation = { owner: HostedOwnedBook; summary: OpeningSummary | null };

type Props = {
  directCreation?: boolean;
  directOpening?: boolean;
  fromChapterList?: boolean;
  startNext?: (() => void) | undefined;
  creation?: ManuscriptSubjectReturn | undefined;
  binding: ManuscriptBinding;
  bookHref?: string | undefined;
  owner: HostedOwnedBook | undefined;
  chapterNumber?: number | undefined;
  destinations?: ReturnType<typeof chapterDestinations> | undefined;
  onNavigationChange?: ((revision: string | null) => void) | undefined;
  selection: ManuscriptSelection;
  hit?: DraftHit | undefined;
  citation?: DraftReturn['citation'];
  revisionPass?: ReviewRoute | undefined;
  current: () => boolean;
  onBack: (refresh: boolean, revisionId?: string, documentId?: string) => void;
  offerChapterReview: boolean;
  onPlaced?: ((owner: HostedOwnedBook) => void) | undefined;
  onOpening?: ((observation: OpeningObservation) => void) | undefined;
};
const books: Pick<HostedBookNative, 'readOwn'> & HostedDraftPointNative & HostedRootAppendNative = {
  readOwn: (...args) => hostedBookNative.readOwn(...args),
  appendRootChapter: (...args) => hostedRootAppendNative.appendRootChapter(...args),
  writeDraftPoint: (...args) => hostedDraftPointNative.writeDraftPoint(...args),
};

export function ManuscriptEditor(props: Props) {
  const { binding, current, onNavigationChange } = props;
  const [restart, setRestart] = useState<{ origin: ManuscriptSelection; draft: ManuscriptSelection }>();
  const selection = restart?.origin === props.selection ? restart.draft : props.selection;
  const [visit, setVisit] = useState<ManuscriptEditorVisit>();
  useLayoutEffect(() => {
    const editor = new ManuscriptEditorVisit(
      selection,
      binding,
      {
        native: manuscriptNative,
        books,
        ...(onNavigationChange
          ? {
              navigation: {
                read: (data, signal) => readDraftPointLocation({ data, signal }),
                replace: onNavigationChange,
              },
            }
          : {}),
      },
      current,
    );
    setVisit(editor);
    void editor.open();
    return editor.dispose;
  }, [selection, binding, current, onNavigationChange]);
  if (!visit || visit.selection !== selection) return null;
  const reopen = () => {
    const target = visit.savedTarget();
    if (!target || selection.kind === 'create') return;
    setRestart({
      origin: props.selection,
      draft:
        selection.kind === 'chapter'
          ? visit.snapshot().outlineConflict
            ? { kind: 'chapter', catalogueId: target.catalogueId, documentId: target.documentId }
            : { ...selection, documentId: target.documentId }
          : { ...selection },
    });
  };
  return <Editor {...props} selection={selection} visit={visit} reopen={reopen} />;
}

export function ManuscriptEnded({ locale }: { locale: Locale }) {
  const options = { locale };
  return (
    <div role="alert" className="studio-stack">
      <p>{m.studio_workspace_ended({}, options)}</p>
      <a className="studio-skip" href={localizeHref('/studio?books=1', options)}>
        {m.studio_books_reopen({}, options)}
      </a>
    </div>
  );
}

function BookLinks({
  owner,
  locale,
  bookHref,
  created,
  routed,
}: {
  owner: HostedOwnedBook;
  locale: Locale;
  bookHref?: string | undefined;
  created?: boolean;
  routed?: boolean;
}) {
  const href = bookHref ?? localizeHref(hostedOwnerBookHref(owner.item, owner.viewer), { locale });
  return (
    <div className="studio-action-row">
      {created ? (
        <ShellPathLink
          path="/studio"
          search={{ ...hostedOwnerBookSearch(owner.item, owner.viewer), chapter: 'new' }}
          className={buttonVariants({ className: 'ui-control' })}
          href={href + '&chapter=new'}
        >
          <Plus aria-hidden />
          {manuscriptCopy[locale].newChapter}
        </ShellPathLink>
      ) : null}
      {/* An inline editor already has the Book URL. Reopen the document to replace that visit and its saved pins. */}
      <ShellPathLink
        className={
          created
            ? buttonVariants({ variant: 'secondary', className: 'ui-control' })
            : 'studio-skip min-h-11 font-semibold'
        }
        {...(created || routed ? manuscriptBookLink(href) : { href })}
      >
        {manuscriptCopy[locale].openBook}
      </ShellPathLink>
      <ShellPathLink className="studio-skip min-h-11 px-2" {...manuscriptBookLink(href + '&points=1')}>
        {m.studio_draft_point_entry({}, { locale })}
      </ShellPathLink>
    </div>
  );
}

function Editor({
  visit,
  binding,
  hit,
  citation,
  revisionPass,
  selection,
  chapterNumber,
  destinations,
  owner,
  bookHref,
  directCreation,
  directOpening,
  fromChapterList,
  startNext,
  creation,
  onBack,
  onOpening,
  offerChapterReview,
  onPlaced,
  reopen,
}: Props & { visit: ManuscriptEditorVisit; reopen: () => void }) {
  const { locale } = binding;
  const options = { locale };
  const copy = manuscriptCopy[locale];
  const id = useId();
  const state = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const { phase, saved, working, snapshot, error, review, dirty, uploading } = state;
  // Creation reaches this phase only after the original private revision and owner were read back.
  // Keep the receipt links usable if the author leaves first or navigation is unavailable.
  const router = useRouter({ warn: false });
  const origin = useRef(router?.history.location);
  const created = selection.kind === 'create' && phase === 'created' ? state.created : null;
  useVisibleRead(created, created && router ? 0 : null, () => {
    if (!created || !router || !origin.current || !visit.isCurrent() || visit.snapshot().created !== created) return;
    const location = router.history.location;
    if (
      router.state.status === 'pending' ||
      location.href !== origin.current.href ||
      location.state.__TSR_key !== origin.current.state.__TSR_key
    )
      return;
    void router
      .navigate({
        to: '/studio',
        search: hostedOwnerBookSearch(created.item, created.viewer),
        replace: Boolean(directCreation),
      })
      .catch(() => undefined);
  });
  const writing = useRef<HTMLDivElement>(null);
  const targeted = Boolean(hit || revisionPass || (selection.kind === 'chapter' && selection.placement?.sourceJump));
  const recovery = useChapterRecovery(visit, binding, owner, state, targeted);
  const progress = useManuscriptProgress(
    visit,
    binding,
    state,
    () =>
      !targeted &&
      !recovery.problem &&
      !state.acknowledged &&
      (!dirty || recovery.canResume()) &&
      !error &&
      phase === 'editing' &&
      visibleWorkbenchTarget(writing.current),
  );
  const passage = useRef<PassageEditReader>(null);
  const [missed, setMissed] = useState(false);
  const [kept, setKept] = useState(false);
  const [chapterDecision, setChapterDecision] = useState<ChapterDecision>();
  useLayoutEffect(() => {
    if (chapterDecision && chapterDecision.staged !== state) {
      setChapterDecision(undefined);
      setKept(false);
    }
  }, [chapterDecision, state]);
  const keptNotice = useRef<HTMLParagraphElement>(null);
  const desk = writingDeskCopy[locale];
  useLayoutEffect(() => {
    if (kept) keptNotice.current?.focus();
    if (!dirty || error) setKept(false);
  }, [kept, dirty, error]);
  const phone = useIsMobile();
  const host = useContext(DocumentBarHost);
  const fullPage = Boolean(host && (bookHref || directCreation));
  const layout = useRef<HTMLDivElement>(null);
  const [toolbarHost, setToolbarHost] = useState<HTMLDivElement | null>(null);
  const [panel, setPanel] = useState<'reference' | 'history' | 'pinned' | 'properties'>();
  const [focused, setFocused] = useState(false);
  const [command, setCommand] = useState<{
    kind: 'checkpoint' | 'return' | 'paste' | 'intake' | 'placement';
    state: typeof state;
  }>();
  const reference = panel === 'reference';
  const history = panel === 'history' || panel === 'pinned';
  const properties = panel === 'properties';
  const controls = writingControlsCopy(locale);
  const licence = useRef<HTMLInputElement>(null);
  const [showMissing, setShowMissing] = useState(false);
  useLayoutEffect(() => {
    if (command && command.state !== state) setCommand(undefined);
  }, [command, state]);
  useLayoutEffect(() => {
    if (working.licence.trim()) setShowMissing(false);
  }, [working.licence]);
  useLayoutEffect(() => {
    if (!creation?.pending || !saved) return;
    if (creation.pending.id && saved.subjectIds.includes(creation.pending.id)) creation.dismiss();
    else setPanel('properties');
  }, [creation?.pending, saved]);
  const { restoreRef, attach } = progress.editPosition;
  const pass = useDraftReview(revisionPass, locale, visit, state, restoreRef);
  const revealedPassage = useRef<DraftHit | undefined>(undefined);
  const restorePosition = useMemo(() => {
    if (!hit) return attach;
    // The editor attaches its imperative handle once before the editable view exists,
    // then again with the mounted view. Only the current, untouched head can take focus.
    return (restore: typeof restoreRef.current) => {
      restoreRef.current = restore;
      if (!restore || revealedPassage.current === hit || !saved) return;
      const frame = requestAnimationFrame(() => {
        const state = visit.snapshot();
        if (
          revealedPassage.current === hit ||
          !visit.isCurrent() ||
          state.saved !== saved ||
          state.dirty ||
          state.phase !== 'editing'
        )
          return;
        if (!sameHostedTarget(saved, hit.item)) {
          revealedPassage.current = hit;
          setMissed(true);
        } else if (restore(hit.passage)) {
          revealedPassage.current = hit;
          setMissed(false);
        } else setMissed(true);
      });
      return () => {
        cancelAnimationFrame(frame);
        restoreRef.current = null;
      };
    };
  }, [restoreRef, attach, hit, saved, visit]);
  const [preview, setPreview] = useState(false);
  const caret = useAuthoringSelection(writing, id);
  const restore = useRef(false);
  const previewPanel = useRef<HTMLDivElement>(null);
  const [sceneReceipt, setSceneReceipt] = useState<ReturnType<ManuscriptEditorVisit['startFromFile']>>();
  const [inserted, setInserted] = useState<SceneInsertion>();
  const undoInsertion = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!inserted) return;
    if (inserted.staged !== state) setInserted(undefined);
    else if (!history) undoInsertion.current?.focus();
  }, [inserted, state, history]);
  const undoScene = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!sceneReceipt) return;
    if (sceneReceipt.staged !== state) setSceneReceipt(undefined);
    else undoScene.current?.focus();
  }, [sceneReceipt, state]);
  const referencePanel = useRef<HTMLElement>(null);
  const returnToWriting = () => {
    const target = caret.restore({ preventScroll: true });
    if (target) {
      const range = target.isContentEditable ? document.getSelection() : null;
      const focus = range?.focusNode?.parentElement;
      (focus && target.contains(focus) ? focus : target).scrollIntoView({ block: 'nearest' });
    }
    return target ?? false;
  };
  const closePanel = () => {
    setPanel(undefined);
    restore.current = true;
  };
  function togglePanel(next: NonNullable<typeof panel>) {
    if (panel === next || (next === 'history' && history)) closePanel();
    else {
      setPreview(false);
      setFocused(false);
      setPanel(next);
    }
  }
  const [placementTitle, setPlacementTitle] = useState<string>();
  const [proposedTitle, setProposedTitle] = useState('');
  const labels = useMemo(
    () => ({ ...workspaceEditorLabels(locale), moreTools: controls.tools }),
    [locale, controls.tools],
  );
  const opening = selection.kind !== 'chapter';
  const placement = !state.outlineConflict && selection.kind === 'chapter' ? selection.placement : undefined;
  const language = placement?.language ?? locale;
  const outlineRevision = state.outlineConflict ? undefined : (placement?.revisionId ?? owner?.item.headRevisionId);
  const extensions = useMemo(() => {
    if (selection.kind !== 'chapter' || !outlineRevision) return studioBlocksEditor;
    return chapterEditor({
      destinations,
      outline: { catalogueId: selection.catalogueId, revision: outlineRevision, native: hostedOutlineWindowNative },
      locale,
      language,
      current: visit.isCurrent,
      viewer: binding.viewer,
      csrfToken: binding.csrfToken,
      occurrenceId: selection.placement?.occurrenceId,
      acceptAppend: visit.acceptAppend,
      documentId: () => visit.snapshot().saved?.documentId ?? selection.documentId,
      body() {
        const draft = visit.snapshot();
        return draft.phase === 'editing' &&
          draft.snapshot === 'ready' &&
          !draft.uploading &&
          draft.error?.kind !== 'stale'
          ? draft.working.body
          : null;
      },
    });
  }, [binding.csrfToken, binding.viewer, language, locale, selection, outlineRevision, destinations, visit]);
  const jumped = useRef(false);
  useEffect(() => {
    const address = placement?.sourceJump;
    const canvas = writing.current;
    if (jumped.current || !address || !canvas || phase !== 'editing' || !saved || dirty) return;
    const marker = sourceMarker(saved.body, address);
    if (!marker) return;
    const focus = () => {
      if (!visit.isCurrent() || jumped.current || !canvas.isConnected) return;
      const block = canvas.querySelector('[data-block-id="' + CSS.escape(marker) + '"]');
      if (!block?.querySelector('[data-choice-edit], [data-variant-edit]')) return;
      jumped.current = focusStoryBlock(canvas, marker, address);
      if (jumped.current) observer.disconnect();
    };
    const observer = new MutationObserver(focus);
    observer.observe(canvas, { childList: true, subtree: true });
    const frame = requestAnimationFrame(focus);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [visit, placement, phase, saved, dirty]);
  const title = placementTitle ?? placement?.title ?? saved?.title ?? '';
  const alreadyPinned = saved && placement && sameHostedTarget(saved, placement.target);
  const published = saved?.visibility === 'published';
  const sending = phase === 'sending';
  const pending =
    sending || phase === 'preparing' || phase === 'confirming' || phase === 'opening' || phase === 'copying';
  const unresolved = () => ['sending', 'uncertain'].includes(visit.snapshot().phase);
  const busy = phase !== 'editing';
  const stale = error?.kind === 'stale';
  // After a save or visibility change the live document can be newer than the inventory row.
  const activeDocument =
    selection.kind !== 'create' &&
    phase === 'editing' &&
    !error &&
    !history &&
    !uploading &&
    !state.copiedFrom &&
    owner?.item.threadId === null &&
    owner.item.catalogueId === selection.catalogueId &&
    sameHostedViewer(owner.viewer, binding.viewer) &&
    saved !== null &&
    saved.catalogueId === selection.catalogueId &&
    (saved.documentId === selection.catalogueId) === opening &&
    saved.revisionId === saved.headRevisionId &&
    saved.authorId === binding.viewer.accountId &&
    visit.isCurrent();
  const currentDocument = activeDocument && !dirty;
  const readerOpening = currentDocument && opening && published;
  const update = published && saved.openingChanged;
  const openingReview = review?.kind === 'opening' ? review : null;
  // The adjacent release checklist was read before this chapter entered the outline.
  useLayoutEffect(() => {
    if (owner && state.placed && visit.isCurrent()) onPlaced?.(owner);
  }, [owner, state.placed, visit, onPlaced]);
  // An opening decision can retire the adjacent release controls before the editor closes.
  // Do not propagate private bytes, or treat a lost acknowledgement as a confirmed withdrawal.
  const deciding = openingReview && openingReview.action !== 'discard' && (sending || phase === 'uncertain');
  useLayoutEffect(() => {
    if (selection.kind !== 'opening' || !onOpening || !owner || !visit.isCurrent()) return;
    if (stale || deciding || phase === 'failed-read') {
      onOpening({ owner, summary: null });
    } else if (saved && phase === 'editing') {
      const { title, visibility, publishedRevisionId, openingChanged } = saved;
      onOpening({
        owner,
        summary: {
          title,
          visibility,
          ...(publishedRevisionId ? { publishedRevisionId, openingChanged: openingChanged! } : {}),
        },
      });
    }
  }, [selection, owner, visit, onOpening, saved, phase, deciding, stale]);
  const back = useRef<HTMLButtonElement>(null);
  const contextHeading = useRef<HTMLHeadingElement>(null);
  const opened = useRef(false);
  const reviewPanel = useRef<HTMLElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);

  const returning = useRef(false);
  const completion = useRef<HTMLDivElement>(null);
  const failure = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const copyNotice = useRef<HTMLDivElement>(null);
  const imageSource = state.copiedFrom ?? saved;
  const renderImage = useManuscriptImages(binding, state.placed ? null : imageSource, visit.isCurrent);
  const placementDirty =
    !state.outlineConflict &&
    placementTitle !== undefined &&
    !state.placed &&
    title !== (placement?.title ?? saved?.title);
  const imageUploads = useMemo(
    () => (selection.kind === 'create' ? {} : manuscriptUploader(visit, binding, selection.catalogueId)),
    [visit, binding, selection],
  );
  const leave = () => {
    if (!visit.isCurrent()) return;
    const target = visit.savedTarget();
    if (pass && revisionPass && target?.revisionId === saved?.revisionId) {
      const pending = pass.resume();
      visit.dispose();
      revisionPass.move(pending, false);
      return;
    }
    visit.dispose();
    onBack(
      stale || visit.outlineAdvanced || (placement ? Boolean(state.placed) : state.acknowledged),
      target?.revisionId,
      target?.documentId,
    );
  };
  const afterDiscard = useRef<'leave' | 'reopen'>('leave');
  const discard = () => {
    recovery.discard();
    if (afterDiscard.current === 'leave') leave();
    else if (visit.isCurrent()) reopen();
  };
  const departure = useAuthoringDeparture(
    () => visit.isCurrent() && (visit.snapshot().dirty || visit.snapshot().uploading || unresolved() || placementDirty),
    unresolved,
    id,
    discard,
    () => {
      recovery.discard();
      visit.dispose();
    },
    undefined,
    workbenchCopy[locale].departure,
    (location) => JSON.stringify([location.pathname, location.search]),
  );
  useLoadingFeedback(pending, pending && !state.acknowledged && !dirty && !saved ? 'cover' : 'activity');
  useEffect(() => {
    if (state.copiedFrom) copyNotice.current?.focus();
  }, [state.copiedFrom]);
  useEffect(() => {
    (writing.current?.querySelector<HTMLTextAreaElement>('.studio-writing-title') ?? back.current)?.focus();
  }, [visit]);
  // A fetched draft replaces its loading header. Keep keyboard focus in the workspace without opening the phone keyboard.
  useLayoutEffect(() => {
    if (phase !== 'editing' || opened.current) return;
    opened.current = true;
    // A loaded toolbar replaces the temporary back button. Keep keyboard focus by the title.
    if (document.activeElement === document.body) contextHeading.current?.focus({ preventScroll: true });
  }, [phase]);
  useEffect(() => {
    if (phase === 'review') {
      returning.current = true;
      reviewPanel.current?.focus();
    } else if (phase === 'editing' && returning.current) {
      returning.current = false;
      (reviewButton.current ?? back.current)?.focus();
    }
    if (phase === 'created' || phase === 'placed') completion.current?.focus();
    if (phase === 'failed-read' || phase === 'uncertain' || (phase === 'editing' && stale)) failure.current?.focus();
  }, [phase, stale]);
  const hasBody = hasDocumentContent(working.body);
  const openingReceipt =
    state.openingResult === 'publish'
      ? m.studio_account_published({}, options)
      : state.openingResult === 'withdraw'
        ? copy.withdrawn
        : state.openingResult === 'discard'
          ? copy.discarded
          : null;
  function saveStatus() {
    if (phase === 'sending' && !review) return m.studio_workspace_saving({}, options);
    if (phase === 'confirming') return copy.confirming;
    if (phase === 'preparing') return m.studio_draft_point_loading({}, options);
    if (busy) return null;
    if (uploading) return m.studio_workspace_upload_pending({}, options);
    if (snapshot === 'pending') return m.studio_workspace_snapshot_pending({}, options);
    if (snapshot === 'invalid') return m.studio_workspace_snapshot_error({}, options);
    if (!working.title.trim() || !hasBody) return copy.required;
    if (!working.licence.trim()) return controls.licenceRequired;
    if (dirty && recovery.problem === 'unavailable') return m.studio_tab_missing({}, options);
    if (dirty) return m.studio_workspace_unsaved({}, options);
    if (stale) return null;
    if (openingReceipt) return openingReceipt;
    if (published) return update ? copy.pendingOpening : m.studio_books_published({}, options);
    return saved ? controls.saved : m.studio_workspace_private_draft({}, options);
  }
  const canPreview = !busy && snapshot === 'ready' && !uploading && hasBody;
  const previewing = preview && (canPreview || sending || phase === 'confirming');
  const savingPreview = useRef(false);
  useLayoutEffect(() => {
    if (!savingPreview.current || pending) return;
    savingPreview.current = false;
    if (error) setPreview(false);
    else if (previewing && state.acknowledged && document.activeElement === document.body)
      previewPanel.current?.focus();
  }, [pending, previewing, state.acknowledged, error]);
  useLayoutEffect(() => {
    if (previewing) previewPanel.current?.focus();
    else if (preview) setPreview(false);
    else if (restore.current && !panel) {
      restore.current = false;
      // Portalled sheets can leave the writing surface inert until their closing commit finishes.
      const frame = requestAnimationFrame(() => {
        if (visit.isCurrent()) returnToWriting();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [previewing, preview, panel]);
  function togglePreview() {
    restore.current = previewing;
    setPanel(undefined);
    setFocused(false);
    setPreview(!previewing);
  }
  const canReference =
    selection.kind === 'chapter' &&
    !previewing &&
    !review &&
    !error &&
    (phase === 'editing' || sending || phase === 'confirming');
  const ownedChapter =
    canReference &&
    owner?.item.threadId === null &&
    owner.item.catalogueId === selection.catalogueId &&
    sameHostedViewer(owner.viewer, binding.viewer);
  const canStartScene = ownedChapter && visit.canStartScene(state);
  const arrangeSections =
    ownedChapter &&
    !busy &&
    !uploading &&
    snapshot === 'ready' &&
    (saved ? activeDocument && !published : !selection.documentId && visit.isCurrent()) &&
    progress.sections;
  useLayoutEffect(() => {
    if ((reference && !canReference) || review || (history && !saved)) setPanel(undefined);
  }, [canReference, reference, review, history, saved]);
  if (phase === 'ended') return <ManuscriptEnded locale={locale} />;
  const documentHeading =
    selection.kind === 'create'
      ? copy.newBook
      : opening
        ? copy.opening
        : saved
          ? workbenchCopy[locale].chapter
          : copy.newChapter;
  const Heading = bookHref || directCreation ? 'h1' : 'h2';
  const Subheading = bookHref || directCreation ? 'h2' : 'h3';
  const heading = !opening && owner?.item.title?.trim() ? owner.item.title : documentHeading;
  const chapterPosition = chapterNumber
    ? m.atlas_reader_chapter({ chapter: chapterNumber.toLocaleString(locale) }, options)
    : undefined;
  const loading = phase === 'opening' || (phase === 'confirming' && !state.acknowledged);
  const done = phase === 'created' || phase === 'placed';
  const editable = !done && !loading && phase !== 'failed-read';
  const recover = editable && !busy && dirty && stale && visit.isCurrent();
  const interrupted = phase === 'uncertain' && dirty && !review;
  const changedAfterSave = phase === 'failed-read' && stale && state.acknowledged && selection.kind !== 'create';
  const editLatest =
    stale && visit.savedTarget() && selection.kind !== 'create' ? (
      <Button
        type="button"
        className="ui-control w-fit"
        variant="outline"
        disabled={uploading || snapshot === 'pending'}
        onClick={() => {
          afterDiscard.current = 'reopen';
          departure.requestDiscard(discard);
        }}
      >
        {opening ? m.studio_workspace_reload({}, options) : m.studio_release_edit_draft({}, options)}
      </Button>
    ) : null;
  const canReview =
    !state.outlineConflict &&
    !placement?.translation &&
    saved &&
    !dirty &&
    !uploading &&
    !stale &&
    !alreadyPinned &&
    !done &&
    !review;
  const destination = state.created ?? owner;
  const confirmedPlacement = state.placed && visit.returnPlacement();
  const decision = opening ? openingDecision(openingReview?.action ?? 'publish', Boolean(update), locale) : null;
  const reviewLabel = decision?.review ?? (placement ? copy.reviewPin : copy.reviewAddition);
  const beginOpeningReview = (action: OpeningReview['action']) => {
    setPreview(false);
    setFocused(false);
    setPanel(undefined);
    void visit.reviewOpening(action);
  };
  function openReview() {
    if (busy || !canReview) return;
    setFocused(false);
    setPanel(undefined);
    if (opening) beginOpeningReview('publish');
    else void visit.review(title);
  }
  const reviewControl =
    canReview && (!opening || saved?.title) ? (
      <Button
        className="ui-control"
        type="button"
        variant={update ? 'default' : 'outline'}
        disabled={busy || (!opening && !validManuscriptTitle(title))}
        ref={reviewButton}
        onClick={openReview}
      >
        {reviewLabel}
      </Button>
    ) : null;
  const showCommand = (kind: NonNullable<typeof command>['kind']) => {
    if (!visit.isCurrent() || visit.snapshot() !== state) return;
    if (kind === 'placement') setProposedTitle(title);
    setCommand({ state, kind });
  };
  const dialog = (kind: NonNullable<typeof command>['kind']) => ({
    open: command?.kind === kind && command.state === state,
    close: () => setCommand(undefined),
    target: caret.target,
    restore: returnToWriting,
  });
  const placementDialog =
    canReview && !opening ? (
      <Dialog open={dialog('placement').open} onOpenChange={(open) => !open && setCommand(undefined)}>
        <DialogContent finalFocus={caret.target} className="@container gap-3 sm:max-w-xl">
          <DialogTitle>{m.studio_book_placement_title({}, options)}</DialogTitle>

          <form
            className="studio-stack"
            onSubmit={(event) => {
              event.preventDefault();
              if (!dialog('placement').open || !visit.isCurrent() || busy || !validManuscriptTitle(proposedTitle))
                return;
              setPlacementTitle(proposedTitle);
              setCommand(undefined);
            }}
          >
            <Field>
              <FieldLabel htmlFor={id + '-placement'}>{m.studio_book_placement_title({}, options)}</FieldLabel>
              <Input
                id={id + '-placement'}
                value={proposedTitle}
                required
                maxLength={512}
                disabled={busy}
                aria-invalid={!validManuscriptTitle(proposedTitle)}
                onChange={(event) => setProposedTitle(event.target.value)}
              />
              <p className="studio-help">
                {validManuscriptTitle(proposedTitle) ? m.studio_root_append_title_help({}, options) : copy.titleLimit}
              </p>
            </Field>
            <div className="studio-action-row justify-end">
              <Button type="button" variant="ghost" onClick={() => setCommand(undefined)}>
                {m.editor_cancel({}, options)}
              </Button>
              <Button type="submit" disabled={busy || !validManuscriptTitle(proposedTitle)}>
                {m.editor_apply({}, options)}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    ) : null;
  const returnLabel = hit
    ? findCopy[locale].title
    : fromChapterList
      ? copy.chapters
      : placement
        ? bookHref
          ? copy.openBook
          : m.studio_point_back_draft({}, options)
        : copy.close;
  const documentContext = (
    <div className="studio-manuscript-context" data-placed={Boolean(bookHref && placement) || undefined}>
      {done && placement && bookHref ? null : selection.kind === 'create' && state.acknowledged ? (
        <a className="studio-skip me-3 min-h-11 gap-2 text-sm" href={localizeHref('/studio?books=1', options)}>
          <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
          {m.studio_books_reopen({}, options)}
        </a>
      ) : (
        <Button
          className="ui-touch-target shrink-0"
          type="button"
          size="icon"
          variant="ghost"
          aria-label={returnLabel}
          title={returnLabel}
          ref={back}
          onClick={() => {
            afterDiscard.current = 'leave';
            departure.requestDiscard(discard);
          }}
        >
          {fromChapterList || placement ? <ArrowLeft aria-hidden className="rtl:rotate-180" /> : <X aria-hidden />}
        </Button>
      )}
      {!state.created && (
        <Heading
          ref={contextHeading}
          id={id}
          className="studio-manuscript-heading outline-none"
          tabIndex={-1}
          title={heading}
        >
          <span>{heading}</span>
          {bookHref && (!opening || directOpening) && (
            <WorkspaceSectionButton
              label={heading}
              position={chapterPosition}
              current={m.studio_book_outline_heading({}, options)}
              compact
            />
          )}
        </Heading>
      )}
    </div>
  );
  const active = editable && !review;
  const panelId = id + '-panel';
  const titleProperties = opening ? controls.properties : controls.chapter;
  const historyLabel = m.studio_workspace_versions({}, options);
  const status = saveStatus();
  const canBackup =
    selection.kind === 'chapter' &&
    owner?.item.threadId === null &&
    owner.item.catalogueId === selection.catalogueId &&
    sameHostedViewer(owner.viewer, binding.viewer) &&
    (phase === 'editing' || interrupted) &&
    Boolean(saved || !selection.documentId);
  const canReturn = activeDocument && !opening && snapshot === 'ready';
  const canRestore = currentDocument && !placementDirty && visit.canCopyVersion();
  const erase =
    currentDocument && owner && !placement && snapshot === 'ready'
      ? localizeHref(
          `${hostedOwnerBookHref(owner.item, owner.viewer)}&eraseDocument=${saved.documentId}&eraseRevision=${saved.revisionId}`,
          options,
        )
      : null;
  const saveLabel = selection.kind === 'create' ? copy.create : m.studio_workspace_save({}, options);
  const save = () => {
    if (!visit.isCurrent() || busy) return;
    if (!working.licence.trim()) {
      setPreview(false);
      setFocused(false);
      setShowMissing(true);
      setPanel('properties');
      requestAnimationFrame(() => licence.current?.focus());
      return;
    }
    savingPreview.current = previewing;
    void visit.save();
  };
  const file: MenuEntry[] = [];
  if (startNext && !placementDirty && visit.canStartNextChapter(state))
    file.push({
      type: 'item',
      label: copy.newChapter,
      icon: <Plus />,
      onSelect: () => {
        if (visit.canStartNextChapter(state)) startNext();
      },
    });
  if (!saved && visit.canStartFromFile())
    file.push({
      type: 'item',
      label: intakeCopy[locale].entry,
      icon: <FileText />,
      onSelect: () => showCommand('intake'),
    });
  if (canStartScene)
    file.push({
      type: 'item',
      label: sceneCopy[locale].start,
      icon: <BookOpen />,
      onSelect: () => setPanel('reference'),
    });
  if (canBackup)
    file.push({
      type: 'item',
      label: checkpointCopy(locale).entry,
      icon: <HardDriveDownload />,
      disabled: snapshot !== 'ready' || uploading,
      onSelect: () => showCommand('checkpoint'),
    });
  if (canRestore)
    file.push({ type: 'item', label: controls.restore, icon: <FileJson />, onSelect: () => showCommand('paste') });
  if (!file.length)
    file.push({
      type: 'item',
      label: titleProperties,
      icon: <PanelRight />,
      onSelect: () => togglePanel('properties'),
    });
  if (erase)
    file.push(
      { type: 'separator' },
      {
        type: 'link',
        label: opening ? m.arc_erase_book_review({}, options) : m.arc_erase_chapter_review({}, options),
        href: erase,
      },
    );
  const reviewEntries: MenuEntry[] = [];
  if (saved && !opening && !stale)
    reviewEntries.push({
      type: 'item',
      disabled: !canReturn,
      label: returnCopy[locale].entry,
      icon: <FileDiff />,
      onSelect: () => showCommand('return'),
    });
  if (canReview && (!opening || saved?.title) && (!readerOpening || update))
    reviewEntries.push({
      type: 'item',
      label: reviewLabel,
      disabled: busy || (!opening && !validManuscriptTitle(title)),
      onSelect: openReview,
    });
  if (canReview && !opening)
    reviewEntries.push({
      type: 'item',
      label: m.studio_book_placement_title({}, options),
      onSelect: () => showCommand('placement'),
    });
  if (update && canReview)
    reviewEntries.push({
      type: 'item',
      label: m.studio_workspace_discard_review({}, options),
      disabled: busy,
      onSelect: () => beginOpeningReview('discard'),
    });
  if (published && canReview)
    reviewEntries.push({
      type: 'destructive',
      label: copy.reviewWithdrawal,
      disabled: busy,
      onSelect: () => beginOpeningReview('withdraw'),
    });
  if (bookHref && owner?.item.threadId === null && (readerOpening || owner.item.visibility === 'published'))
    reviewEntries.push({
      type: 'link',
      label: releaseCopy[locale].entry,
      href: localizeHref(bookHref + '&prepare=1', options),
    });
  const panels: MenuEntry[] = [
    { type: 'item', label: titleProperties, icon: <PanelRight />, onSelect: () => togglePanel('properties') },
  ];
  if (canReference)
    panels.push({
      type: 'item',
      label: referenceCopy[locale].title,
      icon: <BookOpen />,
      onSelect: () => togglePanel('reference'),
    });
  if (saved)
    panels.push({
      type: 'item',
      label: historyLabel,
      icon: <History />,
      disabled: busy,
      onSelect: () => togglePanel('history'),
    });
  const toggleFocus = () => {
    setFocused(!focused);
    if (panel) closePanel();
    else requestAnimationFrame(returnToWriting);
  };
  if (!previewing)
    panels.push({
      type: 'item',
      label: focused ? controls.exit : controls.focus,
      icon: focused ? <Minimize2 /> : <Maximize2 />,
      onSelect: toggleFocus,
    });
  const menus = { file, review: reviewEntries, locale };
  const historyButton =
    saved && !phone ? (
      <ToolbarButton
        label={historyLabel}
        icon={<History />}
        compact
        aria-expanded={history}
        aria-controls={history ? panelId : undefined}
        disabled={busy}
        onClick={() => togglePanel('history')}
      />
    ) : null;
  const placementContext = placement && !done && (
    <span>
      {chapterPosition ?? m.studio_book_outline_heading({}, options)}
      {placement.translation && placement.language ? ' · ' + placement.language : null}
      {placement.title !== working.title || review ? (
        <>
          {' '}
          · <strong>{placement.title}</strong>
        </>
      ) : null}
    </span>
  );
  // Keep recovery in the manuscript scroller. A long comparison must never collapse the editable page.
  const notices = (
    <>
      {' '}
      {error && !recover ? (
        <div role="alert" className="studio-stack" ref={failure} tabIndex={-1}>
          {phase === 'failed-read' && state.acknowledged ? (
            changedAfterSave && !opening ? (
              <p className="wrap-anywhere">
                <strong>{working.title}</strong> · {m.studio_workspace_saved({}, options)}
              </p>
            ) : (
              <p>{openingReceipt ?? copy.readback}</p>
            )
          ) : null}
          <p>
            {phase === 'uncertain'
              ? m.studio_workspace_failure_uncertain({}, options)
              : stale
                ? dirty
                  ? m.studio_workspace_failure_stale({}, options)
                  : changedAfterSave
                    ? m.studio_document_stale({}, options)
                    : copy.stale
                : error.message || m.studio_workspace_failure_unavailable({}, options)}
          </p>
          {opening && working.byline && error.kind === 'unavailable' && <p>{bylineCopy[locale].check}</p>}
          {changedAfterSave || (phase === 'editing' && !dirty) ? editLatest : null}
          {phase === 'failed-read' && stale && owner && (!changedAfterSave || placement) ? (
            <BookLinks owner={owner} locale={locale} bookHref={bookHref} routed={Boolean(directOpening || placement)} />
          ) : null}
          {phase === 'uncertain' || (phase === 'failed-read' && !stale) ? (
            <Button className="ui-control" type="button" variant="outline" onClick={() => void visit.retry()}>
              {phase === 'uncertain' ? m.studio_workspace_retry({}, options) : m.studio_workspace_reload({}, options)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {state.outlineConflict && (
        <p role="status" className="max-w-prose px-5 pt-4">
          {chapterEditsCopy(locale).detached}
        </p>
      )}
      {recover || interrupted ? (
        <div
          ref={recover ? failure : undefined}
          tabIndex={-1}
          className="studio-stack scroll-mt-20 rounded-md py-2 focus-visible:outline-offset-4"
        >
          <ManuscriptRecovery
            visit={visit}
            chapterNumber={chapterNumber}
            state={state}
            binding={binding}
            onKeep={(result) => {
              setChapterDecision(result);
              setKept(true);
            }}
          />
          {editLatest}
        </div>
      ) : null}
      {kept && dirty && !error && (
        <p tabIndex={-1} ref={keptNotice} role="status" className="studio-help">
          {chapterDecision?.staged === state ? (
            <>
              {returnCopy[locale].applied}{' '}
              <Button type="button" variant="outline" className="ui-control" onClick={chapterDecision.undo}>
                {m.editor_undo({}, options)}
              </Button>
            </>
          ) : (
            desk.kept
          )}
        </p>
      )}
    </>
  );
  return (
    <section
      data-slot="manuscript-editor"
      data-writing={active ? (fullPage ? 'full' : 'embedded') : undefined}
      data-focus={(active && focused) || undefined}
      className="studio-stack mx-auto w-full max-w-3xl"
      aria-labelledby={id}
    >
      {!active ? (
        <>
          <ActionBar label={documentHeading} context={documentContext} />
          {placementContext && <p className="studio-help">{placementContext}</p>}
        </>
      ) : null}
      {loading ? (
        <div role="status">
          {m.studio_workspace_opening({}, options)}
          <Skeleton className="mt-2 h-10 w-full" />
        </div>
      ) : null}
      {done ? (
        <div tabIndex={-1} ref={completion} className="studio-stack">
          {state.created ? (
            <Heading className="work-title" id={id}>
              {state.created.item.title}
            </Heading>
          ) : null}
          {state.created && working.byline && (
            <div className="studio-action-row">
              {bylineCopy[locale].byline} · <bdi className="wrap-anywhere">{working.byline.label}</bdi>
              <ResourceIdentifier label={working.byline.label} value={working.byline.subjectId} locale={locale} />
            </div>
          )}
          <p role="status">
            {state.created ? m.studio_workspace_saved({}, options) : m.studio_workspace_organized({}, options)}
          </p>
          {state.placed ? <Subheading className="text-2xl leading-tight">{state.placed.title}</Subheading> : null}
          {state.placed ? (
            <NativeDisclosure label={m.studio_book_outline_heading({}, options)}>
              <RevisionReference
                message={m.studio_draft_point_head}
                value={state.placed.revisionId}
                locale={options.locale}
              />
            </NativeDisclosure>
          ) : null}
          {confirmedPlacement && saved && owner && bookHref && owner.item.threadId === null && (
            <div className="studio-action-row">
              <ShellPathLink
                {...manuscriptDraftLink(bookHref, saved.documentId, confirmedPlacement)}
                className={buttonVariants({ className: 'ui-control' })}
              >
                <Pencil aria-hidden />
                {m.rw_studio_resume({}, options)}
              </ShellPathLink>
              {startNext ? (
                <Button type="button" variant="secondary" className="ui-control" onClick={startNext}>
                  <Plus aria-hidden />
                  {copy.newChapter}
                </Button>
              ) : (
                <ShellPathLink
                  className={buttonVariants({ variant: 'secondary', className: 'ui-control' })}
                  {...manuscriptBookLink(bookHref + '&chapter=new')}
                >
                  <Plus aria-hidden />
                  {copy.newChapter}
                </ShellPathLink>
              )}
              {owner.item.visibility === 'draft' ? (
                <ShellPathLink
                  className="studio-skip min-h-11 px-2"
                  {...manuscriptDraftLink(bookHref, owner.item.catalogueId)}
                >
                  {copy.opening} · {copy.visibility}
                </ShellPathLink>
              ) : (
                <ShellPathLink className="studio-skip min-h-11 px-2" {...manuscriptBookLink(bookHref + '&prepare=1')}>
                  {releaseCopy[locale].entry}
                </ShellPathLink>
              )}
            </div>
          )}
          {state.placed && offerChapterReview && owner && <HostedPublicationPointLink owner={owner} locale={locale} />}
          {state.placed && !bookHref && <p className="studio-help">{copy.reopen}</p>}
          {destination ? (
            <BookLinks
              owner={destination}
              locale={locale}
              bookHref={bookHref}
              created={Boolean(state.created)}
              routed={Boolean(placement || fromChapterList)}
            />
          ) : null}
        </div>
      ) : null}
      {!active && notices}
      {editable ? (
        <TrialHost
          editor={writing}
          restore={() => caret.restore({ preventScroll: true })}
          bookHref={bookHref}
          disabled={!canPreview || stale}
          binding={
            placement && saved && selection.kind === 'chapter'
              ? {
                  locale,
                  viewer: binding.viewer,
                  current: visit.isCurrent,
                  publicationId: owner?.item.publicationId,
                  outline: {
                    catalogueId: selection.catalogueId,
                    revision: placement.revisionId,
                    native: hostedOutlineWindowNative,
                  },
                  local: {
                    occurrenceId: placement.occurrenceId,
                    language: placement.language ?? null,
                    exact: exactTarget(saved),
                    title: working.title,
                    body: working.body,
                    dirty,
                  },
                }
              : null
          }
        >
          {active && (
            <DocumentBar fullPage={fullPage}>
              <ActionBar
                className="studio-writing-header"
                label={m.studio_workspace_views({}, options)}
                context={
                  <>
                    {documentContext}
                    {placementContext && (
                      <div className="studio-document-location">
                        <ChevronRight aria-hidden />
                        {placementContext}
                      </div>
                    )}
                    {status && (
                      <span role="status" className="studio-writing-state" title={status}>
                        {!published && !dirty && saved && <LockKeyhole aria-hidden />}
                        <span>
                          {phone && status === copy.required ? m.studio_workspace_private_draft({}, options) : status}
                        </span>
                      </span>
                    )}
                  </>
                }
                primary={
                  <>
                    <Button
                      className="studio-save"
                      type="submit"
                      form={id + '-form'}
                      aria-label={saveLabel}
                      title={saveLabel}
                      disabled={!visit.canRequestSave()}
                    >
                      {phone ? (selection.kind === 'create' ? controls.create : controls.save) : saveLabel}
                    </Button>
                    {phone && !previewing && <ManuscriptMenus {...menus} phone={panels} />}
                  </>
                }
              >
                {!focused && historyButton}
                <ToolbarButton
                  icon={previewing ? <Pencil /> : <Eye />}
                  label={previewing ? m.studio_workspace_write({}, options) : m.studio_workspace_preview({}, options)}
                  compact
                  aria-controls={id + '-body'}
                  disabled={!canPreview}
                  onClick={togglePreview}
                />
              </ActionBar>
            </DocumentBar>
          )}
          <div
            className="studio-manuscript-ribbon rezics-editor"
            ref={setToolbarHost}
            hidden={!!review || previewing}
          />
          <div
            className="studio-manuscript-layout"
            ref={layout}
            hidden={!!review}
            onKeyDown={(event) => {
              if (
                event.defaultPrevented ||
                event.nativeEvent.isComposing ||
                event.keyCode === 229 ||
                event.altKey ||
                event.shiftKey ||
                !(event.metaKey || event.ctrlKey) ||
                event.key.toLowerCase() !== 's' ||
                !(event.target instanceof Element) ||
                !event.target.closest('.studio-writing-title, .studio-inspector-content')
              )
                return;
              event.preventDefault();
              save();
            }}
          >
            {placementDialog}
            <form
              className="studio-manuscript-scroll"
              id={id + '-form'}
              ref={form}
              aria-label={documentHeading}
              onSubmit={(event) => {
                event.preventDefault();
                save();
              }}
            >
              <div className="studio-manuscript-notices studio-stack">
                {active && notices}
                {pass && !placementDirty && !previewing && pass.controls}
                {citation && !previewing && <MarkerContext locale={locale} citation={citation} compact />}
                {!saved && !previewing && (
                  <ManuscriptIntake dialog={dialog('intake')} state={state} visit={visit} locale={locale} />
                )}
                {canBackup && !previewing && recovery.problem && (
                  <ChapterRecoveryIssue
                    problem={recovery.problem}
                    state={state}
                    locale={locale}
                    focus={() => contextHeading.current?.focus()}
                  />
                )}
                {canBackup && !previewing && (
                  <ChapterCheckpoint
                    dialog={dialog('checkpoint')}
                    visit={visit}
                    chapterNumber={chapterNumber}
                    state={state}
                    locale={locale}
                    author={binding.viewer.accountId}
                    book={heading}
                  />
                )}
                {canReturn && saved && (
                  <ChapterReturn
                    key={saved.documentId}
                    dialog={dialog('return')}
                    visit={visit}
                    state={state}
                    locale={locale}
                  />
                )}
                {canRestore && saved && (
                  <ManuscriptPaste
                    key={saved.revisionId}
                    dialog={dialog('paste')}
                    visit={visit}
                    state={state}
                    locale={locale}
                  />
                )}
                {placementDirty && !previewing && (
                  <p className="studio-help">
                    {m.studio_book_placement_title({}, options)} ·{' '}
                    {validManuscriptTitle(title) ? title : copy.titleLimit}
                  </p>
                )}
                {sceneReceipt?.staged === state && !previewing && (
                  <div className="flex items-center gap-2">
                    <span role="status">{intakeCopy[locale].added}</span>
                    <Button
                      type="button"
                      className="ui-control"
                      variant="outline"
                      ref={undoScene}
                      onClick={() => {
                        sceneReceipt.undo();
                        setPanel('reference');
                      }}
                    >
                      {m.editor_undo({}, options)}
                    </Button>
                  </div>
                )}
                {inserted?.staged === state && !previewing && !history && (
                  <div className="studio-stack rounded-md bg-muted/40 p-3 text-sm">
                    <p role="status">
                      {intakeCopy[locale].added} · {sceneCopy[locale].blocks} {inserted.gap + 1}–
                      {inserted.gap + inserted.range.last - inserted.range.first + 1}
                    </p>
                    <div className="studio-action-row">
                      <Button
                        type="button"
                        variant="outline"
                        className="ui-control"
                        ref={undoInsertion}
                        onClick={() => {
                          inserted.undo();
                          returnToWriting();
                        }}
                      >
                        {m.editor_undo({}, options)}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="ui-control"
                        onClick={() => {
                          const marker = working.body.doc.content?.[inserted.gap]?.attrs?.id;
                          if (typeof marker === 'string')
                            writing.current
                              ?.querySelector('[data-block-id="' + CSS.escape(marker) + '"]')
                              ?.scrollIntoView({ block: 'center' });
                        }}
                      >
                        {m.study_reveal({}, options)}
                      </Button>
                      <RevisionReference
                        value={inserted.revisionId}
                        message={m.studio_book_history_version_value}
                        locale={locale}
                      />
                      <span>
                        {sceneCopy[locale].blocks} {inserted.range.first}–{inserted.range.last}
                      </span>
                    </div>
                  </div>
                )}
                {missed && !dirty && !state.acknowledged && (
                  <p role="status" className="studio-help">
                    {findCopy[locale].moved}
                  </p>
                )}
                {placement?.translation && saved && !alreadyPinned && !previewing && !dirty && (
                  <p className="studio-help" role="status">
                    {translationAttachmentHelp(locale)}
                  </p>
                )}
                {state.copiedFrom && saved && dirty ? (
                  <div role="status" tabIndex={-1} ref={copyNotice} className="studio-stack">
                    <p>{m.studio_workspace_restored({}, options)}</p>
                    {!stale ? <ManuscriptVersions head={saved} source={state.copiedFrom} locale={locale} /> : null}
                  </div>
                ) : null}
              </div>
              <div
                id={id + '-body'}
                ref={writing}
                className="studio-stack studio-manuscript-page"
                hidden={previewing}
                onBlurCapture={(event) => caret.remember(event.target)}
                onKeyDownCapture={(event) => {
                  // ProseMirror consumes Escape even without a menu. A live slash picker gets it first.
                  if (
                    !focused ||
                    event.key !== 'Escape' ||
                    event.defaultPrevented ||
                    event.nativeEvent.isComposing ||
                    event.keyCode === 229 ||
                    !(event.target instanceof Element) ||
                    !event.currentTarget.contains(event.target) ||
                    !event.target.matches('.studio-writing-title, [contenteditable="true"]:not([aria-expanded="true"])')
                  )
                    return;
                  event.preventDefault();
                  setFocused(false);
                }}
              >
                <Field>
                  <WritingTitle
                    label={opening ? copy.title : m.studio_workspace_title({}, options)}
                    placeholder={opening ? copy.title : m.studio_root_append_title({}, options)}
                    id={id + '-title'}
                    required
                    maxLength={512}
                    value={working.title}
                    disabled={busy}
                    aria-invalid={working.title.length > 0 && !validManuscriptTitle(working.title)}
                    onTitle={(title) => visit.edit({ title })}
                  />
                  {working.title.length && !validManuscriptTitle(working.title) ? (
                    <p role="alert">{copy.titleLimit}</p>
                  ) : null}
                </Field>
                {opening && (
                  <ManuscriptBylinePicker
                    binding={binding}
                    accountLabel={saved?.accountLabel}
                    value={working.byline ?? null}
                    current={visit.isCurrent}
                    disabled={busy}
                    choose={(byline) => visit.edit({ byline })}
                  />
                )}
                {selection.kind === 'create' && <p className="studio-help">{desk.intro}</p>}
                {published && !stale && <p className="studio-help">{copy.published}</p>}
                <PreferredRichTextEditor
                  {...extensions}
                  renderExtensionTools={(tools) => (
                    <>
                      {extensions.renderExtensionTools?.(tools)}
                      {!previewing &&
                        phase === 'editing' &&
                        hasBody &&
                        !busy &&
                        !stale &&
                        !uploading &&
                        snapshot === 'ready' && (
                          <PassageHandoff
                            kind="studio"
                            read={passage}
                            value={working.body}
                            origin={{
                              baseVersion: saved?.revisionId ?? null,
                              draft: !saved || dirty,
                              current: () => {
                                const now = visit.snapshot();
                                return (
                                  visit.isCurrent() &&
                                  now.phase === 'editing' &&
                                  now.working.body === working.body &&
                                  now.saved?.revisionId === saved?.revisionId &&
                                  now.snapshot === 'ready' &&
                                  !now.uploading &&
                                  !now.review &&
                                  now.error?.kind !== 'stale'
                                );
                              },
                            }}
                          />
                        )}
                    </>
                  )}
                  toolbarHost={toolbarHost}
                  toolbarStart={!phone && <ManuscriptMenus {...menus} />}
                  toolbarEnd={
                    !phone && (
                      <div className="studio-panel-tools">
                        {canReference && (
                          <ToolbarButton
                            compact
                            label={referenceCopy[locale].title}
                            icon={<BookOpen />}
                            aria-expanded={reference}
                            aria-controls={reference ? panelId : undefined}
                            disabled={busy}
                            onClick={() => togglePanel('reference')}
                          />
                        )}
                        <ToolbarButton
                          compact
                          label={titleProperties}
                          icon={<PanelRight />}
                          aria-expanded={properties}
                          aria-controls={properties ? panelId : undefined}
                          disabled={busy}
                          onClick={() => togglePanel('properties')}
                        />
                      </div>
                    )
                  }
                  {...progress.editorProps}
                  passageEditRef={passage}
                  {...(arrangeSections ? { outlineSections: arrangeSections } : {})}
                  editPositionRef={restorePosition}
                  className="studio-rich-text"
                  toolbar="always"
                  placeholder={controls.placeholder}
                  lang={language}
                  labels={labels}
                  label={opening ? m.studio_account_body({}, options) : copy.chapterText}
                  value={working.body}
                  disabled={busy}
                  renderImage={renderImage}
                  mediaVisitKey={imageSource?.revisionId}
                  {...imageUploads}
                  onUploadState={(value) => visit.uploadState(value !== 'ready')}
                  onSnapshotPending={() => visit.edit({}, 'pending')}
                  onSnapshotError={(raw) => visit.edit({}, 'invalid', raw)}
                  onChange={(body) => visit.edit({ body }, 'ready')}
                  onSave={() => form.current?.requestSubmit()}
                />
              </div>
              {previewing ? (
                <div
                  className="outline-hidden"
                  ref={previewPanel}
                  tabIndex={-1}
                  onKeyDown={(event) => {
                    if (
                      event.key === 'Escape' &&
                      !event.defaultPrevented &&
                      event.currentTarget.contains(event.target as Node)
                    ) {
                      event.preventDefault();
                      togglePreview();
                    }
                  }}
                >
                  <StudioDraftPreview
                    heading={Subheading}
                    title={working.title.trim() || documentHeading}
                    unsaved={dirty || pending}
                    locale={locale}
                  >
                    {opening && (
                      <p className="studio-help">
                        {bylineCopy[locale].byline} ·{' '}
                        <bdi>{working.byline?.label ?? saved?.accountLabel ?? bylineCopy[locale].account}</bdi>
                      </p>
                    )}
                    <DocumentBody
                      renderExtension={previewStudioExtension}
                      document={working.body}
                      renderImage={renderImage}
                      locale={locale}
                      visitKey={id}
                    />
                  </StudioDraftPreview>
                </div>
              ) : null}
            </form>
            {panel && active && !previewing && (
              <WritingInspector
                key={panel}
                host={layout}
                id={panelId}
                title={reference ? referenceCopy[locale].title : history ? historyLabel : titleProperties}
                ownHeading={reference}
                closeLabel={history ? workbenchCopy[locale].closeHistory : m.editor_workbench_close({}, options)}
                close={closePanel}
                target={caret.target}
              >
                {reference && canReference && selection.kind === 'chapter' && (
                  <ManuscriptReference
                    scenes={
                      canStartScene
                        ? {
                            visit,
                            state,
                            applied(receipt) {
                              setSceneReceipt(receipt);
                              setPanel(undefined);
                            },
                          }
                        : undefined
                    }
                    panel={referencePanel}
                    binding={binding}
                    catalogueId={selection.catalogueId}
                    writingId={saved?.documentId ?? selection.documentId}
                    current={visit.isCurrent}
                    write={() => {
                      if (!layout.current?.contains(referencePanel.current)) closePanel();
                      else returnToWriting();
                    }}
                    close={closePanel}
                  />
                )}
                {properties && (
                  <div className="studio-stack">
                    <Field>
                      <FieldLabel htmlFor={id + '-licence'}>{m.own_drafts_licence({}, options)}</FieldLabel>
                      <Input
                        ref={licence}
                        aria-invalid={!working.licence.trim()}
                        aria-describedby={!working.licence.trim() ? id + '-licence-error' : undefined}
                        id={id + '-licence'}
                        required
                        maxLength={128}
                        value={working.licence}
                        disabled={busy}
                        onChange={(event) => visit.edit({ licence: event.target.value })}
                      />
                      {!working.licence.trim() && (
                        <p
                          id={id + '-licence-error'}
                          role={showMissing ? 'alert' : undefined}
                          className="text-sm text-destructive"
                        >
                          {controls.licenceRequired}
                        </p>
                      )}
                    </Field>
                    <Field aria-labelledby={id + '-subjects'}>
                      <FieldTitle id={id + '-subjects'}>
                        {m.own_drafts_subjects({}, options)}{' '}
                        <span className="text-xs font-normal text-muted-foreground">{controls.optional}</span>
                      </FieldTitle>
                      <ManuscriptSubjects
                        key={imageSource?.revisionId ?? 'new'}
                        subjectIds={working.subjectIds}
                        creation={stale ? undefined : creation}
                        locale={locale}
                        current={visit.isCurrent}
                        disabled={busy}
                        onChange={(subjectIds) => {
                          if (visit.snapshot().working.subjectIds === working.subjectIds) visit.edit({ subjectIds });
                        }}
                      />
                    </Field>
                    <p className="studio-help flex items-start gap-1.5 border-t pt-3">
                      <LockKeyhole className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      {controls.propertiesHelp}
                    </p>
                  </div>
                )}
                {history && saved && (
                  <div className="studio-stack studio-version-panel">
                    <div className="studio-version-summary">
                      <p>
                        <RevisionReference
                          message={m.studio_book_history_version_value}
                          value={saved.revisionId}
                          locale={options.locale}
                        />
                      </p>
                      {placement ? (
                        <p>
                          <RevisionReference
                            message={m.studio_book_pinned_version}
                            value={placement.target.revisionId}
                            locale={options.locale}
                          />
                        </p>
                      ) : null}
                    </div>
                    <ManuscriptList
                      key={saved.revisionId}
                      kind="history"
                      heading={Subheading}
                      binding={binding}
                      catalogueId={saved.catalogueId}
                      documentId={saved.documentId}
                      pinned={placement?.target}
                      inspectPinned={panel === 'pinned'}
                      head={saved}
                      stale={stale}
                      observeHistoryHead={visit.observeHistoryHead}
                      scene={
                        selection.kind === 'chapter' && !state.error
                          ? {
                              visit,
                              state,
                              applied: (receipt) => {
                                setInserted(receipt);
                                setPanel(undefined);
                              },
                            }
                          : undefined
                      }
                      copyBlocked={
                        stale
                          ? copy.stale
                          : uploading
                            ? m.studio_workspace_upload_pending({}, options)
                            : placementDirty || !visit.canCopyVersion()
                              ? m.studio_revision_unsaved({}, options)
                              : undefined
                      }
                      copyVersion={(source) => {
                        if (placementDirty || !visit.canCopyVersion()) return;
                        setPanel(undefined);
                        void visit.copyVersion(source, (view, signal) =>
                          manuscriptImagesAvailable(binding, view, signal),
                        );
                      }}
                      current={visit.isCurrent}
                      denied={visit.dispose}
                    />
                  </div>
                )}
              </WritingInspector>
            )}
          </div>
          {active && !previewing && (
            <div className="studio-writing-status">
              <WritingCounts body={working.body} locale={locale} />
              {placement &&
                saved &&
                !dirty &&
                !stale &&
                (alreadyPinned ? (
                  <span className="studio-writing-pin">
                    <Check aria-hidden />
                    {copy.pinned}
                  </span>
                ) : (
                  <Button
                    type="button"
                    className="studio-writing-pin"
                    variant="ghost"
                    title={copy.olderPin}
                    aria-expanded={panel === 'pinned'}
                    onClick={() => togglePanel('pinned')}
                  >
                    <History aria-hidden />
                    {controls.different}
                  </Button>
                ))}
              {readerOpening && !focused && (
                <>
                  {saved.publishedRevisionId && (
                    <ShareOpening
                      catalogueId={saved.catalogueId}
                      openingRevisionId={saved.publishedRevisionId}
                      hasRelease={owner.item.publicationId !== null}
                      current={() => visit.isCurrent() && visit.snapshot() === state}
                      locale={locale}
                      compact={phone}
                    />
                  )}
                  <OpeningReaderLink
                    locale={locale}
                    catalogueId={saved.catalogueId}
                    current={() => visit.isCurrent() && visit.snapshot() === state}
                    compact={phone}
                  />
                </>
              )}
              {!focused && (!published || update) && reviewControl}
              {(!phone || focused) && (
                <ToolbarButton
                  className="studio-focus-toggle"
                  icon={focused ? <Minimize2 /> : <Maximize2 />}
                  label={focused ? controls.exit : controls.focus}
                  aria-pressed={focused}
                  onClick={toggleFocus}
                />
              )}
            </div>
          )}
        </TrialHost>
      ) : null}
      {saved &&
      !done &&
      !review &&
      phase !== 'failed-read' &&
      owner &&
      ((opening && state.acknowledged && state.openingResult && state.openingResult !== 'discard') ||
        stale ||
        state.outlineConflict) ? (
        <BookLinks
          owner={owner}
          locale={locale}
          bookHref={bookHref}
          routed={Boolean(directOpening || placement || state.outlineConflict)}
        />
      ) : null}
      {review ? (
        <section
          ref={reviewPanel}
          tabIndex={-1}
          className="studio-stack"
          aria-label={reviewLabel}
          onKeyDown={(event) => {
            if (
              event.key === 'Escape' &&
              !event.defaultPrevented &&
              event.currentTarget.contains(event.target as Node)
            ) {
              event.preventDefault();
              visit.cancelReview();
            }
          }}
        >
          <Subheading>{decision?.confirm ?? reviewLabel}</Subheading>
          {review.kind === 'opening' ? (
            <>
              {review.action !== 'withdraw' ? <p>{decision?.help}</p> : null}
              {review.action === 'publish' && (review.base.byline || review.published?.byline) && (
                <p>{bylineCopy[locale].help}</p>
              )}
              <OpeningReviewContent
                review={review}
                binding={binding}
                current={visit.isCurrent}
                retryDetails={phase === 'review' ? () => void visit.retryWithdrawalDetails(review) : undefined}
              />
            </>
          ) : (
            <>
              {review.kind === 'append' ? (
                <p>
                  {copy.appendEnd} · <strong>{review.title}</strong>
                </p>
              ) : (
                <p>{m.studio_point_update_selected({ title: review.title }, options)}</p>
              )}
              <NativeDisclosure label={m.studio_book_outline_heading({}, options)}>
                <p>
                  <RevisionReference
                    message={m.studio_draft_point_head}
                    value={review.expectedRevisionId}
                    locale={options.locale}
                  />
                </p>
                {placement ? (
                  <dl className="grid min-w-0 gap-1 wrap-anywhere text-sm">
                    <IdentifierDetail
                      label={m.studio_draft_point_occurrence({}, options)}
                      value={review.occurrenceId}
                    />
                    <IdentifierDetail
                      label={m.studio_book_history_pinned({}, options)}
                      value={placement.target.revisionId}
                    />
                  </dl>
                ) : null}
              </NativeDisclosure>
              {review.kind === 'append' && selection.kind === 'chapter' && selection.documentId && (
                <p className="studio-help">{desk.placement}</p>
              )}
              <p className="studio-help">{copy.pinHelp}</p>
              <ManuscriptReadOnly binding={binding} view={review.base} current={visit.isCurrent} />
            </>
          )}
          <div className="studio-action-row">
            <Button
              className="ui-control"
              type="button"
              variant={openingReview && openingReview.action !== 'publish' ? 'destructive' : 'default'}
              disabled={phase !== 'review'}
              onClick={() => void visit.confirm(review)}
            >
              {review.kind === 'opening'
                ? decision?.confirm
                : review.kind === 'repin'
                  ? copy.pin
                  : m.studio_root_append_submit({}, options)}
            </Button>
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={phase !== 'review'}
              onClick={visit.cancelReview}
            >
              {m.action_cancel({}, options)}
            </Button>
          </div>
        </section>
      ) : null}
      {pending && !loading && (!editable || review || phase === 'copying') ? (
        <p role="status">
          {phase === 'copying'
            ? m.studio_workspace_reading_version({}, options)
            : phase === 'confirming'
              ? copy.confirming
              : phase === 'preparing'
                ? m.studio_draft_point_loading({}, options)
                : review
                  ? (decision?.pending ?? m.studio_workspace_saving_outline({}, options))
                  : m.studio_workspace_saving({}, options)}
        </p>
      ) : null}
    </section>
  );
}
