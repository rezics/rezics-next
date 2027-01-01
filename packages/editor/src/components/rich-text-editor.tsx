'use client';

import { createPortal } from 'react-dom';
import { Button } from '@rezics/ui/shadcn/button';
import {
  documentVersion,
  normalizeDocument,
  withDocumentIds,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import { Extension, type Editor as TiptapEditor, type JSONContent } from '@tiptap/core';
import { closeHistory, history } from '@tiptap/pm/history';
import { Fragment, Slice } from '@tiptap/pm/model';
import { NodeSelection, Plugin, PluginKey, TextSelection, type Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { useEditor } from '@tiptap/react';
import { ChevronDown, ImageIcon, Maximize2, Minimize2 } from 'lucide-react';
import { LocalPopoverContent } from '@rezics/ui/local-popover-content';
import { Popover, PopoverTrigger } from '@rezics/ui/menu-triggers';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { cn } from '@rezics/ui/utils';
import {
  EditorSurface,
  editorAttributes,
  editorExtensions,
  sanitizePastedHTML,
  setEditorInputSettings,
} from './editor-surface.ts';
import { resolveEditorPreferences, type EditorPreferences } from '../preferences.ts';
import {
  EditorWorkbench,
  editorPresetPreferences,
  type EditorPreset,
  type EditorWorkbenchHandle,
} from './editor-workbench.tsx';
import { EditorFindHighlights } from './editor-find.tsx';
import { editorSpoilers } from './editor-spoilers.ts';
import { EditorCompositionKeymap } from './editor-composition-keymap.ts';
import type { ListMoveLabels } from './editor-block-actions.tsx';
import type { EditorProductCommand } from './editor-command-palette.tsx';
import { setEditorCommandPreferences, withAdjacentMoveKeys } from './editor-command-preferences.ts';
import { recordTextReplayBatch, skipProvenTextReplay } from './editor-compact-transaction.ts';
import { editorContentRejected } from './editor-compact-commands.ts';
import type { EditorWorkbenchLabels } from './editor-workbench-labels.ts';
import { reviewedPassage, type ReviewedPassage } from './editor-section-range.ts';
import { preparePassageEdit, type PassageEditReader } from './editor-passage-edit.ts';
import type { SectionLabels } from './editor-sections.tsx';
import type { EditorOutlineWordTarget } from './editor-outline.tsx';
import {
  editedBlockPosition,
  revealEditPosition,
  type EditorEditPosition,
  type EditorEditPositionRestorer,
} from './editor-edit-position.ts';
import type { EditorEmojiPickerOptions } from './editor-emoji-picker.tsx';
import type {
  EditorPreferencesLabels,
  EditorPreferencesScope,
  EditorPreferencesStatus,
} from './editor-preferences.tsx';
import type { TableControlLabels } from './editor-upstream/reactjs-tiptap-editor/table-labels.ts';
import { assertSnapshotSize, editorSnapshot } from './rich-text-editor-snapshot.ts';
import { EditorGlossaryPasteControl, type GlossaryPasteLabels } from './editor-glossary-paste-control.tsx';

import { editorCommandLabel, richTextEditorLabels, type RichTextEditorLabels } from './editor-labels.ts';
import { SelectionMenu } from './editor-selection-menu.tsx';
import { EditorTouchBar } from './editor-touch-bar.tsx';
import { TableControls } from './editor-upstream/reactjs-tiptap-editor/table-controls.tsx';
import { TableInsert } from './editor-upstream/reactjs-tiptap-editor/create-table.tsx';
import { productLabelsForLanguage } from './editor-upstream/reactjs-tiptap-editor/control-labels.ts';
import { canInsertSizedTable, type TableInsertTarget } from './editor-table-commands.ts';
import {
  eligibleLinkRange,
  captureLink,
  LinkMenu,
  linkHref,
  revalidateTextSelection,
  type LinkRange,
  type LinkVisitRange,
} from './editor-link.tsx';
import { ImageInsert, withMediaViews } from './editor-image.tsx';
import type { DocumentExtensionInput } from './document-extension.ts';
import {
  insertExtension,
  type EditorExtensionRenderer,
  type EditorVideoRenderer,
  type EditorExtensionTools,
} from './editor-extension-commands.ts';
import { EditorInlineQuery, type InlineQueryOptions } from './editor-inline-query.tsx';
import { ExtensionActions, useExtensionActions } from './editor-extension-action.tsx';
import { ExtensionTools, type ExtensionShortcutHandler } from './editor-extension-tools.tsx';
import { EditorUploadControls, EditorUploadLocation } from './editor-upload-controls.tsx';
import type { DocumentImageRenderer, DocumentMediaRenderer } from './document-media.tsx';
import { refreshEditorMediaViews, type EditorMediaPorts } from './editor-media-runtime.ts';
import {
  editorUploads,
  type ImageUploader,
  type UploadEntry,
  type UploadState,
  type UploadAttachment,
  type UploadAttachmentActions,
} from './editor-uploads.ts';
import { availableCommands, imageCommand, redoCommand, runEditorCommand, undoCommand } from './editor-commands.ts';
import { idleSlashHandlers, SlashMenu, slashExtension, type SlashRange } from './editor-slash-menu.tsx';

import {
  idleMentionHandlers,
  mentionExtension,
  MentionMenu,
  withMentionView,
  type MentionSource,
  type MentionRetirement,
} from './editor-mention.tsx';

export type { ImageUploader, UploadedImage, UploadState } from './editor-uploads.ts';
export type { RichTextEditorLabels } from './editor-labels.ts';

export type ReplyEditorMode = 'quick' | 'formatting' | 'full';

export interface RichTextEditorProps {
  value: DocumentSnapshot;
  onChange: (document: DocumentSnapshot) => void;
  label: string;
  labels?: Partial<RichTextEditorLabels>;
  placeholder?: string;
  lang?: string;
  dir?: 'ltr' | 'rtl' | 'auto';
  className?: string;
  compact?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  autoFocus?: boolean;
  toolbar?: 'auto' | 'always' | 'never';
  /** A host with its own field boundary can place the strip below the borderless writing surface. */
  toolbarPlacement?: 'top' | 'bottom';
  preset?: EditorPreset;
  /** Full-page hosts can hold one fixed toolbar outside the scrolling document. */
  toolbarStart?: ReactNode;
  toolbarEnd?: ReactNode;
  toolbarHost?: HTMLElement | null;
  /** Switch the tools around the same editor without replacing the document or its selection. */
  replyControls?: {
    docked?: boolean;
    deliveryContext?: ReactNode;
    mode: ReplyEditorMode;
    onModeChange: (mode: ReplyEditorMode) => void;
    fullEditor: string;
    quickReply: string;
  };
  preferences?: EditorPreferences;
  preferencesPanelValue?: EditorPreferences;
  onPreferencesChange?: (preferences: EditorPreferences) => void;
  preferencesScope?: EditorPreferencesScope;
  preferencesScopes?: readonly EditorPreferencesScope[];
  onPreferencesScopeChange?: (scope: EditorPreferencesScope) => void;
  preferencesStatus?: EditorPreferencesStatus;
  preferencesDisabled?: boolean;
  onPreferencesRetry?: () => void;
  onPreferencesReload?: () => void;
  preferencesLabels?: Partial<EditorPreferencesLabels>;
  workbenchLabels?: Partial<EditorWorkbenchLabels>;
  emojiPicker?: EditorEmojiPickerOptions;
  tableLabels?: Partial<TableControlLabels>;
  /** Host-owned inspection replaces the standalone outline and statistics. */
  inspection?: ReactNode;
  /** Optional host settings and target shown with the existing outline word count. */
  outlineWordTarget?: EditorOutlineWordTarget | undefined;
  /** Enable section navigation and reordering in a personal draft. */
  outlineSections?: SectionLabels;
  /** Offer direct sibling moves, using these labels inside lists. */
  adjacentMoves?: ListMoveLabels;
  maxLength?: number;
  upload?: ImageUploader;
  renderImage?: DocumentImageRenderer;
  renderMedia?: DocumentMediaRenderer;
  renderExtension?: EditorExtensionRenderer;
  renderVideo?: EditorVideoRenderer;
  renderExtensionTools?: (tools: EditorExtensionTools) => ReactNode;
  extensionShortcuts?: readonly string[];
  inlineQuery?: InlineQueryOptions;
  resolveExtensionPaste?: (text: string) => DocumentExtensionInput | null;
  mediaVisitKey?: unknown;
  lookupMention?: MentionSource;
  onUploadState?: (state: UploadState, count: number, attachments?: number) => void;
  /** Caller presentation uses this editor's existing insertion, retry and dismissal owner. */
  renderUpload?: (attachment: UploadAttachment, actions: UploadAttachmentActions, location: ReactNode) => ReactNode;
  /** Synchronous invalidation before the debounced, validated onChange snapshot. */
  onSnapshotPending?: () => void;
  /** Publish the pending edit synchronously. False while composing, invalid or no longer current. */
  flushSnapshotRef?: Ref<() => boolean>;
  /** Unnormalized editor nodes for explicit local recovery; never a submit-ready snapshot. */
  onSnapshotError?: (document: DocumentNode) => void;
  /** A stable editor-relative location after an applied document change. */
  onEditPosition?: (position: EditorEditPosition) => void;
  /** Explicitly reveal an existing block in the current editable visit. */
  editPositionRef?: Ref<EditorEditPositionRestorer>;
  /** Read one selection or enclosing outline section only from the current published editor snapshot. */
  passageRef?: Ref<(reviewed: DocumentSnapshot) => ReviewedPassage | null>;
  /** Capture selected wording for a reviewed, undoable edit on the same snapshot and selection. */
  passageEditRef?: Ref<PassageEditReader>;
  /** Insert a labelled web link at the current caret in the reviewed document. */
  insertLinkRef?: Ref<(reviewed: DocumentSnapshot, label: string, href: string) => boolean>;
  /** Append blocks to the mounted editable document only while the reviewed snapshot is current. */
  appendBlocksRef?: Ref<(reviewed: DocumentSnapshot, blocks: readonly DocumentNode[]) => boolean>;
  /** Insert after a stable top-level block, or at the end when no anchor is supplied. */
  insertBlocksRef?: Ref<
    (reviewed: DocumentSnapshot, blocks: readonly DocumentNode[], afterBlockId?: string) => boolean
  >;
  /** Replace the still-reviewed top-level block of the same identity as a single undo step. */
  replaceBlockRef?: Ref<(reviewed: DocumentSnapshot, block: DocumentNode) => boolean>;
  /** Caller actions follow the media control and can wrap onto their own row. */
  actions?: ReactNode;
  /** Opt-in batch import for the host's authorized blocks draft. */
  glossaryPaste?: { labels: GlossaryPasteLabels; disabled?: boolean };
  onBlur?: () => void;
  onFocus?: () => void;
  onSave?: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
}

const resetEditorHistory = new PluginKey('resetEditorHistory');

const EditorHistory = Extension.create({
  name: 'editorHistory',
  addProseMirrorPlugins() {
    const plugin = history();
    const state = plugin.spec.state!;
    return [
      new Plugin({
        ...plugin.spec,
        props: {
          ...plugin.props,
          handleDOMEvents: {
            ...plugin.props.handleDOMEvents,
            // The visit-bound editor prop below consumes only an applied history step.
            beforeinput: () => false,
          },
        },
        state: {
          ...state,
          apply: (transaction, value, oldState, newState) =>
            transaction.getMeta(resetEditorHistory)
              ? state.init({}, newState)
              : state.apply(transaction, value, oldState, newState),
        },
      }),
    ];
  },
});

function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(pointer: coarse)');
    const update = () => setCoarse(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return coarse;
}

function useEditorFocus(editor: TiptapEditor | null): boolean {
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!editor) {
      setFocused(false);
      return;
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    const focus = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      setFocused(true);
    };
    const blur = () => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        setFocused(false);
      }, 150);
    };

    setFocused(editor.isFocused);
    editor.on('focus', focus);
    editor.on('blur', blur);
    return () => {
      if (timer !== null) clearTimeout(timer);
      editor.off('focus', focus);
      editor.off('blur', blur);
    };
  }, [editor]);

  return focused;
}

function normalizeEditorValue(value: DocumentSnapshot): DocumentSnapshot {
  try {
    return normalizeDocument(value);
  } catch {
    return normalizeDocument({
      version: documentVersion,
      profile: value.profile,
      doc: withDocumentIds(value.doc as DocumentNode),
    });
  }
}

function snapshotKey(snapshot: DocumentSnapshot): string {
  return JSON.stringify(snapshot);
}

/** Keep a saved inline target attached to the same content through same-document transactions. */
function mapSavedLinkRange(
  editor: TiptapEditor,
  range: LinkVisitRange,
  transaction: Transaction,
): LinkVisitRange | null {
  if (!transaction.docChanged) return range;
  const originalSelection = range.selectionBookmark.map(transaction.mapping);
  if (range.from === range.to) {
    const before = transaction.mapping.map(range.from, -1);
    const after = transaction.mapping.map(range.to, 1);
    if (before !== after) return null;
    const mapped = {
      ...range,
      from: before,
      to: after,
      selectionBookmark: originalSelection,
    };
    return eligibleLinkRange(editor, mapped, mapped.storedMarks) ? mapped : null;
  }
  const from = transaction.mapping.map(range.from, 1);
  const to = transaction.mapping.map(range.to, -1);
  if (from >= to) return null;
  const mapped = { ...range, from, to, selectionBookmark: originalSelection };
  if (!eligibleLinkRange(editor, mapped, mapped.storedMarks)) return null;
  // Editing the captured content or its marks retires the URL draft; unrelated mapped edits keep it.
  return transaction.before.slice(range.from, range.to).eq(editor.state.doc.slice(from, to)) ? mapped : null;
}

/** Controlled editor for snapshots in the text and blocks document profiles. */
export function RichTextEditor({
  value,
  onChange,
  label,
  labels,
  placeholder,
  lang,
  dir,
  className,
  compact = false,
  disabled = false,
  readOnly = false,
  autoFocus = false,
  toolbar,
  toolbarPlacement = 'top',
  preset,
  toolbarStart,
  toolbarEnd,
  toolbarHost,
  replyControls,
  preferences,
  preferencesPanelValue,
  onPreferencesChange,
  preferencesScope = 'session',
  preferencesScopes,
  onPreferencesScopeChange,
  preferencesStatus,
  preferencesDisabled,
  onPreferencesRetry,
  onPreferencesReload,
  preferencesLabels,
  workbenchLabels,
  emojiPicker,
  tableLabels,
  inspection,
  outlineWordTarget,
  outlineSections,
  adjacentMoves,
  maxLength,
  upload,
  renderImage,
  renderMedia,
  renderVideo,
  renderExtension,
  renderExtensionTools,
  extensionShortcuts,
  inlineQuery,
  resolveExtensionPaste,
  mediaVisitKey,
  onUploadState,
  renderUpload,
  onSnapshotPending,
  flushSnapshotRef,
  onSnapshotError,
  onEditPosition,
  editPositionRef,
  lookupMention,
  passageRef,
  passageEditRef,
  appendBlocksRef,
  insertLinkRef,
  insertBlocksRef,
  replaceBlockRef,
  actions,
  glossaryPaste,
  onBlur,
  onFocus,
  onSave,
  onKeyDown,
}: RichTextEditorProps) {
  const reply = !disabled && !readOnly ? replyControls : undefined;
  const simpleReply = !!reply && reply.mode !== 'full';
  const selectedPreset = reply
    ? simpleReply
      ? 'compact'
      : 'writing'
    : (preset ?? (compact ? 'compact' : value.profile === 'blocks' ? 'knowledge' : 'writing'));
  const [sessionPreferences, setSessionPreferences] = useState<EditorPreferences>({});
  const preferenceValue = useMemo(
    () => (onPreferencesChange ? (preferences ?? {}) : { ...preferences, ...sessionPreferences }),
    [onPreferencesChange, preferences, sessionPreferences],
  );
  const useMoveKeys = !!adjacentMoves;
  const resolvedPreferences = useMemo(() => {
    const resolved = resolveEditorPreferences(editorPresetPreferences[selectedPreset], preferenceValue);
    return useMoveKeys ? withAdjacentMoveKeys(resolved) : resolved;
  }, [selectedPreset, preferenceValue, useMoveKeys]);
  const preferredToolbar =
    preferenceValue.toolbar ??
    (toolbar === 'always'
      ? 'fixed'
      : toolbar === 'never'
        ? 'hidden'
        : toolbar === 'auto'
          ? 'auto'
          : resolvedPreferences.toolbar);
  // An explicit disclosure is local to this reply. It never changes the writer's saved toolbar preference.
  const toolbarMode = simpleReply ? (reply.mode === 'quick' ? 'hidden' : 'fixed') : preferredToolbar;
  const workbench = useRef<EditorWorkbenchHandle>(null);
  const changePreferences = useCallback(
    (next: EditorPreferences) => {
      if (onPreferencesChange) onPreferencesChange(next);
      else setSessionPreferences(next);
    },
    [onPreferencesChange],
  );
  const normalizedValue = useMemo(() => {
    const snapshot = normalizeEditorValue(value);
    assertSnapshotSize(snapshot);
    return snapshot;
  }, [value]);
  const controlledKey = useMemo(() => snapshotKey(normalizedValue), [normalizedValue]);
  const editable = !disabled && !readOnly;
  const latest = useRef({
    readOnly: readOnly && !disabled,
    onChange,
    onBlur,
    onFocus,
    onSave,
    onKeyDown,
    onUploadState,
    upload,
    onSnapshotPending,
    onSnapshotError,
    onEditPosition,
  });
  latest.current = {
    readOnly: readOnly && !disabled,
    onChange,
    onBlur,
    onFocus,
    onSave,
    onKeyDown,
    onUploadState,
    upload,
    onSnapshotPending,
    onSnapshotError,
    onEditPosition,
  };

  const controlled = useRef({ key: controlledKey, profile: value.profile });
  const renderedValue = useRef(value);
  renderedValue.current = value;
  const emittedKey = useRef<string | null>(null);
  const lastPublishedDoc = useRef<TiptapEditor['state']['doc'] | null>(null);
  const publishedEditor = useRef<TiptapEditor | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const publishRef = useRef<(editor: TiptapEditor, epoch: number) => void>(() => undefined);
  const documentEpoch = useRef(0);
  const [documentRevision, setDocumentRevision] = useState(0);
  const [visit, setVisit] = useState(0);
  const visitRef = useRef(0);
  const mounted = useRef(false);
  const editableRef = useRef(editable);
  editableRef.current = editable;
  const lastEditable = useRef(editable);
  const lastUploadEnabled = useRef(!!upload);
  const lastMentionEnabled = useRef(!!lookupMention);
  const currentEditor = useRef<TiptapEditor | null>(null);
  const renderedEditor = useRef<TiptapEditor | null>(null);
  const syncedEditor = useRef<TiptapEditor | null>(null);
  const renderedProfile = useRef(value.profile);
  renderedProfile.current = value.profile;
  const mentionSourceState = useRef({ enabled: !!lookupMention, generation: 0 });
  if (mentionSourceState.current.enabled !== !!lookupMention) {
    mentionSourceState.current = {
      enabled: !!lookupMention,
      generation: mentionSourceState.current.generation + 1,
    };
  }
  const committedMentionGeneration = useRef(mentionSourceState.current.generation);
  const mentionRetirement = useRef<MentionRetirement | null>(null);
  const [snapshotError, setSnapshotError] = useState(false);
  const [rejectedContent, setRejectedContent] = useState<'structuredPaste' | null>(null);
  const rejectContent = useCallback((reason?: 'structuredPaste') => {
    setSnapshotError(true);
    setRejectedContent(reason ?? null);
  }, []);
  const hasUpload = !!upload;
  const hasMention = !!lookupMention;
  const menuContainer = useRef<HTMLDivElement>(null);
  const [linkRange, setLinkRange] = useState<LinkVisitRange | null>(null);
  const linkRangeRef = useRef<LinkVisitRange | null>(null);
  const nextLinkId = useRef(0);
  const [imagePosition, setImagePosition] = useState<number | null>(null);
  const imagePositionRef = useRef<number | null>(null);
  const [uploadEntries, setUploadEntries] = useState<UploadEntry[]>([]);
  const uploadEntriesRef = useRef<UploadEntry[]>([]);
  const uploadStatus = useRef<{ state: UploadState; count: number; attachments?: number }>({
    state: 'ready',
    count: 0,
  });
  const [uploadMessage, setUploadMessage] = useState('');
  const [touchSheetOpen, setTouchSheetOpen] = useState(false);
  const [toolbarFocused, setToolbarFocused] = useState(false);
  const [tableRequest, setTableRequest] = useState<(TableInsertTarget & { id: number }) | null>(null);
  const nextTableId = useRef(0);
  const [interfaceLanguage, setInterfaceLanguage] = useState<string>();
  const uploads = useRef<ReturnType<typeof editorUploads> | null>(null);
  const uploadLease = useRef<symbol | null>(null);
  const resolvedLabels = useMemo(
    () => ({
      ...richTextEditorLabels,
      ...productLabelsForLanguage(interfaceLanguage),
      ...labels,
      ...tableLabels,
    }),
    [interfaceLanguage, labels, tableLabels],
  );
  useLayoutEffect(() => {
    setInterfaceLanguage(menuContainer.current?.closest('[lang]')?.getAttribute('lang') ?? undefined);
  }, [labels]);

  // Updating interface copy must preserve the live document, selection and undo history.
  const placeholderRef = useRef(placeholder);
  placeholderRef.current = placeholder;
  const labelsRef = useRef(resolvedLabels);
  labelsRef.current = resolvedLabels;
  const mediaSource = useRef(mediaVisitKey);
  const mediaRevision = useRef(0);
  if (!Object.is(mediaSource.current, mediaVisitKey)) mediaRevision.current++;
  mediaSource.current = mediaVisitKey;
  const mediaAdmission = useRef<() => boolean>(() => false);
  const inlineShortcut = useRef<ExtensionShortcutHandler | null>(null);
  const extensionShortcut = useRef<ExtensionShortcutHandler | null>(null);
  const extensionPaste = useRef(resolveExtensionPaste);
  extensionPaste.current = resolvedPreferences.pasteMode === 'plain' ? undefined : resolveExtensionPaste;
  const mediaPorts = useRef<EditorMediaPorts>({ labels: resolvedLabels, isCurrent: () => mediaAdmission.current() });
  mediaPorts.current = {
    labels: resolvedLabels,
    isCurrent: () => mediaAdmission.current(),
    ...(renderImage ? { renderImage } : {}),
    ...(renderMedia ? { renderMedia } : {}),
    ...(renderVideo ? { renderVideo } : {}),
    ...(renderExtension ? { renderExtension } : {}),
    visit: mediaVisitKey,
  };
  const slashHandlers = useRef(idleSlashHandlers);
  const mentionHandlers = useRef(idleMentionHandlers);
  const mentionEnabled = useRef(hasMention);
  mentionEnabled.current = hasMention;
  const mentionHandles = useRef(new Map<string, string>());
  const mentionHandleUsage = useRef(new Map<string, number>());

  const publish = useCallback(
    (editor: TiptapEditor, epoch: number) => {
      if (
        !mounted.current ||
        epoch !== documentEpoch.current ||
        editor !== currentEditor.current ||
        editor.isDestroyed ||
        editor.view.composing ||
        lastPublishedDoc.current === editor.state.doc
      )
        return;

      let snapshot: DocumentSnapshot;
      try {
        snapshot = editorSnapshot(editor.state.doc, value.profile);
      } catch {
        setSnapshotError(true);
        setRejectedContent(null);
        latest.current.onSnapshotError?.(editor.state.doc.toJSON() as DocumentNode);
        return;
      }

      setSnapshotError(false);
      setRejectedContent(null);
      emittedKey.current = snapshotKey(snapshot);
      lastPublishedDoc.current = editor.state.doc;
      publishedEditor.current = editor;
      latest.current.onChange(snapshot);
      uploads.current?.snapshot(editor.state.doc);
    },
    [value.profile],
  );
  publishRef.current = publish;

  const schedulePublish = useCallback((editor: TiptapEditor) => {
    if (editor.isDestroyed || !mounted.current) return;
    if (lastPublishedDoc.current === editor.state.doc) return;
    latest.current.onSnapshotPending?.();
    if (editor.view.composing) return;
    if (timer.current !== null) clearTimeout(timer.current);
    const epoch = documentEpoch.current;
    timer.current = setTimeout(() => {
      timer.current = null;
      publishRef.current(editor, epoch);
    }, 150);
  }, []);

  const flushPublish = useCallback((editor: TiptapEditor, epoch = documentEpoch.current) => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    publishRef.current(editor, epoch);
  }, []);

  const scheduleRef = useRef(schedulePublish);
  scheduleRef.current = schedulePublish;
  const flushRef = useRef<(editor: TiptapEditor, epoch?: number) => void>(() => undefined);
  flushRef.current = flushPublish;

  const editor = useEditor(
    {
      extensions: [
        EditorCompositionKeymap,
        EditorHistory,
        EditorFindHighlights,
        editorSpoilers(resetEditorHistory, () => ({
          label: editorCommandLabel(labelsRef.current, 'revealSpoiler'),
          readOnly: latest.current.readOnly,
        })),
        ...withMentionView(
          withMediaViews(
            editorExtensions(value.profile, {
              placeholder: () => placeholderRef.current ?? '',
              ...(maxLength === undefined ? {} : { maxLength }),
              taskStatus: () => labelsRef.current.taskStatus ?? 'Task status',
              onInvalidContent: (reason) => {
                if (mounted.current) rejectContent(reason);
              },
            }),
            () => mediaPorts.current,
          ),
          mentionHandles,
          mentionHandleUsage,
        ),
        slashExtension(slashHandlers),
        mentionExtension(mentionHandlers, mentionEnabled),
      ],
      content: normalizedValue.doc as JSONContent,
      enableCoreExtensions: { keymap: false },
      coreExtensionOptions: { delete: { filterTransaction: skipProvenTextReplay } },
      injectCSS: false,
      immediatelyRender: false,
      shouldRerenderOnTransaction: false,
      autofocus: autoFocus,
      editable,
      enableContentCheck: true,
      editorProps: {
        // Keep a line of context when a caret moves beyond a nested writing pane.
        scrollThreshold: { top: 16, bottom: 16, left: 0, right: 0 },
        scrollMargin: { top: 48, bottom: 48, left: 5, right: 5 },
        attributes: editorAttributes({
          label,
          ...(lang === undefined ? {} : { lang }),
          ...(dir === undefined ? {} : { dir }),
          disabled,
          readOnly,
        }),
        transformPastedHTML: sanitizePastedHTML,
        handleDOMEvents: {
          dragstart: (view, event) => {
            const drag = event as DragEvent;
            if (!view.editable || !drag.dataTransfer) return false;

            // Select an identified block before ProseMirror reads the drag
            // selection, so its native gesture moves the document unit itself.
            let candidate = drag.target instanceof Element ? drag.target.closest<HTMLElement>('[data-id]') : null;
            while (candidate && candidate !== view.dom) {
              const id = candidate.getAttribute('data-id');
              let selectedBlock = false;
              if (id) {
                try {
                  const position = view.posAtDOM(candidate, 0);
                  const $position = view.state.doc.resolve(position);
                  for (let depth = $position.depth; depth > 0; depth--) {
                    const node = $position.node(depth);
                    if (node.attrs.id !== id || !node.type.spec.draggable) continue;

                    const selection = NodeSelection.create(view.state.doc, $position.before(depth));
                    if (!selection.eq(view.state.selection)) {
                      view.dispatch(view.state.tr.setSelection(selection));
                    }
                    selectedBlock = true;
                    break;
                  }
                } catch {
                  // Nested node views may not map their wrapper DOM to a single
                  // document position; the nearest identified ancestor is tried.
                }
              }
              if (selectedBlock) break;
              candidate = candidate.parentElement?.closest<HTMLElement>('[data-id]') ?? null;
            }
            return false;
          },
        },
        handleTextInput: (...args) =>
          inlineShortcut.current?.(...args) || extensionShortcut.current?.(...args) || false,
        handlePaste: (view, event) => {
          const files = Array.from(event.clipboardData?.files ?? []);
          if (!files.length) {
            const current = renderedEditor.current;
            if (
              !extensionPaste.current ||
              !view.editable ||
              !current ||
              !mediaAdmission.current() ||
              current.view !== view ||
              !view.state.schema.nodes.extensionInline ||
              event.clipboardData?.getData('text/html')
            )
              return false;
            const input = extensionPaste.current(event.clipboardData?.getData('text/plain') ?? '');
            return input ? insertExtension(current, input, mediaAdmission.current) : false;
          }
          if (view.editable) {
            if (!view.state.schema.nodes.image || !latest.current.upload || !uploads.current)
              rejectContent('structuredPaste');
            else uploads.current.add(files, view.state.selection.from);
          }
          return true;
        },
        handleDrop: (view, event, _slice, moved) => {
          const files = Array.from(event.dataTransfer?.files ?? []);
          if (moved || !files.length) return false;
          const position =
            view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? view.state.selection.from;
          if (view.editable) {
            if (!view.state.schema.nodes.image || !latest.current.upload || !uploads.current)
              rejectContent('structuredPaste');
            else uploads.current.add(files, position);
          }
          return true;
        },
      },
      onTransaction: ({ transaction, appendedTransactions }) => {
        recordTextReplayBatch(transaction, appendedTransactions);
        if (transaction.getMeta(editorContentRejected)) rejectContent();
      },
      onUpdate: ({ editor: current, transaction, appendedTransactions }) => {
        scheduleRef.current(current);
        const observe = latest.current.onEditPosition;
        if (
          !observe ||
          !mounted.current ||
          current !== renderedEditor.current ||
          current.isDestroyed ||
          !editableRef.current ||
          !current.isEditable
        )
          return;
        const position = editedBlockPosition(current.state, transaction, appendedTransactions);
        if (position) observe(position);
      },
      onBlur: ({ editor: current }) => {
        if (!mounted.current || renderedEditor.current !== current || current.isDestroyed) return;
        flushRef.current(current);
        latest.current.onBlur?.();
      },
      onFocus: ({ editor: current }) => {
        if (mounted.current && renderedEditor.current === current && !current.isDestroyed) latest.current.onFocus?.();
      },
    },
    [value.profile, maxLength],
  );
  renderedEditor.current = editor;
  const mediaEpoch = documentEpoch.current;
  const mediaVisit = useMemo(
    () => ({ editor, epoch: mediaEpoch, source: mediaVisitKey }),
    [editor, mediaEpoch, mediaVisitKey],
  );
  mediaPorts.current.visit = mediaVisit;

  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed) return;
    setEditorInputSettings(editor, {
      markdownShortcuts: resolvedPreferences.markdownShortcuts,
      autoLink: resolvedPreferences.autoLink,
      paste: resolvedPreferences.pasteMode,
    });
    setEditorCommandPreferences(editor, resolvedPreferences);
  }, [editor, resolvedPreferences]);

  const schemaMatchesProfile = editor !== null && Boolean(editor.schema.nodes.image) === (value.profile === 'blocks');
  const previousControlled = controlled.current;
  const renderedProfileChanged = previousControlled.profile !== value.profile;
  const renderedIncomingChanged = previousControlled.key !== controlledKey || renderedProfileChanged;
  const renderedEcho = !renderedProfileChanged && emittedKey.current === controlledKey;
  let renderedSameAsEditor = false;
  if (renderedIncomingChanged && !renderedProfileChanged && schemaMatchesProfile && editor) {
    try {
      renderedSameAsEditor = snapshotKey(editorSnapshot(editor.state.doc, value.profile)) === controlledKey;
    } catch {
      renderedSameAsEditor = false;
    }
  }
  const renderedExternalReplacement =
    renderedIncomingChanged && (renderedProfileChanged || (!renderedEcho && !renderedSameAsEditor));
  const renderedEditorReplacement = syncedEditor.current !== null && syncedEditor.current !== editor;
  const currentMentionGeneration = mentionSourceState.current.generation;

  const ownsVisit = useCallback(
    (
      owner: number,
      ownerProfile: DocumentSnapshot['profile'],
      ownerMentionGeneration: number,
      target: TiptapEditor | null,
      expectedEditable = true,
    ) =>
      mounted.current &&
      !renderedExternalReplacement &&
      !renderedEditorReplacement &&
      owner === visitRef.current &&
      ownerProfile === renderedProfile.current &&
      ownerMentionGeneration === mentionSourceState.current.generation &&
      ownerMentionGeneration === committedMentionGeneration.current &&
      target !== null &&
      target === renderedEditor.current &&
      editableRef.current === expectedEditable &&
      schemaMatchesProfile &&
      !target.isDestroyed &&
      target.isEditable === expectedEditable,
    [renderedEditorReplacement, renderedExternalReplacement, schemaMatchesProfile],
  );
  const isCurrent = useCallback(
    () => ownsVisit(visit, value.profile, currentMentionGeneration, editor),
    [currentMentionGeneration, editor, ownsVisit, value.profile, visit],
  );
  const flushSnapshot = useCallback(() => {
    if (!editor || !isCurrent() || editor.view.composing) return false;
    flushRef.current(editor);
    return isCurrent() && lastPublishedDoc.current === editor.state.doc;
  }, [editor, isCurrent]);
  useImperativeHandle(flushSnapshotRef, () => flushSnapshot, [flushSnapshot]);
  useImperativeHandle(
    editPositionRef,
    () => (position) => editor !== null && isCurrent() && revealEditPosition(editor, position),
    [editor, isCurrent],
  );
  const reviewedEditor = useCallback(
    (reviewed: DocumentSnapshot) =>
      editor &&
      isCurrent() &&
      reviewed === value &&
      reviewed === renderedValue.current &&
      !editor.view.composing &&
      uploadStatus.current.state === 'ready' &&
      editor.state.doc === lastPublishedDoc.current
        ? editor
        : null,
    [editor, isCurrent, value],
  );
  useImperativeHandle(
    passageRef,
    () => (reviewed) => {
      const editor = reviewedEditor(reviewed);
      return editor ? reviewedPassage(editor.state) : null;
    },
    [reviewedEditor],
  );
  useImperativeHandle(
    passageEditRef,
    () => (reviewed) => {
      const editor = reviewedEditor(reviewed);
      if (!editor) return null;
      return preparePassageEdit(
        editor,
        () => reviewedEditor(reviewed) === editor,
        () => flushRef.current(editor),
      );
    },
    [reviewedEditor],
  );
  const insertBlocks = useCallback(
    (reviewed: DocumentSnapshot, blocks: readonly DocumentNode[], afterBlockId?: string) => {
      const editor = reviewedEditor(reviewed);
      if (!editor || value.profile !== 'blocks' || !blocks.length) return false;

      const { doc, schema, tr } = editor.state;
      try {
        let index = doc.childCount;
        let position = doc.content.size;
        if (afterBlockId !== undefined) {
          index = 0;
          doc.forEach((block, offset, blockIndex) => {
            if (block.attrs.id === afterBlockId) {
              index = blockIndex + 1;
              position = offset + block.nodeSize;
            }
          });
          if (index === 0) return false;
        }
        const fragment = Fragment.fromArray(blocks.map((block) => schema.nodeFromJSON(block)));
        if (!doc.canReplace(index, index, fragment)) return false;
        const transaction = closeHistory(tr.insert(position, fragment));
        editorSnapshot(transaction.doc, value.profile);
        editor.view.dispatch(transaction);
      } catch {
        return false;
      }
      return doc !== editor.state.doc;
    },
    [reviewedEditor, value.profile],
  );
  useImperativeHandle(
    replaceBlockRef,
    () => (reviewed, block) => {
      const editor = reviewedEditor(reviewed);
      const id = block.attrs?.id;
      if (!editor || typeof id !== 'string' || !id) return false;
      const { doc, schema, tr } = editor.state;
      const index = reviewed.doc.content!.findIndex((entry) => entry.attrs?.id === id);
      if (index < 0 || index >= doc.childCount) return false;
      try {
        const before = doc.child(index);
        const after = schema.nodeFromJSON(block);
        if (
          before.attrs.id !== id ||
          !before.eq(schema.nodeFromJSON(reviewed.doc.content![index])) ||
          before.type !== after.type ||
          before.eq(after) ||
          !doc.canReplace(index, index + 1, Fragment.from(after))
        )
          return false;
        let start = 0;
        for (let i = 0; i < index; i++) start += doc.child(i).nodeSize;
        const change = closeHistory(tr.replaceWith(start, start + before.nodeSize, after));
        editorSnapshot(change.doc, reviewed.profile);
        editor.view.dispatch(change);
        if (editor.state.doc === doc) return false;
        editor.view.dispatch(closeHistory(editor.state.tr));
        flushRef.current(editor);
        return lastPublishedDoc.current === editor.state.doc;
      } catch {
        return false;
      }
    },
    [reviewedEditor],
  );
  useImperativeHandle(
    insertLinkRef,
    () => (reviewed, label, href) => {
      const editor = reviewedEditor(reviewed);
      if (!editor || !label || !/^https?:\/\//iu.test(href)) return false;
      const { selection, schema, tr, doc } = editor.state;
      const link = schema.marks.link;
      if (!link || !selection.empty || !selection.$from.parent.type.allowsMarkType(link)) return false;
      try {
        const fragment = Fragment.fromArray([schema.text(label, [link.create({ href })]), schema.text(' ')]);
        const transaction = closeHistory(tr.replaceSelection(new Slice(fragment, 0, 0)));
        editorSnapshot(transaction.doc, reviewed.profile);
        editor.view.dispatch(transaction);
        if (editor.state.doc === doc) return false;
        editor.view.focus();
        return true;
      } catch {
        return false;
      }
    },
    [reviewedEditor],
  );
  useImperativeHandle(appendBlocksRef, () => insertBlocks, [insertBlocks]);
  useImperativeHandle(insertBlocksRef, () => insertBlocks, [insertBlocks]);
  const ownsWorkbench = useCallback(
    () => ownsVisit(visit, value.profile, currentMentionGeneration, editor, !readOnly),
    [currentMentionGeneration, editor, ownsVisit, readOnly, value.profile, visit],
  );
  mediaAdmission.current = () =>
    mounted.current &&
    !renderedExternalReplacement &&
    !renderedEditorReplacement &&
    editor !== null &&
    editor === renderedEditor.current &&
    !editor.isDestroyed &&
    schemaMatchesProfile &&
    renderedProfile.current === value.profile &&
    documentEpoch.current === mediaEpoch &&
    mediaSource.current === mediaVisitKey;
  // ProseMirror clears view.composing before invoking its handler when the incoming
  // event reports isComposing=false. Remember the editor state at the DOM boundary.
  const composingInputs = useMemo(() => new WeakSet<Event>(), []);
  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const view = editor.view;
    const dom = view.dom;
    const rememberComposition = (event: Event) => {
      if (view.composing) composingInputs.add(event);
      else composingInputs.delete(event);
    };
    dom.addEventListener('beforeinput', rememberComposition, true);
    return () => dom.removeEventListener('beforeinput', rememberComposition, true);
  }, [editor, composingInputs]);

  const handleHistoryInput = useCallback(
    (view: EditorView, event: Event): boolean => {
      const input = event as InputEvent;
      const command =
        input.inputType === 'historyUndo' ? undoCommand : input.inputType === 'historyRedo' ? redoCommand : null;
      if (
        !command ||
        event.defaultPrevented ||
        !event.cancelable ||
        input.isComposing ||
        composingInputs.has(event) ||
        !isCurrent() ||
        !editor ||
        view !== editor.view ||
        !view.editable ||
        !view.hasFocus() ||
        view.composing ||
        !view.dom.contains(event.target as Node | null)
      )
        return false;

      if (!command.run(editor, () => undefined)) return false;
      event.preventDefault();
      return true;
    },
    [editor, isCurrent, composingInputs],
  );
  const isCurrentLinkRange = useCallback(
    (range: LinkVisitRange) => {
      const current = linkRangeRef.current;
      return Boolean(
        isCurrent() &&
        current &&
        current.id === range.id &&
        current.visit === range.visit &&
        current.from === range.from &&
        current.to === range.to &&
        current.url === range.url,
      );
    },
    [isCurrent],
  );
  const registerMentionRetirement = useCallback((retirement: MentionRetirement) => {
    mentionRetirement.current = retirement;
    return () => {
      if (mentionRetirement.current === retirement) mentionRetirement.current = null;
    };
  }, []);
  const setOwnedLinkRange = useCallback((range: LinkVisitRange | null) => {
    linkRangeRef.current = range;
    setLinkRange(range);
  }, []);
  const updateLinkUrl = useCallback(
    (range: LinkVisitRange, url: string) => {
      if (!isCurrentLinkRange(range)) return;
      setOwnedLinkRange({ ...range, url });
    },
    [isCurrentLinkRange, setOwnedLinkRange],
  );
  const setOwnedImagePosition = useCallback((position: number | null) => {
    imagePositionRef.current = position;
    setImagePosition(position);
  }, []);
  const retireInlineWork = useCallback(() => {
    const previousVisit = visitRef.current;
    visitRef.current = previousVisit + 1;
    const retirement = mentionRetirement.current;
    mentionRetirement.current = null;
    if (retirement?.visit === previousVisit) retirement.retire();
    mentionHandles.current.clear();
    mentionHandlers.current = idleMentionHandlers;
    slashHandlers.current = idleSlashHandlers;
    setOwnedLinkRange(null);
    setOwnedImagePosition(null);
    setTouchSheetOpen(false);
    setToolbarFocused(false);
    setTableRequest(null);
    setVisit(visitRef.current);
  }, [setOwnedImagePosition, setOwnedLinkRange]);

  const resetUploadState = useCallback((notify: boolean) => {
    const hadState =
      uploadEntriesRef.current.length > 0 || uploadStatus.current.state !== 'ready' || uploadStatus.current.count !== 0;
    uploadEntriesRef.current = [];
    setUploadEntries((entries) => (entries.length ? [] : entries));
    setUploadMessage('');
    if (!hadState) return;
    uploadStatus.current = { state: 'ready', count: 0 };
    if (notify) latest.current.onUploadState?.('ready', 0);
  }, []);

  const retireUploads = useCallback(
    (notify: boolean, restart = false) => {
      const manager = uploads.current;
      uploads.current = null;
      uploadLease.current = null;
      manager?.destroy();
      resetUploadState(notify);
      if (restart) setDocumentRevision((revision) => revision + 1);
    },
    [resetUploadState],
  );

  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      mentionRetirement.current?.retire();
      mentionRetirement.current = null;
      mentionHandlers.current = idleMentionHandlers;
      slashHandlers.current = idleSlashHandlers;
      mentionHandles.current.clear();
      mentionHandleUsage.current.clear();
      linkRangeRef.current = null;
      imagePositionRef.current = null;
      if (timer.current !== null) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    };
  }, []);

  useLayoutEffect(() => {
    currentEditor.current = editor;
    return () => {
      if (currentEditor.current === editor) currentEditor.current = null;
    };
  }, [editor]);

  useLayoutEffect(() => {
    const previous = controlled.current;
    const profileChanged = previous.profile !== value.profile;
    const incomingChanged = previous.key !== controlledKey || profileChanged;
    const editorChanged = syncedEditor.current !== null && syncedEditor.current !== editor;
    syncedEditor.current = editor;
    const wasEditable = lastEditable.current;
    const wasUploadEnabled = lastUploadEnabled.current;
    const wasMentionEnabled = lastMentionEnabled.current;
    lastEditable.current = editable;
    lastUploadEnabled.current = hasUpload;
    lastMentionEnabled.current = hasMention;

    if (editor) {
      editor.setEditable(editable, false);
      editor.setOptions({
        editorProps: {
          ...editor.options.editorProps,
          attributes: {
            ...editorAttributes({
              label,
              ...(lang === undefined ? {} : { lang }),
              ...(dir === undefined ? {} : { dir }),
              disabled,
              readOnly,
            }),
            spellcheck: String(resolvedPreferences.spellcheck),
          },
          transformPastedHTML: sanitizePastedHTML,
          handleDOMEvents: {
            ...editor.options.editorProps.handleDOMEvents,
            beforeinput: handleHistoryInput,
          },
        },
      });
    }

    let externalReplacement = false;
    let echo = false;
    if (incomingChanged) {
      controlled.current = { key: controlledKey, profile: value.profile };
      echo = !profileChanged && emittedKey.current === controlledKey;
      let sameAsEditor = false;
      if (!profileChanged && schemaMatchesProfile && editor) {
        try {
          sameAsEditor = snapshotKey(editorSnapshot(editor.state.doc, value.profile)) === controlledKey;
        } catch {
          sameAsEditor = false;
        }
      }
      externalReplacement = profileChanged || (!echo && !sameAsEditor);
    }

    const lostEditability = wasEditable && !editable;
    const gainedEditability = !wasEditable && editable;
    const lostUploader = wasUploadEnabled && !hasUpload;
    const mentionAvailabilityChanged = wasMentionEnabled !== hasMention;
    if (
      externalReplacement ||
      editorChanged ||
      lostEditability ||
      gainedEditability ||
      lostUploader ||
      mentionAvailabilityChanged
    )
      retireInlineWork();
    committedMentionGeneration.current = mentionSourceState.current.generation;
    if (externalReplacement || editorChanged || lostEditability || lostUploader) {
      if (externalReplacement) {
        emittedKey.current = null;
        documentEpoch.current += 1;
      } else if (incomingChanged && echo) {
        emittedKey.current = null;
      }
      if (externalReplacement || editorChanged) {
        if (timer.current !== null) {
          clearTimeout(timer.current);
          timer.current = null;
        }
      }
      retireUploads(true, externalReplacement && !editorChanged);
      if (lostUploader && !externalReplacement && !editorChanged && !lostEditability) setOwnedImagePosition(null);
      if (externalReplacement) {
        setSnapshotError(false);
        setRejectedContent(null);
        if (schemaMatchesProfile && editor) {
          editor
            .chain()
            .setMeta(resetEditorHistory, true)
            .setContent(normalizedValue.doc as JSONContent, { emitUpdate: false })
            .run();
          lastPublishedDoc.current = editor.state.doc;
          publishedEditor.current = editor;
        } else {
          lastPublishedDoc.current = null;
          publishedEditor.current = null;
        }
      }
    } else if (incomingChanged && echo) {
      emittedKey.current = null;
      if (editor && !editor.isDestroyed) {
        revalidateTextSelection(editor);
        const range = linkRangeRef.current;
        if (range?.visit === visitRef.current && !eligibleLinkRange(editor, range, range.storedMarks))
          setOwnedLinkRange(null);
      }
    } else if (incomingChanged) {
      emittedKey.current = null;
    }

    if (editor && schemaMatchesProfile && publishedEditor.current !== editor) {
      lastPublishedDoc.current = editor.state.doc;
      publishedEditor.current = editor;
    } else if (editor && schemaMatchesProfile && lastPublishedDoc.current === null) {
      lastPublishedDoc.current = editor.state.doc;
      publishedEditor.current = editor;
    }
  }, [
    editor,
    editable,
    hasUpload,
    hasMention,
    label,
    placeholder,
    lang,
    dir,
    disabled,
    readOnly,
    resolvedPreferences.spellcheck,
    handleHistoryInput,
    controlledKey,
    value.profile,
    retireInlineWork,
    retireUploads,
    setOwnedImagePosition,
  ]);

  useLayoutEffect(() => {
    if (!editor) return;
    const mapRange = ({ transaction }: { transaction: Transaction }) => {
      const range = linkRangeRef.current;
      if (renderedEditor.current !== editor || !editableRef.current || editor.isDestroyed) return;
      if (range && range.visit === visitRef.current) {
        const mapped = mapSavedLinkRange(editor, range, transaction);
        if (mapped) setOwnedLinkRange(mapped);
        else setOwnedLinkRange(null);
      }
      const imagePosition = imagePositionRef.current;
      if (transaction.docChanged && imagePosition !== null) {
        const before = transaction.mapping.map(imagePosition, -1);
        const after = transaction.mapping.map(imagePosition, 1);
        setOwnedImagePosition(before === after ? before : null);
      }
    };
    editor.on('transaction', mapRange);
    return () => {
      editor.off('transaction', mapRange);
    };
  }, [editor, setOwnedImagePosition, setOwnedLinkRange]);

  useLayoutEffect(() => {
    if (!editor || !editable || !hasUpload || Boolean(editor.schema.nodes.image) !== (value.profile === 'blocks'))
      return;

    const lease = Symbol('editor upload document');
    const ownerEpoch = documentEpoch.current;
    uploadLease.current = lease;
    const current = () =>
      mounted.current &&
      uploadLease.current === lease &&
      documentEpoch.current === ownerEpoch &&
      mediaSource.current === mediaVisitKey &&
      currentEditor.current === editor &&
      editableRef.current &&
      !editor.isDestroyed &&
      editor.isEditable;
    const manager = editorUploads(
      editor,
      value.profile,
      () => latest.current.upload,
      (state, count, entries) => {
        if (!current()) return;
        uploadEntriesRef.current = entries;
        setUploadEntries(entries);
        if (state === 'pending') setUploadMessage('');
        if (
          uploadStatus.current.state !== state ||
          uploadStatus.current.count !== count ||
          uploadStatus.current.attachments !== entries.length
        ) {
          uploadStatus.current = { state, count, attachments: entries.length };
          latest.current.onUploadState?.(state, count, entries.length);
        }
      },
      () => {
        if (current()) flushRef.current(editor, ownerEpoch);
      },
      (reason) => {
        if (current()) setUploadMessage(labelsRef.current[reason]);
      },
      current,
    );
    uploads.current = manager;
    return () => {
      if (uploadLease.current !== lease) return;
      uploads.current = null;
      uploadLease.current = null;
      manager.destroy();
      resetUploadState(true);
    };
  }, [editor, editable, hasUpload, value.profile, documentRevision, mediaVisitKey, resetUploadState]);

  const focusEditor = useCallback(() => {
    if (isCurrent() && editor && !editor.isDestroyed && editor.isEditable) editor.view.focus();
  }, [editor, isCurrent]);
  const openLink = useCallback(() => {
    if (!isCurrent() || !editor?.schema.marks.link || editor.view.composing) return;
    const target = captureLink(editor, isCurrent);
    if (!target) return;
    setOwnedImagePosition(null);
    setTableRequest(null);
    setOwnedLinkRange({
      ...target,
      id: ++nextLinkId.current,
      visit,
      url: linkHref(editor, target),
    });
  }, [editor, isCurrent, setOwnedImagePosition, setOwnedLinkRange, visit]);
  const openLinkForRange = useCallback(
    (range: LinkRange) => {
      if (
        !isCurrent() ||
        !editor ||
        editor.state.selection.from !== range.from ||
        editor.state.selection.to !== range.to
      )
        return;
      openLink();
    },
    [editor, isCurrent, openLink],
  );
  const closeLink = useCallback(
    (id: number) => {
      if (!isCurrent()) return;
      const current = linkRangeRef.current;
      if (current?.id !== id) return;
      setOwnedLinkRange(null);
    },
    [isCurrent, setOwnedLinkRange],
  );
  const isCurrentImagePosition = useCallback(
    (position: number) => isCurrent() && imagePositionRef.current === position,
    [isCurrent],
  );
  const openImage = useCallback(() => {
    if (
      !isCurrent() ||
      !editor ||
      editor.isDestroyed ||
      !editor.isEditable ||
      editor.view.composing ||
      !latest.current.upload
    )
      return;
    setOwnedLinkRange(null);
    setTableRequest(null);
    setOwnedImagePosition(editor.state.selection.from);
  }, [editor, isCurrent, setOwnedImagePosition, setOwnedLinkRange]);
  const openTable = useCallback(
    (slash?: SlashRange) => {
      if (!isCurrent() || !editor || !canInsertSizedTable(editor)) return;
      setOwnedLinkRange(null);
      setOwnedImagePosition(null);
      setTableRequest({
        id: ++nextTableId.current,
        doc: editor.state.doc,
        selection: editor.state.selection,
        ...(slash ? { slash } : {}),
      });
    },
    [editor, isCurrent, setOwnedImagePosition, setOwnedLinkRange],
  );

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (
        !event.currentTarget.contains(event.target as Node) ||
        (event.target instanceof Element && event.target.closest('[data-editor-extension-host]')) ||
        event.nativeEvent.isComposing ||
        event.nativeEvent.keyCode === 229 ||
        ['Process', 'Dead'].includes(event.key) ||
        event.getModifierState('AltGraph')
      )
        return;
      if (!ownsWorkbench()) return;
      latest.current.onKeyDown?.(event);
      if (event.defaultPrevented || !ownsWorkbench()) return;
      const modifier = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
      if (editor?.view.hasFocus() && !editor.view.composing && workbench.current?.handleShortcut(event.nativeEvent)) {
        event.preventDefault();
        return;
      }
      if (editable && editor && event.altKey && event.key === 'F10') {
        const container = menuContainer.current;
        const toolbars = ['editor-table-controls', 'editor-selection-menu', 'editor-touch-bar'];
        const entry = toolbars
          .flatMap((slot) => {
            const toolbar = (slot === 'editor-touch-bar' && toolbarHost ? toolbarHost : container)?.querySelector(
              `[data-slot="${slot}"]`,
            );
            return toolbar
              ? [
                  ...toolbar.querySelectorAll<HTMLButtonElement>(
                    'button:not([disabled])[tabindex="0"], button:not([disabled]):not([tabindex])',
                  ),
                ]
              : [];
          })
          .find((button) => button.getClientRects().length > 0);
        const target =
          entry ??
          container?.querySelector<HTMLButtonElement>('[data-reply-formatting]') ??
          (toolbarHost ?? container)?.querySelector<HTMLButtonElement>('[data-editor-commands]');
        if (target) {
          event.preventDefault();
          target.focus();
          return;
        }
      }
      if (editable && editor?.view.hasFocus() && modifier && event.key.toLowerCase() === 's' && latest.current.onSave) {
        event.preventDefault();
        if (flushSnapshot()) latest.current.onSave?.();
      }
    },
    [editor, editable, flushSnapshot, ownsWorkbench, toolbarHost],
  );

  const handleCompositionEnd = useCallback(() => {
    const current = editor;
    if (!current || !isCurrent()) return;
    requestAnimationFrame(() => {
      if (isCurrent() && !current.isDestroyed && !current.view.composing) scheduleRef.current(current);
    });
  }, [editor, isCurrent]);

  const coarsePointer = useCoarsePointer();
  useLayoutEffect(() => {
    if (editor && !editor.isDestroyed) refreshEditorMediaViews(editor);
  }, [editor, renderImage, renderMedia, renderVideo, renderExtension, resolvedLabels, mediaVisit]);
  const editorFocused = useEditorFocus(editor);
  const showPrimaryToolbar = editable && toolbarMode !== 'hidden' && (toolbarMode !== 'floating' || coarsePointer);
  const touchBarDocked =
    !reply?.docked && showPrimaryToolbar && coarsePointer && (editorFocused || toolbarFocused || touchSheetOpen);
  const extensions = useExtensionActions();
  const extensionTools =
    editor && editable && renderExtensionTools && value.profile === 'blocks' ? (
      <ExtensionTools
        key={`${visit}-${mediaRevision.current}`}
        editor={editor}
        isCurrent={isCurrent}
        render={renderExtensionTools}
        {...(extensionShortcuts ? { shortcuts: extensionShortcuts } : {})}
        handleShortcut={extensionShortcut}
      />
    ) : null;
  const inlineMenu =
    editor && editable && inlineQuery && value.profile === 'blocks' ? (
      <EditorInlineQuery
        key={visit}
        editor={editor}
        options={inlineQuery}
        isCurrent={isCurrent}
        shortcut={inlineShortcut}
      />
    ) : null;
  const imageControl =
    simpleReply && editor && editable && upload && availableCommands([imageCommand], editor).length > 0 ? (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="ui-touch-target"
        title={resolvedLabels.image}
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => runEditorCommand(imageCommand, editor, openLink, openImage, isCurrent)}
      >
        <ImageIcon aria-hidden="true" />
        <span className="sr-only">{resolvedLabels.image}</span>
      </Button>
    ) : null;

  const bottomToolbar = toolbarPlacement === 'bottom' && !toolbarHost && !reply;
  const hideKeyboard = touchBarDocked ? (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-11 shrink-0"
      title={resolvedLabels.hideKeyboard}
      aria-label={resolvedLabels.hideKeyboard}
      onClick={(event) => {
        if (!editor || !isCurrent() || editor.view.composing) return;
        event.currentTarget.blur();
        setToolbarFocused(false);
        editor.commands.blur();
      }}
    >
      <ChevronDown aria-hidden />
    </Button>
  ) : null;
  const primaryToolbar =
    editor && showPrimaryToolbar
      ? (moves: readonly EditorProductCommand[]) => (
          <EditorTouchBar
            key={`touch-${visit}`}
            moves={moves}
            extensions={extensions.actions}
            editor={editor}
            labels={resolvedLabels}
            onLink={openLink}
            onImage={openImage}
            onTable={openTable}
            upload={hasUpload}
            docked={touchBarDocked && !simpleReply}
            preset={selectedPreset}
            coarsePointer={coarsePointer}
            embedded={bottomToolbar}
            quickReply={simpleReply}
            dockingHost={toolbarHost}
            onSheetOpenChange={(open) => {
              if (isCurrent()) setTouchSheetOpen(open && touchBarDocked);
            }}
            isCurrent={isCurrent}
          />
        )
      : null;

  function changeReplyMode(mode: ReplyEditorMode) {
    if (!reply || !isCurrent() || !editor || editor.view.composing) return;
    reply.onModeChange(mode);
    focusEditor();
  }

  const replyToggle =
    reply && editor && (!simpleReply || !reply.docked) ? (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="ui-control-sm my-1 max-w-[40%] text-muted-foreground whitespace-normal pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        aria-label={simpleReply ? reply.fullEditor : reply.quickReply}
        title={simpleReply ? reply.fullEditor : reply.quickReply}
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => changeReplyMode(simpleReply ? 'full' : 'quick')}
      >
        {simpleReply ? <Maximize2 aria-hidden /> : <Minimize2 aria-hidden />}
        <span className="hidden @min-[32rem]/reply:inline @min-[54rem]/utilities:inline">
          {simpleReply ? reply.fullEditor : reply.quickReply}
        </span>
      </Button>
    ) : null;

  const controls =
    editor && (editable || readOnly) ? (
      <EditorWorkbench
        key={`workbench-${visit}-${editable}`}
        ref={workbench}
        primaryToolbar={simpleReply ? null : primaryToolbar}
        toolbarStart={toolbarStart}
        toolbarEnd={reply ? replyToggle : toolbarEnd}
        bottomToolbar={bottomToolbar}
        hideKeyboard={!simpleReply && hideKeyboard}
        onFocusChange={(focused) => setToolbarFocused(focused && touchBarDocked)}
        extensions={extensions.actions}
        adjacentMoves={adjacentMoves}
        docked={touchBarDocked && !toolbarHost && !simpleReply}
        editor={editor}
        profile={value.profile}
        labels={resolvedLabels}
        {...(workbenchLabels ? { workbenchLabels } : {})}
        {...(emojiPicker ? { emojiPicker } : {})}
        preferences={preferenceValue}
        resolvedPreferences={resolvedPreferences}
        onPreferencesChange={changePreferences}
        {...(preferencesPanelValue ? { preferencesPanelValue } : {})}
        upload={hasUpload}
        onLink={openLink}
        onImage={openImage}
        onTable={openTable}
        isCurrent={ownsWorkbench}
        inspection={inspection}
        outlineWordTarget={outlineWordTarget}
        outlineSections={outlineSections}
        preset={selectedPreset}
        readOnly={readOnly}
        onInvalidContent={rejectContent}
        toolsCollapsed={simpleReply}
        toolbarHidden={toolbarMode === 'hidden'}
        preferencesPanel={{
          scope: preferencesScope,
          ...(preferencesScopes ? { availableScopes: preferencesScopes } : {}),
          ...(onPreferencesScopeChange
            ? {
                onScopeChange: (scope) => {
                  if (isCurrent()) onPreferencesScopeChange(scope);
                },
              }
            : {}),
          ...(preferencesStatus ? { status: preferencesStatus } : {}),
          ...(preferencesDisabled === undefined ? {} : { disabled: preferencesDisabled }),
          ...(onPreferencesRetry
            ? {
                onRetry: () => {
                  if (isCurrent()) onPreferencesRetry();
                },
              }
            : {}),
          ...(onPreferencesReload
            ? {
                onReload: () => {
                  if (isCurrent()) onPreferencesReload();
                },
              }
            : {}),
          ...(preferencesLabels ? { labels: preferencesLabels } : {}),
        }}
      />
    ) : null;

  return (
    <div
      ref={menuContainer}
      data-slot="rich-text-editor"
      data-editor-preset={selectedPreset}
      data-toolbar-placement={bottomToolbar ? 'bottom' : undefined}
      data-reply-mode={reply?.mode}
      className={cn(
        'rezics-editor relative min-w-0',
        reply && 'rounded-2xl border border-border bg-background',
        className,
      )}
      style={
        {
          '--editor-typeface':
            resolvedPreferences.typeface === 'serif'
              ? 'var(--font-work-serif)'
              : resolvedPreferences.typeface === 'mono'
                ? 'var(--font-code)'
                : resolvedPreferences.typeface === 'custom' && resolvedPreferences.customFont
                  ? resolvedPreferences.customFont
                  : 'var(--font-interface)',
          '--editor-text-size': `${resolvedPreferences.textSize}px`,
          '--editor-line-spacing': resolvedPreferences.lineSpacing,
          '--editor-writing-width': `${resolvedPreferences.writingWidth}ch`,
        } as CSSProperties
      }
    >
      {toolbarHost && controls ? createPortal(controls, toolbarHost) : !bottomToolbar && controls}
      {editor && editable && toolbarMode !== 'hidden' ? (
        <TableControls
          key={`table-${visit}`}
          editor={editor}
          container={menuContainer}
          labels={resolvedLabels}
          labelOverrides={{ ...labels, ...tableLabels }}
          isCurrent={isCurrent}
        />
      ) : null}
      {reply?.docked && simpleReply ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ui-touch-target absolute end-1 top-1 z-10 text-muted-foreground"
          aria-label={reply.fullEditor}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => changeReplyMode('full')}
        >
          <Maximize2 aria-hidden />
        </Button>
      ) : null}
      <ExtensionActions.Provider value={extensions.register}>
        {extensionTools || inlineMenu ? (
          <div className="flex min-w-0 flex-wrap items-center gap-1 empty:hidden">
            {inlineMenu}
            {extensionTools}
          </div>
        ) : null}
        {editor && editable && value.profile === 'blocks' && glossaryPaste ? (
          <EditorGlossaryPasteControl
            key={`glossary-paste-${visit}`}
            editor={editor}
            labels={glossaryPaste.labels}
            disabled={glossaryPaste.disabled ?? false}
            isCurrent={isCurrent}
          />
        ) : null}
      </ExtensionActions.Provider>
      <EditorSurface
        editor={editor}
        label={label}
        {...(lang === undefined ? {} : { lang })}
        {...(dir === undefined ? {} : { dir })}
        compact={selectedPreset === 'compact' || (!reply && compact)}
        {...(reply || bottomToolbar ? { className: 'rounded-2xl border-0 bg-transparent' } : {})}
        disabled={disabled}
        readOnly={readOnly}
        onKeyDownCapture={handleKeyDown}
        onCompositionEnd={handleCompositionEnd}
      />
      {bottomToolbar && controls}
      {reply ? (
        <>
          <div
            className={cn(
              'flex min-w-0 flex-wrap items-center gap-1 px-2 pb-2',
              uploadEntries.length > 0 && 'items-start',
              reply.docked && 'sticky bottom-0 z-10 rounded-b-2xl bg-background',
            )}
          >
            {reply.deliveryContext ? <div className="min-w-0 basis-full">{reply.deliveryContext}</div> : null}
            {imageControl}
            {simpleReply ? (
              <Popover
                open={reply.mode === 'formatting'}
                onOpenChange={(open, details) => {
                  if (!isCurrent() || !editor || editor.view.composing) return;
                  if (open) changeReplyMode('formatting');
                  else if (details.reason !== 'focus-out') reply.onModeChange('quick');
                }}
              >
                <PopoverTrigger
                  render={<Button variant="ghost" size="icon" className="ui-touch-target" />}
                  data-reply-formatting
                  title={resolvedLabels.formatting}
                  aria-label={resolvedLabels.formatting}
                  onPointerDown={(event) => event.preventDefault()}
                >
                  <span aria-hidden className="text-base font-semibold">
                    Aa
                  </span>
                </PopoverTrigger>
                <LocalPopoverContent
                  container={menuContainer}
                  anchor={menuContainer}
                  side="top"
                  aria-label={resolvedLabels.formatting}
                  className="w-[min(32rem,calc(100vw-2rem))] p-0"
                  initialFocus={false}
                  finalFocus={false}
                >
                  <div className="@container/reply flex min-w-0 items-center gap-1 pe-1">
                    <div className="min-w-0 flex-1">{primaryToolbar?.([])}</div>
                    {replyToggle}
                    {hideKeyboard}
                  </div>
                </LocalPopoverContent>
              </Popover>
            ) : null}
            <div
              className={cn(
                'ms-auto flex min-w-0 flex-wrap items-center justify-end gap-1',
                uploadEntries.length > 0 && 'flex-1',
              )}
            >
              {actions}
            </div>
          </div>
        </>
      ) : !readOnly && actions ? (
        <div className="mt-3 flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 overflow-x-auto sm:justify-end">
          {actions}
        </div>
      ) : null}
      {editor && editable ? (
        <>
          {isCurrent() && tableRequest ? (
            <TableInsert
              key={`table-insert-${visit}-${tableRequest.id}`}
              editor={editor}
              labels={resolvedLabels}
              target={tableRequest}
              isCurrent={isCurrent}
              onClose={() => setTableRequest((current) => (current?.id === tableRequest.id ? null : current))}
            />
          ) : null}
          {isCurrent() && upload && editor.schema.nodes.image && imagePosition !== null ? (
            <ImageInsert
              key={`image-${visit}`}
              editor={editor}
              position={imagePosition}
              labels={resolvedLabels}
              isCurrent={isCurrent}
              isPositionCurrent={isCurrentImagePosition}
              onInsert={(files, position, alt) => {
                if (isCurrentImagePosition(position)) uploads.current?.add(files, position, alt);
              }}
              onClose={() => {
                if (imagePosition !== null && isCurrentImagePosition(imagePosition)) setOwnedImagePosition(null);
              }}
            />
          ) : null}
          {lookupMention && isCurrent() ? (
            <MentionMenu
              key={`mention-${visit}`}
              editor={editor}
              focused={editorFocused}
              source={lookupMention}
              handlers={mentionHandlers}
              handles={mentionHandles}
              labels={resolvedLabels}
              visit={visit}
              isCurrent={isCurrent}
              registerRetirement={registerMentionRetirement}
            />
          ) : null}
          <SlashMenu
            key={`slash-${visit}`}
            editor={editor}
            labels={resolvedLabels}
            upload={hasUpload}
            focused={editorFocused}
            handlers={slashHandlers}
            onLink={openLink}
            onImage={openImage}
            onTable={openTable}
            visit={visit}
            isCurrent={isCurrent}
          />
          {!linkRange && toolbarMode !== 'fixed' && toolbarMode !== 'hidden' && !touchBarDocked ? (
            <SelectionMenu
              key={`selection-${visit}`}
              editor={editor}
              labels={resolvedLabels}
              onLink={openLink}
              container={menuContainer}
              contextCommands={() => workbench.current?.selectionCommands() ?? []}
              isCurrent={isCurrent}
              focusEditor={focusEditor}
            />
          ) : null}
          <LinkMenu
            key={`link-${visit}`}
            editor={editor}
            labels={resolvedLabels}
            range={linkRange}
            onEdit={openLinkForRange}
            onClose={() => {
              if (linkRange) closeLink(linkRange.id);
            }}
            container={menuContainer}
            isCurrent={isCurrent}
            isRangeCurrent={isCurrentLinkRange}
            onUrlChange={updateLinkUrl}
            focusEditor={focusEditor}
          />
        </>
      ) : null}
      {uploadEntries.length ? (
        <div className="mt-2 grid gap-2">
          {uploadEntries.map((entry) => {
            const canUseEntry = () => isCurrent() && uploadEntriesRef.current.includes(entry);
            const controls: UploadAttachmentActions = {
              retry: () => {
                if (canUseEntry()) uploads.current?.retry(entry.id);
              },
              dismiss: () => {
                if (canUseEntry()) uploads.current?.dismiss(entry.id);
              },
              replace: (file) => {
                if (canUseEntry()) uploads.current?.replace(entry.id, file);
              },
            };
            const location = (
              <EditorUploadLocation
                label={resolvedLabels.uploadLocation}
                editable={editable}
                onLocate={() => {
                  if (!editor || !canUseEntry() || editor.view.composing) return;
                  const { doc } = editor.state;
                  const position = Math.min(doc.content.size, Math.max(0, entry.tracked.get()));
                  editor.view.dispatch(
                    editor.state.tr.setSelection(TextSelection.near(doc.resolve(position))).scrollIntoView(),
                  );
                  editor.view.focus();
                }}
              />
            );
            return renderUpload ? (
              <div key={entry.id}>{renderUpload(entry, controls, location)}</div>
            ) : (
              <EditorUploadControls
                key={entry.id}
                entry={entry}
                labels={resolvedLabels}
                editable={editable}
                actions={controls}
                onReturn={() => {
                  if (canUseEntry() && entry.phase === 'failed') focusEditor();
                }}
                location={location}
              />
            );
          })}
        </div>
      ) : null}
      {uploadMessage ? (
        <p role="status" aria-label={resolvedLabels.image}>
          {uploadMessage}
        </p>
      ) : null}
      {snapshotError ? (
        <p role="alert" className="mt-2 text-sm text-foreground">
          {rejectedContent === 'structuredPaste'
            ? (resolvedLabels.structuredPasteRejected ?? resolvedLabels.documentError)
            : resolvedLabels.documentError}
        </p>
      ) : null}
    </div>
  );
}
