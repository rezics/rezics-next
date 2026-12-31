'use client';

import { Button } from '@rezics/ui/shadcn/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@rezics/ui/shadcn/tooltip';
import type { Editor } from '@tiptap/core';
import {
  ArrowUp,
  ArrowDown,
  List,
  ListOrdered,
  ListTodo,
  Pilcrow,
  Plus,
  Bold,
  ChevronDown,
  Code,
  Italic,
  Link,
  Redo2,
  Undo2,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '@rezics/ui/utils';
import {
  availableCommands,
  blockCommands as schemaBlockCommands,
  insertCommands,
  touchBarFormatCommands,
  undoCommand,
  redoCommand,
  useCommandState,
  type EditorCommand,
} from './editor-commands.ts';
import { editorCommandLabel, type RichTextEditorLabels } from './editor-labels.ts';
import { BlockMenu } from './editor-upstream/reactjs-tiptap-editor/block-menu.tsx';
import { canInsertSizedTable } from './editor-table-commands.ts';
import { ActionButton } from './editor-upstream/reactjs-tiptap-editor/action-button.tsx';
import { productControlLabels } from './editor-upstream/reactjs-tiptap-editor/control-labels.ts';
import { shortcutLabel, type EditorProductCommand } from './editor-command-palette.tsx';
import type { ExtensionAction } from './editor-extension-action.tsx';
import type { EditorPreset } from './editor-workbench.tsx';

const icons = {
  bold: Bold,
  italic: Italic,
  link: Link,
  code: Code,
  bulletList: List,
  orderedList: ListOrdered,
  taskList: ListTodo,
  undo: Undo2,
  redo: Redo2,
} as const;

const focusPreservingPointer = {
  onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => event.preventDefault(),
  onMouseDown: (event: React.MouseEvent<HTMLButtonElement>) => event.preventDefault(),
};

function useKeyboardInset(active: boolean): number {
  const [inset, setInset] = useState(0);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!active || !viewport) {
      setInset(0);
      return;
    }

    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)));
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, [active]);

  return inset;
}

function scrollSelectionAboveBar(editor: Editor, bar: HTMLElement | null) {
  if (!bar?.getClientRects().length || editor.isDestroyed) return;

  let selectionBottom: number;
  try {
    selectionBottom = Math.max(
      editor.view.coordsAtPos(editor.state.selection.from).bottom,
      editor.view.coordsAtPos(editor.state.selection.to).bottom,
    );
  } catch {
    return;
  }

  const barTop = bar.getBoundingClientRect().top;
  const overflow = selectionBottom + 8 - barTop;
  if (overflow <= 0) return;

  let ancestor = editor.view.dom.parentElement;
  while (ancestor && ancestor !== document.body && ancestor !== document.documentElement) {
    const style = window.getComputedStyle(ancestor);
    const scrollable = /(auto|scroll|overlay)/.test(style.overflowY);
    if (scrollable && ancestor.scrollHeight > ancestor.clientHeight) {
      ancestor.scrollBy({ top: overflow, behavior: 'auto' });
      return;
    }
    ancestor = ancestor.parentElement;
  }

  window.scrollBy({ top: overflow, behavior: 'auto' });
}

/**
 * Formatting at the document entry point, docked above the keyboard on coarse pointers. Pointer controls preserve
 * the editor selection; the adopted block groups use the public responsive Menu. Actions use official button sizes.
 */
export function EditorTouchBar({
  editor,
  labels,
  onLink,
  onImage,
  onTable,
  upload,
  docked,
  keyboardVisible = docked,
  preset,
  moves = [],
  extensions = [],
  dockingHost,
  onFocusChange,
  onSheetOpenChange,
  isCurrent,
}: {
  editor: Editor;
  labels: RichTextEditorLabels;
  onLink: () => void;
  onImage: () => void;
  onTable?: () => void;
  upload: boolean;
  docked: boolean;
  keyboardVisible?: boolean;
  preset: EditorPreset;
  moves?: readonly EditorProductCommand[];
  extensions?: readonly ExtensionAction[];
  dockingHost?: HTMLElement | null | undefined;
  onFocusChange: (focused: boolean) => void;
  onSheetOpenChange: (open: boolean) => void;
  isCurrent: () => boolean;
}) {
  const state = useCommandState(editor);
  const defaultTabStop = preset === 'compact' ? 'bold' : 'blocks';
  const [tabStop, setTabStop] = useState(defaultTabStop);
  const bar = useRef<HTMLDivElement>(null);
  const inset = useKeyboardInset(docked);
  useLayoutEffect(() => {
    if (!dockingHost || !docked) return;
    dockingHost.style.setProperty('--editor-keyboard-inset', inset + 'px');
    return () => {
      dockingHost.style.removeProperty('--editor-keyboard-inset');
    };
  }, [dockingHost, docked, inset]);
  const selectedBlock = state.blocks.find(({ active }) => active)?.command;
  const blockLabel = selectedBlock ? editorCommandLabel(labels, selectedBlock.label) : labels.blocks;
  const insertLabel = labels.blockInsert ?? productControlLabels.blockInsert;
  const insertion = availableCommands(
    insertCommands.filter((command) => ['image', 'table', 'horizontalRule'].includes(command.id)),
    editor,
  ).filter(
    (command) =>
      (command.id !== 'image' || upload) && (command.id !== 'table' || (onTable && canInsertSizedTable(editor))),
  );
  const blockCommands = state.blocks.map(({ command }) => command);
  const inserts = extensions.filter((action) => action.group === 'insert');
  const showInsert = insertion.length > 0 || inserts.length > 0;
  const formatCommands = state.marks
    .map(({ command }) => command)
    .filter((command) => touchBarFormatCommands.includes(command));
  const compact = preset === 'compact';
  const listCommands = availableCommands(schemaBlockCommands, editor).filter(
    ({ id }) =>
      id === 'bulletList' || (!compact && id === 'orderedList') || (preset === 'knowledge' && id === 'taskList'),
  );
  // Keep undo beside movement so correcting a tap doesn't scroll the arrows out of reach.
  const historyFirst = moves.length > 0;
  const leadingHistory = !!dockingHost && !historyFirst;
  const historyStops = [...(!compact && state.canUndo ? ['undo'] : []), ...(!compact && state.canRedo ? ['redo'] : [])];
  const availableTabStops = [
    ...(leadingHistory ? historyStops : []),
    ...(!compact && blockCommands.length ? ['blocks'] : []),
    ...moves.filter((command) => !command.disabled).map((command) => command.id),
    ...(historyFirst ? historyStops : []),
    ...formatCommands.map((command) => command.id),
    ...(historyFirst || leadingHistory ? [] : historyStops),
    ...listCommands.map((command) => command.id),
    ...(compact && blockCommands.length ? ['blocks'] : []),
    ...(showInsert ? ['insert'] : []),
    ...(keyboardVisible ? ['hideKeyboard'] : []),
  ];
  const defaultEntry = availableTabStops.includes(defaultTabStop) ? defaultTabStop : availableTabStops[0];
  const activeTabStop = availableTabStops.includes(tabStop) ? tabStop : defaultEntry;
  const selectionRevision = useRef(0);
  const [renderedSelectionRevision, setRenderedSelectionRevision] = useState(0);
  const menuIsCurrent = () => isCurrent() && selectionRevision.current === renderedSelectionRevision;

  const scrollCaret = useCallback(() => {
    if (!docked || !isCurrent()) return;
    requestAnimationFrame(() => {
      if (isCurrent()) scrollSelectionAboveBar(editor, bar.current);
    });
  }, [docked, editor, isCurrent]);

  useLayoutEffect(scrollCaret, [scrollCaret, inset]);

  useEffect(() => {
    const update = () => scrollCaret();
    const selectionUpdate = () => {
      if (!isCurrent()) return;
      selectionRevision.current += 1;
      setRenderedSelectionRevision(selectionRevision.current);
      update();
    };
    editor.on('focus', update);
    editor.on('selectionUpdate', selectionUpdate);
    editor.on('transaction', update);
    const viewport = window.visualViewport;
    if (docked) {
      viewport?.addEventListener('resize', update);
      viewport?.addEventListener('scroll', update);
    }
    return () => {
      editor.off('focus', update);
      editor.off('selectionUpdate', selectionUpdate);
      editor.off('transaction', update);
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
    };
  }, [docked, editor, isCurrent, scrollCaret]);

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (!menuIsCurrent() || event.nativeEvent.isComposing || event.keyCode === 229 || editor.view.composing) return;
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (
      (event.target as HTMLElement).closest('[data-editor-block-trigger]') &&
      (event.key === 'ArrowDown' || event.key === 'ArrowUp')
    )
      return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (isCurrent() && !editor.isDestroyed && editor.isEditable) editor.view.focus();
      return;
    }
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const step = { ArrowRight: rtl ? -1 : 1, ArrowDown: 1, ArrowLeft: rtl ? 1 : -1, ArrowUp: -1 }[event.key];
    if (!step && event.key !== 'Home' && event.key !== 'End') return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([disabled])')];
    const activeButton = document.activeElement?.closest('button');
    const index = buttons.indexOf(activeButton as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault();
    event.stopPropagation();
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : (index + (step ?? 0) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  }

  function barControl(id: string, label: string, control: React.ReactElement) {
    return (
      <Tooltip key={id}>
        <TooltipTrigger render={control} />
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    );
  }

  function commandButton(command: EditorCommand, disabled = false) {
    const Icon = icons[command.id as keyof typeof icons];
    const active = command.active?.(editor) ?? false;
    return (
      <ActionButton
        key={command.id}
        label={editorCommandLabel(labels, command.label)}
        icon={Icon ? <Icon aria-hidden="true" /> : null}
        className="size-9 shrink-0 px-0"
        action={() => runCommand(command)}
        {...(command.active ? { pressed: active } : {})}
        disabled={disabled}
        tabIndex={activeTabStop === command.id ? 0 : -1}
        onFocus={() => {
          if (isCurrent()) setTabStop(command.id);
        }}
      />
    );
  }

  function runCommand(command: EditorCommand) {
    if (!menuIsCurrent() || editor.isDestroyed || !editor.isEditable || editor.view.composing) return;
    if (command.id === 'table') {
      onTable?.();
      return;
    }
    command.run(editor, onLink, onImage);
    if (isCurrent() && !editor.isDestroyed && editor.isEditable) editor.view.focus();
  }

  if (!isCurrent()) return null;

  // Fit the block picker, four marks and both pinned controls at 320px without shrinking touch targets.
  const dockSpacing = docked && 'max-[22rem]:gap-0 max-[22rem]:px-0';

  function blockPicker(kind: 'blocks' | 'insert') {
    const insert = kind === 'insert';
    const title = insert ? insertLabel : labels.blocks;
    const Icon = insert ? Plus : Pilcrow;
    return (
      <BlockMenu
        editor={editor}
        labels={labels}
        title={title}
        insertion={insert}
        extensions={insert ? inserts : []}
        commands={insert ? insertion : blockCommands}
        selectedBlock={insert ? undefined : selectedBlock?.id}
        isCurrent={menuIsCurrent}
        onSelect={runCommand}
        onOpenChange={(open) => {
          if (isCurrent()) onSheetOpenChange(open);
        }}
        trigger={
          <Button
            type="button"
            variant="ghost"
            aria-label={insert || title === blockLabel ? title : `${title}: ${blockLabel}`}
            data-editor-block-trigger
            tabIndex={activeTabStop === kind ? 0 : -1}
            title={insert ? title : blockLabel}
            className="size-9 shrink-0 gap-0 px-0 @min-[32rem]/tools:w-auto @min-[32rem]/tools:gap-1 @min-[32rem]/tools:px-2"
            onFocus={() => {
              if (isCurrent()) setTabStop(kind);
            }}
            {...focusPreservingPointer}
          >
            <Icon aria-hidden="true" />
            <span className="hidden max-w-24 truncate @min-[32rem]/tools:inline">{insert ? title : blockLabel}</span>
            <ChevronDown aria-hidden="true" className="hidden size-3 @min-[32rem]/tools:block" />
          </Button>
        }
      />
    );
  }

  const historyButtons = compact ? null : (
    <div
      className={cn(
        'flex shrink-0 items-center gap-0.5',
        leadingHistory ? 'border-e pe-1' : 'border-s ps-1',
        historyFirst && dockSpacing,
      )}
    >
      {commandButton(undoCommand, !state.canUndo)}
      {commandButton(redoCommand, !state.canRedo)}
    </div>
  );

  return (
    <TooltipProvider delay={600}>
      <div className={cn('min-w-0', docked && !dockingHost && 'min-h-[3.25rem]')}>
        <div
          ref={bar}
          role="toolbar"
          aria-label={labels.toolbar}
          aria-orientation="horizontal"
          data-slot="editor-touch-bar"
          data-docked={docked || undefined}
          style={
            docked && !dockingHost
              ? {
                  bottom: `max(${inset}px, var(--bottom-nav-height, 0px))`,
                  // The shell's navigation height already includes its safe area.
                  paddingBottom:
                    inset === 0
                      ? 'max(0px, calc(env(safe-area-inset-bottom, 0px) - var(--bottom-nav-height, 0px)))'
                      : undefined,
                }
              : undefined
          }
          onKeyDownCapture={moveFocus}
          onFocusCapture={() => onFocusChange(true)}
          onBlurCapture={(event) => {
            if (!event.relatedTarget || !event.currentTarget.contains(event.relatedTarget as Node))
              onFocusChange(false);
          }}
          className={cn(
            '@container/tools flex min-h-10 min-w-0 items-center gap-1 bg-popover px-1 text-popover-foreground',
            'pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11',
            docked && !dockingHost
              ? 'fixed inset-x-0 z-40 border-t border-border max-[22rem]:gap-0 max-[22rem]:px-0.75'
              : 'bg-transparent',
          )}
        >
          <div
            className={cn(
              'flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto overscroll-x-contain px-1 py-1',
              dockSpacing,
            )}
          >
            {leadingHistory && historyButtons}
            {!compact && blockCommands.length ? blockPicker('blocks') : null}
            {moves.length ? (
              <div className={cn('flex shrink-0 items-center gap-0.5 border-s ps-1', dockSpacing)}>
                {moves.map(({ id, disabled, shortcut, label, run }) => (
                  <ActionButton
                    key={id}
                    className="size-9 shrink-0 px-0"
                    label={shortcut ? `${label} (${shortcutLabel(shortcut)})` : label}
                    icon={id === 'moveBlockUp' ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
                    disabled={!!disabled}
                    tabIndex={activeTabStop === id ? 0 : -1}
                    onFocus={() => {
                      if (isCurrent()) setTabStop(id);
                    }}
                    action={() => {
                      if (menuIsCurrent()) run();
                    }}
                  />
                ))}
              </div>
            ) : null}
            {historyFirst ? historyButtons : null}
            <div className={cn('flex shrink-0 items-center gap-0.5', !compact && 'border-s ps-1', dockSpacing)}>
              {formatCommands.map((command) => commandButton(command))}
            </div>
            {historyFirst || leadingHistory ? null : historyButtons}
            {listCommands.length ? (
              <div className="flex shrink-0 items-center gap-0.5 border-s ps-1">
                {listCommands.map((command) => commandButton(command))}
              </div>
            ) : null}
            {compact && blockCommands.length ? blockPicker('blocks') : null}
          </div>
          {showInsert ? <div className="flex shrink-0 items-center border-s ps-1">{blockPicker('insert')}</div> : null}
          {keyboardVisible
            ? barControl(
                'hideKeyboard',
                labels.hideKeyboard,
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={labels.hideKeyboard}
                  tabIndex={activeTabStop === 'hideKeyboard' ? 0 : -1}
                  onFocus={() => {
                    if (isCurrent()) setTabStop('hideKeyboard');
                  }}
                  {...focusPreservingPointer}
                  onClick={() => {
                    if (menuIsCurrent() && isCurrent() && !editor.isDestroyed) editor.commands.blur();
                  }}
                >
                  <ChevronDown aria-hidden="true" />
                </Button>,
              )
            : null}
        </div>
      </div>
    </TooltipProvider>
  );
}
