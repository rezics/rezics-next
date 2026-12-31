import type { PassageEditReader } from '@rezics/editor';
import { PassageHandoff } from '../ai/passage-handoff';
import { ManuscriptBylinePicker } from './manuscript-byline';
import { bylineCopy } from './manuscript-byline-copy';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import type { SceneInsertion } from './history-scene-view';
import { ShareOpening } from './manuscript-opening-share';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { HostedPublicationPointLink } from './hosted-publication-point-link';
import { RevisionReference } from './version-reference';
import { WritingTitle, ScrolledTitle } from './writing-title';
import { ArrowLeft, BookOpen, Eye, History, Pencil, Plus, X } from 'lucide-react';
import { ActionBar, ToolbarButton } from '@rezics/ui/toolbar';
import { WorkspaceSectionButton } from '../shell/workspace-section';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { hasDocumentContent } from '@rezics/document';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel, FieldTitle } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { DocumentBody } from '../document-body';
import { previewStudioExtension, StudioDraftPreview } from './draft-preview';
import { useAuthoringSelection } from './workbench-region';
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
import { TrialActions, TrialHost } from './narrata-trial-entry';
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
import { ChapterCheckpoint } from './chapter-checkpoint-view';
import { intakeCopy } from './manuscript-intake-copy';
import { ManuscriptIntake } from './manuscript-intake-view';
import { ManuscriptPaste } from './manuscript-editor-paste';
import type { ManuscriptSubjectReturn } from './manuscript-subject-return';
import { ManuscriptSubjects } from './manuscript-editor-subjects';
import { returnCopy } from './manuscript-return-copy';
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
      draft: selection.kind === 'chapter' ? { ...selection, documentId: target.documentId } : { ...selection },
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
  const progress = useManuscriptProgress(visit, binding, state);
  const passage = useRef<PassageEditReader>(null);
  const [positionMissing, setPositionMissing] = useState(false);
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
  const metadata = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    if (!creation?.pending || !saved) return;
    if (creation.pending.id && saved.subjectIds.includes(creation.pending.id)) creation.dismiss();
    else if (metadata.current) metadata.current.open = true;
  }, [creation?.pending, saved]);
  const { restoreRef } = progress.editPosition;
  const pass = useDraftReview(revisionPass, locale, visit, state, restoreRef);
  const revealedPassage = useRef<DraftHit | undefined>(undefined);
  const restorePosition = useMemo(() => {
    if (!hit) return restoreRef;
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
  }, [restoreRef, hit, saved, visit]);
  const [preview, setPreview] = useState(false);
  const writing = useRef<HTMLDivElement>(null);
  const caret = useAuthoringSelection(writing, id);
  const restore = useRef(false);
  const previewPanel = useRef<HTMLDivElement>(null);
  const [history, setHistory] = useState(false);
  const [reference, setReference] = useState(false);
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
    const target = caret.restore();
    if (target) {
      const range = target.isContentEditable ? document.getSelection() : null;
      const focus = range?.focusNode?.parentElement;
      (focus && target.contains(focus) ? focus : target).scrollIntoView({ block: 'nearest' });
    }
  };
  const [placementTitle, setPlacementTitle] = useState<string>();
  const labels = useMemo(() => workspaceEditorLabels(locale), [locale]);
  const opening = selection.kind !== 'chapter';
  const placement = selection.kind === 'chapter' ? selection.placement : undefined;
  const language = placement?.language ?? locale;
  const outlineRevision = placement?.revisionId ?? owner?.item.headRevisionId;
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
  const withdrawButton = useRef<HTMLButtonElement>(null);
  const discardButton = useRef<HTMLButtonElement>(null);
  const trigger = useRef<OpeningReview['action']>('publish');
  const returning = useRef(false);
  const completion = useRef<HTMLDivElement>(null);
  const failure = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const copyNotice = useRef<HTMLDivElement>(null);
  const imageSource = state.copiedFrom ?? saved;
  const renderImage = useManuscriptImages(binding, state.placed ? null : imageSource, visit.isCurrent);
  const placementDirty = placementTitle !== undefined && !state.placed && title !== (placement?.title ?? saved?.title);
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
    if (afterDiscard.current === 'leave') leave();
    else if (visit.isCurrent()) reopen();
  };
  const departure = useAuthoringDeparture(
    () => visit.isCurrent() && (visit.snapshot().dirty || visit.snapshot().uploading || unresolved() || placementDirty),
    unresolved,
    id,
    discard,
    visit.dispose,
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
      const button =
        trigger.current === 'withdraw' ? withdrawButton : trigger.current === 'discard' ? discardButton : reviewButton;
      (button.current ?? reviewButton.current ?? back.current)?.focus();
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
    if (!working.licence.trim()) return m.studio_native_metadata({}, options);
    if (dirty) return m.studio_workspace_unsaved({}, options);
    if (stale) return null;
    if (openingReceipt) return openingReceipt;
    if (published && !update) return m.studio_books_published({}, options);
    return state.acknowledged && saved
      ? m.studio_workspace_saved({}, options)
      : m.studio_workspace_private_draft({}, options);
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
    else if (restore.current && !history) {
      restore.current = false;
      caret.restore();
    }
  }, [previewing, preview, history]);
  function togglePreview() {
    restore.current = previewing;
    setHistory(false);
    setPreview(!previewing);
  }
  const canReference =
    selection.kind === 'chapter' &&
    !previewing &&
    !history &&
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
    if (!canReference) setReference(false);
  }, [canReference]);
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
    !placement?.translation &&
    saved &&
    !dirty &&
    !uploading &&
    !stale &&
    !alreadyPinned &&
    !done &&
    !review &&
    !history;
  const destination = state.created ?? owner;
  const confirmedPlacement = state.placed && visit.returnPlacement();
  const decision = opening ? openingDecision(openingReview?.action ?? 'publish', Boolean(update), locale) : null;
  const reviewLabel = decision?.review ?? (placement ? copy.reviewPin : copy.reviewAddition);
  const beginOpeningReview = (action: OpeningReview['action']) => {
    setPreview(false);
    trigger.current = action;
    void visit.reviewOpening(action);
  };
  const reviewControl =
    canReview && (!opening || saved?.title) ? (
      <Button
        className="ui-control"
        type="button"
        variant={update ? 'default' : 'outline'}
        disabled={busy || (!opening && !validManuscriptTitle(title))}
        ref={reviewButton}
        onClick={() => {
          if (opening) beginOpeningReview('publish');
          else void visit.review(title);
        }}
      >
        {reviewLabel}
      </Button>
    ) : null;
  const reviewActions = canReview ? (
    <div hidden={previewing} className="studio-action-row">
      {reviewControl}
      {!opening ? (
        <Dialog>
          <DialogTrigger
            render={
              <Button type="button" variant="outline" className="ui-control h-auto max-w-full whitespace-normal" />
            }
          >
            {m.studio_book_placement_title({}, options)}
          </DialogTrigger>
          <DialogContent className="@container gap-3 sm:max-w-xl">
            <DialogTitle>{m.studio_book_placement_title({}, options)}</DialogTitle>

            <Field>
              <FieldLabel htmlFor={id + '-placement'}>{m.studio_book_placement_title({}, options)}</FieldLabel>
              <Input
                id={id + '-placement'}
                value={title}
                maxLength={512}
                disabled={busy}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
                }}
                onChange={(event) => setPlacementTitle(event.target.value)}
              />
              <p className="studio-help">{m.studio_root_append_title_help({}, options)}</p>
            </Field>
          </DialogContent>
        </Dialog>
      ) : null}
      {!opening && placementDirty ? (
        <p className="studio-help">{validManuscriptTitle(title) ? title : copy.titleLimit}</p>
      ) : null}
    </div>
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
            <WorkspaceSectionButton label={heading} current={m.studio_book_outline_heading({}, options)} compact />
          )}
        </Heading>
      )}
    </div>
  );
  const historyButton =
    saved && !done && !review && phase !== 'failed-read' ? (
      <ToolbarButton
        label={history ? workbenchCopy[locale].closeHistory : m.studio_workspace_versions({}, options)}
        icon={history ? <X /> : <History />}
        compact={!history}
        aria-expanded={history}
        disabled={busy}
        onClick={() => {
          setPreview(false);
          restore.current = history;
          setHistory(!history);
        }}
      />
    ) : null;
  const placementContext = placement && !done && (
    <span>
      {chapterNumber
        ? m.atlas_reader_chapter({ chapter: chapterNumber.toLocaleString(locale) }, options)
        : m.studio_book_outline_heading({}, options)}
      {placement.translation && placement.language ? ' · ' + placement.language : null}
      {placement.title !== working.title || review || history ? (
        <>
          {' '}
          · <strong>{placement.title}</strong>
        </>
      ) : null}
    </span>
  );
  return (
    <section data-slot="manuscript-editor" className="studio-stack mx-auto w-full max-w-3xl" aria-labelledby={id}>
      {!editable || review || history ? (
        <>
          <ActionBar label={documentHeading} context={documentContext}>
            {historyButton}
          </ActionBar>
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
      {recover || interrupted ? (
        <div
          ref={recover ? failure : undefined}
          tabIndex={-1}
          className="studio-stack scroll-mt-20 rounded-md focus-visible:outline-offset-4"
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
          {reference && canReference && selection.kind === 'chapter' && (
            <ManuscriptReference
              scenes={
                canStartScene
                  ? {
                      visit,
                      state,
                      applied(receipt) {
                        setSceneReceipt(receipt);
                        setReference(false);
                      },
                    }
                  : undefined
              }
              panel={referencePanel}
              binding={binding}
              catalogueId={selection.catalogueId}
              writingId={saved?.documentId ?? selection.documentId}
              current={visit.isCurrent}
              write={returnToWriting}
              close={() => {
                setReference(false);
                returnToWriting();
              }}
            />
          )}
          <form
            className="studio-stack"
            ref={form}
            hidden={Boolean(review) || history}
            aria-label={documentHeading}
            onSubmit={(event) => {
              event.preventDefault();
              savingPreview.current = previewing;
              void visit.save();
            }}
            onInvalidCapture={(event) => {
              const disclosure = (event.target as HTMLElement).closest('details');
              if (disclosure) disclosure.open = true;
            }}
          >
            {!review && !history && (
              <>
                <ActionBar
                  className="studio-document-toolbar studio-manuscript-toolbar"
                  label={m.studio_workspace_views({}, options)}
                  context={documentContext}
                  primary={
                    <Button className="ui-control" type="submit" disabled={!visit.canSave()}>
                      {selection.kind === 'create' ? copy.create : m.studio_workspace_save({}, options)}
                    </Button>
                  }
                >
                  {!previewing && !placementDirty && pass?.controls}
                  {!previewing && <ScrolledTitle canvas={writing} title={working.title} />}
                  {canReference && (
                    <ToolbarButton
                      compact
                      label={referenceCopy[locale].title}
                      icon={<BookOpen />}
                      aria-expanded={reference}
                      disabled={busy}
                      onClick={() => {
                        if (referencePanel.current) {
                          referencePanel.current.focus({ preventScroll: true });
                          referencePanel.current.scrollIntoView({ block: 'nearest' });
                        } else setReference(true);
                      }}
                    />
                  )}
                  {historyButton}
                  {!previewing && <TrialActions compact />}
                  <ToolbarButton
                    icon={previewing ? <Pencil /> : <Eye />}
                    label={previewing ? m.studio_workspace_write({}, options) : m.studio_workspace_preview({}, options)}
                    compact
                    aria-controls={id + '-body'}
                    disabled={!canPreview}
                    onClick={togglePreview}
                  />
                </ActionBar>
                {citation && !previewing && <MarkerContext locale={locale} citation={citation} compact />}
                <div className="studio-manuscript-state studio-help">
                  {placementContext}
                  {!saved && !previewing && <ManuscriptIntake state={state} visit={visit} locale={locale} />}
                  {canStartScene && (
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-control text-foreground"
                      onClick={() => (referencePanel.current ? referencePanel.current.focus() : setReference(true))}
                    >
                      {sceneCopy[locale].start}
                    </Button>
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
                          setReference(true);
                        }}
                      >
                        {m.editor_undo({}, options)}
                      </Button>
                    </div>
                  )}
                  {startNext && !previewing && !placementDirty && visit.canStartNextChapter(state) && (
                    <Button
                      className="ui-control text-foreground"
                      variant="outline"
                      type="button"
                      onClick={() => {
                        if (visit.canStartNextChapter(state)) startNext();
                      }}
                    >
                      <Plus aria-hidden />
                      {copy.newChapter}
                    </Button>
                  )}
                  {alreadyPinned && !previewing && !dirty && (
                    <span className="studio-manuscript-pin">{copy.pinned}</span>
                  )}
                  {selection.kind === 'chapter' &&
                    !previewing &&
                    owner?.item.threadId === null &&
                    owner.item.catalogueId === selection.catalogueId &&
                    sameHostedViewer(owner.viewer, binding.viewer) &&
                    (phase === 'editing' || interrupted) &&
                    (saved || !selection.documentId) && (
                      <ChapterCheckpoint
                        visit={visit}
                        chapterNumber={chapterNumber}
                        state={state}
                        locale={locale}
                        author={binding.viewer.accountId}
                        book={heading}
                      />
                    )}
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
                  <span role="status" className="ms-auto">
                    {saveStatus()}
                  </span>
                </div>
              </>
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
            {!placement && !published && !previewing && reviewActions}
            {missed && !dirty && !state.acknowledged && (
              <p role="status" className="studio-help">
                {findCopy[locale].moved}
              </p>
            )}
            {!previewing && !stale && !busy && !dirty && !state.acknowledged && progress.editPosition.hasPosition && (
              <div className="studio-action-row">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ui-control-sm"
                  onClick={() => setPositionMissing(!progress.editPosition.resume())}
                >
                  {m.studio_workspace_resume_editing({}, options)}
                </Button>
                {positionMissing && (
                  <p role="status" className="studio-help">
                    {m.studio_workspace_edit_position_unavailable({}, options)}
                  </p>
                )}
              </div>
            )}
            {published && !previewing && !stale ? (
              <div className="studio-stack">
                <p className="studio-help">{copy.published}</p>
                {readerOpening ? (
                  <div className="studio-action-row">
                    {bookHref && (directOpening || state.openingResult === 'publish') && !dirty && !busy && (
                      <ShellPathLink className="studio-skip min-h-11" {...manuscriptBookLink(bookHref + '&prepare=1')}>
                        {releaseCopy[locale].entry}
                      </ShellPathLink>
                    )}
                    {saved.publishedRevisionId && (
                      <ShareOpening
                        catalogueId={saved.catalogueId}
                        openingRevisionId={saved.publishedRevisionId}
                        hasRelease={owner.item.publicationId !== null}
                        current={() => visit.isCurrent() && visit.snapshot() === state}
                        locale={locale}
                      />
                    )}
                    <OpeningReaderLink
                      locale={locale}
                      catalogueId={saved.catalogueId}
                      current={() => visit.isCurrent() && visit.snapshot() === state}
                    />
                  </div>
                ) : null}
                {update && canReview ? (
                  <div className="studio-action-row">
                    {reviewControl}
                    <Button
                      ref={discardButton}
                      className="ui-control"
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => beginOpeningReview('discard')}
                    >
                      {m.studio_workspace_discard_review({}, options)}
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}
            {placement && saved && !alreadyPinned && !previewing && !dirty ? (
              <div className="studio-action-row">
                <p className="studio-help" role="status">
                  {copy.olderPin}
                </p>
                {placement.translation ? <p className="studio-help">{translationAttachmentHelp(locale)}</p> : null}
                {reviewActions}
              </div>
            ) : null}
            {state.copiedFrom && saved && dirty ? (
              <div role="status" tabIndex={-1} ref={copyNotice} className="studio-stack">
                <p>{m.studio_workspace_restored({}, options)}</p>
                {!stale ? <ManuscriptVersions head={saved} source={state.copiedFrom} locale={locale} /> : null}
              </div>
            ) : null}
            <div
              id={id + '-body'}
              ref={writing}
              className="studio-stack studio-manuscript-page"
              hidden={previewing}
              onBlurCapture={(event) => caret.remember(event.target)}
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
              {opening ? (
                <p className="studio-help">{selection.kind === 'create' ? desk.intro : copy.opening}</p>
              ) : null}
              <PreferredRichTextEditor
                {...extensions}
                {...progress.editorProps}
                passageEditRef={passage}
                {...(arrangeSections ? { outlineSections: arrangeSections } : {})}
                editPositionRef={restorePosition}
                className={hasBody ? 'studio-rich-text studio-written' : 'studio-rich-text'}
                toolbar="auto"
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
              <NativeDisclosure
                label={m.studio_native_metadata({}, options)}
                ref={metadata}
                className="scroll-mb-20"
                onToggle={({ currentTarget }) => {
                  // Opening near the phone navigation should reveal the newly available fields.
                  if (currentTarget.open && document.activeElement === currentTarget.querySelector('summary'))
                    currentTarget.scrollIntoView?.({ block: 'nearest' });
                }}
              >
                <div className="studio-stack">
                  <Field>
                    <FieldLabel htmlFor={id + '-licence'}>{m.own_drafts_licence({}, options)}</FieldLabel>
                    <Input
                      id={id + '-licence'}
                      required
                      maxLength={128}
                      value={working.licence}
                      disabled={busy}
                      onChange={(event) => visit.edit({ licence: event.target.value })}
                    />
                  </Field>
                  <Field aria-labelledby={id + '-subjects'}>
                    <FieldTitle id={id + '-subjects'}>{m.own_drafts_subjects({}, options)}</FieldTitle>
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
                </div>
              </NativeDisclosure>
            </div>
            {previewing ? (
              <div
                className="outline-offset-4"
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
        </TrialHost>
      ) : null}
      {saved && !done && !review && phase !== 'failed-read' ? (
        <>
          <div className="studio-action-row empty:hidden">
            {published && canReview && !previewing ? (
              <Button
                ref={withdrawButton}
                className="ui-control"
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => beginOpeningReview('withdraw')}
              >
                {copy.reviewWithdrawal}
              </Button>
            ) : null}
            {owner &&
            ((opening && state.acknowledged && state.openingResult && state.openingResult !== 'discard') || stale) ? (
              <BookLinks
                owner={owner}
                locale={locale}
                bookHref={bookHref}
                routed={Boolean(directOpening || placement)}
              />
            ) : null}
          </div>
          {history ? (
            <ManuscriptList
              key={saved.revisionId}
              kind="history"
              heading={Subheading}
              binding={binding}
              catalogueId={saved.catalogueId}
              documentId={saved.documentId}
              pinned={placement?.target}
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
                        setHistory(false);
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
                setHistory(false);
                void visit.copyVersion(source, (view, signal) => manuscriptImagesAvailable(binding, view, signal));
              }}
              current={visit.isCurrent}
              denied={visit.dispose}
            />
          ) : null}
          <NativeDisclosure label={workbenchCopy[locale].draftActions}>
            <div className="studio-stack">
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
              {activeDocument && !opening && snapshot === 'ready' ? (
                <ChapterReturn key={saved.documentId} visit={visit} state={state} locale={locale} />
              ) : null}
              {currentDocument && !placementDirty && visit.canCopyVersion() ? (
                <ManuscriptPaste key={saved.revisionId} visit={visit} state={state} locale={locale} />
              ) : null}
              {currentDocument && owner && !placement && snapshot === 'ready' ? (
                <a
                  className="ui-control inline-flex w-fit items-center text-sm text-destructive underline underline-offset-4"
                  href={localizeHref(
                    `${hostedOwnerBookHref(owner.item, owner.viewer)}&eraseDocument=${saved.documentId}&eraseRevision=${saved.revisionId}`,
                    options,
                  )}
                  onClick={(event) => {
                    if (!visit.isCurrent() || visit.snapshot() !== state) event.preventDefault();
                  }}
                >
                  {opening ? m.arc_erase_book_review({}, options) : m.arc_erase_chapter_review({}, options)}
                </a>
              ) : null}
            </div>
          </NativeDisclosure>
        </>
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
