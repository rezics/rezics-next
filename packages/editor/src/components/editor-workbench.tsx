'use client';

import type { DocumentProfile } from '@rezics/document';
import { cn } from '@rezics/ui/utils';
import { LocalPopoverContent } from '@rezics/ui/local-popover-content';
import { Popover, PopoverTrigger } from '@rezics/ui/menu-triggers';
import { Button } from '@rezics/ui/shadcn/button';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import type { Editor } from '@tiptap/core';
import {
  Plus,
  FilePlus2,
  Search,
  ChevronDown,
  ListTree,
  Settings2,
  Ellipsis,
  Command as CommandIcon,
} from 'lucide-react';
import { useCallback, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import {
  defaultEditorKeyboardBindings,
  editorCommandIds,
  type EditorPreferenceCommand,
  type EditorPreferences,
  type ResolvedEditorPreferences,
} from '../preferences.ts';
import {
  availableCommands,
  blockCommands,
  markCommands,
  horizontalRuleCommand,
  tableCommand,
  imageCommand,
  undoCommand,
  redoCommand,
  useCommandState,
} from './editor-commands.ts';
import { editorCommandLabel, type RichTextEditorLabels } from './editor-labels.ts';
import { EditorCommandPalette, type EditorProductCommand } from './editor-command-palette.tsx';
import { editorShortcutMatches, orderedEditorCommands } from './editor-command-preferences.ts';
import { EditorFind, type EditorFindHandle, type EditorFindIntent } from './editor-find.tsx';
import {
  EditorEmojiPickerButton,
  useEditorEmojiPicker,
  type EditorEmojiPickerOptions,
} from './editor-emoji-picker.tsx';
import { SectionTools, type SectionLabels } from './editor-sections.tsx';
import { EditorOutline, type EditorOutlineWordTarget } from './editor-outline.tsx';
import {
  revealAfterMove,
  BlockActions,
  blockActionNames,
  isAdjacentMove,
  type ListMoveLabels,
} from './editor-block-actions.tsx';
import { DomainTextControls } from './editor-domain-controls.tsx';
import { AuthorFormattingControls } from './editor-formatting-controls.tsx';
import { EditorMediaControls } from './editor-image.tsx';
import { EditorPreferencesPanel, type EditorPreferencesPanelProps } from './editor-preferences.tsx';
import type { ExtensionAction } from './editor-extension-action.tsx';
import type { EditorBehaviorAction } from './editor-behavior-actions.ts';
import { BlockMenu } from './editor-upstream/reactjs-tiptap-editor/block-menu.tsx';
import { ActionButton } from './editor-upstream/reactjs-tiptap-editor/action-button.tsx';
import { TooltipProvider } from '@rezics/ui/shadcn/tooltip';
import { useEditorState } from '@tiptap/react';
import { isInTable } from '@tiptap/pm/tables';
import { canInsertSizedTable, tableCommands, runTableCommand, type TableCommandName } from './editor-table-commands.ts';
import { tableControlLabels } from './editor-upstream/reactjs-tiptap-editor/table-labels.ts';
import { MarkdownDialog } from './editor-markdown-dialog.tsx';
import { prepareMarkdownInsertion } from './editor-markdown-insertion.ts';
import { returnFocus } from './editor-menu-helpers.ts';
import { editorSourceLabels, editorWorkbenchLabels, type EditorWorkbenchLabels } from './editor-workbench-labels.ts';
import { productControlLabels } from './editor-upstream/reactjs-tiptap-editor/control-labels.ts';
import { EditorBlockSourceControl } from './editor-block-source-control.tsx';

// Size labels against the space left after More tools. Long translations can wrap as whole controls.
const inlineUtilityButton =
  'size-9 px-0 @min-[40rem]/editor-actions:w-auto @min-[40rem]/editor-actions:gap-1 @min-[40rem]/editor-actions:px-1 @min-[44rem]/editor-actions:gap-1.5 @min-[44rem]/editor-actions:px-2';
const inlineUtilityLabel = 'hidden @min-[40rem]/editor-actions:inline';

export type EditorPreset = 'writing' | 'knowledge' | 'compact';
export const editorPresetPreferences: Readonly<Record<EditorPreset, EditorPreferences>> = {
  writing: {
    commandOrder: ['paragraph', 'heading1', 'heading2', 'bold', 'italic', 'link', 'ruby', 'footnote', 'find'],
  },
  knowledge: { commandOrder: ['paragraph', 'heading1', 'table', 'taskList', 'bulletList', 'codeBlock', 'link'] },
  compact: { commandOrder: ['bold', 'italic', 'link', 'bulletList', 'orderedList'] },
};

export type EditorWorkbenchHandle = {
  handleShortcut: (event: KeyboardEvent) => boolean;
  selectionCommands: () => readonly EditorProductCommand[];
};

type Props = {
  editor: Editor;
  toolbarStart?: ReactNode;
  toolbarEnd?: ReactNode;
  bottomToolbar: boolean;
  hideKeyboard: ReactNode;
  onFocusChange: (focused: boolean) => void;
  extensions: readonly ExtensionAction[];
  primaryToolbar: ((moves: readonly EditorProductCommand[]) => ReactNode) | null;
  adjacentMoves?: ListMoveLabels | undefined;
  docked: boolean;
  profile: DocumentProfile;
  labels: RichTextEditorLabels;
  workbenchLabels?: Partial<EditorWorkbenchLabels>;
  emojiPicker?: EditorEmojiPickerOptions;
  preferences: EditorPreferences;
  preferencesPanelValue?: EditorPreferences;
  resolvedPreferences: ResolvedEditorPreferences;
  onPreferencesChange: (value: EditorPreferences) => void;
  preferencesPanel?: Omit<EditorPreferencesPanelProps, 'value' | 'onChange' | 'commands'>;
  isCurrent: () => boolean;
  upload: boolean;
  onLink: () => void;
  onImage: () => void;
  onTable: () => void;
  inspection?: ReactNode;
  outlineSections?: SectionLabels | undefined;
  outlineWordTarget?: EditorOutlineWordTarget | undefined;
  preset?: EditorPreset;
  onInvalidContent?: () => void;
  toolsCollapsed?: boolean;
  toolbarHidden?: boolean;
  readOnly?: boolean;
  ref?: Ref<EditorWorkbenchHandle>;
};

const preferenceCommandIds = new Set<string>(editorCommandIds);
const selectionCommandIds = new Set([
  'ruby',
  'footnote',
  'language',
  'textStyle',
  'textEmphasis',
  'moveBlocksTo',
  ...blockActionNames,
]);

/** Tools subscribe locally; the editor root never renders on ordinary document transactions. */
export function EditorWorkbench({
  editor,
  primaryToolbar,
  toolbarStart,
  toolbarEnd,
  bottomToolbar,
  hideKeyboard,
  onFocusChange,
  extensions,
  adjacentMoves,
  docked,
  profile,
  labels,
  workbenchLabels,
  emojiPicker,
  preferences,
  preferencesPanelValue,
  resolvedPreferences,
  onPreferencesChange,
  preferencesPanel,
  isCurrent,
  upload,
  onLink,
  onImage,
  onTable,
  inspection,
  outlineSections,
  outlineWordTarget,
  preset = 'writing',
  onInvalidContent,
  toolsCollapsed = false,
  toolbarHidden = false,
  readOnly = false,
  ref,
}: Props) {
  const text = useMemo(
    () => ({ ...editorWorkbenchLabels, ...editorSourceLabels, ...workbenchLabels }),
    [workbenchLabels],
  );
  const emoji = useEditorEmojiPicker(editor, isCurrent, text.close, emojiPicker, onInvalidContent);
  const [findIntent, setFindIntent] = useState<EditorFindIntent | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const tools = useRef<HTMLDivElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const morePanel = useRef<HTMLDivElement>(null);
  const showMore = !toolbarHidden && (preset !== 'compact' || !!primaryToolbar);
  const canInsertMarkdown = showMore && !readOnly && profile === 'blocks';
  const [markdown, setMarkdown] = useState<ReturnType<typeof prepareMarkdownInsertion>>();
  const openMarkdown = useCallback(() => {
    if (!canInsertMarkdown || !isCurrent() || editor.view.composing) return false;
    setMarkdown(prepareMarkdownInsertion(editor, isCurrent));
    return true;
  }, [canInsertMarkdown, editor, isCurrent]);
  const foldUtilities = Boolean(primaryToolbar) && showMore && !readOnly;
  const foldAll = foldUtilities && bottomToolbar;
  const hostTools = extensions.filter((action) => action.group === 'tools');
  // Floating and hidden formatting still need an insertion point for document-specific pickers.
  const standalone = !primaryToolbar && !toolsCollapsed && !readOnly;
  const inserts = standalone ? extensions.filter((action) => action.group === 'insert') : [];
  const images = standalone && upload ? availableCommands([imageCommand], editor) : [];
  const insertLabel = labels.blockInsert ?? productControlLabels.blockInsert;
  const moreLabel = labels.moreTools ?? productControlLabels.moreTools;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [outlineOverride, setOutlineOverride] = useState<boolean>();
  const outlineOpen = outlineOverride ?? resolvedPreferences.outline;
  const [domainActions, setDomainActions] = useState<readonly EditorBehaviorAction[]>([]);
  const [blockActions, setBlockActions] = useState<readonly EditorBehaviorAction[]>([]);
  const [formattingActions, setFormattingActions] = useState<readonly EditorBehaviorAction[]>([]);
  const [mediaActions, setMediaActions] = useState<readonly EditorBehaviorAction[]>([]);
  const acceptDomainActions = useCallback((actions: readonly EditorBehaviorAction[]) => setDomainActions(actions), []);
  const acceptBlockActions = useCallback((actions: readonly EditorBehaviorAction[]) => setBlockActions(actions), []);
  const acceptFormattingActions = useCallback(
    (actions: readonly EditorBehaviorAction[]) => setFormattingActions(actions),
    [],
  );
  const acceptMediaActions = useCallback((actions: readonly EditorBehaviorAction[]) => setMediaActions(actions), []);
  const find = useRef<EditorFindHandle>(null);
  const lastFindQuery = useRef('');
  const openFind = useCallback((intent: EditorFindIntent) => {
    setMoreOpen(false);
    if (find.current) return find.current.activate(intent);
    setFindIntent(intent);
    return true;
  }, []);
  const state = useCommandState(editor);
  const tableAvailability = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current.isEditable || !isInTable(current.state)) return null;
      return Object.fromEntries(
        Object.entries(tableCommands).map(([name, command]) => [name, command(current.state)]),
      ) as Record<TableCommandName, boolean>;
    },
  });
  const commands = useMemo((): EditorProductCommand[] => {
    const navigation: EditorProductCommand[] = [
      { id: 'find', afterPaletteClose: true, label: text.find, run: () => openFind('find') },
      { id: 'findNext', afterPaletteClose: true, label: text.nextMatch, run: () => openFind('next') },
      { id: 'findPrevious', afterPaletteClose: true, label: text.previousMatch, run: () => openFind('previous') },
    ];
    if (readOnly) return navigation;
    const core = availableCommands(
      [
        ...markCommands,
        ...blockCommands,
        horizontalRuleCommand,
        tableCommand,
        ...(upload ? [imageCommand] : []),
        undoCommand,
        redoCommand,
      ],
      editor,
      true,
    ).map((command): EditorProductCommand => ({
      id: command.id,
      label: editorCommandLabel(labels, command.label),
      ...(command.keywords ? { keywords: command.keywords } : {}),
      disabled:
        (command.id === 'undo' && !state.canUndo) ||
        (command.id === 'redo' && !state.canRedo) ||
        (command.id === 'table' && !canInsertSizedTable(editor)),
      afterPaletteClose: ['link', 'image', 'table'].includes(command.id),
      active: command.active?.(editor) ?? false,
      run: () => {
        if (!isCurrent() || editor.view.composing) return false;
        const applied = command.id === 'table' ? onTable() : command.run(editor, onLink, onImage);
        if (isCurrent() && command.id !== 'image' && command.id !== 'table') editor.view.focus();
        return applied !== false;
      },
    }));
    const tables = editor.schema.nodes.table
      ? Object.keys(tableCommands).map((id): EditorProductCommand => ({
          id,
          label: labels[id as TableCommandName] ?? tableControlLabels[id as TableCommandName],
          disabled: !tableAvailability?.[id as TableCommandName],
          run: () => runTableCommand(editor, id as TableCommandName, isCurrent),
        }))
      : [];
    return [
      ...core,
      ...tables,
      ...extensions,
      ...domainActions,
      ...blockActions,
      ...formattingActions,
      ...mediaActions,
      ...(canInsertMarkdown
        ? [{ id: 'insertMarkdown', label: text.insertMarkdown, afterPaletteClose: true, run: openMarkdown }]
        : []),
      { id: 'insertEmoji', afterPaletteClose: true, label: emoji.label, disabled: !emoji.available, run: emoji.open },
      ...navigation,
      { id: 'replace', afterPaletteClose: true, label: text.replaceWith, run: () => openFind('replace') },
      { id: 'commandPalette', label: text.commandPalette, run: () => setPaletteOpen(true) },
    ].map((command) => ({
      ...command,
      ...(resolvedPreferences.keyboardBindings[command.id as EditorPreferenceCommand]
        ? {
            shortcut: resolvedPreferences.keyboardBindings[command.id as EditorPreferenceCommand],
          }
        : {}),
    }));
  }, [
    editor,
    labels,
    state,
    readOnly,
    tableAvailability,
    upload,
    isCurrent,
    onLink,
    onImage,
    onTable,
    extensions,
    domainActions,
    blockActions,
    formattingActions,
    mediaActions,
    canInsertMarkdown,
    openMarkdown,
    emoji.available,
    emoji.label,
    emoji.open,
    text,
    openFind,
    resolvedPreferences.keyboardBindings,
  ]);
  const presented = useMemo(
    () => orderedEditorCommands(commands, resolvedPreferences),
    [commands, resolvedPreferences],
  );
  const pinned = presented.filter((command) =>
    resolvedPreferences.pinnedCommands.includes(command.id as EditorPreferenceCommand),
  );
  useImperativeHandle(
    ref,
    () => ({
      selectionCommands: () => presented.filter((command) => selectionCommandIds.has(command.id) && !command.disabled),
      handleShortcut(event) {
        if (
          !isCurrent() ||
          editor.view.composing ||
          event.isComposing ||
          event.keyCode === 229 ||
          ['Process', 'Dead'].includes(event.key) ||
          event.getModifierState('AltGraph')
        )
          return false;
        const command = commands.find(
          (action) =>
            !action.disabled &&
            editorShortcutMatches(
              event,
              resolvedPreferences.keyboardBindings[action.id as EditorPreferenceCommand] ?? '',
            ),
        );
        if (command) return command.run() !== false;
        // Repeating the shortcut at a list edge must not extend the native selection.
        if (
          adjacentMoves &&
          commands.some((action) => isAdjacentMove(action.id) && editorShortcutMatches(event, action.shortcut ?? ''))
        )
          return true;
        if (readOnly) return false;
        // Suppress a replaced default before ProseMirror keymaps can also apply it.
        if (
          Object.entries(defaultEditorKeyboardBindings).some(
            ([id, chord]) =>
              resolvedPreferences.keyboardBindings[id as EditorPreferenceCommand] !== chord &&
              editorShortcutMatches(event, chord),
          )
        )
          return true;
        // Preserve the established Windows/Linux redo alias unless the author replaces or disables redo.
        if (
          resolvedPreferences.keyboardBindings.redo === defaultEditorKeyboardBindings.redo &&
          event.ctrlKey &&
          !event.metaKey &&
          !event.altKey &&
          !event.shiftKey &&
          event.key.toLowerCase() === 'y'
        ) {
          const redo = commands.find((action) => action.id === 'redo' && !action.disabled);
          return redo ? redo.run() !== false : false;
        }
        return false;
      },
    }),
    [commands, editor, isCurrent, presented, readOnly, resolvedPreferences.keyboardBindings, adjacentMoves],
  );
  const finalFocus = () => (isCurrent() && !find.current ? editor.view.dom : false);
  const closeSettings = () => setSettingsOpen(false);

  function utilities(folded = false) {
    const utilityButton = folded
      ? 'min-h-9 h-auto w-full min-w-0 justify-start whitespace-normal text-start px-2'
      : inlineUtilityButton;
    const utilityLabel = folded ? 'min-w-0' : inlineUtilityLabel;
    return (
      <>
        {preset !== 'compact' ? (
          <Button
            type="button"
            variant="ghost"
            className={utilityButton}
            aria-label={text.find}
            title={text.find}
            onClick={() => {
              if (!isCurrent()) return;
              setMoreOpen(false);
              setFindIntent((intent) => (intent ? null : 'find'));
            }}
            aria-expanded={findIntent !== null}
          >
            <Search aria-hidden="true" />
            <span className={utilityLabel}>{text.find}</span>
          </Button>
        ) : null}
        {!readOnly ? (
          <Button
            type="button"
            variant="ghost"
            data-editor-commands
            className={utilityButton}
            aria-label={text.commandPalette}
            title={text.commandPalette}
            onClick={() => {
              if (isCurrent()) {
                setMoreOpen(false);
                setPaletteOpen(true);
              }
            }}
          >
            <CommandIcon aria-hidden="true" />
            <span className={utilityLabel}>{text.commandPalette}</span>
          </Button>
        ) : null}
        {!readOnly && !toolbarHidden ? (
          <EditorEmojiPickerButton
            className={utilityButton}
            labelClassName={utilityLabel}
            available={emoji.available}
            label={emoji.label}
            open={() => {
              setMoreOpen(false);
              return emoji.open();
            }}
            isOpen={emoji.isOpen}
          />
        ) : null}
        {preset !== 'compact' ? (
          <Button
            type="button"
            variant="ghost"
            className={utilityButton}
            aria-label={text.outline}
            title={text.outline}
            onClick={() => {
              if (!isCurrent()) return;
              setMoreOpen(false);
              if (findIntent) {
                setFindIntent(null);
                setOutlineOverride(true);
              } else setOutlineOverride(!outlineOpen);
            }}
            aria-expanded={outlineOpen && !findIntent}
          >
            <ListTree aria-hidden="true" />
            <span className={utilityLabel}>{text.outline}</span>
          </Button>
        ) : null}
        {!readOnly ? (
          <Button
            type="button"
            variant="ghost"
            className={utilityButton}
            aria-label={text.editorSettings}
            title={text.editorSettings}
            onClick={() => {
              if (isCurrent()) {
                setMoreOpen(false);
                setSettingsOpen(true);
              }
            }}
          >
            <Settings2 aria-hidden="true" />
            <span className={utilityLabel}>{text.editorSettings}</span>
          </Button>
        ) : null}
      </>
    );
  }

  return (
    <div
      data-slot="editor-workbench"
      className={toolsCollapsed || docked ? 'contents' : cn('flex min-w-0 flex-col gap-1', !bottomToolbar && 'mb-1')}
      onKeyDown={(event) => {
        // These inputs can be nested in a publish form. Native composition still owns its Enter.
        if (
          event.key === 'Enter' &&
          event.currentTarget.contains(event.target as Node) &&
          (event.target as HTMLElement).tagName === 'INPUT' &&
          !event.nativeEvent.isComposing &&
          event.nativeEvent.keyCode !== 229 &&
          !editor.view.composing &&
          !event.getModifierState('AltGraph')
        )
          event.preventDefault();
      }}
    >
      <div
        ref={tools}
        data-slot="editor-tool-strip"
        data-formatting={primaryToolbar ? '' : undefined}
        data-docked={docked || undefined}
        className={cn(
          '@container/utilities flex min-w-0 items-center gap-1',
          !primaryToolbar && 'flex-wrap',
          toolsCollapsed && 'hidden',
          primaryToolbar &&
            (docked
              ? 'fixed inset-x-0 z-40 border-t border-border bg-popover px-2'
              : bottomToolbar
                ? 'mx-2.5 border-t border-border'
                : 'rounded-lg border border-border bg-popover px-1'),
        )}
        style={
          docked
            ? {
                bottom: 'max(var(--editor-keyboard-inset, 0px), var(--bottom-nav-height, 0px))',
                paddingBottom:
                  'max(0px, calc(env(safe-area-inset-bottom, 0px) - max(var(--bottom-nav-height, 0px), var(--editor-keyboard-inset, 0px))))',
              }
            : undefined
        }
        onFocusCapture={() => onFocusChange(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onFocusChange(false);
        }}
        onKeyDown={(event) => {
          if (
            event.key !== 'Escape' ||
            event.defaultPrevented ||
            !event.currentTarget.contains(event.target as Node) ||
            event.nativeEvent.isComposing ||
            event.keyCode === 229 ||
            !isCurrent() ||
            editor.view.composing
          )
            return;
          event.preventDefault();
          event.stopPropagation();
          if (moreOpen && showMore) {
            setMoreOpen(false);
            moreButton.current?.focus();
          } else editor.view.focus();
        }}
        role="group"
        aria-label={text.commandPalette}
      >
        {toolbarStart}
        {primaryToolbar ? (
          <div data-slot="editor-formats" className="min-w-0 flex-1">
            {primaryToolbar(adjacentMoves ? presented.filter((action) => isAdjacentMove(action.id)) : [])}
          </div>
        ) : null}
        <div
          data-slot="editor-utility-actions"
          className={cn(
            'flex min-w-0 flex-wrap items-center gap-0.5 px-1 py-1 text-muted-foreground pointer-coarse:[&>button]:min-h-11 pointer-coarse:[&>button]:min-w-11',
            primaryToolbar ? 'flex-none' : '@container/editor-actions flex-1',
            foldUtilities && (foldAll ? 'hidden' : '@max-[52rem]/utilities:hidden focus-within:flex'),
          )}
        >
          {images.length || inserts.length ? (
            <BlockMenu
              editor={editor}
              labels={labels}
              title={insertLabel}
              commands={images}
              extensions={inserts}
              insertion
              isCurrent={isCurrent}
              onSelect={onImage}
              trigger={
                <Button
                  type="button"
                  variant="ghost"
                  className={inlineUtilityButton}
                  title={insertLabel}
                  aria-label={insertLabel}
                  onMouseDown={(event) => event.preventDefault()}
                >
                  <Plus aria-hidden />
                  <span className={inlineUtilityLabel}>{insertLabel}</span>
                </Button>
              }
            />
          ) : null}
          {utilities()}
        </div>
        {!readOnly ? (
          <Popover
            open={moreOpen && showMore && !toolsCollapsed}
            onOpenChange={(next) => {
              if (!next || isCurrent()) setMoreOpen(next);
            }}
          >
            {showMore && (
              <PopoverTrigger
                ref={moreButton}
                render={<Button variant="ghost" />}
                aria-label={moreLabel}
                title={moreLabel}
                className={cn(
                  'size-9 shrink-0 px-0 @max-[30rem]/utilities:size-11 pointer-coarse:size-11',
                  toolbarStart &&
                    '@min-[48rem]/utilities:w-auto @min-[48rem]/utilities:gap-1 @min-[48rem]/utilities:px-2 @min-[48rem]/utilities:text-foreground',
                )}
                onMouseDown={(event) => event.preventDefault()}
              >
                <Ellipsis aria-hidden className={toolbarStart ? '@min-[48rem]/utilities:hidden' : undefined} />
                {toolbarStart && (
                  <span className="hidden items-center gap-1 @min-[48rem]/utilities:flex">
                    {moreLabel}
                    <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
                  </span>
                )}
              </PopoverTrigger>
            )}
            {/* Commands also register shortcuts and palette entries while More tools is closed. */}
            <LocalPopoverContent
              container={tools}
              keepMounted
              align="end"
              ref={morePanel}
              initialFocus={() =>
                Array.from(morePanel.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []).find(
                  (button) => button.getClientRects().length > 0,
                ) ?? morePanel.current
              }
              aria-label={moreLabel}
              className="flex w-[min(30rem,calc(100vw-1.5rem))] flex-col gap-1 [&_button]:rounded-md"
            >
              {foldUtilities && (
                <div
                  data-slot="folded-utilities"
                  className={cn(
                    'grid w-full grid-cols-2 gap-0.5 border-b pb-1 max-[22rem]:grid-cols-1 pointer-coarse:[&>button]:min-h-11 pointer-coarse:[&>button]:min-w-11',
                    !foldAll && '@min-[52rem]/utilities:hidden',
                  )}
                >
                  {utilities(true)}
                </div>
              )}
              <div className="flex min-w-0 flex-wrap items-center gap-1 empty:hidden">
                {hostTools.map((action) => (
                  <Button
                    key={action.id}
                    disabled={!!action.disabled}
                    className="h-auto min-h-9 max-w-full whitespace-normal text-start px-2 pointer-coarse:min-h-11"
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      if (!isCurrent() || editor.view.composing) return;
                      setMoreOpen(false);
                      action.run();
                    }}
                  >
                    <action.icon aria-hidden />
                    {action.label}
                  </Button>
                ))}
              </div>
              <DomainTextControls
                editor={editor}
                labels={labels}
                isCurrent={isCurrent}
                onCommands={acceptDomainActions}
              />
              <BlockActions
                adjacentMoves={adjacentMoves}
                editor={editor}
                labels={labels}
                isCurrent={isCurrent}
                onCommands={acceptBlockActions}
              />
              <AuthorFormattingControls
                editor={editor}
                labels={labels}
                isCurrent={isCurrent}
                onCommands={acceptFormattingActions}
              />
              <EditorMediaControls
                editor={editor}
                labels={labels}
                isCurrent={isCurrent}
                onCommands={acceptMediaActions}
              />
              <div className="flex min-w-0 flex-wrap gap-1 border-t pt-1 empty:hidden">
                {canInsertMarkdown ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto min-h-9 max-w-full whitespace-normal text-start pointer-coarse:min-h-11"
                    aria-haspopup="dialog"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={openMarkdown}
                  >
                    <FilePlus2 aria-hidden="true" data-icon="inline-start" />
                    {text.insertMarkdown}
                  </Button>
                ) : null}
                <EditorBlockSourceControl
                  editor={editor}
                  profile={profile}
                  isCurrent={isCurrent}
                  labels={text}
                  apply={labels.apply}
                  cancel={labels.cancel}
                  showTrigger={showMore}
                />
              </div>
            </LocalPopoverContent>
          </Popover>
        ) : null}
        {toolbarEnd}
        {hideKeyboard}
      </div>
      {pinned.length && !toolsCollapsed && !toolbarHidden && !readOnly ? (
        <TooltipProvider>
          <div
            role="group"
            aria-label={text.pinnedCommands}
            className="flex min-w-0 flex-wrap items-center gap-1 [&>button]:max-w-full pointer-coarse:[&>button]:min-h-11"
            onKeyDownCapture={(event) => {
              if (
                event.key === 'Escape' &&
                !event.nativeEvent.isComposing &&
                event.keyCode !== 229 &&
                event.currentTarget.contains(event.target as Node) &&
                isCurrent() &&
                !editor.view.composing
              ) {
                event.preventDefault();
                event.stopPropagation();
                editor.view.focus();
              }
            }}
          >
            {pinned.map((command) => (
              <ActionButton
                key={command.id}
                label={command.label}
                disabled={!!command.disabled}
                {...(command.active === undefined ? {} : { pressed: command.active })}
                action={() => {
                  if (isCurrent() && !command.disabled) command.run();
                }}
              >
                {command.label}
              </ActionButton>
            ))}
          </div>
        </TooltipProvider>
      ) : null}
      {findIntent ? (
        <div className="editor-navigation-panel w-[min(25rem,calc(100%_-_2rem))]">
          <EditorFind
            ref={find}
            editor={editor}
            labels={text}
            isCurrent={isCurrent}
            initialIntent={findIntent}
            defaultQuery={lastFindQuery.current}
            onQueryChange={(query) => {
              lastFindQuery.current = query;
            }}
            onClose={() => setFindIntent(null)}
            {...(onInvalidContent ? { onInvalidContent } : {})}
          />
        </div>
      ) : outlineOpen && !toolsCollapsed ? (
        <div className="editor-navigation-panel w-[min(22rem,calc(100%_-_2rem))]">
          <EditorOutline
            editor={editor}
            labels={text}
            isCurrent={isCurrent}
            onClose={() => setOutlineOverride(false)}
            wordTarget={outlineWordTarget}
            actions={
              outlineSections && !readOnly ? (
                <SectionTools
                  editor={editor}
                  isCurrent={isCurrent}
                  labels={outlineSections}
                  onFinish={() => setOutlineOverride(false)}
                />
              ) : null
            }
          >
            {inspection}
          </EditorOutline>
        </div>
      ) : null}
      {canInsertMarkdown && markdown !== undefined ? (
        <MarkdownDialog
          editor={editor}
          target={markdown}
          text={text}
          labels={labels}
          onClose={(applied) => {
            setMarkdown(undefined);
            if (applied) {
              setMoreOpen(false);
              revealAfterMove(editor, isCurrent);
            } else returnFocus(editor, isCurrent)();
          }}
        />
      ) : null}
      {emoji.dialog}
      <EditorCommandPalette
        open={paletteOpen && !readOnly}
        onClose={() => setPaletteOpen(false)}
        commands={presented.filter((command) => command.id !== 'commandPalette')}
        labels={text}
        isCurrent={isCurrent}
        finalFocus={finalFocus}
      />
      <ResponsiveDialog
        open={settingsOpen && !readOnly}
        onOpenChange={(open) => {
          if (!open) closeSettings();
        }}
        title={text.editorSettings}
        description={text.settingsDescription}
        closeLabel={text.close}
        finalFocus={finalFocus}
      >
        <EditorPreferencesPanel
          {...preferencesPanel}
          adjacentMoveKeys={!!adjacentMoves}
          value={preferencesPanelValue ?? preferences}
          onChange={(next) => {
            if (isCurrent()) onPreferencesChange(next);
          }}
          commands={commands
            .filter((command) => preferenceCommandIds.has(command.id))
            .map((command) => ({ id: command.id as EditorPreferenceCommand, label: command.label }))}
        />
      </ResponsiveDialog>
    </div>
  );
}
