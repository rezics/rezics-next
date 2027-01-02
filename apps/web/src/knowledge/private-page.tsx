import { readWithin } from '../kernel/read-deadline';
import { firstCursorPage } from '../search/visited-pages';
import { sameSectionDestination, type SectionArrival } from './research/section-access';
import { sectionLabels as researchSectionLabels } from './research/section-labels';
import { revisionAudience } from './revision-audience';
import { verifyWritingBase } from './draft-file';
import { DraftRecovery } from './draft-recovery';
import { ActionBar } from '@rezics/ui/toolbar';
import { DraftPanel, useDraftTools } from '../editor/draft-tools';
import { matchesSectionCopy, type SectionChange } from './extract-page-section';
import { sectionLabels } from './extract-page-labels';
import { ExtractPage } from './extract-page-panel';
import { withPageReference, type PassageReader } from './extract-page';
import { PasteConnectClips } from './connect-insert';
import { ImportNotebookPage } from './notebook-page-import';
import { ManualSuccession } from './manual-succession';
import type { ManualOperations } from './manual-operations';
import { NotebookHandover } from './notebook-handover';
import { ReviewPrivateRevision, type DestinationCheck } from './revision-destination';
import { InsertSavedMemo } from './memo-insert';
import { FirstPageMemo, type SavedPageMemo } from './first-page-memo';
import { FirstPageMemos } from './first-page-memos';
import { FirstPageRecovery } from './first-page-recovery';
import { firstPageCopy } from './first-page-copy';
import { ProgressPicker, type ProgressPickerSubject } from '../library/activity/progress/progress-picker';
import { fitsMemoAppend } from './memo-selection';
import { useMemoPassage } from './memo-passage';
import { useNotebookMemoReader, type NotebookMemoReader } from './memo-source';
import { editorLabels } from '../editor/labels';
import { knowledgeSectionLabels } from './editor-labels';
import { privateDocumentHref } from './private-knowledge';
import { placementLabels } from './placement-labels';
import { ResourceIdentifier } from '../resource-identifier';
import './writing.css';
import { citationSource } from './reference-paste';
import { appendChapter, chapterSource, containsChapter } from './chapter-source';
import { subjectHref } from '../subject/subject-href';
import { useSubjectLabels } from '../subject/public-labels';
import { knowledgeAuthoringImageSelection as knowledgePrivateMediaSelection } from './media';
import type { KnowledgeMediaSelection } from '@rezics/definitions/knowledge-media';
import { useKnowledgeImageUploader, type KnowledgeImageUploadBinding } from './media-upload';
import { useKnowledgeImageRenderer } from './media-view';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import {
  KnowledgeDetails,
  KnowledgeSubjectIds,
  KnowledgeIdentity,
  KnowledgeValue,
  knowledgeActionLink,
  knowledgeControl,
  knowledgeSummary,
} from './workspace';
import { KnowledgeWorkspaceNavigation } from './workspace-navigation';
import { KnowledgeSubjectPicker } from './subject-picker';
import type { ReferenceSearch } from './reference-finder';
import type { LocalReferenceSource } from './reference-local';
import { videoDraftEditor } from '../video/document-editor';
import { useQuickReferences } from './reference-quick';
import { KnowledgeReferenceAuthoring } from './reference-authoring';
import { PrivateSourceComparison } from './public-comparison';
import { KnowledgeReferenceBody } from './reference-view';
import { admitReferenceManifest, referenceIssues, type KnowledgeReference } from './reference-model';
import type { ReferenceInspector } from './reference-read';
import { KnowledgeTransferCaller } from './transfer-caller';
import type { PrivateTransferState } from './transfer-panel';
import { useKnowledgeLifecycle } from './lifecycle-controller';
import { KnowledgeLifecyclePanel } from './lifecycle-panel';
import type { KnowledgeLifecycleOperations } from './lifecycle';
import {
  fromPlainText,
  hasDocumentContent,
  normalizeDocument,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import { PreferredRichTextEditor as RichTextEditor } from '../editor/preferred-rich-text-editor';
import type { EditorEditPosition, EditorEditPositionRestorer } from '@rezics/editor';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { ArrowLeft, ArrowUp, Eye, Globe, History, Link2, Pencil } from 'lucide-react';
import { Link, useLocation } from '@tanstack/react-router';
import { QueryClientContext, useQueryClient } from '@tanstack/react-query';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useContext,
  useSyncExternalStore,
  type FormEvent,
  type MouseEvent,
} from 'react';
import { createAuthoringNavigationFocus } from '../editor/authoring-navigation-focus';
import { useOperationAdmission } from '../kernel/exposure';
import { viewerExposureQuery } from '../kernel/viewer-exposure';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { browserPublicOrigin } from '../shell/origin';
import {
  AuthoringDepartureBoundary,
  useAuthoringDeparture,
  type AuthoringLocation,
} from '../threads/authoring-departure';
import { browserObservation, readerSessionSource } from '../reader/lifetime/index';
import { useSession } from '../session/query';
import { sessionRecoveryLinks, websiteSignInHref } from '../session/return-target';
import {
  knowledgeAuthoringDestination,
  sameKnowledgeAuthoringDestination,
  knowledgeAuthoringNotebookSelection,
  knowledgeAuthoringTemplateDraft,
  type KnowledgeAuthoringDestination,
  type KnowledgePlacementChoice,
  type KnowledgeTemplateKind,
} from './authoring.ts';
import {
  KnowledgeDestinationReview,
  KnowledgePlacementChoiceBar,
  KnowledgeTemplatePicker,
  knowledgeTemplateCopy,
} from './authoring-controls';
import {
  popKnowledgeBreadcrumb,
  pushKnowledgeBreadcrumb,
  type KnowledgeBreadcrumb,
  type KnowledgeOutlinePage,
  type KnowledgeOutlinePlacement,
  type KnowledgeOwnedNotebook,
  type KnowledgeOwnedNotebooksPage,
} from './navigation.ts';
import { KnowledgeOutlineList, KnowledgeOwnedNotebookList } from './navigation-lists';
import {
  inspectKnowledgePrivateReferenceRequest,
  readKnowledgeLifecycleVisit,
  changeKnowledgeLifecycleRequest,
  createKnowledgePrivateDocumentRequest,
  createKnowledgePrivateNotebookRequest,
  prepareKnowledgePrivateVisit,
  readKnowledgeBacklinksVisit,
  readKnowledgeNavigationVisit,
  readKnowledgeNotebookMetadataVisit,
  readKnowledgeOutlineRequest,
  readNotebookBodies,
  readNotebookTitles,
  readKnowledgeOwnedNotebooksRequest,
  readKnowledgePrivateVisit,
  readKnowledgePublicationPreviewVisit,
  readKnowledgePublishedRevisionVisit,
  readKnowledgeHistoryVisit,
  readKnowledgeHistoryComparisonVisit,
  reviseKnowledgePrivateDocumentRequest,
  selectKnowledgePublicationRequest,
  type KnowledgePrivatePreparation,
  type KnowledgePrivateVisitRead,
} from './private-server';
import {
  isKnowledgeId,
  parseKnowledgeChildNoteAddress,
  parseKnowledgePrivateSubjectSearch,
  type KnowledgeChildNoteAddress,
  type KnowledgeCommand,
  type KnowledgeDocumentReceipt,
  type KnowledgeNotebookReceipt,
  type KnowledgePrivateAddress,
  type KnowledgePrivateHead,
  type KnowledgeRevisionReceipt,
  type UnsharedDestination,
} from './private-knowledge';
import type { KnowledgeNavigationFailure } from './navigation.ts';

import { KnowledgePublicationPanel, type KnowledgePublicationOperations } from './publication-panel';
import { NoteAutosave, useAutosaveDestination } from './note-autosave';
import { BodyArrival } from './body-arrival';
import { KnowledgeNavigationReturnLink, knowledgeNavigationReturn } from './navigation-return-link';
import { knowledgeNavigationBinding, knowledgeOwnerExposureRevision } from './navigation-return';
import { focusPassage } from './scroll-to-passage';
import type { ParagraphRecovery } from './history-paragraph';
import { ParallelReview } from './parallel-review';
import { sameReviewedSave } from './parallel-writing';
import { KnowledgeHistoryPanel } from './history-panel';
import type { KnowledgeHistoryBacklinks } from './backlinks-panel';
import { referenceRepairNavigationContext } from './reference-repair-selection';
import type { KnowledgeHistoryOperations, KnowledgeHistoryRevision } from './history';
import { knowledgeGlossaryCopy } from './glossary-copy';

const controlClass = knowledgeControl;
const inputClass = 'min-w-0 max-w-full whitespace-normal text-foreground';
const defaultLicence = 'LicenseRef-rezics-terms';
const operationSources = new WeakMap<object, number>();
let nextOperationSource = 0;

export type KnowledgePrivateNewAddress =
  | Readonly<{ kind: 'create'; destination: 'notebook'; subjectId?: never; child?: never; rootNotebookId?: never }>
  | Readonly<{
      kind: 'create';
      subjectId: string;
      chapter?: string;
      citation?: string;
      child?: never;
      rootNotebookId?: never;
    }>
  | Readonly<{ kind: 'create'; subjectId?: never; child?: never; rootNotebookId: string }>
  | Readonly<{ kind: 'create'; subjectId?: never; rootNotebookId?: never; child: KnowledgeChildNoteAddress }>;

function knowledgeNewNotePath(path: string, address: KnowledgePrivateNewAddress): string {
  if ('destination' in address) return path + '?destination=notebook';
  if (address.rootNotebookId !== undefined)
    return path + '?' + new URLSearchParams({ rootNotebookId: address.rootNotebookId });
  const search = address.child
    ? new URLSearchParams(address.child)
    : new URLSearchParams({ subjectId: address.subjectId });
  if (!address.child && address.chapter) search.set('chapter', address.chapter);
  if (!address.child && address.citation) search.set('citation', address.citation);
  return `${path}?${search}`;
}
function knowledgeAuthoringNavigationContext({ pathname, search }: AuthoringLocation): string {
  if (!pathname.replace(/\/$/, '').endsWith('/knowledge/new'))
    return referenceRepairNavigationContext({ pathname, search });
  if (search.destination === 'notebook')
    return knowledgeNewNotePath(pathname, { kind: 'create', destination: 'notebook' });
  if (isKnowledgeId(search.rootNotebookId))
    return knowledgeNewNotePath(pathname, { kind: 'create', rootNotebookId: search.rootNotebookId });
  const child = parseKnowledgeChildNoteAddress(search);
  if (child) return knowledgeNewNotePath(pathname, { kind: 'create', child });
  const subject = parseKnowledgePrivateSubjectSearch(search);
  const chapter = chapterSource(search.chapter);
  const citation = citationSource(search.citation, search.subjectId);
  return subject
    ? knowledgeNewNotePath(pathname, {
        kind: 'create',
        ...subject,
        ...(chapter ? { chapter } : {}),
        ...(citation ? { citation } : {}),
      })
    : pathname;
}

export type KnowledgePrivateResumeAddress = Readonly<{ kind: 'resume' } & KnowledgePrivateAddress>;
export type KnowledgePrivatePageAddress = KnowledgePrivateNewAddress | KnowledgePrivateResumeAddress;
export type KnowledgePrivateAdmission = 'unknown' | 'available' | 'denied' | 'unavailable';
export type KnowledgePrivatePageAccess =
  | { state: 'preparing' | 'signed-out' | 'unavailable' }
  | {
      state: 'ready';
      viewer: string;
      csrfToken: string;
      owner: string;
      navigationBinding?: string;
      read: KnowledgePrivateAdmission;
      createNotebook: KnowledgePrivateAdmission;
      listNotebooks: KnowledgePrivateAdmission;
      readOutline: KnowledgePrivateAdmission;
      search?: KnowledgePrivateAdmission;
      metadata?: KnowledgePrivateAdmission;
      createDocument: KnowledgePrivateAdmission;
      revise: KnowledgePrivateAdmission;
      publication: KnowledgePrivateAdmission;
      publicationPreview?: KnowledgePrivateAdmission;
      lifecycleRead?: KnowledgePrivateAdmission;
      trash?: KnowledgePrivateAdmission;
      restore?: KnowledgePrivateAdmission;
      history?: KnowledgePrivateAdmission;
      compare?: KnowledgePrivateAdmission;
      backlinks?: KnowledgePrivateAdmission;
      collaborationRole?: 'reader' | 'editor';
      memoReader?: NotebookMemoReader | undefined;
    };

type Binding = Readonly<{ viewer: string; csrfToken: string; credential: string }>;
type NotebookIntent = Readonly<{
  subjectId: string;
  title: string;
  idempotencyKey: string;
  binding: Binding;
}>;
type DocumentDraft = Readonly<{
  title: string;
  language: string | null;
  body: DocumentSnapshot;
  references: readonly KnowledgeReference[];
  licence: string;
  subjectIds: readonly string[];
}>;
export type KnowledgeInitialDraft = Readonly<{
  viewer: string;
  csrfToken: string;
  subjectId: string;
  draft: Pick<DocumentDraft, 'title' | 'body' | 'references'>;
}>;
type DocumentIntent = Readonly<
  DocumentDraft & {
    requireUnshared?: true;
    notebookId: string;
    structureRevisionId: string;
    parentPlacementId: string | null;
    subjectId: string;
    idempotencyKey: string;
    binding: Binding;
  }
>;
type NavigationRead<T> =
  | { state: 'ready'; page: T }
  | KnowledgeNavigationFailure
  | { state: 'signed-out' | 'retired' }
  | { state: 'unavailable'; status?: number };
type RevisionIntent = Readonly<
  DocumentDraft & {
    unsharedDestination?: UnsharedDestination;
    documentId: string;
    expectedHeadRevisionId: string;
    idempotencyKey: string;
    binding: Binding;
  }
>;
type PrivateOperationResult<T> =
  | KnowledgeCommand<T>
  | { state: 'signed-out' | 'retired' }
  | { state: 'unavailable'; status?: number };
type LifecycleFocusRequest = {
  phase: 'review' | 'result' | 'return';
  action: 'trash' | 'restore';
  opener: HTMLElement;
  focusedTarget: HTMLElement;
};

export type KnowledgePrivateOperations = KnowledgePublicationOperations &
  Readonly<{
    manual?: ManualOperations;
    lifecycle?: KnowledgeLifecycleOperations;
    history?: KnowledgeHistoryOperations;
    backlinks?: Pick<KnowledgeHistoryBacklinks, 'read' | 'readNotebooks'>;
    referenceSearch?: (notebookId: string, expected: Pick<Binding, 'viewer' | 'csrfToken'>) => ReferenceSearch;
    inspectReference?: (
      input: Parameters<ReferenceInspector>[0],
      expected: Pick<Binding, 'viewer' | 'csrfToken'>,
    ) => ReturnType<ReferenceInspector>;
    readNotebook?: (
      notebookId: string,
      expected: Pick<Binding, 'viewer' | 'csrfToken'>,
    ) => Promise<import('./notebook-rename-panel').NotebookRenameReadResult>;
    prepare: (subjectId: string, expectedViewer: string) => Promise<KnowledgePrivatePreparation>;
    createNotebook: (intent: NotebookIntent) => Promise<PrivateOperationResult<KnowledgeNotebookReceipt>>;
    listNotebooks: (
      cursor: string | null,
      expected: Pick<Binding, 'viewer' | 'csrfToken'>,
    ) => Promise<NavigationRead<KnowledgeOwnedNotebooksPage>>;
    readOutline: (
      input: { notebookId: string; parentPlacementId: string | null; cursor: string | null; appliedSubjectId?: string },
      expected: Pick<Binding, 'viewer' | 'csrfToken'>,
    ) => Promise<NavigationRead<KnowledgeOutlinePage>>;
    createDocument: (intent: DocumentIntent) => Promise<PrivateOperationResult<KnowledgeDocumentReceipt>>;
    revise: (intent: RevisionIntent) => Promise<PrivateOperationResult<KnowledgeRevisionReceipt>>;
  }>;

function operationSourceId(operations: KnowledgePrivateOperations): number {
  let current = operationSources.get(operations);
  if (current === undefined) {
    current = ++nextOperationSource;
    operationSources.set(operations, current);
  }
  return current;
}

const nativeOperations: KnowledgePrivateOperations = {
  backlinks: {
    read(address, request, expected, signal) {
      return readKnowledgeBacklinksVisit({
        signal,
        data: { address, request, expected },
        headers: { 'X-CSRF-Token': expected.csrfToken },
      });
    },
    readNotebooks(cursor, expected, signal) {
      return readKnowledgeNavigationVisit({
        signal,
        data: { request: { kind: 'owned', ...(cursor === null ? {} : { cursor }) }, expected },
        headers: { 'X-CSRF-Token': expected.csrfToken },
      });
    },
  },
  referenceSearch(notebookId, expected) {
    const headers = { 'X-CSRF-Token': expected.csrfToken };
    return {
      findTitles: (request) =>
        readNotebookTitles({ data: { ...request, notebookId, expected, collaboration: false }, headers }),
      findBodies: (request, signal) =>
        readNotebookBodies({ data: { ...request, notebookId, expected }, headers, signal }),
    };
  },
  inspectReference(input, expected) {
    return inspectKnowledgePrivateReferenceRequest({
      data: { ...input, expected },
      headers: { 'X-CSRF-Token': expected.csrfToken },
    });
  },
  lifecycle: {
    read(address, expected) {
      return readKnowledgeLifecycleVisit({
        data: { address, expected },
        headers: { 'X-CSRF-Token': expected.csrfToken },
      });
    },
    change(intent) {
      return changeKnowledgeLifecycleRequest({
        data: { ...intent, ...intent.binding },
        headers: { 'X-CSRF-Token': intent.binding.csrfToken },
      });
    },
  },
  history: {
    read(address, cursor, expected, signal) {
      return readKnowledgeHistoryVisit({
        signal,
        data: { address, cursor, expected },
        headers: { 'X-CSRF-Token': expected.csrfToken },
      });
    },
    compare(address, pair, expected) {
      return readKnowledgeHistoryComparisonVisit({
        data: { address, pair, expected },
        headers: { 'X-CSRF-Token': expected.csrfToken },
      });
    },
  },
  preview(input, expected) {
    return readKnowledgePublicationPreviewVisit({
      data: { input, expected },
      headers: { 'X-CSRF-Token': expected.csrfToken },
    });
  },
  readPublishedRevision(selection, expected) {
    return readKnowledgePublishedRevisionVisit({
      data: { selection, expected },
      headers: { 'X-CSRF-Token': expected.csrfToken },
    });
  },
  selectPublication(intent) {
    return selectKnowledgePublicationRequest({
      data: { ...intent, ...intent.binding },
      headers: { 'X-CSRF-Token': intent.binding.csrfToken },
    });
  },
  readNotebook(notebookId, expected) {
    return readKnowledgeNotebookMetadataVisit({
      data: { notebookId, expected },
      headers: { 'X-CSRF-Token': expected.csrfToken },
    });
  },
  prepare(subjectId, expectedViewer) {
    return prepareKnowledgePrivateVisit({ data: { subjectId, expectedViewer } });
  },
  read(address, expected) {
    return readKnowledgePrivateVisit({
      data: { address, expected },
      headers: { 'X-CSRF-Token': expected.csrfToken },
    });
  },
  createNotebook(intent) {
    return createKnowledgePrivateNotebookRequest({
      data: { ...intent, ...intent.binding },
      headers: { 'X-CSRF-Token': intent.binding.csrfToken },
    });
  },
  listNotebooks(cursor, expected) {
    return readKnowledgeOwnedNotebooksRequest({
      data: { ...expected, cursor },
      headers: { 'X-CSRF-Token': expected.csrfToken },
    }) as Promise<NavigationRead<KnowledgeOwnedNotebooksPage>>;
  },
  readOutline(input, expected) {
    return readKnowledgeOutlineRequest({
      data: { ...expected, ...input },
      headers: { 'X-CSRF-Token': expected.csrfToken },
    }) as Promise<NavigationRead<KnowledgeOutlinePage>>;
  },
  createDocument(intent) {
    return createKnowledgePrivateDocumentRequest({
      data: { ...intent, ...intent.binding },
      headers: { 'X-CSRF-Token': intent.binding.csrfToken },
    });
  },
  revise(intent) {
    return reviseKnowledgePrivateDocumentRequest({
      data: { ...intent, ...intent.binding },
      headers: { 'X-CSRF-Token': intent.binding.csrfToken },
    });
  },
};

function localeOptions(locale: string) {
  return { locale: locale as never };
}

function entryHeading(address: KnowledgePrivatePageAddress, locale: string) {
  const options = localeOptions(locale);
  return address.kind === 'create'
    ? m.knowledge_private_create_kind({}, options)
    : m.knowledge_private_heading({}, options);
}

function pageCopy(locale: string) {
  const options = localeOptions(locale);
  return {
    notebookTitle: m.knowledge_private_default_notebook({}, options),
    documentTitle: m.knowledge_private_default_document({}, options),
  };
}

function immutable<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return value;
  for (const nested of Object.values(value)) immutable(nested);
  return Object.freeze(value);
}

function currentVisibleTarget(target: HTMLElement | null): target is HTMLElement {
  if (
    !target?.isConnected ||
    target.hidden ||
    target.matches(':disabled') ||
    target.closest('[hidden], [inert], [aria-hidden="true"]')
  )
    return false;
  if (target.getClientRects().length === 0) return false;
  const style = getComputedStyle(target);
  return style.display !== 'none' && style.visibility !== 'hidden';
}

function copyDraft(head: KnowledgePrivateHead): DocumentDraft {
  return {
    title: head.title,
    language: head.language,
    body: structuredClone(head.body),
    references: structuredClone(head.references ?? []),
    licence: head.licence,
    subjectIds: [...head.subjectIds],
  };
}

function sameDraft(left: DocumentDraft | null, right: DocumentDraft | null): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function intentDraft(intent: RevisionIntent): DocumentDraft {
  return {
    title: intent.title,
    language: intent.language,
    body: intent.body,
    references: intent.references,
    licence: intent.licence,
    subjectIds: intent.subjectIds,
  };
}

function statusText(state: string, locale: string): string {
  const options = localeOptions(locale);
  switch (state) {
    case 'preparing':
    case 'unknown':
      return m.knowledge_private_preparing({}, options);
    case 'signed-out':
      return m.knowledge_private_signed_out({}, options);
    case 'retired':
      return m.knowledge_private_retired({}, options);
    case 'denied':
      return m.knowledge_private_denied({}, options);
    case 'not-found':
      return m.knowledge_private_not_found({}, options);
    case 'shared':
      return revisionAudience(locale).shared;
    case 'conflict':
      return m.knowledge_private_conflict({}, options);
    case 'stale':
      return m.knowledge_private_structure_changed({}, options);
    case 'uncertain':
      return m.knowledge_private_uncertain({}, options);
    case 'invalid':
      return m.knowledge_private_invalid({}, options);
    default:
      return m.knowledge_private_unavailable({}, options);
  }
}

function FailureNotice({
  state,
  locale,
  retry,
  command,
}: {
  state: string;
  locale: string;
  retry?: (() => void) | undefined;
  command?: boolean;
}) {
  const options = localeOptions(locale);
  const isStatus = !command && (state === 'unavailable' || state === 'preparing');
  return (
    <section
      role={isStatus ? 'status' : 'alert'}
      className="min-w-0 space-y-4 border-t border-border pt-4 text-foreground"
      aria-live="polite"
    >
      <p className="min-w-0 break-words">{statusText(state, locale)}</p>
      {retry ? (
        <Button type="button" variant="outline" className={controlClass} onClick={retry}>
          {m.knowledge_private_retry({}, options)}
        </Button>
      ) : null}
    </section>
  );
}

function AccessNotice({
  state,
  locale,
  returnPath,
  entry,
  retry,
}: {
  state: 'preparing' | 'signed-out' | 'unavailable';
  locale: string;
  returnPath: string;
  entry?: KnowledgePrivatePageAddress;
  retry: () => void;
}) {
  const options = localeOptions(locale);
  if (state === 'signed-out') {
    // Private placement coordinates stay here. A fresh Subject can return to its exact public source.
    const signInHref =
      entry?.kind === 'create'
        ? entry.subjectId !== undefined || 'destination' in entry
          ? websiteSignInHref(knowledgeNewNotePath(returnPath, entry))
          : websiteSignInHref(`/${locale}/knowledge?view=notebooks`)
        : sessionRecoveryLinks(returnPath).signInHref;
    return (
      <a className={buttonVariants({ className: controlClass })} href={signInHref}>
        {entry?.kind === 'create'
          ? 'destination' in entry
            ? m.account_sign_in({}, options)
            : m.knowledge_private_choose_notebook({}, options)
          : m.knowledge_private_open_document({}, options)}
      </a>
    );
  }
  return <FailureNotice state={state} locale={locale} retry={retry} />;
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id} className="block min-w-0 whitespace-normal [overflow-wrap:anywhere]">
        {label}
      </Label>
      {children}
    </div>
  );
}

function NoteSubjectReturn({ id, locale }: { id: string; locale: string }) {
  const label = useSubjectLabels([id]).get(id);
  return (
    <a
      href={subjectHref({ id, label: label ?? '' }, locale).href}
      className={`${knowledgeActionLink} gap-2 text-sm`}
      target="_blank"
      rel="noreferrer"
    >
      <ArrowLeft aria-hidden className="size-4 shrink-0" />
      <bdi>{label ?? m.knowledge_discovery_return({}, localeOptions(locale))}</bdi>
    </a>
  );
}

function PrivatePageFrame({
  title,
  locale,
  children,
  navigation,
  returnLink,
  editing,
  role,
  lifecycleFocusBoundaryRef,
  lifecycleHeadingRef,
}: {
  title: string;
  locale: string;
  children: React.ReactNode;
  navigation?: React.ReactNode;
  returnLink?: React.ReactNode;
  editing?: boolean;
  role?: 'reader' | 'editor' | undefined;
  lifecycleFocusBoundaryRef?: React.Ref<HTMLDivElement> | undefined;
  lifecycleHeadingRef?: React.Ref<HTMLElement> | undefined;
}) {
  const options = localeOptions(locale);
  return (
    <div
      className="mx-auto w-full min-w-0 max-w-3xl pb-8 text-foreground [overflow-wrap:anywhere]"
      data-private-knowledge-visit
    >
      <header
        ref={lifecycleHeadingRef}
        tabIndex={lifecycleHeadingRef ? -1 : undefined}
        aria-label={lifecycleHeadingRef ? title : undefined}
        className={`min-w-0 space-y-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
          editing ? 'mb-2' : 'mb-6 border-b border-border pb-4'
        }`}
      >
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
          {returnLink ?? (
            <Link
              to="/knowledge"
              search={{ view: 'notebooks' }}
              activeOptions={{ exact: true }}
              preload={false}
              className={`${knowledgeActionLink} gap-2 text-sm`}
            >
              <ArrowLeft aria-hidden className="size-4 shrink-0" />
              {m.rw_knowledge_notebooks({}, options)}
            </Link>
          )}
          {role && (
            <span className="text-sm font-medium text-muted-foreground">
              {role === 'reader'
                ? m.knowledge_collaboration_read_only({}, options)
                : m.knowledge_collaboration_editor({}, options)}
            </span>
          )}
        </div>
        {!editing && <PageHeading>{title}</PageHeading>}
      </header>
      {navigation}
      <div
        key={lifecycleFocusBoundaryRef ? 'knowledge-lifecycle-focus-boundary' : undefined}
        ref={lifecycleFocusBoundaryRef}
        tabIndex={lifecycleFocusBoundaryRef ? -1 : undefined}
        role={lifecycleFocusBoundaryRef ? 'region' : undefined}
        aria-label={lifecycleFocusBoundaryRef ? title : undefined}
        className="mx-auto min-w-0 max-w-3xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <div className="min-w-0 space-y-8">{children}</div>
      </div>
    </div>
  );
}

function hasReceiptIds<T extends object>(value: T, fields: readonly (keyof T)[]): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return fields.every((field) => isKnowledgeId(value[field]));
}

function mayHaveCommitted(state: PrivateOperationResult<unknown>['state']): boolean {
  return state === 'acknowledged' || state === 'uncertain' || state === 'unavailable';
}

function bindingFromPreparation(
  result: KnowledgePrivatePreparation,
  access: Extract<KnowledgePrivatePageAccess, { state: 'ready' }>,
): Binding | null {
  return result.state === 'ready' &&
    result.viewer === access.viewer &&
    result.csrfToken === access.csrfToken &&
    result.credential.length > 0
    ? immutable({ viewer: result.viewer, csrfToken: result.csrfToken, credential: result.credential })
    : null;
}

function admitVisitRead(
  result: KnowledgePrivateVisitRead,
  access: Extract<KnowledgePrivatePageAccess, { state: 'ready' }>,
  address: KnowledgePrivateAddress,
):
  | Exclude<KnowledgePrivateVisitRead, { state: 'ready' }>
  | { state: 'ready'; head: KnowledgePrivateHead; binding: Binding } {
  if (result.state !== 'ready') return result;
  const binding = bindingFromPreparation(result, access);
  const { head } = result;
  if (!binding || head.accountId !== binding.viewer) return { state: 'retired' };
  if (head.notebookId !== address.notebookId || head.documentId !== address.documentId)
    return { state: 'unavailable', status: 502 };
  // Compare drafts in the editor's key and mark order, including after Undo to the saved version.
  return { state: 'ready', head: { ...head, body: normalizeDocument(head.body) }, binding };
}

function PrivateKnowledgeEditor({
  address,
  initialDraft,
  initialSection,
  locale,
  returnPath,
  access,
  operations,
  notebookReturn,
}: {
  address: KnowledgePrivatePageAddress;
  initialDraft?: KnowledgeInitialDraft | undefined;
  initialSection?: SectionArrival | undefined;
  locale: string;
  returnPath: string;
  access: Extract<KnowledgePrivatePageAccess, { state: 'ready' }>;
  operations: KnowledgePrivateOperations;
  notebookReturn?: React.ReactNode;
}) {
  const options = localeOptions(locale);
  const copy = pageCopy(locale);
  const returnClient = useContext(QueryClientContext);
  function retirePassage() {
    if (returnClient && access.navigationBinding && address.kind === 'resume')
      knowledgeNavigationReturn(returnClient).retirePassage(access.navigationBinding, address);
  }
  const ids = {
    notebookTitle: `knowledge-notebook-title-${useId()}`,
    documentTitle: `knowledge-document-title-${useId()}`,
    language: `knowledge-document-language-${useId()}`,
    licence: `knowledge-document-licence-${useId()}`,
  };
  const active = useRef(true);
  const generation = useRef(0);
  const readSequence = useRef(0);
  const writeFirst = 'destination' in address;
  const [filing, setFiling] = useState(!writeFirst);
  const [chosenSubject, setChosenSubject] = useState<ProgressPickerSubject[]>([]);
  const [preparedSubject, setPreparedSubject] = useState<string>();
  const [preparedBinding, setBinding] = useState<Binding | null>(null);
  const [preparationState, setPreparationState] = useState('preparing');
  const [preparationAttempt, setPreparationAttempt] = useState(0);
  const childAddress = address.kind === 'create' ? address.child : undefined;
  const rootNotebookId = address.kind === 'create' ? address.rootNotebookId : undefined;
  const fixedNotebookId = rootNotebookId ?? childAddress?.notebookId;
  const chapter =
    address.kind === 'create' && address.subjectId !== undefined ? chapterSource(address.chapter) : undefined;
  const citation =
    address.kind === 'create' && address.subjectId !== undefined
      ? citationSource(address.citation, address.subjectId)
      : undefined;
  const sourceReturn = citation?.startsWith('/') ? (
    <a href={citation} target="_blank" rel="noreferrer" className={knowledgeActionLink}>
      {m.knowledge_history_source({}, options)}
    </a>
  ) : (
    chapter && (
      <a href={chapter} target="_blank" rel="noreferrer" className={knowledgeActionLink}>
        {m.book_reader_return_chapter({}, options)}
      </a>
    )
  );
  const [notebookTitle, setNotebookTitle] = useState<string>(copy.notebookTitle);
  const [notebookIntent, setNotebookIntent] = useState<NotebookIntent | null>(null);
  const [notebookState, setNotebookState] = useState('idle');
  const [notebookReceipt, setNotebookReceipt] = useState<KnowledgeNotebookReceipt | null>(null);
  const initialWriting =
    initialDraft &&
    address.kind === 'create' &&
    address.subjectId === initialDraft.subjectId &&
    access.viewer === initialDraft.viewer &&
    access.csrfToken === initialDraft.csrfToken
      ? initialDraft.draft
      : undefined;
  const [documentDraft, renderDocumentDraft] = useState<DocumentDraft>(() => ({
    title: copy.documentTitle,
    language: locale,
    body: fromPlainText('', 'blocks'),
    references: [],
    licence: defaultLicence,
    subjectIds: [],
    ...initialWriting,
  }));
  const [savedMemo, setSavedMemo] = useState<SavedPageMemo>();
  const [memoCommand, setMemoCommand] = useState(false);
  const [blankPage] = useState(writeFirst ? documentDraft : undefined);
  const documentDraftRef = useRef(documentDraft);
  const [requireUnshared, setRequireUnshared] = useState(writeFirst || !!initialWriting);
  const [lastMemoId, setLastMemoId] = useState<string>();
  const appendBlocks = useRef<((reviewed: DocumentSnapshot, blocks: readonly DocumentNode[]) => boolean) | null>(null);
  const [reviewedLocation, setReviewedLocation] = useState<KnowledgeAuthoringDestination | null>(null);
  const [alternateSubject, setAlternateSubject] = useState<string>();
  const fixedLocation = !!fixedNotebookId && !alternateSubject;
  const notebookSubject = writeFirst
    ? chosenSubject[0]?.id
    : address.kind === 'create'
      ? (address.subjectId ?? alternateSubject)
      : undefined;
  const inserted = useRef(false);
  useLayoutEffect(() => {
    if (!inserted.current) return;
    inserted.current = false;
    const field = document.getElementById(ids.documentTitle);
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: 'center' });
  }, [requireUnshared, ids.documentTitle]);
  const setDocumentDraft = (next: DocumentDraft) => {
    documentDraftRef.current = next;
    renderDocumentDraft(next);
  };
  const [documentIntent, setDocumentIntent] = useState<DocumentIntent | null>(null);
  const [documentCreateState, setDocumentCreateState] = useState('idle');
  const [documentReceipt, setDocumentReceipt] = useState<KnowledgeDocumentReceipt | null>(null);
  const [preview, setPreview] = useState(false);
  const workspace = useRef<HTMLDivElement>(null);
  const saveIssue = useRef<HTMLElement>(null);
  const saveStatus = useRef<HTMLParagraphElement>(null);
  const previewArticle = useRef<HTMLElement>(null);
  const writingField = useRef<HTMLElement | null>(null);
  const [formattingHost, setFormattingHost] = useState<HTMLDivElement | null>(null);
  const backToDocument = useRef<HTMLButtonElement>(null);
  const [jump, setJump] = useState<{
    panel: 'knowledge-revisions' | 'knowledge-publication' | 'knowledge-references';
  } | null>(null);
  useLayoutEffect(() => {
    if (!jump || !active.current) return;
    const panel = workspace.current?.querySelector<HTMLElement>(`#${jump.panel}`);
    if (!panel) return;
    if (jump.panel === 'knowledge-publication') {
      const tools = panel.closest('details');
      if (tools) tools.open = true;
    }
    // Moving to a section must never activate a read, review or confirmation.
    const target =
      panel.querySelector<HTMLElement>('h2[tabindex="-1"]') ??
      panel.querySelector<HTMLElement>('button:not(:disabled)');
    if (!target) panel.tabIndex = -1;
    (target ?? panel).focus({ preventScroll: true });
    backToDocument.current?.scrollIntoView({ block: 'start' });
  }, [jump]);
  const [head, setHead] = useState<KnowledgePrivateHead | null>(null);
  // A handover belongs to this admitted visit, independently of ordinary revision saves.
  const [handover, setHandover] = useState('');
  const handoverOpener = useRef<HTMLButtonElement>(null);
  const [headLifecycleRevision, setHeadLifecycleRevision] = useState(0);
  const [editorPending, renderEditorPending] = useState(false);
  const editorPendingRef = useRef(false);
  const [editingReference, setEditingReference] = useState(false);
  const setEditorPending = (next: boolean, reference = false) => {
    setEditingReference(reference);
    editorPendingRef.current = next;
    renderEditorPending(next);
  };
  const [editorGeneration, setEditorGeneration] = useState(0);
  const [draft, renderDraft] = useState<DocumentDraft | null>(null);
  const [previousWriting, setPreviousWriting] = useState<{ base: KnowledgePrivateHead; draft: DocumentDraft } | null>(
    null,
  );
  const [parallelChanged, setParallelChanged] = useState(false);
  const incomingSection = useRef(initialSection);
  const [undoSection, setUndoSection] = useState(false);
  const draftRef = useRef(draft);
  const setDraft = (next: DocumentDraft | null) => {
    setUndoSection(false);
    setPreviousWriting(null);
    draftRef.current = next;
    renderDraft(next);
  };
  const [readState, setReadState] = useState('preparing');
  const retryPurpose = useRef<'initial' | 'conflict' | 'readback'>('initial');
  const [readBusy, setReadBusy] = useState(false);
  const readBusyRef = useRef(false);
  const [revisionIntent, setRevisionIntent] = useState<RevisionIntent | null>(null);
  // Keep the restriction through Undo/Redo, conflicts, recovery and successive saves of this visit.
  const [privateRevision, setPrivateRevision] = useState(false);
  const [autosave, setAutosave] = useState(true);
  const [reviewingWriting, setReviewingWriting] = useState(false);
  // Restored or reconciled writing requires one deliberate revision, even after another edit.
  const [explicitSave, setExplicitSave] = useState(false);
  const [saveReview, setSaveReview] = useState<DocumentDraft | null>(null);
  const [revisionState, setRevisionState] = useState('idle');
  const [revisionReceipt, setRevisionReceipt] = useState<KnowledgeRevisionReceipt | null>(null);
  const [acknowledgedDraft, setAcknowledgedDraft] = useState<DocumentDraft | null>(null);
  const [readbackState, setReadbackState] = useState('idle');
  const focusAfterReadback = useRef(false);
  useLayoutEffect(() => {
    // The pending status can disappear before the final readback result mounts.
    if (!focusAfterReadback.current || readBusy) return;
    focusAfterReadback.current = false;
    focusRevisionResult();
  }, [readBusy, readbackState]);
  const [conflictReadFailure, setConflictReadFailure] = useState<string | null>(null);
  const [versionRestored, setVersionRestored] = useState<boolean | 'paragraph' | 'file'>(false);
  const [reviewFocus] = useState(createAuthoringNavigationFocus);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const [reviewHead, setReviewHead] = useState<KnowledgePrivateHead | null>(null);
  const passage = useRef<PassageReader | null>(null);
  const [section, setSection] = useState<SectionChange | null>(null);
  const [sectionFailed, setSectionFailed] = useState(false);
  const sectionNotice = useRef<HTMLDivElement>(null);
  const labels = sectionLabels[locale as Locale] ?? sectionLabels.en;
  const [pagePending, setPagePending] = useState(false);
  const replaceBlock = useRef<((reviewed: DocumentSnapshot, block: DocumentNode) => boolean) | null>(null);
  const recoveredBlock = useRef<string | null>(null);
  useLayoutEffect(() => {
    const id = recoveredBlock.current;
    recoveredBlock.current = null;
    if (id === null || !active.current) return;
    if (reviewHeading.current) {
      reviewHeading.current.focus();
      reviewHeading.current.scrollIntoView({ block: 'center' });
    } else if (previewArticle.current && (!id || !focusPassage(previewArticle.current, id))) {
      const title = previewArticle.current.querySelector('h1');
      title?.focus();
      title?.scrollIntoView({ block: 'center' });
    }
  }, [draft, reviewHead]);
  useLayoutEffect(() => reviewFocus.cancel, [reviewFocus]);
  useLayoutEffect(() => {
    if (reviewHead) reviewFocus.arrive(reviewHeading.current);
    else if (!readBusy) reviewFocus.cancel();
  }, [reviewHead, reviewFocus, readBusy]);
  const [requiresHeadReview, setRequiresHeadReview] = useState(false);
  const [retired, setRetired] = useState(false);
  const [unresolved, setUnresolved] = useState(false);
  const [pending, setPending] = useState(false);
  useLayoutEffect(() => {
    // A fast failed save can settle before the alert mounts. Announce the mounted result.
    if (section && !pending && !sectionFailed && saveIssue.current) focusRevisionResult();
  }, [section, pending, sectionFailed, revisionState]);
  const commandInFlight = useRef(false);
  const [publicationBusy, setPublicationBusy] = useState(false);
  const [transferState, setTransferState] = useState<PrivateTransferState>('unavailable');
  const [manualPending, setManualPending] = useState(false);
  const transferPending = pagePending || manualPending || transferState === 'command' || transferState === 'readback';
  const transferLocked = transferState === 'busy' || transferPending;
  const [transferSelection, setTransferSelection] = useState<
    Pick<KnowledgeHistoryRevision, 'revisionId' | 'title'> | 'lost' | null
  >(null);
  useLayoutEffect(() => {
    if (transferState === 'retired' && transferSelection && transferSelection !== 'lost') setTransferSelection('lost');
  }, [transferState, transferSelection]);
  const transferTarget = useRef<HTMLDivElement>(null);
  const focusTransfer = useRef(false);
  useLayoutEffect(() => {
    if (!focusTransfer.current) return;
    focusTransfer.current = false;
    const target = transferTarget.current;
    if (!active.current || !target?.isConnected) return;
    const tools = target.closest('details');
    if (tools) tools.open = true;
    target.focus();
  }, [transferSelection]);
  const [retirementState, setRetirementState] = useState<'retired' | 'denied' | 'signed-out'>('retired');
  const canChooseExisting = access.listNotebooks === 'available' && access.readOutline === 'available';
  const existingOnly =
    canChooseExisting && (access.createNotebook === 'denied' || access.createNotebook === 'unavailable');
  const [placementChoice, setPlacementChoice] = useState<KnowledgePlacementChoice>(
    fixedNotebookId || existingOnly ? 'existing-notebook' : 'new-notebook',
  );
  const [notebooksPage, setNotebooksPage] = useState<KnowledgeOwnedNotebooksPage | null>(null);
  const [notebooksState, setNotebooksState] = useState('idle');
  const [notebooksBusy, setNotebooksBusy] = useState(false);
  const [notebooksPositions, setNotebooksPositions] = useState(() => firstCursorPage());
  const [selectedNotebook, setSelectedNotebook] = useState<
    (KnowledgeOwnedNotebook & { detail?: string | undefined }) | null
  >(null);
  // The first draft can exist before a Subject. Only an actual owner selection may prepare a command.
  const filingSubject = writeFirst
    ? placementChoice === 'existing-notebook'
      ? selectedNotebook?.subjectId
      : notebookSubject
    : undefined;
  const binding = !writeFirst || (filingSubject && preparedSubject === filingSubject) ? preparedBinding : null;
  const [outlinePage, setOutlinePage] = useState<KnowledgeOutlinePage | null>(null);
  const [outlineState, setOutlineState] = useState('idle');
  const [outlineBusy, setOutlineBusy] = useState(false);
  const [outlinePositions, setOutlinePositions] = useState(() => firstCursorPage());
  const [outlineParent, setOutlineParent] = useState<string | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<KnowledgeBreadcrumb[]>([]);
  const [destination, setDestination] = useState<KnowledgeAuthoringDestination | null>(null);
  const [destinationReviewed, setDestinationReviewed] = useState(false);
  const [previousLocation, setPreviousLocation] = useState<{
    location: KnowledgeAuthoringDestination;
    receipt: KnowledgeNotebookReceipt | null;
    notebook: typeof selectedNotebook;
    subject: ProgressPickerSubject[];
    fixed: boolean;
  }>();
  const placementArea = useRef<HTMLElement>(null);
  const writingArea = useRef<HTMLDivElement>(null);
  const savePage = useRef<HTMLButtonElement>(null);
  const revealPlacement = useRef(false);
  useLayoutEffect(() => {
    if (!revealPlacement.current || !placementArea.current) return;
    revealPlacement.current = false;
    const area = placementArea.current;
    const target =
      area.querySelector<HTMLElement>('[role="alert"], h2, [role="combobox"], [aria-pressed="true"]') ??
      document.getElementById(ids.notebookTitle) ??
      area;
    if (target.matches('h2, [role="alert"]')) target.tabIndex = -1;
    target.focus({ preventScroll: true });
    area.scrollIntoView({ block: 'start' });
  });
  const saveLocation: KnowledgeAuthoringDestination | null =
    placementChoice === 'existing-notebook'
      ? destinationReviewed
        ? destination
        : null
      : notebookReceipt && notebookSubject
        ? {
            ...notebookReceipt,
            notebookTitle,
            subjectId: notebookSubject,
            parentPlacementId: null,
            parentTitle: null,
          }
        : null;
  const audienceReviewed =
    !requireUnshared || (!!saveLocation && sameKnowledgeAuthoringDestination(saveLocation, reviewedLocation));
  const [createdAddress, setCreatedAddress] = useState<KnowledgePrivateAddress | null>(null);
  const [createFocus] = useState(createAuthoringNavigationFocus);
  useLayoutEffect(() => createFocus.cancel, [createFocus]);
  const created = !!(createdAddress && head && draft);
  useLayoutEffect(() => {
    if (!created) return;
    const heading = workspace.current?.querySelector<HTMLElement>('h1');
    if (heading && document.activeElement === document.body) {
      heading.scrollIntoView({ block: 'center' });
    }
    createFocus.arrive(heading ?? null);
  }, [created, createFocus]);
  const [lifecycleOperationAction, setLifecycleOperationAction] = useState<'trash' | 'restore' | null>(null);
  const lifecycleFocusRequest = useRef<LifecycleFocusRequest | null>(null);
  const lifecycleFocusBoundaryRef = useRef<HTMLDivElement>(null);
  const lifecycleHeadingRef = useRef<HTMLElement>(null);
  const lifecycleReviewTargetRef = useRef<HTMLDivElement>(null);
  const lifecycleReviewOpenerRef = useRef<HTMLButtonElement>(null);
  const notebookIntentRef = useRef(notebookIntent);
  const documentIntentRef = useRef(documentIntent);
  const revisionIntentRef = useRef(revisionIntent);
  const notebooksSequence = useRef(0);
  const outlineSequence = useRef(0);
  const lifecycle = useKnowledgeLifecycle({
    address: createdAddress ?? (address.kind === 'resume' ? address : null),
    expected: { viewer: access.viewer, csrfToken: access.csrfToken },
    operations: operations.lifecycle,
    admission: access.lifecycleRead ?? 'unavailable',
    trashAdmission: access.trash ?? 'unavailable',
    restoreAdmission: access.restore ?? 'unavailable',
    onRetire: retire,
  });
  const autosaveDestination = useAutosaveDestination(
    head &&
      head.sha256 &&
      head.accountId === access.viewer &&
      !access.collaborationRole &&
      access.metadata === 'available' &&
      access.read === 'available' &&
      access.revise === 'available' &&
      lifecycle.editing &&
      readState === 'ready' &&
      !privateRevision
      ? head
      : null,
    operations.readNotebook,
    access.viewer,
    access.csrfToken,
    retire,
  );
  notebookIntentRef.current = notebookIntent;
  documentIntentRef.current = documentIntent;
  revisionIntentRef.current = revisionIntent;

  useEffect(() => {
    const cancel = () => {
      lifecycleFocusRequest.current = null;
    };
    const onFocusIn = (event: FocusEvent) => {
      const request = lifecycleFocusRequest.current;
      if (!request) return;
      if (
        event.target === request.focusedTarget ||
        event.target === request.opener ||
        ((event.target === document.body || event.target === document.documentElement) &&
          request.focusedTarget === request.opener)
      )
        return;
      cancel();
    };
    const onKeyDown = () => cancel();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') cancel();
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', cancel);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', cancel);
      cancel();
    };
  }, []);

  function claimLifecycleFocus(
    event: MouseEvent<HTMLButtonElement>,
    phase: LifecycleFocusRequest['phase'],
    action: LifecycleFocusRequest['action'],
  ) {
    if (event.detail !== 0 || document.activeElement !== event.currentTarget || !active.current || retired) {
      lifecycleFocusRequest.current = null;
      return;
    }
    lifecycleFocusRequest.current = {
      phase,
      action,
      opener: event.currentTarget,
      focusedTarget: event.currentTarget,
    };
  }

  function reviewLifecycle(event: MouseEvent<HTMLButtonElement>, action: 'trash' | 'restore', blocked: boolean) {
    setLifecycleOperationAction(action);
    claimLifecycleFocus(event, 'review', action);
    lifecycle.review(blocked);
  }

  function submitLifecycle(event: MouseEvent<HTMLButtonElement>, action: 'trash' | 'restore', blocked: boolean) {
    setLifecycleOperationAction(action);
    claimLifecycleFocus(event, 'result', action);
    void lifecycle.submit(blocked);
  }

  function cancelLifecycle(event: MouseEvent<HTMLButtonElement>, action: 'trash' | 'restore') {
    claimLifecycleFocus(event, 'return', action);
    lifecycle.cancel();
  }

  useLayoutEffect(() => {
    const request = lifecycleFocusRequest.current;
    if (!request || !active.current || retired || lifecycleOperationAction !== request.action) return;
    if (document.visibilityState === 'hidden') {
      lifecycleFocusRequest.current = null;
      return;
    }
    let target: HTMLElement | null = null;
    if (request.phase === 'review') {
      if (lifecycle.commandState !== 'confirm') return;
      target = lifecycleReviewTargetRef.current;
    } else if (request.phase === 'return') {
      if (lifecycle.commandState !== 'idle') return;
      const opener = lifecycleReviewOpenerRef.current;
      target = opener && !opener.disabled ? opener : lifecycleHeadingRef.current;
    } else {
      if (
        !['pending', 'acknowledged', 'conflict', 'not-found', 'uncertain', 'unavailable'].includes(
          lifecycle.commandState,
        )
      )
        return;
      target = lifecycleFocusBoundaryRef.current;
    }
    if (!currentVisibleTarget(target)) {
      lifecycleFocusRequest.current = null;
      return;
    }
    if (request.focusedTarget === target && document.activeElement === target) return;
    request.focusedTarget = target;
    target.focus({ preventScroll: true });
    if (request.phase === 'return') lifecycleFocusRequest.current = null;
  }, [
    lifecycle.commandState,
    lifecycle.readState,
    lifecycle.revision,
    lifecycle.editing,
    lifecycleOperationAction,
    retired,
  ]);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      generation.current += 1;
      readSequence.current += 1;
      readBusyRef.current = false;
    };
  }, []);

  function retire(state: 'retired' | 'denied' | 'signed-out' = 'retired') {
    if (!active.current) return;
    retirePassage();
    lifecycleFocusRequest.current = null;
    active.current = false;
    generation.current += 1;
    readSequence.current += 1;
    setBinding(null);
    setHead(null);
    setHandover('');
    setTransferSelection(null);
    setDraft(null);
    setEditorPending(false);
    setReviewHead(null);
    setNotebookTitle('');
    setChosenSubject([]);
    setPreparedSubject(undefined);
    setReviewedLocation(null);
    setAlternateSubject(undefined);
    setPreviousLocation(undefined);
    setNotebookReceipt(null);
    setDocumentDraft({
      title: '',
      language: null,
      body: fromPlainText('', 'blocks'),
      references: [],
      licence: '',
      subjectIds: [],
    });
    setDocumentReceipt(null);
    setRevisionReceipt(null);
    setAcknowledgedDraft(null);
    setNotebookIntent(null);
    setDocumentIntent(null);
    setRevisionIntent(null);
    setUnresolved(false);
    setPending(false);
    notebookIntentRef.current = null;
    documentIntentRef.current = null;
    revisionIntentRef.current = null;
    notebooksSequence.current += 1;
    outlineSequence.current += 1;
    setPlacementChoice('new-notebook');
    setNotebooksPage(null);
    setNotebooksState('idle');
    setNotebooksBusy(false);
    setNotebooksPositions(firstCursorPage());
    setSelectedNotebook(null);
    setOutlinePage(null);
    setOutlineState('idle');
    setOutlineBusy(false);
    setOutlinePositions(firstCursorPage());
    setOutlineParent(null);
    setBreadcrumbs([]);
    setDestination(null);
    setDestinationReviewed(false);
    setCreatedAddress(null);
    setRetirementState(state);
    setRetired(true);
  }

  useEffect(() => {
    if (address.kind !== 'create' || retired || alternateSubject || (writeFirst && !filingSubject)) return;
    const attempt = ++generation.current;
    let connected = true;
    setPreparationState('preparing');
    const current = () => connected && active.current && generation.current === attempt;
    async function prepare() {
      if (address.kind !== 'create') return;
      if (address.child) {
        if (access.read !== 'available') {
          if (current()) setPreparationState(access.read);
          return;
        }
        const child = address.child;
        const parent = { notebookId: child.notebookId, documentId: child.parentDocumentId };
        const read = await operations.read(parent, { viewer: access.viewer, csrfToken: access.csrfToken });
        if (!current()) return;
        const result = admitVisitRead(read, access, parent);
        if (result.state !== 'ready') {
          const { state } = result;
          if (state === 'retired' || state === 'signed-out' || state === 'denied') retire(state);
          setPreparationState(state);
          return;
        }
        const { placement, title } = result.head;
        if (!placement || placement.placementId !== child.parentPlacementId) {
          setPreparationState('not-found');
          return;
        }
        // The exact parent is already current. A changed structure still requires a new placement decision.
        if (placement.structureRevisionId !== child.structureRevisionId) setDocumentCreateState('conflict');
        setDestination({
          notebookId: child.notebookId,
          notebookTitle: placement.notebookTitle,
          subjectId: placement.notebookSubjectId,
          parentPlacementId: placement.placementId,
          parentTitle: title,
          structureRevisionId: placement.structureRevisionId,
        });
        setDestinationReviewed(false);
        setBinding(result.binding);
        setPreparationState('ready');
        return;
      }
      let subjectId = address.subjectId ?? filingSubject;
      let root: KnowledgeAuthoringDestination | null = null;
      if (address.rootNotebookId !== undefined) {
        const notebookId = address.rootNotebookId;
        if (
          access.metadata !== 'available' ||
          access.readOutline !== 'available' ||
          access.createDocument !== 'available' ||
          access.read !== 'available' ||
          !operations.readNotebook
        ) {
          setPreparationState(
            [access.metadata, access.readOutline, access.createDocument, access.read].find(
              (grant) => grant !== 'available',
            ) ?? 'unavailable',
          );
          return;
        }
        const expected = { viewer: access.viewer, csrfToken: access.csrfToken };
        const info = await operations.readNotebook(notebookId, expected);
        if (!current()) return;
        if (info.state === 'denied' || info.state === 'retired' || info.state === 'signed-out')
          return retire(info.state);
        if (info.state !== 'ready' || info.metadata.notebookId !== notebookId) {
          setPreparationState(info.state === 'ready' ? 'unavailable' : info.state);
          return;
        }
        const outline = await operations.readOutline({ notebookId, parentPlacementId: null, cursor: null }, expected);
        if (!current()) return;
        if (outline.state === 'denied' || outline.state === 'retired' || outline.state === 'signed-out')
          return retire(outline.state);
        if (
          outline.state !== 'ready' ||
          outline.page.notebookId !== notebookId ||
          outline.page.parentPlacementId !== null
        ) {
          setPreparationState(outline.state === 'ready' ? 'unavailable' : outline.state);
          return;
        }
        subjectId = info.metadata.subjectId;
        root = knowledgeAuthoringDestination(info.metadata, outline.page, null);
      }
      if (subjectId === undefined) return;
      const result = await operations.prepare(subjectId, access.viewer);
      if (!current()) return;
      const next = bindingFromPreparation(result, access);
      if (next) {
        if (writeFirst) setPreparedSubject(subjectId);
        if (root) {
          setDestination(root);
          setDestinationReviewed(preparationAttempt === 0);
        }
        setBinding(next);
        setPreparationState('ready');
      } else {
        setBinding(null);
        if (result.state === 'ready') return retire();
        setPreparationState(result.state);
        if (result.state === 'retired' || result.state === 'signed-out') retire(result.state);
      }
    }
    void prepare().catch(() => {
      if (current()) setPreparationState('unavailable');
    });
    return () => {
      connected = false;
    };
  }, [
    access.owner,
    access.viewer,
    access.csrfToken,
    address.kind,
    address.kind === 'create' ? address.subjectId : '',
    writeFirst,
    filingSubject,
    childAddress,
    rootNotebookId,
    access.read,
    operations.prepare,
    operations.read,
    preparationAttempt,
    alternateSubject,
    retired,
  ]);

  function resumeAddress(): KnowledgePrivateAddress | null {
    if (createdAddress) return createdAddress;
    return address.kind === 'resume' ? { notebookId: address.notebookId, documentId: address.documentId } : null;
  }

  async function readCurrent(
    purpose: 'initial' | 'conflict' | 'readback',
    expectedRevisionId?: string,
    submittedDraft?: DocumentDraft,
  ) {
    const currentAddress = resumeAddress();
    if (!currentAddress || !active.current || access.read !== 'available' || readBusyRef.current || !lifecycle.editing)
      return;
    const expected = expectedRevisionId ?? revisionReceipt?.revisionId;
    const submitted = submittedDraft ?? acknowledgedDraft;
    if (purpose === 'readback' && !expected) return;
    const sequence = ++readSequence.current;
    readBusyRef.current = true;
    setReadBusy(true);
    // A concealed editor must resume the interrupted read, never initialize over a retained draft.
    const concealed = purpose === 'initial' || readState !== 'ready';
    retryPurpose.current = purpose;
    if (concealed) setReadState('preparing');
    if (purpose === 'readback') setReadbackState('preparing');
    if (purpose === 'conflict') setConflictReadFailure(null);
    const arrival = purpose === 'initial' ? incomingSection.current : undefined;
    try {
      const read = await readWithin(
        () => operations.read(currentAddress, { viewer: access.viewer, csrfToken: access.csrfToken }),
        undefined,
        20_000,
      );
      if (!active.current || readSequence.current !== sequence) return;
      const result = admitVisitRead(read, access, currentAddress);
      if (arrival) {
        incomingSection.current = undefined;
        if (
          result.state !== 'ready' ||
          address.kind !== 'resume' ||
          access.collaborationRole ||
          access.revise !== 'available' ||
          access.metadata !== 'available' ||
          !sameSectionDestination(arrival, result.head)
        ) {
          arrival.finish(false);
          return;
        }
      }
      if (result.state === 'ready') {
        setBinding(result.binding);
        // A concealed editor remounts with the retained draft and no pending field operations.
        if (concealed && purpose !== 'initial') setEditorPending(false);
        setReadState('ready');
        if (purpose === 'initial' || !head) {
          setHead(result.head);
          setHeadLifecycleRevision(lifecycle.revision);
          if (arrival) {
            setDraft({ ...copyDraft(result.head), ...arrival.writing });
            setPrivateRevision(true);
            setUndoSection(true);
            arrival.finish(true);
          } else setDraft(copyDraft(result.head));
        } else if (purpose === 'conflict') {
          setReviewHead(result.head);
          setRequiresHeadReview(true);
        } else {
          if (expected === result.head.revisionId) {
            setHead(result.head);
            // Keep the live editor snapshot and undo stack. Adopt server normalization only
            // if nothing has been typed since this exact submission.
            if (!editorPendingRef.current && sameDraft(draftRef.current, submitted)) {
              const confirmed = copyDraft(result.head);
              if (!sameDraft(confirmed, submitted)) setDraft(confirmed);
            }
            setReviewHead(null);
            setRequiresHeadReview(false);
            setAcknowledgedDraft(null);
            setReadbackState('ready');
          } else {
            setReviewHead(result.head);
            setRequiresHeadReview(true);
            setReadbackState('review');
          }
        }
      } else {
        const { state } = result;
        if (state === 'retired' || state === 'signed-out' || state === 'denied') {
          retire(state);
          return;
        }
        if (state === 'not-found') retirePassage();
        if (access.collaborationRole && state === 'not-found' && purpose !== 'initial') {
          retire('denied');
          return;
        }
        if (concealed || state === 'not-found') setReadState(state);
        else if (purpose === 'conflict') setConflictReadFailure(state);
        else setReadbackState(state);
      }
    } catch {
      if (active.current && readSequence.current === sequence) {
        if (arrival) {
          incomingSection.current = undefined;
          arrival.finish(false);
          return;
        }
        if (concealed) setReadState('unavailable');
        else if (purpose === 'conflict') setConflictReadFailure('unavailable');
        else setReadbackState('unavailable');
      }
    } finally {
      if (active.current && readSequence.current === sequence) {
        readBusyRef.current = false;
        setReadBusy(false);
        if (purpose === 'readback' && (privateRevision || section)) focusAfterReadback.current = true;
        if (purpose === 'conflict') focusRevisionResult();
      }
    }
  }

  useEffect(() => {
    if ((address.kind !== 'resume' && !createdAddress) || retired || !lifecycle.editing) return;
    if (access.read !== 'available') {
      setReadState(access.read === 'denied' ? 'denied' : access.read === 'unavailable' ? 'unavailable' : 'preparing');
      return;
    }
    void readCurrent('initial');
  }, [
    access.owner,
    access.viewer,
    access.csrfToken,
    access.read,
    address.kind,
    address.kind === 'resume' ? address.notebookId : '',
    address.kind === 'resume' ? address.documentId : '',
    operations.read,
    createdAddress,
    lifecycle.editing,
    lifecycle.revision,
    retired,
  ]);

  function closeNavigation(result: NavigationRead<unknown>, kind: 'notebooks' | 'outline') {
    if (result.state === 'retired' || result.state === 'signed-out' || result.state === 'denied') retire(result.state);
    if (kind === 'notebooks') setNotebooksState(result.state);
    else setOutlineState(result.state);
  }

  useEffect(() => {
    if (
      address.kind === 'create' &&
      !retired &&
      !fixedNotebookId &&
      (binding || (writeFirst && filing)) &&
      existingOnly &&
      notebooksState === 'idle'
    )
      void loadNotebooks();
  }, [binding, writeFirst, filing, existingOnly, fixedNotebookId, address.kind, notebooksState, retired]);

  async function loadNotebooks(pages = firstCursorPage()) {
    if ((!binding && !writeFirst) || access.listNotebooks !== 'available' || !active.current) return;
    const sequence = ++notebooksSequence.current;
    setNotebooksPositions(pages);
    const cursor = pages.at(-1)?.cursor ?? null;
    setNotebooksBusy(true);
    setNotebooksState('preparing');
    try {
      const result = await operations.listNotebooks(cursor, { viewer: access.viewer, csrfToken: access.csrfToken });
      if (!active.current || notebooksSequence.current !== sequence) return;
      if (result.state === 'ready') {
        setNotebooksPage(result.page);
        setNotebooksState('ready');
      } else closeNavigation(result, 'notebooks');
    } catch {
      if (active.current && notebooksSequence.current === sequence) setNotebooksState('unavailable');
    } finally {
      if (active.current && notebooksSequence.current === sequence) setNotebooksBusy(false);
    }
  }

  async function loadOutline(parentPlacementId: string | null, pages = firstCursorPage(), notebook = selectedNotebook) {
    if ((!binding && !writeFirst) || !notebook || access.readOutline !== 'available' || !active.current) return;
    const sequence = ++outlineSequence.current;
    setOutlineParent(parentPlacementId);
    setOutlinePositions(pages);
    const cursor = pages.at(-1)?.cursor ?? null;
    setOutlineBusy(true);
    setOutlineState('preparing');
    try {
      const result = await operations.readOutline(
        { notebookId: notebook.notebookId, parentPlacementId, cursor },
        { viewer: access.viewer, csrfToken: access.csrfToken },
      );
      if (!active.current || outlineSequence.current !== sequence) return;
      if (
        result.state === 'ready' &&
        result.page.notebookId === notebook.notebookId &&
        result.page.parentPlacementId === parentPlacementId
      ) {
        setOutlinePage(result.page);
        setOutlineState('ready');
        setDestination(null);
        setDestinationReviewed(false);
      } else closeNavigation(result.state === 'ready' ? { state: 'unavailable' } : result, 'outline');
    } catch {
      if (active.current && outlineSequence.current === sequence) setOutlineState('unavailable');
    } finally {
      if (active.current && outlineSequence.current === sequence) setOutlineBusy(false);
    }
  }

  function resetExistingPlacement() {
    notebooksSequence.current += 1;
    outlineSequence.current += 1;
    setNotebooksPage(null);
    setNotebooksState('idle');
    setNotebooksBusy(false);
    setNotebooksPositions(firstCursorPage());
    setSelectedNotebook(null);
    setOutlinePage(null);
    setOutlineState('idle');
    setOutlineBusy(false);
    setOutlinePositions(firstCursorPage());
    setOutlineParent(null);
    setBreadcrumbs([]);
    setDestination(null);
    setDestinationReviewed(false);
  }

  // A fixed root, child or newly created notebook can also turn out to be shared.
  // Change only the placement. The mounted editor and the first-save condition survive.
  function changeProtectedLocation() {
    if (
      !saveLocation ||
      !requireUnshared ||
      commandInFlight.current ||
      documentIntentRef.current ||
      documentReceipt ||
      editorPendingRef.current
    )
      return;
    revealPlacement.current = true;
    if (documentCreateState !== 'conflict')
      setPreviousLocation({
        location: saveLocation,
        receipt: notebookReceipt,
        notebook: selectedNotebook,
        subject: chosenSubject,
        fixed: fixedLocation,
      });
    if (fixedLocation) setAlternateSubject(saveLocation.subjectId);
    setReviewedLocation(null);
    setDocumentCreateState('idle');
    if (notebookReceipt) {
      setNotebookReceipt(null);
      setNotebookState('idle');
      setNotebookTitle(copy.notebookTitle);
    }
    resetExistingPlacement();
    if (canChooseExisting) {
      setPlacementChoice('existing-notebook');
      void loadNotebooks();
    } else {
      setPlacementChoice('new-notebook');
    }
  }

  function keepPreviousLocation() {
    if (!previousLocation || commandInFlight.current || notebookIntentRef.current || editorPendingRef.current) return;
    const { location, receipt, notebook, fixed } = previousLocation;
    revealPlacement.current = true;
    resetExistingPlacement();
    setPreviousLocation(undefined);
    setNotebookState(receipt ? 'acknowledged' : 'idle');
    setNotebookTitle(receipt ? location.notebookTitle : copy.notebookTitle);
    setNotebookReceipt(receipt);
    setPlacementChoice(receipt ? 'new-notebook' : 'existing-notebook');
    if (writeFirst && receipt) setChosenSubject(previousLocation.subject);
    if (fixed) setAlternateSubject(undefined);
    else if (!receipt) {
      setSelectedNotebook(notebook);
      setDestination(location);
      setDestinationReviewed(true);
    }
  }

  function choosePlacement(next: KnowledgePlacementChoice) {
    if (next === placementChoice || !!documentIntent || !!documentReceipt) return;
    setReviewedLocation(null);
    setPlacementChoice(next);
    if (next === 'new-notebook') resetExistingPlacement();
    else void loadNotebooks();
  }

  function selectExistingNotebook(row: KnowledgeOwnedNotebook, detail?: string) {
    if (documentIntent || documentReceipt) return;
    outlineSequence.current += 1;
    setSelectedNotebook({ ...knowledgeAuthoringNotebookSelection(row), detail });
    setOutlinePage(null);
    setOutlineState('idle');
    setOutlineBusy(false);
    setOutlinePositions(firstCursorPage());
    setOutlineParent(null);
    setBreadcrumbs([]);
    setDestination(null);
    setDestinationReviewed(false);
    void loadOutline(null, firstCursorPage(), row);
  }

  function placeAtObservedOutline() {
    if (!selectedNotebook || !outlinePage || outlinePage.notebookId !== selectedNotebook.notebookId) return;
    const next = knowledgeAuthoringDestination(selectedNotebook, outlinePage, breadcrumbs.at(-1)?.title ?? null);
    if (!next) return;
    revealPlacement.current = requireUnshared;
    setPreviousLocation(undefined);
    setDestination(next);
    setDestinationReviewed(true);
  }

  function openNestedParent(placement: KnowledgeOutlinePlacement) {
    if (!selectedNotebook || documentIntent || documentReceipt) return;
    setBreadcrumbs(
      pushKnowledgeBreadcrumb(breadcrumbs, {
        placementId: placement.placementId,
        title: placementLabels(outlinePage?.placements ?? [])(placement),
      }),
    );
    setDestination(null);
    setDestinationReviewed(false);
    void loadOutline(placement.placementId);
  }

  function returnDestination() {
    if (documentIntent || documentReceipt) return;
    const next = popKnowledgeBreadcrumb(breadcrumbs);
    setBreadcrumbs(next.trail);
    setDestination(null);
    setDestinationReviewed(false);
    void loadOutline(next.parentPlacementId);
  }

  const canUseTemplate =
    documentDraft.title === copy.documentTitle &&
    !documentDraft.references.length &&
    !hasDocumentContent(documentDraft.body);

  function applyTemplate(kind: KnowledgeTemplateKind) {
    if (documentIntentRef.current || documentReceipt || editorPendingRef.current || !canUseTemplate) return;
    document.getElementById(ids.documentTitle)?.focus();
    setDocumentDraft({
      ...knowledgeAuthoringTemplateDraft(knowledgeTemplateCopy(kind, locale), locale),
      language: documentDraftRef.current.language,
      licence: documentDraftRef.current.licence,
      references: [],
      subjectIds: documentDraftRef.current.subjectIds,
    });
  }

  function startNotebookIntent(): NotebookIntent | null {
    if (notebookIntentRef.current) return notebookIntentRef.current;
    if (address.kind !== 'create' || notebookSubject === undefined || !binding || access.createNotebook !== 'available')
      return null;
    const next = immutable({
      subjectId: notebookSubject,
      title: notebookTitle,
      idempotencyKey: crypto.randomUUID(),
      binding,
    });
    notebookIntentRef.current = next;
    setNotebookIntent(next);
    return next;
  }

  async function submitNotebook(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (commandInFlight.current || notebookReceipt || !active.current) return;
    const intent = startNotebookIntent();
    if (!intent) return;
    commandInFlight.current = true;
    setPending(true);
    setUnresolved(true);
    setNotebookState('pending');
    try {
      const result = await operations.createNotebook(intent);
      if (!active.current) return;
      if (result.state === 'acknowledged' && hasReceiptIds(result.receipt, ['notebookId', 'structureRevisionId'])) {
        revealPlacement.current = requireUnshared && document.activeElement === document.body;
        setPreviousLocation(undefined);
        setNotebookReceipt(result.receipt);
        setNotebookIntent(null);
        notebookIntentRef.current = null;
        setNotebookState('acknowledged');
        setUnresolved(false);
      } else {
        if (result.state === 'retired' || result.state === 'signed-out' || result.state === 'denied')
          retire(result.state);
        const unresolved = mayHaveCommitted(result.state);
        if (!unresolved) {
          setNotebookIntent(null);
          notebookIntentRef.current = null;
        }
        setNotebookState(result.state === 'acknowledged' ? 'uncertain' : result.state);
        setUnresolved(unresolved);
      }
    } catch {
      if (active.current) {
        setNotebookState('uncertain');
        setUnresolved(true);
      }
    } finally {
      commandInFlight.current = false;
      if (active.current) setPending(false);
    }
  }

  function startDocumentIntent(): DocumentIntent | null {
    if (documentIntentRef.current) return documentIntentRef.current;
    const writing = documentDraftRef.current;
    if (
      address.kind !== 'create' ||
      !binding ||
      access.createDocument !== 'available' ||
      editorPendingRef.current ||
      !writing.title.trim() ||
      referenceIssues(writing).length
    )
      return null;
    if (!saveLocation || !audienceReviewed) return null;
    const next = immutable({
      ...structuredClone(writing),
      ...(requireUnshared ? { requireUnshared: true as const } : {}),
      notebookId: saveLocation.notebookId,
      structureRevisionId: saveLocation.structureRevisionId,
      parentPlacementId: saveLocation.parentPlacementId,
      subjectId: saveLocation.subjectId,
      idempotencyKey: crypto.randomUUID(),
      binding,
    });
    documentIntentRef.current = next;
    setDocumentIntent(next);
    return next;
  }

  async function submitDocument(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (commandInFlight.current || documentReceipt || !active.current) return;
    const intent = startDocumentIntent();
    if (!intent) return;
    commandInFlight.current = true;
    setPending(true);
    setUnresolved(true);
    setDocumentCreateState('pending');
    try {
      const result = await operations.createDocument(intent);
      if (!active.current) return;
      if (
        result.state === 'acknowledged' &&
        hasReceiptIds(result.receipt, [
          'notebookId',
          'documentId',
          'placementId',
          'revisionId',
          'structureRevisionId',
        ]) &&
        result.receipt.notebookId === intent.notebookId
      ) {
        setDocumentReceipt(result.receipt);
        setDocumentIntent(null);
        documentIntentRef.current = null;
        setDocumentCreateState('acknowledged');
        setUnresolved(false);
        // Use the same lifecycle-gated initial read as an editor opened by address.
        setCreatedAddress({ notebookId: result.receipt.notebookId, documentId: result.receipt.documentId });
      } else if (result.state === 'conflict') {
        setDocumentIntent(null);
        documentIntentRef.current = null;
        setUnresolved(false);
        setReviewedLocation(null);
        if (result.reason === 'notebook_shared') {
          revealPlacement.current = document.activeElement === document.body;
          setDocumentCreateState('shared');
          return;
        }
        setDocumentCreateState('conflict');
        setDestinationReviewed(false);
        if (fixedLocation) {
          setDestination(null);
          if (result.deferObservation) setPreparationState('stale');
          else setPreparationAttempt((value) => value + 1);
        } else if (placementChoice === 'existing-notebook' && selectedNotebook) {
          void loadOutline(outlineParent);
        }
      } else {
        if (result.state === 'retired' || result.state === 'signed-out' || result.state === 'denied')
          retire(result.state);
        const unresolved = mayHaveCommitted(result.state);
        if (!unresolved) {
          setDocumentIntent(null);
          documentIntentRef.current = null;
        }
        setDocumentCreateState(result.state === 'acknowledged' ? 'uncertain' : result.state);
        setUnresolved(unresolved);
      }
    } catch {
      if (active.current) {
        setDocumentCreateState('uncertain');
        setUnresolved(true);
      }
    } finally {
      commandInFlight.current = false;
      if (active.current) setPending(false);
    }
  }

  function startRevisionIntent(destination?: UnsharedDestination): RevisionIntent | null {
    const currentAddress = resumeAddress();
    const writing = draftRef.current;
    if (
      !currentAddress ||
      !head ||
      !writing ||
      (privateRevision &&
        (!destination ||
          access.collaborationRole ||
          access.metadata !== 'available' ||
          writing !== saveReview ||
          destination.notebookId !== head.notebookId ||
          destination.placementId !== head.placement?.placementId ||
          destination.structureRevisionId !== head.placement?.structureRevisionId)) ||
      !writing.title.trim() ||
      editorPendingRef.current ||
      sameDraft(writing, copyDraft(head)) ||
      referenceIssues(writing).length > 0 ||
      !binding ||
      access.revise !== 'available' ||
      requiresHeadReview ||
      lifecycle.locked ||
      (revisionReceipt !== null && readbackState !== 'ready')
    )
      return null;
    const next = immutable({
      ...structuredClone(writing),
      ...(destination && { unsharedDestination: destination }),
      documentId: currentAddress.documentId,
      expectedHeadRevisionId: head.revisionId,
      idempotencyKey: crypto.randomUUID(),
      binding,
    });
    revisionIntentRef.current = next;
    setUndoSection(false);
    setPreviousWriting(null);
    setRevisionIntent(next);
    return next;
  }

  async function readPage(documentId: string) {
    if (!head) return null;
    const address = { notebookId: head.notebookId, documentId };
    const read = await operations.read(address, { viewer: access.viewer, csrfToken: access.csrfToken });
    if (!active.current) return null;
    const result = admitVisitRead(read, access, address);
    if (result.state === 'ready') return result;
    if (result.state === 'retired' || result.state === 'signed-out' || result.state === 'denied') retire(result.state);
    else if (result.state === 'not-found' && documentId === head.documentId) setReadState('not-found');
    return null;
  }

  // Re-read on Save, too. The child is independent and may have changed during preview.
  async function confirmSection(change: SectionChange, replay?: RevisionIntent) {
    if (!head || !draft || !sameDraft(draft, { ...copyDraft(head), ...change.next })) return false;
    commandInFlight.current = true;
    setPending(true);
    try {
      const parent = await readPage(head.documentId);
      if (!parent || draftRef.current !== draft) return false;
      // A replay against a superseded head can only recover the receipt or conflict.
      // If the original head is still current the retry could perform the first write.
      if (replay && parent.head.revisionId !== replay.expectedHeadRevisionId) return true;
      const child = await readPage(change.receipt.documentId);
      return active.current && draftRef.current === draft && matchesSectionCopy(head, parent.head, child?.head, change);
    } catch {
      return false;
    } finally {
      commandInFlight.current = false;
      if (active.current) setPending(false);
    }
  }

  function refuseSection() {
    setSectionFailed(true);
    requestAnimationFrame(() => sectionNotice.current?.focus());
  }

  async function submitRevision(event?: FormEvent<HTMLFormElement>, destination?: UnsharedDestination) {
    event?.preventDefault();
    if (commandInFlight.current || publicationBusy || transferLocked || !active.current || revisionIntentRef.current)
      return;
    if (readBusyRef.current || (section && (sectionFailed || draftRef.current !== draft))) return;
    if (privateRevision && !destination) {
      if (draft && draftRef.current === draft && !editorPendingRef.current) setSaveReview(draft);
      return;
    }
    if (section && !(await confirmSection(section))) {
      setSaveReview(null);
      if (active.current) refuseSection();
      return;
    }
    const intent = startRevisionIntent(destination ?? liveDestination);
    setSaveReview(null);
    if (!intent) return;
    setVersionRestored(false);
    setExplicitSave(false);
    setRevisionReceipt(null);
    setAcknowledgedDraft(null);
    setReadbackState('idle');
    await sendRevision(intent);
  }

  async function replayRevision() {
    const intent = revisionIntentRef.current;
    if (!intent || commandInFlight.current || publicationBusy || lifecycle.locked || !active.current) return;
    if (section && !(await confirmSection(section, intent))) {
      if (active.current) refuseSection();
      return;
    }
    setSectionFailed(false);
    await sendRevision(intent);
  }

  async function sendRevision(intent: RevisionIntent) {
    commandInFlight.current = true;
    setPending(true);
    setUnresolved(true);
    setRevisionState('pending');
    try {
      const result = await operations.revise(intent);
      if (!active.current) return;
      if (
        result.state === 'acknowledged' &&
        hasReceiptIds(result.receipt, ['documentId', 'revisionId']) &&
        result.receipt.documentId === intent.documentId
      ) {
        setRevisionReceipt(result.receipt);
        setSection(null);
        const submitted = intentDraft(intent);
        setAcknowledgedDraft(submitted);
        setRevisionIntent(null);
        revisionIntentRef.current = null;
        setRevisionState('acknowledged');
        setUnresolved(false);
        void readCurrent('readback', result.receipt.revisionId, submitted);
      } else {
        if (result.state === 'retired' || result.state === 'signed-out' || result.state === 'denied') {
          retire(result.state);
          return;
        }
        if (access.collaborationRole && result.state === 'not-found') {
          retire('denied');
          return;
        }
        const unresolved = mayHaveCommitted(result.state);
        if (!unresolved) {
          setRevisionIntent(null);
          revisionIntentRef.current = null;
        }
        if (result.state === 'conflict' && result.reason === 'notebook_shared' && intent.unsharedDestination) {
          // A grant can arrive between opening this page and the first automatic write.
          setPrivateRevision(true);
          setRevisionState('shared');
          setUnresolved(false);
          return;
        }
        if (section && result.state === 'conflict') {
          // Do not merge a removal onto a different saved parent.
          refuseSection();
          setRevisionState('idle');
          setUnresolved(false);
          return;
        }
        if (result.state === 'conflict') {
          setRequiresHeadReview(true);
          setConflictReadFailure(null);
          setReadbackState('idle');
          if (!result.deferObservation) void readCurrent('conflict');
        }
        setRevisionState(result.state === 'acknowledged' ? 'uncertain' : result.state);
        setUnresolved(unresolved);
      }
    } catch {
      if (active.current) {
        setRevisionState('uncertain');
        setUnresolved(true);
      }
    } finally {
      commandInFlight.current = false;
      if (active.current) setPending(false);
      if (privateRevision && intent.unsharedDestination && !readBusyRef.current) focusRevisionResult();
    }
  }

  // The review closes into a disabled Save button. Keep Tab in this document
  // unless the writer has already moved elsewhere.
  function focusRevisionResult() {
    requestAnimationFrame(() => {
      // Chrome may still report the disabled submit button until the end of this frame.
      if (active.current && (document.activeElement === document.body || document.activeElement?.matches(':disabled')))
        (reviewHeading.current ?? saveIssue.current ?? saveStatus.current)?.focus();
    });
  }

  function acceptReviewedHead() {
    if (!reviewHead || !active.current || readBusyRef.current || publicationBusy) return;
    setParallelChanged(false);
    returnToDocument();
    setExplicitSave(true);
    setHead(reviewHead);
    setReviewHead(null);
    setRequiresHeadReview(false);
    setRevisionReceipt(null);
    setAcknowledgedDraft(null);
    setRevisionState('idle');
    setReadbackState('idle');
  }

  function discardDraft() {
    setExplicitSave(false);
    setSection(null);
    setVersionRestored(false);
    setEditorPending(false);
    setEditorGeneration((version) => version + 1);
    setNotebookIntent(null);
    notebookIntentRef.current = null;
    setDocumentIntent(null);
    documentIntentRef.current = null;
    setRevisionIntent(null);
    revisionIntentRef.current = null;
    setUnresolved(false);
    if ((address.kind === 'resume' || createdAddress) && head) setDraft(copyDraft(head));
    if (address.kind === 'create' && !createdAddress) {
      setNotebookTitle(copy.notebookTitle);
      setRequireUnshared(writeFirst);
      setPrivateRevision(false);
      setLastMemoId(undefined);
      setPreviousLocation(undefined);
      setReviewedLocation(null);
      setDocumentDraft({
        title: copy.documentTitle,
        language: locale,
        body: fromPlainText('', 'blocks'),
        references: [],
        licence: defaultLicence,
        subjectIds: [],
      });
    }
  }

  // A memo receipt covers only the reviewed writing. Protect later edits and filing choices separately.
  const changedPage =
    address.kind === 'create' &&
    !documentReceipt &&
    (documentDraft.title !== copy.documentTitle ||
      documentDraft.language !== locale ||
      documentDraft.licence !== defaultLicence ||
      documentDraft.subjectIds.length > 0 ||
      documentDraft.references.length > 0 ||
      hasDocumentContent(documentDraft.body));
  const createDirty =
    !retired &&
    address.kind === 'create' &&
    !documentReceipt &&
    (notebookTitle !== copy.notebookTitle ||
      (savedMemo?.draft !== documentDraft && changedPage) ||
      !!selectedNotebook ||
      (writeFirst && chosenSubject.length > 0) ||
      editorPending);
  const savedDraft = useMemo(() => acknowledgedDraft ?? (head && copyDraft(head)), [acknowledgedDraft, head]);
  const changed = useMemo(() => !sameDraft(draft, savedDraft), [draft, savedDraft]);
  const resumeDirty = (address.kind === 'resume' || !!createdAddress) && !!head && (changed || editorPending);
  const pageCommand = unresolved || pending || lifecycle.unresolved || lifecycle.pending || transferPending;
  const commandUnresolved = pageCommand || memoCommand;
  const memoPassage = useMemoPassage();
  const hasInstructions = !!handover.trim();
  const isEditor = access.collaborationRole === 'editor';
  // The editor is already keyed by visit identity. The guard only needs protection transitions.
  const { requestNavigation, requestDiscard } = useAuthoringDeparture(
    createDirty || resumeDirty || commandUnresolved || hasInstructions,
    commandUnresolved,
    JSON.stringify([createDirty, resumeDirty, commandUnresolved, hasInstructions]),
    isEditor
      ? () => {
          // Only the handover control requests a local discard. Leave retires the whole visit.
          setHandover('');
          requestAnimationFrame(() => handoverOpener.current?.focus());
        }
      : discardDraft,
    retire,
    undefined,
    isEditor
      ? {
          title: m.knowledge_note_leave_title({}, options),
          unsaved: hasInstructions
            ? m.knowledge_handover_leave({}, options)
            : m.knowledge_note_leave_unsaved({}, options),
          pending: hasInstructions
            ? m.knowledge_handover_leave_pending({}, options)
            : m.knowledge_note_leave_pending({}, options),
          discardTitle: m.knowledge_handover_discard_title({}, options),
          discardUnsaved: m.knowledge_handover_discard_help({}, options),
          discardAction: m.knowledge_handover_discard({}, options),
        }
      : undefined,
  );
  const returnToMemo = memoPassage && (
    <Button type="button" variant="link" className={controlClass} onClick={() => requestNavigation(memoPassage.back)}>
      <ArrowLeft aria-hidden />
      {m.notes_workspace_develop_return({}, options)}
    </Button>
  );

  if (retired || preparationState === 'retired' || readState === 'retired')
    return (
      <PrivatePageFrame title={m.knowledge_private_heading({}, options)} locale={locale}>
        {retirementState === 'signed-out' ? (
          <AccessNotice state="signed-out" locale={locale} returnPath={returnPath} retry={() => undefined} />
        ) : (
          <FailureNotice state={retirementState} locale={locale} />
        )}
      </PrivatePageFrame>
    );

  const lifecycleBlocked =
    resumeDirty || pending || !!revisionIntent || readBusy || requiresHeadReview || publicationBusy || transferLocked;
  const lifecyclePanel = (
    <KnowledgeLifecyclePanel
      controller={lifecycle}
      blocked={lifecycleBlocked}
      locale={locale}
      operationAction={lifecycleOperationAction}
      reviewTargetRef={lifecycleReviewTargetRef}
      reviewOpenerRef={lifecycleReviewOpenerRef}
      onReview={reviewLifecycle}
      onSubmit={submitLifecycle}
      onCancel={cancelLifecycle}
    />
  );
  function localReferences(
    notebookId: string | undefined,
    documentId: string | null,
  ): LocalReferenceSource | undefined {
    if (
      !notebookId ||
      !binding ||
      access.collaborationRole ||
      access.read !== 'available' ||
      access.readOutline !== 'available' ||
      !operations.inspectReference
    )
      return undefined;
    const expected = { viewer: binding.viewer, csrfToken: binding.csrfToken };
    const search = operations.referenceSearch?.(notebookId, expected);
    return {
      notebookId,
      documentId,
      ...(search?.findTitles && { findTitles: search.findTitles }),
      ...(access.search === 'available' && search?.findBodies && { findBodies: search.findBodies }),
      current: () => active.current,
      retire,
      read: (page) => operations.readOutline({ ...page, notebookId }, expected),
    };
  }
  function appendReviewed(reviewed: DocumentSnapshot, passage: DocumentSnapshot) {
    if (!fitsMemoAppend(reviewed, passage)) return 'large' as const;
    if (!appendBlocks.current?.(reviewed, passage.doc.content ?? [])) return 'draft' as const;
    // Undo can be followed by redo. Keep this editing visit protected through first save and readback.
    setPrivateRevision(true);
  }
  if (address.kind === 'create' && !(createdAddress && head && draft)) {
    const existing = placementChoice === 'existing-notebook';
    const first = firstPageCopy(locale);
    if (
      writeFirst &&
      (access.read !== 'available' ||
        access.createDocument !== 'available' ||
        (access.createNotebook !== 'available' && !canChooseExisting))
    ) {
      const pendingAccess = [
        access.read,
        access.createDocument,
        access.createNotebook,
        access.listNotebooks,
        access.readOutline,
      ].includes('unknown');
      return (
        <PrivatePageFrame title={m.knowledge_private_create_kind({}, options)} locale={locale}>
          <FailureNotice state={pendingAccess ? 'preparing' : 'denied'} locale={locale} />
        </PrivatePageFrame>
      );
    }
    // Admission can still replace the editor owner while the first exposure read is pending.
    const placementLocked =
      (!binding && !writeFirst) ||
      access.listNotebooks === 'unknown' ||
      !!(notebookIntent || notebookReceipt || documentIntent || documentReceipt);
    const canCreateNotebook = access.createNotebook === 'available' && !!binding && !notebookReceipt && !existing;
    const canCreateDocument =
      access.createDocument === 'available' && !!binding && !documentReceipt && !!saveLocation && audienceReviewed;
    const notebookBusy = pending && notebookState === 'pending';
    const documentBusy = pending && documentCreateState === 'pending';
    const notebookRetry = !!notebookIntent && !notebookReceipt && !notebookBusy;
    const documentRetry = !!documentIntent && !documentReceipt && !documentBusy;
    const notebookFailure = !['idle', 'pending', 'acknowledged'].includes(notebookState);
    const documentFailure = !['idle', 'pending', 'acknowledged'].includes(documentCreateState);
    const documentFrozen = !!documentIntent;
    const anchorSubjectId = existing ? (destination?.subjectId ?? selectedNotebook?.subjectId) : notebookSubject;
    const subjectIds = [
      ...new Set(anchorSubjectId ? [anchorSubjectId, ...documentDraft.subjectIds] : documentDraft.subjectIds),
    ];
    const writing =
      writeFirst || !!(binding && (fixedNotebookId || notebookReceipt || selectedNotebook || requireUnshared));
    function openLocation() {
      if (documentFrozen || documentReceipt || memoCommand || editorPendingRef.current) return;
      revealPlacement.current = !filing;
      setFiling(true);
      if (filing) {
        placementArea.current?.focus({ preventScroll: true });
        placementArea.current?.scrollIntoView({ block: 'start' });
      }
    }
    const blank = documentDraft.body.doc.content;
    const canUseSource =
      binding &&
      access.read === 'available' &&
      !access.collaborationRole &&
      !documentFrozen &&
      !documentReceipt &&
      canCreateDocument &&
      preparationState === 'ready';
    const canStartFromSource =
      canUseSource &&
      (!requireUnshared || writeFirst) &&
      !documentDraft.references.length &&
      blank?.length === 1 &&
      blank[0]?.type === 'paragraph' &&
      !blank[0].content?.length &&
      !editorPending;
    function currentWriting() {
      return (
        active.current &&
        binding &&
        binding.viewer === access.viewer &&
        binding.csrfToken === access.csrfToken &&
        documentDraftRef.current === documentDraft &&
        !editorPendingRef.current &&
        !commandInFlight.current &&
        !documentIntentRef.current
      );
    }
    function insertWriting(
      body: DocumentSnapshot,
      source: { memoId: string } | 'page' | 'connect',
      title = documentDraft.title,
    ) {
      if (!canStartFromSource || !saveLocation || !currentWriting()) return;
      if (typeof source === 'object') {
        if (!access.memoReader?.current()) return;
        setLastMemoId(source.memoId);
      }
      inserted.current = true;
      // Memo and clip reviews confirm the destination. A local file needs a separate review in the editor.
      setReviewedLocation(source === 'page' ? null : saveLocation);
      if (source !== 'page') setPrivateRevision(true);
      setRequireUnshared(true);
      setDocumentDraft({ ...documentDraft, body, title });
      setEditorGeneration((value) => value + 1);
    }
    // A first append changes the first-save audience of an otherwise ordinary draft.
    // Check the reviewed owner destination again. Only the guarded create can settle a concurrent grant.
    const appendable = canUseSource && !canStartFromSource && documentDraft.body.profile === 'blocks';
    const canAppendClip = appendable && access.metadata === 'available' && !!operations.readNotebook;
    const canAppendMemo = appendable && (!!lastMemoId || canAppendClip);
    async function checkNewDestination(fromMemo: boolean) {
      if (!saveLocation || !currentWriting() || !operations.readNotebook || access.metadata !== 'available')
        return 'failed' as const;
      const { notebookId, notebookTitle, subjectId, parentPlacementId, structureRevisionId } = saveLocation;
      const expected = { viewer: access.viewer, csrfToken: access.csrfToken };
      const info = await operations.readNotebook(notebookId, expected);
      if (info.state !== 'ready') return 'failed' as const;
      if (
        info.metadata.notebookId !== notebookId ||
        info.metadata.subjectId !== subjectId ||
        info.metadata.title !== notebookTitle
      )
        return 'location' as const;
      if (info.metadata.unshared !== true) return 'shared' as const;
      if (access.readOutline === 'available') {
        if (!currentWriting() || (fromMemo && !access.memoReader?.current())) return 'failed' as const;
        const result = await operations.readOutline({ notebookId, parentPlacementId, cursor: null }, expected);
        if (result.state !== 'ready') return 'failed' as const;
        if (
          result.page.notebookId !== notebookId ||
          result.page.parentPlacementId !== parentPlacementId ||
          result.page.structureRevisionId !== structureRevisionId
        )
          return 'location' as const;
      }
      return undefined;
    }

    function appendNew(passage: DocumentSnapshot, source?: { memoId: string }) {
      if (!saveLocation || !currentWriting()) return 'draft' as const;
      if (source ? !canAppendMemo || !access.memoReader?.current() : !canAppendClip) return 'draft' as const;
      const issue = appendReviewed(documentDraft.body, passage);
      if (issue) return issue;
      setReviewedLocation(saveLocation);
      setRequireUnshared(true);
      if (source) setLastMemoId(source.memoId);
    }
    const assemble =
      writeFirst &&
      !documentFrozen &&
      !documentReceipt &&
      documentDraft.body.profile === 'blocks' &&
      (!saveLocation || (access.metadata === 'available' && !!operations.readNotebook && !!binding));
    function appendMemos(passage: DocumentSnapshot, memoId: string) {
      if (
        !assemble ||
        !active.current ||
        !access.memoReader?.current() ||
        documentDraftRef.current !== documentDraft ||
        editorPendingRef.current ||
        commandInFlight.current ||
        documentIntentRef.current
      )
        return 'draft' as const;
      const issue = appendReviewed(documentDraft.body, passage);
      if (issue) return issue;
      setLastMemoId(memoId);
      setRequireUnshared(true);
    }
    const changeable = canChooseExisting || access.createNotebook === 'available';
    const audienceNotice = requireUnshared && (
      <div className="space-y-2 text-sm">
        {documentCreateState === 'shared' && (
          <p role="alert" className="font-medium">
            {m.knowledge_memo_insert_shared({}, options)}
          </p>
        )}
        <p role="status">
          {documentReceipt ? m.knowledge_memo_insert_saved({}, options) : m.knowledge_memo_insert_access({}, options)}
        </p>
        {saveLocation && !documentReceipt && !documentFrozen && (
          <div className="flex flex-wrap gap-2">
            {!audienceReviewed && !(notebookReceipt && documentCreateState === 'conflict') && (
              <Button
                type="button"
                variant="outline"
                className={controlClass}
                disabled={editorPending}
                onClick={() => {
                  setReviewedLocation(saveLocation);
                  setDocumentCreateState('idle');
                  if (writeFirst)
                    requestAnimationFrame(() => {
                      if (document.activeElement === document.body) savePage.current?.focus({ preventScroll: true });
                    });
                }}
              >
                {m.knowledge_memo_insert_location({}, options)}
              </Button>
            )}
            {changeable && (
              <Button
                type="button"
                variant="ghost"
                className={controlClass}
                disabled={editorPending}
                onClick={changeProtectedLocation}
              >
                {m.knowledge_change_destination({}, options)}
              </Button>
            )}
          </div>
        )}
      </div>
    );
    const currentPage = () =>
      active.current &&
      documentDraftRef.current === documentDraft &&
      !editorPendingRef.current &&
      !commandInFlight.current &&
      !documentIntentRef.current &&
      !notebookIntentRef.current;
    const documentForm = (
      <div className="min-w-0 scroll-mt-[var(--shell-header-height,3.5rem)] space-y-3" ref={writingArea}>
        {chapter && (
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              className={controlClass}
              disabled={
                documentFrozen ||
                !!documentReceipt ||
                editorPending ||
                (typeof window !== 'undefined' && containsChapter(documentDraft.body, browserPublicOrigin() + chapter))
              }
              onClick={() => {
                if (editorPendingRef.current || documentIntentRef.current || documentReceipt) return;
                const current = documentDraftRef.current;
                const body = appendChapter(
                  current.body,
                  chapter,
                  browserPublicOrigin(),
                  m.book_reader_open_chapter({}, options),
                );
                setDocumentDraft({ ...current, body });
              }}
            >
              {m.knowledge_chapter_insert({}, options)}
            </Button>
            <p className="text-sm text-muted-foreground">{m.knowledge_chapter_scope({}, options)}</p>
          </div>
        )}
        <div className="sticky top-[var(--shell-header-height,0px)] z-10 flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-background py-1">
          {assemble && access.memoReader && (
            <FirstPageMemos
              key={access.memoReader.key}
              locale={locale}
              reader={access.memoReader}
              origin={lastMemoId ? undefined : memoPassage?.receipt}
              editor={() => writingArea.current?.querySelector<HTMLElement>('[contenteditable="true"]') ?? false}
              draft={documentDraft.body}
              disabled={editorPending || pending}
              retire={retire}
              checkLocation={saveLocation ? () => checkNewDestination(true) : undefined}
              append={appendMemos}
            />
          )}
          {writeFirst && !filing ? (
            <Button
              type="button"
              className={controlClass}
              disabled={editorPending || pending || memoCommand}
              onClick={openLocation}
            >
              {m.knowledge_private_choose_notebook({}, options)}
            </Button>
          ) : null}
          {writeFirst && !saveLocation ? null : canUseTemplate &&
            !requireUnshared &&
            !documentFrozen &&
            !documentReceipt ? (
            <KnowledgeTemplatePicker locale={locale} disabled={editorPending} onSelect={applyTemplate} />
          ) : canAppendMemo && saveLocation && access.memoReader ? (
            <InsertSavedMemo
              key={JSON.stringify([access.memoReader.key, saveLocation])}
              locale={locale}
              reader={access.memoReader}
              destination={saveLocation}
              detail={selectedNotebook?.detail}
              subjectIds={subjectIds}
              retire={retire}
              lastMemoId={lastMemoId}
              passage={lastMemoId ? undefined : memoPassage}
              checkDestination={lastMemoId ? undefined : () => checkNewDestination(true)}
              draft={documentDraft.body}
              disabled={editorPending}
              insert={appendNew}
            />
          ) : !canAppendClip && !writeFirst ? (
            <span className="min-w-0 text-sm text-muted-foreground">
              {m.knowledge_private_create_kind({}, options)}
            </span>
          ) : null}
          {canAppendClip && saveLocation && (
            <PasteConnectClips
              key={JSON.stringify(saveLocation)}
              locale={locale}
              destination={saveLocation}
              detail={selectedNotebook?.detail}
              subjectIds={subjectIds}
              title={documentDraft.title}
              disabled={editorPending}
              draft={documentDraft.body}
              check={() => checkNewDestination(false)}
              insert={(body) => appendNew(body)}
            />
          )}
          {!documentReceipt && (!writeFirst || saveLocation) && (
            <form onSubmit={(event) => void submitDocument(event)}>
              <Button
                type="submit"
                ref={savePage}
                onClick={(event) => createFocus.request(event.currentTarget, event.detail === 0)}
                className={controlClass}
                disabled={
                  !canCreateDocument ||
                  documentBusy ||
                  editorPending ||
                  referenceIssues(documentDraft).length > 0 ||
                  !documentDraft.title.trim()
                }
              >
                {documentBusy
                  ? m.knowledge_private_creating_document({}, options)
                  : documentRetry
                    ? m.knowledge_private_retry_exact({}, options)
                    : requireUnshared
                      ? m.knowledge_memo_save({}, options)
                      : m.knowledge_private_create_document({}, options)}
              </Button>
            </form>
          )}
        </div>
        {writeFirst &&
          !filing &&
          !documentReceipt &&
          !documentFrozen &&
          !notebookIntent &&
          !access.collaborationRole && (
            <FirstPageMemo
              viewer={access.viewer}
              csrfToken={access.csrfToken}
              locale={locale}
              draft={documentDraft}
              saved={savedMemo}
              empty={!changedPage}
              customDetails={documentDraft.language !== locale || documentDraft.licence !== defaultLicence}
              disabled={editorPending || pageCommand}
              current={currentPage}
              onCommand={setMemoCommand}
              onSaved={setSavedMemo}
            />
          )}
        {documentFailure && documentCreateState !== 'shared' && documentCreateState !== 'conflict' ? (
          <FailureNotice command state={documentRetry ? 'uncertain' : documentCreateState} locale={locale} />
        ) : null}
        {documentCreateState === 'conflict' ? (
          <p role="status" className="break-words">
            {m.knowledge_private_structure_changed({}, options)}
          </p>
        ) : null}
        {documentReceipt ? (
          <section className="min-w-0 space-y-3" aria-live="polite">
            <p role="status" className="break-words">
              {m.knowledge_private_document_acknowledged({}, options)}
            </p>
            <KnowledgeDetails label={m.knowledge_workspace_details({}, options)}>
              <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
                <KnowledgeIdentity
                  locale={locale}
                  label={m.knowledge_private_document_id({}, options)}
                  value={documentReceipt.documentId}
                />
                <KnowledgeIdentity
                  locale={locale}
                  label={m.knowledge_private_placement_id({}, options)}
                  value={documentReceipt.placementId}
                />
                <KnowledgeIdentity
                  locale={locale}
                  label={m.knowledge_private_revision({}, options)}
                  value={documentReceipt.revisionId}
                />
              </dl>
            </KnowledgeDetails>
            {lifecycle.enabled && !lifecycle.editing ? (
              lifecyclePanel
            ) : readState === 'preparing' ? (
              <p role="status">{m.knowledge_private_readback({}, options)}</p>
            ) : readState !== 'ready' ? (
              <FailureNotice state={readState} locale={locale} retry={() => void readCurrent('initial')} />
            ) : null}
            <a
              className={buttonVariants({ className: controlClass })}
              href={privateDocumentHref(locale, documentReceipt.notebookId, documentReceipt.documentId)}
            >
              {m.knowledge_private_open_document({}, options)}
            </a>
          </section>
        ) : (
          <>
            {access.createDocument !== 'available' ? (
              <FailureNotice state={access.createDocument} locale={locale} />
            ) : null}
            {existing && !destination && !fixedLocation && !requireUnshared ? (
              <p role="status" className="break-words text-sm">
                {m.knowledge_private_review_destination({}, options)}
              </p>
            ) : null}
          </>
        )}
        <DocumentDraftFields
          personal={!access.collaborationRole}
          key={editorGeneration}
          appendBlocks={appendBlocks}
          ids={ids}
          locale={locale}
          draft={documentDraft}
          citation={citation}
          localSource={
            existing && access.createDocument === 'available'
              ? localReferences(destination?.notebookId, null)
              : undefined
          }
          disabled={documentFrozen || !!documentReceipt}
          onChange={setDocumentDraft}
          onPendingChange={setEditorPending}
          onSave={
            documentFrozen || !!documentReceipt
              ? undefined
              : writeFirst && (!saveLocation || !audienceReviewed)
                ? openLocation
                : () => void submitDocument()
          }
          inspect={
            binding && operations.inspectReference ? (input) => operations.inspectReference!(input, binding) : undefined
          }
          {...(anchorSubjectId === undefined ? {} : { anchorSubjectId })}
        />
        {writeFirst && canUseTemplate && !documentFrozen && !documentReceipt && (
          <KnowledgeTemplatePicker locale={locale} disabled={editorPending} onSelect={applyTemplate} />
        )}
        <details
          className="min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+5rem)] border-y border-border"
          onToggle={({ currentTarget }) => {
            if (currentTarget.open) currentTarget.scrollIntoView({ block: 'start' });
          }}
        >
          <NativeDisclosureSummary className={knowledgeSummary}>
            {m.knowledge_private_review({}, options)}
          </NativeDisclosureSummary>
          <article className="mx-auto min-w-0 max-w-prose space-y-5 py-4 text-lg leading-relaxed">
            {(destination || notebookReceipt) && (
              <p className="text-sm text-muted-foreground">
                <bdi>{destination?.notebookTitle ?? notebookTitle}</bdi>
                {destination?.parentTitle && (
                  <>
                    {' '}
                    / <bdi>{destination.parentTitle}</bdi>
                  </>
                )}
              </p>
            )}
            <h2 className="text-3xl font-semibold tracking-tight" dir="auto">
              {documentDraft.title || m.knowledge_private_default_document({}, options)}
            </h2>
            <KnowledgeReferenceBody
              openInNewTab
              linkToPublicFact
              inspectable="facts"
              document={documentDraft.body}
              references={documentDraft.references}
              locale={locale}
            />
            <KnowledgeDetails label={m.knowledge_workspace_details({}, options)}>
              <ReviewMetadata draft={documentDraft} subjectIds={subjectIds} locale={locale} />
            </KnowledgeDetails>
          </article>
        </details>
      </div>
    );
    return (
      <PrivatePageFrame
        returnLink={
          'destination' in address ? (
            <>
              {returnToMemo || (
                <Link to="/knowledge" search={{}} preload={false} className={knowledgeActionLink + ' gap-2 text-sm'}>
                  <ArrowLeft aria-hidden className="size-4 shrink-0" />
                  {m.knowledge_memo_recent({}, options)}
                </Link>
              )}
              {!documentReceipt && !documentFrozen && !notebookIntent && !access.collaborationRole && (
                <FirstPageRecovery
                  viewer={access.viewer}
                  locale={locale}
                  draft={documentDraft}
                  clean={documentDraft === blankPage}
                  disabled={editorPending || pageCommand}
                  current={currentPage}
                  apply={(writing) => {
                    if (documentDraftRef.current !== blankPage) return;
                    setDocumentDraft(writing);
                    setRequireUnshared(true);
                    setReviewedLocation(null);
                    setPrivateRevision(true);
                    setEditorGeneration((version) => version + 1);
                  }}
                  editor={() => writingArea.current?.querySelector<HTMLElement>('[contenteditable="true"]') ?? false}
                />
              )}
            </>
          ) : address.subjectId === undefined ? (
            <Link
              to="/knowledge/notebooks/$notebookId"
              activeOptions={{ exact: true }}
              params={{ notebookId: fixedNotebookId! }}
              preload={false}
              className={`${knowledgeActionLink} gap-2 text-sm`}
            >
              <ArrowLeft aria-hidden className="size-4 shrink-0" />
              {m.knowledge_navigation_return({}, options)}
            </Link>
          ) : (
            <>
              {returnToMemo}
              <NoteSubjectReturn id={address.subjectId} locale={locale} />
              {sourceReturn}
            </>
          )
        }
        editing={writing}
        title={m.knowledge_private_create_kind({}, options)}
        locale={locale}
        lifecycleFocusBoundaryRef={lifecycle.enabled ? lifecycleFocusBoundaryRef : undefined}
        lifecycleHeadingRef={lifecycle.enabled ? lifecycleHeadingRef : undefined}
      >
        {(!writeFirst || (filing && filingSubject)) && (preparationState !== 'ready' || !binding) ? (
          <FailureNotice
            state={preparationState}
            locale={locale}
            retry={
              preparationState !== 'preparing'
                ? () => setPreparationAttempt((value) => value + 1)
                : undefined
            }
          />
        ) : null}
        <section
          ref={placementArea}
          hidden={!filing}
          tabIndex={-1}
          className="min-w-0 scroll-mt-[calc(var(--shell-header-height,3.5rem)+1rem)] space-y-3"
        >
          {writeFirst && !saveLocation && !notebookIntent && (
            <Button
              type="button"
              variant="ghost"
              className={controlClass}
              onClick={() => {
                setFiling(false);
                requestAnimationFrame(() => {
                  const body = writingArea.current?.querySelector<HTMLElement>('[contenteditable="true"]');
                  body?.focus({ preventScroll: true });
                  writingArea.current?.scrollIntoView({ block: 'start' });
                });
              }}
            >
              <ArrowLeft aria-hidden />
              {first.resume}
            </Button>
          )}
          {previousLocation && !saveLocation && (
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
              <Button
                type="button"
                variant="link"
                className={controlClass}
                disabled={placementLocked || editorPending}
                onClick={keepPreviousLocation}
              >
                <ArrowLeft aria-hidden />
                {m.knowledge_memo_insert_previous({}, options)}
              </Button>
              <bdi>{previousLocation.location.notebookTitle}</bdi>
            </div>
          )}
          {!fixedLocation &&
          !notebookReceipt &&
          !existingOnly &&
          canChooseExisting &&
          !(requireUnshared && saveLocation) ? (
            <KnowledgePlacementChoiceBar
              locale={locale}
              choice={placementChoice}
              disabled={placementLocked || editorPending}
              onChange={choosePlacement}
            />
          ) : null}
          {existing && destination && binding && preparationState === 'ready' && (
            <KnowledgeDestinationReview
              locale={locale}
              destination={destination}
              detail={selectedNotebook?.detail}
              subjectIds={subjectIds}
              showSubject={requireUnshared}
            />
          )}
          {fixedLocation ? (
            <div className="min-w-0 space-y-5 empty:hidden">
              {binding && preparationState === 'ready' && destination && !destinationReviewed ? (
                <Button
                  type="button"
                  variant="outline"
                  className={controlClass}
                  onClick={() => setDestinationReviewed(true)}
                >
                  {m.knowledge_private_place_here({}, options)}
                </Button>
              ) : null}
            </div>
          ) : existing && destinationReviewed ? (
            !requireUnshared && (
              <Button
                type="button"
                variant="outline"
                className={controlClass}
                disabled={placementLocked || editorPending}
                onClick={() => {
                  setDestinationReviewed(false);
                  setDestination(null);
                }}
              >
                {m.knowledge_change_destination({}, options)}
              </Button>
            )
          ) : existing ? (
            <div className="min-w-0 space-y-5">
              {access.listNotebooks !== 'available' ? (
                <FailureNotice state={access.listNotebooks} locale={locale} />
              ) : (
                <KnowledgeOwnedNotebookList
                  locale={locale}
                  state={notebooksState}
                  page={notebooksPage}
                  busy={notebooksBusy || placementLocked || editorPending}
                  selectedId={selectedNotebook?.notebookId ?? null}
                  positions={notebooksPositions}
                  onPage={(pages) => void loadNotebooks(pages)}
                  onRetry={() => void loadNotebooks(notebooksPositions)}
                  onSelect={selectExistingNotebook}
                />
              )}
              {selectedNotebook ? (
                <div className="min-w-0 space-y-5 border-t border-border pt-5">
                  <p role="status" className="break-words">
                    {m.knowledge_private_creating_at({}, options)}
                  </p>
                  <h2 className="text-lg font-semibold">{selectedNotebook.title}</h2>
                  {selectedNotebook.detail && (
                    <p className="text-sm text-muted-foreground">{selectedNotebook.detail}</p>
                  )}
                  <KnowledgeDetails label={m.knowledge_workspace_notebook_details({}, options)}>
                    <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
                      <KnowledgeIdentity
                        locale={locale}
                        label={m.knowledge_private_notebook_id({}, options)}
                        value={selectedNotebook.notebookId}
                      />
                      <KnowledgeIdentity
                        locale={locale}
                        label={m.knowledge_private_subject({}, options)}
                        value={selectedNotebook.subjectId}
                      />
                    </dl>
                  </KnowledgeDetails>
                  {access.readOutline !== 'available' ? (
                    <FailureNotice state={access.readOutline} locale={locale} />
                  ) : (
                    <KnowledgeOutlineList
                      locale={locale}
                      state={outlineState}
                      page={outlinePage}
                      busy={outlineBusy || placementLocked || editorPending}
                      trail={breadcrumbs}
                      positions={outlinePositions}
                      onPage={(pages) => void loadOutline(outlineParent, pages)}
                      onRetry={() => void loadOutline(outlineParent, outlinePositions)}
                      onOpenParent={openNestedParent}
                      onReturn={returnDestination}
                      onPlaceHere={placeAtObservedOutline}
                    />
                  )}
                </div>
              ) : null}
            </div>
          ) : (
            <>
              {!notebookReceipt && (
                <form className="min-w-0 space-y-5" onSubmit={(event) => void submitNotebook(event)}>
                  {writeFirst && (
                    <div className="space-y-2">
                      <p className="text-sm font-medium">{m.knowledge_private_subject({}, options)}</p>
                      <ProgressPicker
                        label={m.knowledge_private_subject({}, options)}
                        value={chosenSubject}
                        disabled={placementLocked || editorPending}
                        onValueChange={setChosenSubject}
                      />
                    </div>
                  )}
                  <Field id={ids.notebookTitle} label={m.knowledge_private_notebook_title({}, options)}>
                    <Input
                      id={ids.notebookTitle}
                      className={inputClass}
                      value={notebookTitle}
                      maxLength={256}
                      autoComplete="off"
                      disabled={writeFirst ? placementLocked : !canCreateNotebook || !!notebookIntent}
                      onChange={(event) => setNotebookTitle(event.currentTarget.value)}
                    />
                  </Field>
                  {access.createNotebook !== 'available' && !notebookReceipt ? (
                    <FailureNotice state={access.createNotebook} locale={locale} />
                  ) : null}
                  {notebookFailure ? (
                    <FailureNotice command state={notebookRetry ? 'uncertain' : notebookState} locale={locale} />
                  ) : null}
                  <Button
                    type="submit"
                    className={controlClass}
                    disabled={!canCreateNotebook || notebookBusy || !notebookTitle.trim()}
                  >
                    {notebookBusy
                      ? m.knowledge_private_creating_notebook({}, options)
                      : notebookRetry
                        ? m.knowledge_private_retry_exact({}, options)
                        : m.knowledge_private_create_notebook({}, options)}
                  </Button>
                  {notebookSubject && !writeFirst && (
                    <KnowledgeDetails label={m.knowledge_workspace_notebook_details({}, options)}>
                      <dl>
                        <KnowledgeIdentity
                          locale={locale}
                          label={m.knowledge_private_subject({}, options)}
                          value={notebookSubject}
                        />
                      </dl>
                    </KnowledgeDetails>
                  )}
                </form>
              )}
              {notebookReceipt && requireUnshared && saveLocation ? (
                <div className="min-w-0 space-y-1">
                  <KnowledgeDestinationReview
                    locale={locale}
                    destination={saveLocation}
                    subjectIds={subjectIds}
                    selectedSubject={chosenSubject[0]}
                    showSubject
                  />
                  {!documentReceipt && (
                    <p role="status" className="text-sm">
                      {m.knowledge_private_notebook_acknowledged({}, options)}
                    </p>
                  )}
                </div>
              ) : notebookReceipt ? (
                <div className="min-w-0 space-y-1">
                  <h2 className="text-lg font-semibold">
                    <bdi>{notebookTitle}</bdi>
                  </h2>
                  <p role="status" className="break-words">
                    {m.knowledge_private_notebook_acknowledged({}, options)}
                  </p>
                  <KnowledgeDetails label={m.knowledge_workspace_notebook_details({}, options)}>
                    <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
                      <KnowledgeIdentity
                        locale={locale}
                        label={m.knowledge_private_subject({}, options)}
                        value={notebookSubject}
                      />
                      <KnowledgeIdentity
                        locale={locale}
                        label={m.knowledge_private_notebook_id({}, options)}
                        value={notebookReceipt.notebookId}
                      />
                      <KnowledgeIdentity
                        locale={locale}
                        label={m.knowledge_private_structure_revision({}, options)}
                        value={notebookReceipt.structureRevisionId}
                      />
                    </dl>
                  </KnowledgeDetails>
                </div>
              ) : null}
            </>
          )}
          {canStartFromSource && saveLocation && (
            <div className="flex min-w-0 flex-wrap gap-2" key={JSON.stringify([saveLocation, documentDraft.title])}>
              {access.memoReader && (
                <InsertSavedMemo
                  key={JSON.stringify([access.memoReader.key, !!memoPassage])}
                  locale={locale}
                  reader={access.memoReader}
                  passage={assemble ? undefined : memoPassage}
                  destination={saveLocation}
                  detail={selectedNotebook?.detail}
                  subjectIds={subjectIds}
                  retire={retire}
                  insert={insertWriting}
                />
              )}
              <PasteConnectClips
                locale={locale}
                destination={saveLocation}
                detail={selectedNotebook?.detail}
                subjectIds={subjectIds}
                title={documentDraft.title}
                defaultTitle={copy.documentTitle}
                insert={(body, title) => insertWriting(body, 'connect', title)}
              />
              <ImportNotebookPage
                locale={locale}
                existingTitle={documentDraft.title === copy.documentTitle ? undefined : documentDraft.title}
                insert={(body, title) => insertWriting(body, 'page', title)}
              />
            </div>
          )}
          {audienceNotice}
          {!writeFirst && writing && documentForm}
        </section>
        {writeFirst && documentForm}
      </PrivatePageFrame>
    );
  }

  const lifecycleResultPresent =
    !!lifecycleOperationAction &&
    ['pending', 'acknowledged', 'conflict', 'not-found', 'uncertain', 'unavailable'].includes(lifecycle.commandState);
  if (lifecycle.enabled && !lifecycle.editing) {
    return (
      <PrivatePageFrame
        title={m.knowledge_private_heading({}, options)}
        locale={locale}
        lifecycleFocusBoundaryRef={lifecycle.enabled ? lifecycleFocusBoundaryRef : undefined}
        lifecycleHeadingRef={lifecycle.enabled ? lifecycleHeadingRef : undefined}
      >
        {lifecyclePanel}
      </PrivatePageFrame>
    );
  }

  const canRead = access.read === 'available';
  const freshLifecycleHead = !lifecycle.enabled || headLifecycleRevision === lifecycle.revision;
  if (!canRead || readState !== 'ready' || !head || !draft || !binding || !freshLifecycleHead) {
    const state = !canRead
      ? access.read === 'unknown'
        ? 'preparing'
        : access.read
      : !freshLifecycleHead && readState === 'ready'
        ? 'preparing'
        : readState;
    return (
      <PrivatePageFrame
        title={m.knowledge_private_heading({}, options)}
        locale={locale}
        lifecycleFocusBoundaryRef={lifecycle.enabled ? lifecycleFocusBoundaryRef : undefined}
        lifecycleHeadingRef={lifecycle.enabled ? lifecycleHeadingRef : undefined}
      >
        <>
          <FailureNotice
            state={state}
            locale={locale}
            retry={canRead && state !== 'preparing' ? () => void readCurrent(retryPurpose.current) : undefined}
          />
          {lifecycleResultPresent ? (
            <KnowledgeLifecyclePanel
              controller={lifecycle}
              blocked
              showBlockedMessage={false}
              locale={locale}
              operationAction={lifecycleOperationAction}
              reviewTargetRef={lifecycleReviewTargetRef}
              reviewOpenerRef={lifecycleReviewOpenerRef}
              onReview={reviewLifecycle}
              onSubmit={submitLifecycle}
              onCancel={cancelLifecycle}
            />
          ) : null}
        </>
      </PrivatePageFrame>
    );
  }

  const workspaceNavigation = (
    <KnowledgeWorkspaceNavigation
      address={{ notebookId: head.notebookId, documentId: head.documentId }}
      title={head.placement?.notebookTitle ?? head.title}
      titleLabel={
        head.placement?.notebookTitle != null
          ? m.knowledge_private_notebook_title({}, options)
          : m.knowledge_workspace_saved_title({}, options)
      }
      locale={locale}
      binding={binding}
      operations={operations}
      admission={access.readOutline}
      canCreateChild={!access.collaborationRole && access.createDocument === 'available'}
      allowSubjectFilter={!access.collaborationRole}
      current={() => active.current}
    />
  );
  const fromPassage =
    returnClient &&
    access.navigationBinding &&
    knowledgeNavigationReturn(returnClient).hasPassage(access.navigationBinding, head);
  const returnLink = notebookReturn ?? (
    <Link
      to="/knowledge/notebooks/$notebookId"
      activeOptions={{ exact: true }}
      params={{ notebookId: head.notebookId }}
      preload={false}
      className={`${knowledgeActionLink} gap-2 text-sm`}
    >
      <ArrowLeft aria-hidden className="size-4 shrink-0" />
      {m.knowledge_navigation_return({}, options)}
    </Link>
  );
  if (access.collaborationRole === 'reader') {
    return (
      <PrivatePageFrame
        title={head.title}
        locale={locale}
        navigation={workspaceNavigation}
        returnLink={returnLink}
        role="reader"
      >
        <article className="mx-auto min-w-0 max-w-prose text-lg leading-relaxed" lang={head.language ?? undefined}>
          <KnowledgeReferenceBody
            linkToPublicFact
            inspectable="facts"
            document={head.body}
            references={head.references}
            locale={locale}
            mediaSelection={knowledgePrivateMediaSelection(head)}
          />
        </article>
      </PrivatePageFrame>
    );
  }

  const dirty = changed;
  const ordinaryWriting =
    !explicitSave &&
    !privateRevision &&
    !section &&
    !versionRestored &&
    !requiresHeadReview &&
    draft.language === head.language &&
    draft.licence === head.licence &&
    JSON.stringify(draft.subjectIds) === JSON.stringify(head.subjectIds) &&
    JSON.stringify(draft.references) === JSON.stringify(head.references ?? []);
  const liveDestination = ordinaryWriting ? autosaveDestination : undefined;
  const revisionBusy = pending && revisionState === 'pending';
  function draftStatus() {
    if (revisionBusy) {
      if (revisionIntent && (editorPending || !sameDraft(draft, intentDraft(revisionIntent))))
        return m.knowledge_autosave_more({}, options);
      return m.knowledge_private_saving({}, options);
    }
    if (revisionIntent || requiresHeadReview) return null;
    if (editingReference) return m.knowledge_reference_edit({}, options);
    if (editorPending)
      return liveDestination
        ? m.knowledge_workspace_unsaved({}, options)
        : m.studio_workspace_snapshot_pending({}, options);
    if (dirty && versionRestored === 'file') return m.noterescue_applied({}, options);
    if (dirty && versionRestored === 'paragraph') return m.revisiondesk_applied({}, options);
    if (dirty && versionRestored) return m.studio_workspace_restored({}, options);
    if (dirty && liveDestination) return m.knowledge_workspace_unsaved({}, options);
    if (dirty && revisionReceipt) return m.knowledge_private_new_edits({}, options);
    if (dirty) return m.knowledge_workspace_unsaved({}, options);
    if (revisionReceipt && liveDestination && readbackState === 'preparing')
      return m.knowledge_autosave_checking({}, options);
    if (revisionReceipt && readbackState === 'ready') return m.knowledge_private_readback_confirmed({}, options);
    return acknowledgedDraft ? null : m.knowledge_private_current_head({}, options);
  }
  const status = draftStatus();
  const formLocked =
    !!revisionIntent || revisionBusy || lifecycle.locked || transferLocked || access.revise !== 'available';
  const transferBlocked =
    dirty ||
    editorPending ||
    pending ||
    !!revisionIntent ||
    readBusy ||
    requiresHeadReview ||
    publicationBusy ||
    lifecycle.locked ||
    (!!revisionReceipt && readbackState !== 'ready');
  const transferSource = transferSelection === 'lost' ? null : (transferSelection ?? head);
  function selectTransfer(revision: Pick<KnowledgeHistoryRevision, 'revisionId' | 'title'> | null) {
    if (
      !active.current ||
      !head ||
      transferLocked ||
      transferBlocked ||
      commandInFlight.current ||
      readBusyRef.current ||
      editorPendingRef.current ||
      !sameDraft(draftRef.current, copyDraft(head))
    )
      return;
    focusTransfer.current = true;
    // Keep only the exact saved identity and label, never a second copy of the compared document.
    setTransferSelection(revision && { revisionId: revision.revisionId, title: revision.title });
  }
  const canSave =
    !(section && sectionFailed) &&
    !formLocked &&
    !editorPending &&
    referenceIssues(draft).length === 0 &&
    !!draft.title.trim() &&
    dirty &&
    !readBusy &&
    !pending &&
    !publicationBusy &&
    !requiresHeadReview &&
    (!revisionReceipt || readbackState === 'ready');
  const canReplay = !!revisionIntent && !pending && !publicationBusy && !lifecycle.locked;
  const showRevisionFailure = !['idle', 'pending', 'acknowledged'].includes(revisionState);
  const readbackIssue = !!revisionReceipt && !['preparing', 'ready'].includes(readbackState);
  const showAutosave = liveDestination && !showRevisionFailure && !readbackIssue;
  const showHistory =
    access.history !== 'denied' &&
    (!access.collaborationRole || !!(requiresHeadReview && reviewHead && head.revisionId !== reviewHead.revisionId));
  const showPublication = !access.collaborationRole && access.publication !== 'denied';
  const readOnly = access.revise === 'denied' && !dirty && !editorPending && !revisionIntent && !requiresHeadReview;
  const referenceSource =
    !readBusy && !requiresHeadReview && !publicationBusy && !readOnly
      ? localReferences(head.notebookId, head.documentId)
      : undefined;
  const localSource = preview ? undefined : referenceSource;
  const documentDetails = (
    <KnowledgeDetails label={m.knowledge_workspace_details({}, options)}>
      {createdAddress && (
        <a className={knowledgeActionLink} href={privateDocumentHref(locale, head.notebookId, head.documentId)}>
          {m.knowledge_private_open_document({}, options)}
        </a>
      )}
      <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
        <KnowledgeIdentity
          locale={locale}
          label={m.knowledge_private_notebook_id({}, options)}
          value={head.notebookId}
        />
        <KnowledgeIdentity
          locale={locale}
          label={m.knowledge_private_document_id({}, options)}
          value={head.documentId}
        />
        <KnowledgeIdentity locale={locale} label={m.knowledge_private_revision({}, options)} value={head.revisionId} />
      </dl>
    </KnowledgeDetails>
  );
  function returnToDocument() {
    const form = workspace.current?.querySelector('form');
    if (!form || !active.current) return;
    setJump(null);
    const previous = writingField.current;
    const editable = !preview && !formLocked && !editorPendingRef.current;
    if (editable) {
      const field =
        previous && form.contains(previous) && previous.matches('input:not(:disabled), [contenteditable="true"]')
          ? previous
          : form.querySelector<HTMLElement>('[contenteditable="true"]');
      if (field) {
        field.focus();
        // Reveal the mounted editor's selection without replacing it with a new caret.
        if (field.isContentEditable) {
          const block = field.ownerDocument.getSelection()?.focusNode?.parentElement;
          if (block && field.contains(block)) block.scrollIntoView({ block: 'nearest' });
        }
        return;
      }
    }
    form.querySelector<HTMLElement>(preview ? 'article h1' : 'h1')?.focus();
  }
  const returnControl = (
    <Button
      ref={backToDocument}
      type="button"
      variant="link"
      className={`${controlClass} ${jump?.panel === 'knowledge-references' ? 'scroll-mt-[calc(var(--shell-header-height,4rem)+4rem)]' : 'scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)]'} px-0`}
      onClick={returnToDocument}
    >
      <ArrowUp aria-hidden />
      {m.rwkbactions_return({}, options)}
    </Button>
  );
  const canRestoreDraft =
    !section &&
    !editorPending &&
    !formLocked &&
    !readBusy &&
    !publicationBusy &&
    !requiresHeadReview &&
    (!revisionReceipt || readbackState === 'ready');
  const canRestoreVersion = !dirty && canRestoreDraft;
  const canOpenRecovery =
    !editingReference &&
    !editorPending &&
    !readBusy &&
    !lifecycle.locked &&
    !transferLocked &&
    !publicationBusy &&
    !pending &&
    (dirty || canRestoreVersion);
  const recovery: ParagraphRecovery | undefined =
    canRestoreDraft && !pending && !access.collaborationRole && head.sha256 && !referenceIssues(draft).length
      ? {
          digest: head.sha256,
          references: draft.references,
          async apply(body, id, current, finish) {
            const address = resumeAddress();
            const valid = () =>
              active.current &&
              current() &&
              draftRef.current === draft &&
              !editorPendingRef.current &&
              !commandInFlight.current &&
              !revisionIntentRef.current &&
              !readBusyRef.current;
            if (!address || !valid() || !admitReferenceManifest(body, draft.references)) return false;
            let read;
            try {
              read = await operations.read(address, { viewer: access.viewer, csrfToken: access.csrfToken });
            } catch {
              return false;
            }
            if (!valid()) return false;
            const result = admitVisitRead(read, access, address);
            if (result.state !== 'ready') {
              if (result.state === 'denied' || result.state === 'retired' || result.state === 'signed-out')
                retire(result.state);
              else if (result.state === 'not-found') setReadState('not-found');
              return false;
            }
            if (result.head.revisionId !== head.revisionId) {
              finish();
              recoveredBlock.current = id;
              setJump(null);
              setReviewHead(result.head);
              setRequiresHeadReview(true);
              return true;
            }
            if (result.head.sha256 !== head.sha256) return false;
            const block = body.doc.content!.find((node) => node.attrs?.id === id);
            if (!block || !replaceBlock.current?.(draft.body, block)) return false;
            finish();
            recoveredBlock.current = id;
            setJump(null);
            setExplicitSave(true);
            setVersionRestored('paragraph');
            setPreview(true);
            return true;
          },
        }
      : undefined;
  function restoreVersion(revision: KnowledgeHistoryRevision): boolean {
    if (
      !head ||
      !active.current ||
      !canRestoreVersion ||
      editorPendingRef.current ||
      commandInFlight.current ||
      !sameDraft(draftRef.current, copyDraft(head)) ||
      revision.documentId !== head.documentId ||
      revision.revisionId === head.revisionId
    )
      return false;
    const restored = structuredClone(revision);
    const references = admitReferenceManifest(restored.body, restored.references);
    if (references === null) return false;
    setDraft({
      title: restored.title,
      language: restored.language,
      licence: restored.licence,
      body: restored.body,
      references,
      subjectIds: [...restored.subjectIds],
    });
    setEditorGeneration((version) => version + 1);
    setExplicitSave(true);
    setVersionRestored(true);
    return true;
  }
  const currentPassage = () =>
    active.current &&
    !editorPendingRef.current &&
    !commandInFlight.current &&
    !readBusyRef.current &&
    !revisionIntentRef.current &&
    draftRef.current === draft;
  const target =
    head.placement &&
    head.sha256 &&
    !access.collaborationRole &&
    access.read === 'available' &&
    access.revise === 'available' &&
    access.metadata === 'available' &&
    operations.readNotebook
      ? { head: { ...head, placement: head.placement }, title: draft.title.trim(), subjectIds: draft.subjectIds }
      : null;
  const canAppend =
    target &&
    draft.body.profile === 'blocks' &&
    !preview &&
    !editingReference &&
    !formLocked &&
    !editorPending &&
    !readBusy &&
    !requiresHeadReview &&
    !publicationBusy &&
    !acknowledgedDraft &&
    !pending;
  async function checkTarget(): Promise<DestinationCheck> {
    if (!target || !operations.readNotebook || !currentPassage()) return 'failed';
    const { notebookId, documentId, placement, revisionId, sha256 } = target.head;
    const expected = { viewer: access.viewer, csrfToken: access.csrfToken };
    const info = await operations.readNotebook(notebookId, expected);
    if (!currentPassage()) return 'failed';
    if (info.state !== 'ready') {
      if (info.state === 'retired' || info.state === 'signed-out') retire(info.state);
      return 'failed';
    }
    const { metadata } = info;
    if (metadata.notebookId !== notebookId || !isKnowledgeId(metadata.metadataRevisionId)) return 'failed';
    if (metadata.unshared !== true) return 'shared';
    const address = { notebookId, documentId };
    const result = admitVisitRead(await operations.read(address, expected), access, address);
    if (!currentPassage()) return 'failed';
    if (result.state !== 'ready') {
      if (result.state === 'retired' || result.state === 'signed-out' || result.state === 'denied')
        retire(result.state);
      else if (result.state === 'not-found') setReadState('not-found');
      return 'failed';
    }
    const fresh = result.head;
    if (
      fresh.revisionId !== revisionId ||
      fresh.sha256 !== sha256 ||
      fresh.placement?.placementId !== placement.placementId ||
      fresh.placement.structureRevisionId !== placement.structureRevisionId ||
      fresh.placement.notebookTitle !== placement.notebookTitle ||
      fresh.placement.notebookSubjectId !== placement.notebookSubjectId ||
      metadata.title !== placement.notebookTitle ||
      metadata.subjectId !== placement.notebookSubjectId
    )
      return 'conflict';
    return {
      notebookId,
      placementId: placement.placementId,
      structureRevisionId: placement.structureRevisionId,
      metadataRevisionId: metadata.metadataRevisionId,
    };
  }
  async function checkAppendDestination() {
    const result = await checkTarget();
    if (typeof result !== 'string') return;
    if (result === 'conflict') {
      if (currentPassage()) changedDestination();
      return 'location' as const;
    }
    return result;
  }
  function appendSaved(passage: DocumentSnapshot, source?: { memoId: string }) {
    if (!draft || !canAppend || !currentPassage() || (source && !access.memoReader?.current())) return 'draft' as const;
    const issue = appendReviewed(draft.body, passage);
    if (issue) return issue;
    if (source) setLastMemoId(source.memoId);
  }
  function changedDestination() {
    focusRevisionResult();
    setSaveReview(null);
    setRevisionState('conflict');
    setRequiresHeadReview(true);
    setConflictReadFailure(null);
    setReadbackState('idle');
    void readCurrent('conflict');
  }
  const succession = (operations === nativeOperations ||
    operations.manual ||
    access.collaborationRole === 'editor') && (
    <ManualSuccession
      key={head.revisionId}
      head={head}
      role={access.collaborationRole ?? 'owner'}
      csrfToken={access.csrfToken}
      read={operations.read}
      readOutline={operations.readOutline}
      destination={nativeOperations}
      fixture={operations.manual}
      disabled={!canRestoreVersion || transferBlocked || !!transferSelection}
      retire={retire}
      pending={setManualPending}
    />
  );
  return (
    <PrivatePageFrame
      title={head.title}
      locale={locale}
      lifecycleFocusBoundaryRef={lifecycle.enabled ? lifecycleFocusBoundaryRef : undefined}
      lifecycleHeadingRef={lifecycle.enabled ? lifecycleHeadingRef : undefined}
      returnLink={
        <>
          {returnToMemo}
          {!fromPassage && returnLink}
          {sourceReturn}
          {access.collaborationRole === 'editor' && access.revise === 'available' && (
            <NotebookHandover
              opener={handoverOpener}
              text={handover}
              setText={setHandover}
              discard={requestDiscard}
              head={head}
              body={draft.body}
              locale={locale}
              saved={canRestoreVersion}
              disabled={
                formLocked ||
                editorPending ||
                pending ||
                readBusy ||
                requiresHeadReview ||
                (!!revisionReceipt && readbackState !== 'ready')
              }
              insert={(body) => {
                if (
                  !active.current ||
                  editorPendingRef.current ||
                  commandInFlight.current ||
                  readBusyRef.current ||
                  draftRef.current !== draft
                )
                  return false;
                setDraft({ ...draft, body });
                setHandover('');
                setEditorGeneration((version) => version + 1);
                setPreview(true);
                return true;
              }}
            />
          )}
          {access.collaborationRole === 'editor' && access.revise === 'available' && succession}
          {(localSource || showHistory || showPublication) && (
            <div className="flex min-w-0 flex-wrap gap-x-1 sm:gap-x-4">
              {localSource && (
                <Button
                  type="button"
                  variant="ghost"
                  className={`${controlClass} min-w-11 px-2 text-muted-foreground sm:px-1`}
                  title={m.knowledge_reference_title({}, options)}
                  aria-controls="knowledge-references"
                  onClick={() => setJump({ panel: 'knowledge-references' })}
                >
                  <Link2 aria-hidden />
                  <span className="max-sm:sr-only">{m.knowledge_reference_title({}, options)}</span>
                </Button>
              )}
              {showHistory && (
                <Button
                  type="button"
                  variant="ghost"
                  className={`${controlClass} min-w-11 px-2 text-muted-foreground sm:px-1`}
                  title={
                    access.collaborationRole
                      ? m.knowledge_history_comparison({}, options)
                      : m.knowledge_history_heading({}, options)
                  }
                  aria-controls="knowledge-revisions"
                  onClick={() => setJump({ panel: 'knowledge-revisions' })}
                >
                  <History aria-hidden />
                  <span className="max-sm:sr-only">
                    {access.collaborationRole
                      ? m.knowledge_history_comparison({}, options)
                      : m.knowledge_history_heading({}, options)}
                  </span>
                </Button>
              )}
              {showPublication && (
                <Button
                  type="button"
                  variant="ghost"
                  className={`${controlClass} min-w-11 px-2 text-muted-foreground sm:px-1`}
                  title={m.knowledge_publication_heading({}, options)}
                  aria-controls="knowledge-publication"
                  onClick={() => setJump({ panel: 'knowledge-publication' })}
                >
                  <Globe aria-hidden />
                  <span className="max-sm:sr-only">{m.knowledge_publication_heading({}, options)}</span>
                </Button>
              )}
            </div>
          )}
        </>
      }
      editing
      role={access.collaborationRole}
      navigation={workspaceNavigation}
    >
      <div ref={workspace} className="min-w-0 space-y-8">
        <form
          className="min-w-0 space-y-3"
          onSubmit={(event) => void submitRevision(event)}
          onFocusCapture={({ target }) => {
            if (target instanceof HTMLElement && (target.id === ids.documentTitle || target.isContentEditable)) {
              writingField.current = target;
            }
          }}
        >
          <ActionBar
            label={m.library_entry_actions({ title: head.title }, options)}
            className="sticky top-[var(--shell-header-height,0px)] z-10 justify-between gap-1 border-b border-border bg-background py-1"
          >
            <div
              className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 empty:hidden ${showAutosave ? 'min-h-10 basis-full' : 'basis-24'} ${versionRestored === 'paragraph' || versionRestored === 'file' ? 'max-sm:basis-full' : ''}`}
            >
              {fromPassage && returnLink}
              {showAutosave && (
                <NoteAutosave
                  label={m.knowledge_autosave({}, options)}
                  enabled={autosave}
                  toggle={setAutosave}
                  draft={dirty ? draft : null}
                  ready={canSave && !reviewingWriting}
                  save={() => {
                    if (currentPassage()) void submitRevision(undefined, liveDestination);
                  }}
                />
              )}
              {((!reviewHead && (requiresHeadReview || showRevisionFailure)) || readbackIssue) && (
                <Button
                  type="button"
                  variant="link"
                  className={`${controlClass} px-0`}
                  onClick={() => {
                    saveIssue.current?.focus({ preventScroll: true });
                    saveIssue.current?.scrollIntoView({ block: 'center' });
                  }}
                >
                  {m.knowledge_note_save_issue({}, options)}
                </Button>
              )}
              {status && (
                <p
                  ref={saveStatus}
                  tabIndex={-1}
                  role="status"
                  className={`min-w-0 text-sm ${showAutosave ? 'flex-1 basis-32' : 'flex-auto'} ${dirty ? 'font-medium' : 'text-muted-foreground'}`}
                >
                  {status}
                </p>
              )}
              {!access.collaborationRole &&
                head.sha256 &&
                access.revise === 'available' &&
                access.read === 'available' &&
                !section &&
                (showAutosave || canOpenRecovery) && (
                  <DraftRecovery
                    key={head.revisionId}
                    disabled={!canOpenRecovery}
                    reviewing={setReviewingWriting}
                    head={head}
                    draft={draft}
                    locale={locale}
                    clean={canRestoreVersion}
                    requireUnshared={privateRevision}
                    check={async (file, current) => {
                      const address = resumeAddress();
                      if (!address || !canRestoreVersion || !currentPassage()) return 'unavailable';
                      const expected = { viewer: access.viewer, csrfToken: access.csrfToken };
                      try {
                        const history =
                          access.compare === 'available' && access.history === 'available'
                            ? operations.history
                            : undefined;
                        const base = await verifyWritingBase(head, file, history, expected);
                        if (!current() || !currentPassage()) return 'unavailable';
                        if (typeof base === 'string') {
                          if (base === 'retired' || base === 'signed-out') {
                            retire(base);
                            return 'unavailable';
                          }
                          return base;
                        }
                        const read = await operations.read(address, expected);
                        if (!current() || !currentPassage()) return 'unavailable';
                        const result = admitVisitRead(read, access, address);
                        if (result.state !== 'ready') {
                          if (result.state === 'denied' || result.state === 'retired' || result.state === 'signed-out')
                            retire(result.state);
                          else if (result.state === 'not-found') setReadState('not-found');
                          return 'unavailable';
                        }
                        if (result.head.revisionId !== head.revisionId || result.head.sha256 !== head.sha256)
                          return 'changed';
                        return base;
                      } catch {
                        return 'unavailable';
                      }
                    }}
                    apply={(writing, first, guarded) => {
                      if (!canRestoreVersion || !currentPassage() || !sameDraft(draftRef.current, copyDraft(head)))
                        return false;
                      if (guarded) setPrivateRevision(true);
                      recoveredBlock.current = first ?? '';
                      setJump(null);
                      setDraft({ ...draft, ...writing });
                      setEditorGeneration((version) => version + 1);
                      setExplicitSave(true);
                      setVersionRestored('file');
                      setPreview(true);
                      return true;
                    }}
                  />
                )}
              {head.publicationId && !access.collaborationRole && (
                <span className="text-sm text-muted-foreground">
                  {m.knowledge_workspace_publication_selected({}, options)}
                </span>
              )}
            </div>
            {readOnly ? (
              <span className="text-sm text-muted-foreground">{m.knowledge_collaboration_read_only({}, options)}</span>
            ) : (
              <div className={`flex min-w-0 flex-wrap gap-2 ${showAutosave ? 'ms-auto' : ''}`}>
                {target && access.memoReader && !preview && (
                  <InsertSavedMemo
                    key={JSON.stringify([access.memoReader.key, head.revisionId])}
                    reviewing={setReviewingWriting}
                    reader={access.memoReader}
                    locale={locale}
                    target={target}
                    retire={retire}
                    draft={draft.body}
                    lastMemoId={lastMemoId}
                    disabled={!canAppend}
                    checkDestination={checkAppendDestination}
                    insert={appendSaved}
                  />
                )}
                {target && !preview && (
                  <PasteConnectClips
                    key={JSON.stringify(['connect', head.revisionId, head.placement])}
                    reviewing={setReviewingWriting}
                    locale={locale}
                    target={target}
                    title={draft.title}
                    disabled={!canAppend}
                    draft={draft.body}
                    check={checkAppendDestination}
                    insert={(body) => appendSaved(body)}
                  />
                )}
                {!access.collaborationRole &&
                  head.placement &&
                  head.sha256 &&
                  access.createDocument === 'available' &&
                  access.revise === 'available' && (
                    <ExtractPage
                      key={head.revisionId}
                      head={head}
                      locale={locale}
                      blocked={!!preview || formLocked || transferBlocked || !!acknowledgedDraft}
                      current={currentPassage}
                      pending={setPagePending}
                      retire={retire}
                      capture={() => passage.current?.(draft.body) ?? null}
                      read={readPage}
                      stage={(change, source) => {
                        if (!source.placement || !currentPassage() || !sameDraft(draft, copyDraft(head))) return false;
                        setSection(change);
                        setSectionFailed(false);
                        setHead({ ...head, placement: source.placement });
                        recoveredBlock.current = change.excerpt.anchor;
                        setDraft({ ...draft, ...change.next });
                        setEditorGeneration((version) => version + 1);
                        setPreview(true);
                        return true;
                      }}
                      create={operations.createDocument}
                      insert={(anchor, id, label) => {
                        if (!currentPassage() || !sameDraft(draft, copyDraft(head))) return false;
                        const next = withPageReference(head, anchor, id, label);
                        if (!next) return false;
                        recoveredBlock.current = anchor;
                        setExplicitSave(true);
                        setDraft({ ...draft, ...next });
                        setEditorGeneration((version) => version + 1);
                        setPreview(true);
                        return true;
                      }}
                    />
                  )}
                {section ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={controlClass}
                    disabled={formLocked || pending || readBusy || publicationBusy}
                    onClick={() => {
                      if (!currentPassage() || !sameDraft(draft, { ...copyDraft(head), ...section.next })) return;
                      setSection(null);
                      setDraft(copyDraft(head));
                      setRevisionState('idle');
                      setEditorGeneration((version) => version + 1);
                      setPreview(false);
                    }}
                  >
                    {m.editor_undo({}, options)}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className={`${controlClass} min-w-11`}
                    title={preview ? m.rw_knowledge_resume({}, options) : m.rw_knowledge_preview({}, options)}
                    disabled={!preview && (editorPending || referenceIssues(draft).length > 0)}
                    onClick={() => setPreview((value) => !value)}
                  >
                    {preview ? <Pencil aria-hidden /> : <Eye aria-hidden />}
                    <span className={preview ? undefined : 'max-sm:sr-only'}>
                      {preview ? m.rw_knowledge_resume({}, options) : m.rw_knowledge_preview({}, options)}
                    </span>
                  </Button>
                )}
                <Button type="submit" className={controlClass} disabled={!canSave || (privateRevision && !target)}>
                  {liveDestination
                    ? m.knowledge_autosave_now({}, options)
                    : revisionBusy
                      ? m.knowledge_private_saving({}, options)
                      : m.knowledge_private_save({}, options)}
                </Button>
              </div>
            )}
            {!readOnly && (
              <div ref={setFormattingHost} hidden={preview} className="editor-draft-strip rezics-editor w-full" />
            )}
          </ActionBar>
          {section && (
            <div ref={sectionNotice} tabIndex={-1} className="space-y-1 text-sm [overflow-wrap:anywhere]">
              {sectionFailed && <p role="alert">{revisionIntent ? labels.unconfirmed : labels.changed}</p>}
              {!sectionFailed && !revisionIntent && <p role="status">{labels.staged}</p>}
              <a
                className={knowledgeActionLink}
                target="_blank"
                rel="noreferrer"
                href={privateDocumentHref(locale, section.receipt.notebookId, section.receipt.documentId)}
              >
                <span>
                  {m.knowledge_private_open_document({}, options)} · <bdi>{section.title}</bdi>
                </span>
              </a>
            </div>
          )}
          {undoSection && !requiresHeadReview && (
            <div className="flex flex-wrap items-center gap-x-3 text-sm">
              <p role="status">{researchSectionLabels[locale as Locale].applied}</p>
              <Button
                type="button"
                variant="outline"
                className={controlClass}
                autoFocus
                disabled={!canSave || !!saveReview}
                onClick={() => {
                  if (!canSave || saveReview || !currentPassage()) return;
                  setDraft(copyDraft(head));
                  setEditorGeneration((version) => version + 1);
                  focusRevisionResult();
                }}
              >
                {researchSectionLabels[locale as Locale].undo}
              </Button>
            </div>
          )}
          {privateRevision && dirty && (
            <p className="text-sm text-muted-foreground">
              {target ? revisionAudience(locale).guard : m.knowledge_private_unavailable({}, options)}
            </p>
          )}
          {privateRevision && saveReview === draft && target && canSave && (
            <ReviewPrivateRevision
              target={target}
              locale={locale}
              close={() => setSaveReview(null)}
              check={checkTarget}
              changed={changedDestination}
              save={(destination) => {
                if (currentPassage()) void submitRevision(undefined, destination);
              }}
            />
          )}
          {requireUnshared && documentReceipt && !dirty && (
            <p role="status" className="text-sm text-muted-foreground">
              {m.knowledge_memo_insert_saved({}, options)}
            </p>
          )}
          {!readOnly && access.revise !== 'available' ? <FailureNotice state={access.revise} locale={locale} /> : null}
          {!reviewHead && (requiresHeadReview || showRevisionFailure) && (
            <section ref={saveIssue} tabIndex={-1} className="min-w-0 space-y-3 border-s-2 border-foreground ps-4">
              {showRevisionFailure ? (
                <p role="alert" className="break-words">
                  {revisionIntent
                    ? m.knowledge_private_save_unconfirmed({}, options)
                    : statusText(revisionState, locale)}
                </p>
              ) : (
                <p role="status">{m.knowledge_private_review_before_save({}, options)}</p>
              )}
              {conflictReadFailure ? <FailureNotice state={conflictReadFailure} locale={locale} /> : null}
              {requiresHeadReview && readBusy ? <p role="status">{m.knowledge_private_readback({}, options)}</p> : null}
              {requiresHeadReview && !readBusy ? (
                <Button
                  type="button"
                  className={controlClass}
                  disabled={readBusy || publicationBusy}
                  onClick={(event) => {
                    reviewFocus.request(event.currentTarget, event.detail === 0);
                    void readCurrent('conflict');
                  }}
                >
                  {m.knowledge_private_reread({}, options)}
                </Button>
              ) : null}
              {canReplay ? (
                <Button type="button" className={controlClass} onClick={() => void replayRevision()}>
                  {m.knowledge_private_retry_save({}, options)}
                </Button>
              ) : null}
            </section>
          )}
          {head.publicOrigin && !access.collaborationRole && !requiresHeadReview && !readBusy ? (
            <PrivateSourceComparison key={head.revisionId} source={head.publicOrigin} locale={locale} />
          ) : null}
          {revisionReceipt && readbackState !== 'ready' && !(liveDestination && readbackState === 'preparing') ? (
            <section ref={saveIssue} tabIndex={-1} className="min-w-0 space-y-3" aria-live="polite">
              <p role="status">
                {readbackState === 'preparing'
                  ? m.knowledge_private_saved_receipt({}, options)
                  : readbackState === 'unavailable'
                    ? m.knowledge_private_readback_failed({}, options)
                    : m.knowledge_private_document_acknowledged({}, options)}
              </p>
              <KnowledgeDetails label={m.knowledge_workspace_saved({}, options)}>
                <dl>
                  <KnowledgeIdentity
                    locale={locale}
                    label={m.knowledge_private_revision({}, options)}
                    value={revisionReceipt.revisionId}
                  />
                </dl>
              </KnowledgeDetails>
              {readbackState === 'unavailable' ? (
                <Button
                  type="button"
                  variant="outline"
                  className={controlClass}
                  disabled={publicationBusy}
                  onClick={() => void readCurrent('readback')}
                >
                  {m.knowledge_private_reread({}, options)}
                </Button>
              ) : readbackState === 'not-found' || readbackState === 'denied' ? (
                <FailureNotice
                  state={readbackState}
                  locale={locale}
                  retry={publicationBusy ? undefined : () => void readCurrent('readback')}
                />
              ) : null}
              {readbackState === 'review' ? <FailureNotice state="conflict" locale={locale} /> : null}
            </section>
          ) : null}
          {previousWriting && !requiresHeadReview && (
            <div className="flex flex-wrap items-center gap-x-3 text-sm">
              <p role="status">{m.knowledge_parallel_applied({}, options)}</p>
              <Button
                type="button"
                variant="link"
                className={controlClass}
                disabled={!canRestoreDraft || pending}
                onClick={() => {
                  if (!canRestoreDraft || !currentPassage()) return;
                  setHead(previousWriting.base);
                  setReviewHead(head);
                  setRequiresHeadReview(true);
                  setRevisionState('conflict');
                  setDraft(previousWriting.draft);
                  setEditorGeneration((value) => value + 1);
                  setPreview(false);
                  recoveredBlock.current = '';
                }}
              >
                {m.knowledge_parallel_undo({}, options)}
              </Button>
            </div>
          )}
          {requiresHeadReview && reviewHead ? (
            <section
              className="min-w-0 space-y-4 border-t border-border pt-5"
              aria-labelledby="knowledge-private-head-review"
            >
              <h2
                ref={reviewHeading}
                tabIndex={-1}
                id="knowledge-private-head-review"
                className="scroll-mt-24 text-lg font-semibold"
              >
                {m.knowledge_private_review_current_head({}, options)}
              </h2>
              {parallelChanged && <p role="alert">{m.knowledge_parallel_changed({}, options)}</p>}
              {revisionState === 'conflict' &&
                access.compare === 'available' &&
                operations.history &&
                head.sha256 &&
                reviewHead.sha256 &&
                head.revisionId !== reviewHead.revisionId &&
                !formLocked &&
                !readBusy &&
                !publicationBusy &&
                !editorPending &&
                !pending && (
                  <ParallelReview
                    key={reviewHead.revisionId}
                    base={head}
                    draft={draft}
                    saved={reviewHead}
                    locale={locale}
                    apply={async (writing, current) => {
                      const address = resumeAddress();
                      const valid = () => current() && currentPassage();
                      if (!address || !valid() || !operations.history) return false;
                      const expected = { viewer: access.viewer, csrfToken: access.csrfToken };
                      const pair = { leftRevisionId: head.revisionId, rightRevisionId: reviewHead.revisionId };
                      const checked = await operations.history.compare(address, pair, expected);
                      if (!valid()) return false;
                      if (checked.state !== 'ready') {
                        if (checked.state === 'denied' || checked.state === 'retired' || checked.state === 'signed-out')
                          retire(checked.state);
                        else if (access.collaborationRole && checked.state === 'not-found') retire('denied');
                        return false;
                      }
                      if (
                        checked.comparison.documentId !== head.documentId ||
                        !sameReviewedSave(head, checked.comparison.left) ||
                        !sameReviewedSave(reviewHead, checked.comparison.right)
                      )
                        return false;
                      const read = await operations.read(address, expected);
                      if (!valid()) return false;
                      const result = admitVisitRead(read, access, address);
                      if (result.state !== 'ready') {
                        if (result.state === 'denied' || result.state === 'retired' || result.state === 'signed-out')
                          retire(result.state);
                        else if (result.state === 'not-found') {
                          if (access.collaborationRole) retire('denied');
                          else setReadState('not-found');
                        }
                        return false;
                      }
                      if (result.head.revisionId !== reviewHead.revisionId) {
                        setBinding(result.binding);
                        setReviewHead(result.head);
                        setParallelChanged(true);
                        recoveredBlock.current = '';
                        return true;
                      }
                      if (!sameReviewedSave(reviewHead, result.head)) return false;
                      setBinding(result.binding);
                      acceptReviewedHead();
                      setDraft({ ...copyDraft(result.head), ...writing });
                      setPreviousWriting({ base: head, draft });
                      setEditorGeneration((value) => value + 1);
                      setPreview(true);
                      recoveredBlock.current = '';
                      return true;
                    }}
                  />
                )}
              <div className="grid min-w-0 gap-4 lg:grid-cols-2">
                <div className="min-w-0 space-y-2">
                  <h3 className="font-medium">{m.knowledge_private_native_version({}, options)}</h3>
                  <p className="wrap-anywhere text-xl font-semibold">
                    <bdi>{reviewHead.title || '—'}</bdi>
                  </p>
                  <KnowledgeReferenceBody
                    openInNewTab
                    inspectable={false}
                    document={reviewHead.body}
                    references={reviewHead.references}
                    locale={locale}
                    mediaSelection={knowledgePrivateMediaSelection(reviewHead)}
                  />
                  <ReviewMetadata
                    draft={copyDraft(reviewHead)}
                    subjectIds={reviewHead.subjectIds}
                    locale={locale}
                    revisionId={reviewHead.revisionId}
                  />
                </div>
                <div className="min-w-0 space-y-2">
                  <h3 className="font-medium">{m.knowledge_private_your_draft({}, options)}</h3>
                  <p className="wrap-anywhere text-xl font-semibold">
                    <bdi>{draft.title || '—'}</bdi>
                  </p>
                  <KnowledgeReferenceBody
                    openInNewTab
                    inspectable={false}
                    document={draft.body}
                    references={draft.references}
                    locale={locale}
                    mediaSelection={knowledgePrivateMediaSelection(head)}
                  />
                  <ReviewMetadata draft={draft} subjectIds={draft.subjectIds} locale={locale} />
                </div>
              </div>
              <p id="knowledge-draft-choice" className="max-w-prose text-sm leading-relaxed">
                {m.knowledge_private_draft_retained({}, options)}
              </p>
              <Button
                type="button"
                variant="outline"
                aria-describedby="knowledge-draft-choice"
                className={controlClass}
                disabled={readBusy || publicationBusy}
                onClick={acceptReviewedHead}
              >
                {m.knowledge_private_use_reviewed_head({}, options)}
              </Button>
            </section>
          ) : null}
          {(preview || readOnly) && (
            <article
              ref={previewArticle}
              aria-label={readOnly ? head.title : m.authored_draft_preview({}, options)}
              className={`mx-auto min-w-0 max-w-prose space-y-6 py-3 text-lg leading-relaxed ${versionRestored === 'paragraph' || versionRestored === 'file' ? '[&_[data-block-id]:focus]:bg-muted [&_[data-block-id]:focus]:ring-2 [&_[data-block-id]:focus]:ring-ring' : ''}`}
              lang={draft.language ?? undefined}
            >
              <PageHeading tabIndex={-1}>
                {draft.title || m.knowledge_private_default_document({}, options)}
              </PageHeading>
              <KnowledgeReferenceBody
                openInNewTab
                linkToPublicFact
                {...(referenceSource && operations.inspectReference
                  ? {
                      privateNotebookId: referenceSource.notebookId,
                      inspect: (input: Parameters<ReferenceInspector>[0]) =>
                        operations.inspectReference!(input, binding),
                    }
                  : { inspectable: 'facts' as const })}
                document={draft.body}
                references={draft.references}
                locale={locale}
                mediaSelection={knowledgePrivateMediaSelection(head)}
              />
            </article>
          )}
          {!readOnly && (
            <div hidden={preview}>
              <DocumentDraftFields
                personal={!access.collaborationRole}
                arrival={
                  fromPassage && access.navigationBinding && !dirty && !preview && !formLocked && !editorPending
                    ? { head, binding: access.navigationBinding }
                    : undefined
                }
                preview={preview}
                previewArticle={previewArticle}
                formattingHost={formattingHost}
                documentDetails={!preview && documentDetails}
                returnToDocument={returnToDocument}
                appendBlocks={appendBlocks}
                passage={passage}
                replaceBlock={replaceBlock}
                key={editorGeneration}
                ids={ids}
                locale={locale}
                draft={draft}
                localSource={localSource}
                referenceReturn={jump?.panel === 'knowledge-references' && returnControl}
                disabled={formLocked || !!section}
                keepWriting={revisionBusy && !!revisionIntent?.unsharedDestination && !privateRevision && !section}
                onChange={(next) => {
                  if (versionRestored === 'paragraph' || versionRestored === 'file') setVersionRestored(false);
                  setDraft(next);
                }}
                onPendingChange={setEditorPending}
                onSave={() => void submitRevision()}
                glossaryPaste={
                  !formLocked &&
                  !readBusy &&
                  !publicationBusy &&
                  !requiresHeadReview &&
                  (!revisionReceipt || readbackState === 'ready')
                }
                inspect={
                  operations.inspectReference ? (input) => operations.inspectReference!(input, binding) : undefined
                }
                mediaSelection={knowledgePrivateMediaSelection(head)}
                uploadBinding={
                  binding && access.revise === 'available' && !access.collaborationRole
                    ? {
                        documentId: head.documentId,
                        viewer: binding.viewer,
                        csrfToken: binding.csrfToken,
                        lifetime: access.owner,
                        current: () => active.current,
                      }
                    : null
                }
              />
            </div>
          )}
        </form>
        {(readOnly || preview) && documentDetails}
        {showHistory && jump?.panel === 'knowledge-revisions' && returnControl}
        {showHistory && (
          <KnowledgeHistoryPanel
            address={{ notebookId: head.notebookId, documentId: head.documentId }}
            binding={binding}
            admission={access.history ?? 'unavailable'}
            comparisonOnly={!!access.collaborationRole}
            returnWhenUnavailable={!jump && returnControl}
            onReturnToDocument={returnToDocument}
            compareAdmission={access.compare ?? 'unavailable'}
            {...(operations.backlinks
              ? {
                  backlinks: {
                    admission: access.backlinks ?? 'unavailable',
                    ownedAdmission: access.listNotebooks,
                    metadataAdmission: access.metadata ?? 'unavailable',
                    repairAdmission: formLocked || readBusy || publicationBusy ? 'unavailable' : access.revise,
                    returnToDocument,
                    source: operations,
                    ...operations.backlinks,
                  },
                }
              : {})}
            operations={operations.history}
            conflictPair={
              requiresHeadReview && reviewHead && head.revisionId !== reviewHead.revisionId
                ? { leftRevisionId: head.revisionId, rightRevisionId: reviewHead.revisionId }
                : null
            }
            draft={draft.body}
            locale={locale}
            isCurrent={() => active.current}
            onRetire={retire}
            recovery={recovery}
            onRestore={canRestoreVersion && !access.collaborationRole ? restoreVersion : undefined}
            onTransfer={
              !access.collaborationRole && !transferBlocked && transferState === 'ready' ? selectTransfer : undefined
            }
            workingRevisionId={head.revisionId}
          />
        )}
        {!access.collaborationRole && (
          <KnowledgeDetails
            label={m.knowledge_workspace_tools({}, options)}
            locked={lifecycle.locked || publicationBusy || transferLocked}
          >
            {jump?.panel === 'knowledge-publication' && returnControl}
            <KnowledgePublicationPanel
              head={reviewHead ?? head}
              binding={binding}
              admission={access.publication}
              {...(access.publicationPreview === undefined ? {} : { previewAdmission: access.publicationPreview })}
              locale={locale}
              blocked={!!section || pending || !!revisionIntent || readBusy || lifecycle.locked || transferLocked}
              operations={operations}
              onRetire={retire}
              onBusyChange={setPublicationBusy}
              onObservation={(observed, nextBinding) => {
                setBinding(nextBinding);
                if (observed.revisionId === head.revisionId) {
                  setHead(observed);
                  setReviewHead(null);
                } else {
                  setReviewHead(observed);
                  setRequiresHeadReview(true);
                }
              }}
            />
            <div
              ref={transferTarget}
              tabIndex={-1}
              className="min-w-0 scroll-mt-6 space-y-3 focus-visible:outline-2 focus-visible:outline-ring"
            >
              {transferSelection ? (
                <div className="space-y-2 text-sm [overflow-wrap:anywhere]">
                  {transferSelection === 'lost' ? (
                    <p role="alert">{m.knowledge_unavailable({}, options)}</p>
                  ) : (
                    <>
                      <p role="status">{m.knowledge_transfer_selected({}, options)}</p>
                      {transferBlocked && (
                        <p>
                          {transferSelection.title}{' '}
                          <ResourceIdentifier
                            value={transferSelection.revisionId}
                            label={m.knowledge_private_revision({}, options)}
                            locale={locale}
                          />
                        </p>
                      )}
                    </>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    className={controlClass}
                    disabled={transferLocked || transferBlocked}
                    onClick={() => selectTransfer(null)}
                  >
                    {m.knowledge_transfer_current({}, options)}
                  </Button>
                </div>
              ) : null}
              {transferSource && !revisionIntent && !acknowledgedDraft && (
                <KnowledgeTransferCaller
                  source={{
                    representation: 'authoring',
                    accountId: access.viewer,
                    notebookId: head.notebookId,
                    documentId: head.documentId,
                    revisionId: transferSource.revisionId,
                  }}
                  title={transferSource.title}
                  locale={locale}
                  binding={binding}
                  lifetime={access.owner}
                  blocked={transferBlocked}
                  onPrivateStateChange={setTransferState}
                />
              )}
            </div>
            {succession}
            {lifecyclePanel}
          </KnowledgeDetails>
        )}
      </div>
    </PrivatePageFrame>
  );
}

function DocumentDraftFields({
  personal,
  appendBlocks,
  arrival,
  referenceReturn,
  formattingHost,
  documentDetails,
  returnToDocument,
  previewArticle,
  replaceBlock,
  passage,
  preview,
  ids,
  locale,
  draft,
  disabled,
  keepWriting = false,
  onChange,
  anchorSubjectId,
  citation,
  inspect,
  localSource,
  onPendingChange,
  onSave,
  glossaryPaste,
  uploadBinding = null,
  mediaSelection = null,
}: {
  personal: boolean;
  appendBlocks?: React.RefObject<((reviewed: DocumentSnapshot, blocks: readonly DocumentNode[]) => boolean) | null>;
  arrival?: { head: KnowledgePrivateHead; binding: string } | undefined;
  referenceReturn?: React.ReactNode;
  formattingHost?: HTMLDivElement | null;
  documentDetails?: React.ReactNode;
  returnToDocument?: () => void;
  previewArticle?: React.RefObject<HTMLElement | null>;
  passage?: React.RefObject<PassageReader | null>;
  replaceBlock?: React.RefObject<((reviewed: DocumentSnapshot, block: DocumentNode) => boolean) | null>;
  citation?: string | undefined;
  preview?: boolean;
  uploadBinding?: KnowledgeImageUploadBinding | null;
  mediaSelection?: KnowledgeMediaSelection | null;
  ids: { notebookTitle: string; documentTitle: string; language: string; licence: string };
  locale: string;
  draft: DocumentDraft;
  disabled: boolean;
  keepWriting?: boolean;
  onChange: (draft: DocumentDraft) => void;
  inspect?: ReferenceInspector | undefined;
  localSource?: LocalReferenceSource | undefined;
  onPendingChange: (pending: boolean, reference: boolean) => void;
  onSave?: (() => void) | undefined;
  glossaryPaste?: boolean;
  anchorSubjectId?: string;
}) {
  const options = localeOptions(locale);
  const labels = useMemo(() => editorLabels(), [locale]);
  const [pendingSnapshot, setPendingSnapshot] = useState(false);
  const [referencePending, setReferencePending] = useState(false);
  const [snapshotError, setSnapshotError] = useState(false);
  const [openedMetadata, setOpenedMetadata] = useState(false);
  const tools = useDraftTools(m.knowledge_workspace_metadata({}, options), ids.documentTitle, () => {
    if (returnToDocument) returnToDocument();
    else document.getElementById(ids.documentTitle)?.focus();
  });
  useEffect(() => {
    if (tools.panel.open) setOpenedMetadata(true);
  }, [tools.panel.open]);
  const [editorVersion, setEditorVersion] = useState(0);
  const [imageBusy, setImageBusy] = useState(false);
  const pending = useRef({ snapshot: false, reference: false, image: false, quick: false });
  const lastEdit = useRef<EditorEditPosition | null>(null);
  const revealEdit = useRef<EditorEditPositionRestorer | null>(null);
  const wasPreviewing = useRef(preview);
  useLayoutEffect(() => {
    // Consume the return once, after the mounted editor is visible. A later unlock must never take focus.
    const entering = !wasPreviewing.current && preview;
    const returning = wasPreviewing.current && !preview;
    wasPreviewing.current = preview;
    const { snapshot, reference, image } = pending.current;
    const position = lastEdit.current;
    if (!position) return;
    if (entering && previewArticle?.current) {
      // Reading and editing have different measures. Pixel offsets cannot identify a repeated paragraph.
      const blocks = previewArticle.current.querySelectorAll<HTMLElement>('[data-block-id]');
      const matches = Array.from(blocks).filter((item) => item.dataset.blockId === position.blockId);
      if (matches.length === 1) matches[0]?.scrollIntoView({ block: 'center' });
    }
    if (returning && !disabled && !snapshot && !reference && !image && revealEdit.current?.(position)) {
      // The editor can restore the caret underneath the phone navigation.
      const selection = window.getSelection();
      selection?.focusNode?.parentElement?.closest('[data-block-id]')?.scrollIntoView({ block: 'center' });
    }
  }, [preview, previewArticle, disabled]);
  function updatePending(kind: keyof typeof pending.current, busy: boolean) {
    pending.current[kind] = busy;
    const { snapshot, reference, image, quick } = pending.current;
    onPendingChange(snapshot || reference || image || quick, reference || quick);
  }
  const quick = useQuickReferences(draft, locale, localSource, inspect, (open) => updatePending('quick', open));
  const media = useKnowledgeImageUploader(draft.body, uploadBinding);
  const { renderImage, sources } = useKnowledgeImageRenderer(draft.body, mediaSelection, locale, media.ownedOriginal);
  const title = (
    <Input
      id={ids.documentTitle}
      className="peer col-start-1 row-start-1 h-full min-h-11 min-w-0 rounded-sm border-transparent bg-transparent px-1 py-2 text-3xl font-semibold tracking-tight text-transparent shadow-none transition-none placeholder:text-transparent focus:h-auto focus:text-foreground focus:placeholder:text-muted-foreground focus-visible:border-transparent focus-visible:ring-0 disabled:opacity-0 md:text-4xl dark:bg-transparent"
      value={draft.title}
      placeholder={m.knowledge_private_default_document({}, options)}
      maxLength={512}
      onFocus={(event) => {
        if (preview === undefined && draft.title === m.knowledge_private_default_document({}, options))
          event.currentTarget.select();
      }}
      autoComplete="off"
      disabled={disabled && !keepWriting}
      onChange={(event) => {
        lastEdit.current = null;
        onChange({ ...draft, title: event.currentTarget.value });
      }}
    />
  );
  return (
    <div className="min-w-0 space-y-3">
      {formattingHost === undefined && tools.ribbon}
      <div className="editor-draft-layout">
        <DraftPanel {...tools.panel}>
          <div className="grid min-w-0 gap-4">
            <Field id={ids.language} label={m.knowledge_private_language({}, options)}>
              <Input
                id={ids.language}
                className={inputClass}
                value={draft.language ?? ''}
                maxLength={64}
                autoComplete="off"
                disabled={disabled}
                onChange={(event) => onChange({ ...draft, language: event.currentTarget.value || null })}
              />
            </Field>
            <Field id={ids.licence} label={m.knowledge_private_licence({}, options)}>
              <Input
                id={ids.licence}
                className={inputClass}
                value={draft.licence}
                maxLength={128}
                autoComplete="off"
                disabled={disabled}
                onChange={(event) => onChange({ ...draft, licence: event.currentTarget.value })}
              />
            </Field>
          </div>
          {anchorSubjectId ? (
            <dl>
              <KnowledgeIdentity
                locale={locale}
                label={m.knowledge_private_subject({}, options)}
                value={anchorSubjectId}
              />
            </dl>
          ) : null}
          <KnowledgeSubjectPicker
            resolve={openedMetadata}
            ids={draft.subjectIds}
            anchorId={anchorSubjectId}
            label={m.knowledge_private_subject({}, options)}
            disabled={disabled}
            onChange={(subjectIds) => onChange({ ...draft, subjectIds })}
          />
          {documentDetails}
        </DraftPanel>
        <div className="editor-draft-page space-y-2">
          <PageHeading
            tabIndex={-1}
            aria-label={draft.title || m.knowledge_private_default_document({}, options)}
            className="grid grid-cols-[minmax(0,1fr)] text-3xl sm:text-3xl md:text-4xl"
          >
            <Label htmlFor={ids.documentTitle} className="sr-only">
              {m.knowledge_private_document_title({}, options)}
            </Label>
            {title}
            {/* Keep one labelled, single-line field. Its resting title can use as many lines as it needs. */}
            <span
              aria-hidden="true"
              className="pointer-events-none col-start-1 row-start-1 flex min-w-0 items-start gap-2 px-1 py-2 peer-focus:hidden"
            >
              <bdi className="min-w-0 whitespace-pre-wrap wrap-anywhere">
                {draft.title || m.knowledge_private_default_document({}, options)}
              </bdi>
              {(!disabled || keepWriting) && <Pencil className="mt-1.5 size-4 shrink-0 text-muted-foreground" />}
            </span>
          </PageHeading>
          <div className="min-w-0 space-y-2">
            {arrival && <BodyArrival {...arrival} editor={revealEdit} locale={locale} />}
            <RichTextEditor
              preset="knowledge"
              toolbarHost={formattingHost === undefined ? tools.toolbarHost : formattingHost}
              toolbarEnd={tools.trigger}
              adjacentMoves={{
                moveBlockUp: m.knowledge_page_item_up({}, options),
                moveBlockDown: m.knowledge_page_item_down({}, options),
              }}
              {...(personal ? { outlineSections: knowledgeSectionLabels() } : {})}
              key={editorVersion}
              {...(appendBlocks ? { appendBlocksRef: appendBlocks } : {})}
              {...(passage ? { passageRef: passage } : {})}
              {...(replaceBlock ? { replaceBlockRef: replaceBlock } : {})}
              {...quick.editor}
              {...(draft.body.profile === 'blocks' && !preview ? videoDraftEditor : {})}
              {...(preview === undefined
                ? {}
                : {
                    editPositionRef: revealEdit,
                    onEditPosition: (position: EditorEditPosition) => {
                      lastEdit.current = position;
                    },
                  })}
              onSnapshotPending={() => {
                setPendingSnapshot(true);
                updatePending('snapshot', true);
              }}
              onSnapshotError={() => {
                setSnapshotError(true);
                setPendingSnapshot(true);
                updatePending('snapshot', true);
              }}
              onChange={(body) => {
                setSnapshotError(false);
                setPendingSnapshot(false);
                onChange({ ...draft, ...quick.snapshot(body) });
                updatePending('snapshot', false);
              }}
              label={m.knowledge_private_body({}, options)}
              placeholder={m.knowledge_note_placeholder({}, options)}
              labels={labels}
              {...(media.upload ? { upload: media.upload } : {})}
              renderImage={renderImage}
              mediaVisitKey={uploadBinding?.lifetime}
              onUploadState={(state, _count, attachments) => {
                const busy = state !== 'ready' || (attachments ?? 0) > 0;
                setImageBusy(busy);
                updatePending('image', busy);
              }}
              {...(onSave ? { onSave } : {})}
              {...(glossaryPaste
                ? {
                    glossaryPaste: {
                      labels: knowledgeGlossaryCopy[locale as Locale] ?? knowledgeGlossaryCopy.en,
                      disabled: pendingSnapshot || referencePending || imageBusy,
                    },
                  }
                : {})}
              {...(draft.language ? { lang: draft.language } : {})}
              toolbar="always"
              disabled={(disabled && !keepWriting) || referencePending}
              className="knowledge-writing min-w-0 [overflow-wrap:anywhere]"
            />
          </div>
          {preview === undefined && !uploadBinding ? (
            <p className="text-sm text-muted-foreground">{m.knowledge_media_save_first({}, options)}</p>
          ) : null}
          {snapshotError ? (
            <div className="space-y-3" role="alert">
              <p>{m.knowledge_reference_repairReview({}, options)}</p>
              <Button
                type="button"
                variant="outline"
                className={controlClass}
                onClick={() => {
                  lastEdit.current = null;
                  setEditorVersion(editorVersion + 1);
                  setSnapshotError(false);
                  setPendingSnapshot(false);
                  updatePending('snapshot', false);
                }}
              >
                {m.knowledge_reference_restore({}, options)}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
      {referenceReturn}
      <KnowledgeReferenceAuthoring
        citation={citation}
        onEditingChange={(editing) => {
          setReferencePending(editing);
          updatePending('reference', editing);
        }}
        draft={draft}
        locale={locale}
        disabled={disabled || pendingSnapshot || imageBusy}
        followInline={quick.follow}
        onChange={(next) => {
          quick.edited(next);
          onChange({ ...draft, ...next });
        }}
        inspect={inspect}
        localSource={localSource}
      />
      {sources}
    </div>
  );
}

function ReviewMetadata({
  draft,
  subjectIds,
  locale,
  revisionId,
}: {
  draft: DocumentDraft;
  subjectIds: readonly string[];
  locale: string;
  revisionId?: string;
}) {
  const options = localeOptions(locale);
  return (
    <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
      <KnowledgeValue label={m.knowledge_private_language({}, options)} value={draft.language ?? '—'} />
      <KnowledgeValue label={m.knowledge_private_licence({}, options)} value={draft.licence || '—'} />
      <KnowledgeSubjectIds label={m.knowledge_private_subject_ids({}, options)} ids={subjectIds} locale={locale} />
      {revisionId && (
        <KnowledgeIdentity locale={locale} label={m.knowledge_private_revision({}, options)} value={revisionId} />
      )}
    </dl>
  );
}

/** Session, exposure, locale and exact address are one mount key; late responses belong only to that visit. */
export function KnowledgePrivatePage({
  address,
  initialDraft,
  initialSection,
  locale = getLocale(),
  operations = nativeOperations,
}: {
  address: KnowledgePrivatePageAddress;
  initialDraft?: KnowledgeInitialDraft | undefined;
  initialSection?: SectionArrival | undefined;
  locale?: string;
  operations?: KnowledgePrivateOperations;
}) {
  const queryClient = useQueryClient();
  const location = useLocation({ select: (item) => item.pathname });
  const session = useSession();
  const sessionSource = readerSessionSource(queryClient);
  const sessionRevision = useSyncExternalStore(
    sessionSource.subscribe,
    sessionSource.snapshot,
    sessionSource.serverSnapshot,
  );
  const exposureLifetime = browserObservation(queryClient);
  const exposureSnapshot = useSyncExternalStore(
    exposureLifetime.subscribe,
    exposureLifetime.getSnapshot,
    exposureLifetime.getServerSnapshot,
  );
  const read = useOperationAdmission('knowledge_document.private_read');
  const createNotebook = useOperationAdmission('knowledge_notebook.create');
  const listNotebooks = useOperationAdmission('knowledge_notebook.owned_list');
  const readOutline = useOperationAdmission('knowledge_notebook.outline');
  const search = useOperationAdmission('knowledge_notebook.search');
  const metadata = useOperationAdmission('knowledge_notebook.metadata');
  const createDocument = useOperationAdmission('knowledge_document.create');
  const revise = useOperationAdmission('knowledge_document.revise');
  const publication = useOperationAdmission('knowledge_document.select_publication');
  const publicationPreview = useOperationAdmission('knowledge_document.publication_preview');
  const history = useOperationAdmission('knowledge_document.history');
  const compare = useOperationAdmission('knowledge_document.compare');
  const backlinks = useOperationAdmission('knowledge_document.backlinks');
  const lifecycleRead = useOperationAdmission('knowledge_document.lifecycle');
  const trash = useOperationAdmission('knowledge_document.trash');
  const restore = useOperationAdmission('knowledge_document.restore');

  const viewer = session.state === 'signed-in' && typeof session.subject === 'string' ? session.subject : null;
  const memoReader = useNotebookMemoReader(
    viewer,
    session.csrfToken,
    sessionRevision,
    locale,
    address.kind === 'resume',
  );
  let exposureRevision = 'closed';
  if (exposureSnapshot.state === 'signed-in' && exposureSnapshot.observation.subject === viewer) {
    const key = viewerExposureQuery(exposureSnapshot.observation).queryKey;
    exposureRevision = knowledgeOwnerExposureRevision(exposureSnapshot.observation, queryClient.getQueryState(key));
  }

  let access: KnowledgePrivatePageAccess;
  if (session.state === 'signed-out') access = { state: 'signed-out' };
  else if (session.state === 'unavailable') access = { state: 'unavailable' };
  else if (
    session.state === 'signed-in' &&
    viewer &&
    isKnowledgeId(viewer) &&
    typeof session.csrfToken === 'string' &&
    exposureSnapshot.state === 'signed-in' &&
    exposureSnapshot.observation.subject === viewer
  ) {
    access = {
      state: 'ready',
      viewer,
      csrfToken: session.csrfToken,
      memoReader,
      navigationBinding: knowledgeNavigationBinding(
        viewer,
        session.csrfToken,
        sessionRevision,
        exposureRevision,
        locale,
      ),
      owner: JSON.stringify([
        viewer,
        session.csrfToken,
        sessionRevision,
        exposureRevision,
        locale,
        address,
        read,
        createNotebook,
        listNotebooks,
        readOutline,
        metadata,
        createDocument,
        revise,
        publication,
        publicationPreview,
        history,
        compare,
        backlinks,
        lifecycleRead,
        trash,
        restore,
        operationSourceId(operations),
      ]),
      read,
      createNotebook,
      listNotebooks,
      readOutline,
      search,
      metadata,
      createDocument,
      revise,
      publication,
      publicationPreview,
      history,
      compare,
      backlinks,
      lifecycleRead,
      trash,
      restore,
    };
  } else access = { state: 'preparing' };

  const owner =
    access.state === 'ready'
      ? access.owner
      : JSON.stringify([sessionRevision, exposureRevision, locale, address, access.state]);
  // A replacement editor after retirement must never replay a previous visit's writing.
  const initialized = useRef(false);
  useLayoutEffect(() => {
    if (initialSection && !initialSection.current()) initialSection.finish(false);
    if (access.state === 'ready') initialized.current = true;
  }, [access.state, initialSection, owner]);
  const retrySession = () => {
    void queryClient.invalidateQueries({ queryKey: ['session'], exact: true });
  };
  return (
    <KnowledgePrivateVisitBoundary>
      {access.state === 'ready' ? (
        <PrivateKnowledgeEditorOwner
          initialDraft={initialized.current ? undefined : initialDraft}
          initialSection={initialized.current ? undefined : initialSection}
          owner={owner}
          address={address}
          locale={locale}
          returnPath={location}
          access={access}
          operations={operations}
          notebookReturn={
            address.kind === 'resume' ? (
              <KnowledgeNavigationReturnLink
                address={address}
                locale={locale}
                embedded
                binding={knowledgeNavigationBinding(
                  access.viewer,
                  access.csrfToken,
                  sessionRevision,
                  exposureRevision,
                  locale,
                )}
              />
            ) : null
          }
        />
      ) : (
        <PrivatePageFrame title={entryHeading(address, locale)} locale={locale}>
          <AccessNotice
            state={access.state}
            locale={locale}
            returnPath={location}
            entry={address}
            retry={retrySession}
          />
        </PrivatePageFrame>
      )}
    </KnowledgePrivateVisitBoundary>
  );
}

/** Small view entry used by recorded stories and the two localized file routes. */
export function KnowledgePrivateAccessEntry({
  address,
  access,
  locale,
  operations = nativeOperations,
  notebookReturn,
}: {
  address: KnowledgePrivatePageAddress;
  access: KnowledgePrivatePageAccess;
  locale: string;
  operations?: KnowledgePrivateOperations;
  notebookReturn?: React.ReactNode;
}) {
  const returnPath =
    address.kind === 'create'
      ? '/knowledge/new'
      : `/knowledge/notebooks/${encodeURIComponent(address.notebookId)}/documents/${encodeURIComponent(address.documentId)}`;
  if (access.state !== 'ready')
    return (
      <PrivatePageFrame title={entryHeading(address, locale)} locale={locale}>
        <AccessNotice
          state={access.state}
          locale={locale}
          returnPath={returnPath}
          entry={address}
          retry={() => undefined}
        />
      </PrivatePageFrame>
    );
  return (
    <KnowledgePrivateVisitBoundary editor={access.collaborationRole === 'editor'}>
      <PrivateKnowledgeEditorOwner
        owner={JSON.stringify([access, locale, address, operationSourceId(operations)])}
        address={address}
        locale={locale}
        returnPath={returnPath}
        access={access}
        operations={operations}
        notebookReturn={notebookReturn}
      />
    </KnowledgePrivateVisitBoundary>
  );
}

function KnowledgePrivateVisitBoundary({ children, editor }: { children: React.ReactNode; editor?: boolean }) {
  return (
    <AuthoringDepartureBoundary
      sessionBound
      navigationContext={knowledgeAuthoringNavigationContext}
      {...(!editor && {
        navigationMessages: {
          title: m.knowledge_note_leave_title(),
          unsaved: m.knowledge_note_leave_unsaved(),
          pending: m.knowledge_note_leave_pending(),
        },
      })}
    >
      {children}
    </AuthoringDepartureBoundary>
  );
}

function PrivateKnowledgeEditorOwner({
  owner,
  address,
  initialDraft,
  initialSection,
  locale,
  returnPath,
  access,
  operations,
  notebookReturn,
}: {
  owner: string;
  address: KnowledgePrivatePageAddress;
  initialDraft?: KnowledgeInitialDraft | undefined;
  initialSection?: SectionArrival | undefined;
  locale: string;
  returnPath: string;
  access: Extract<KnowledgePrivatePageAccess, { state: 'ready' }>;
  operations: KnowledgePrivateOperations;
  notebookReturn?: React.ReactNode;
}) {
  return (
    <PrivateKnowledgeEditor
      key={owner}
      initialDraft={initialDraft}
      initialSection={initialSection}
      address={address}
      locale={locale}
      returnPath={returnPath}
      access={access}
      operations={operations}
      notebookReturn={notebookReturn}
    />
  );
}
