'use client';

import { Button } from '@rezics/ui/shadcn/button';
import { TooltipProvider } from '@rezics/ui/shadcn/tooltip';
import type { Editor } from '@tiptap/core';
import { ArrowUp, ArrowDown, ChevronDown, Ellipsis, Pilcrow, Plus } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '@rezics/ui/utils';
import {
  availableCommands,
  insertCommands,
  touchBarFormatCommands,
  undoCommand,
  redoCommand,
  useCommandState,
  type EditorCommand,
} from './editor-commands.ts';
import { editorCommandLabel, type RichTextEditorLabels } from './editor-labels.ts';
import { commandIcons } from './editor-upstream/reactjs-tiptap-editor/command-list.tsx';
import { BlockMenu } from './editor-upstream/reactjs-tiptap-editor/block-menu.tsx';
import { canInsertSizedTable } from './editor-table-commands.ts';
import { ActionButton } from './editor-upstream/reactjs-tiptap-editor/action-button.tsx';
import { productControlLabels } from './editor-upstream/reactjs-tiptap-editor/control-labels.ts';
import { shortcutLabel, type EditorProductCommand } from './editor-command-palette.tsx';
import type { ExtensionAction } from './editor-extension-action.tsx';
import type { EditorPreset } from './editor-workbench.tsx';

const focusPreservingPointer = {
  onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => event.preventDefault(),
  onMouseDown: (event: React.MouseEvent<HTMLButtonElement>) => event.preventDefault(),
};

// All control dimensions are in rem. Observe the actual flex allocation, including changes
// to the host's menus, and measure the translated captions independently of their visibility.
function useInlineSize() {
  const element = useRef<HTMLElement | null>(null);
  const [width, setWidth] = useState(0);
  const measure = useCallback((node: HTMLElement | null) => {
    element.current = node;
    if (!node) return;
    const update = () => {
      const rem = Number.parseFloat(getComputedStyle(node.ownerDocument.documentElement).fontSize);
      setWidth(node.getBoundingClientRect().width / rem);
    };
    const observer = new ResizeObserver(update);
    observer.observe(node);
    update();
    return () => {
      observer.disconnect();
      element.current = null;
    };
  }, []);
  return { element, measure, width };
}

const touchSize = 2.75;
const desktopSize = 2.25;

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
  let overflow = selectionBottom + 8 - barTop;
  if (overflow <= 0) return;

  let ancestor = editor.view.dom.parentElement;
  while (ancestor && ancestor !== document.body && ancestor !== document.documentElement) {
    const style = window.getComputedStyle(ancestor);
    const scrollable = /(auto|scroll|overlay)/.test(style.overflowY);
    if (scrollable && ancestor.scrollHeight > ancestor.clientHeight) {
      const before = ancestor.scrollTop;
      ancestor.scrollTop += overflow;
      overflow -= ancestor.scrollTop - before;
      if (overflow <= 0) return;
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
  coarsePointer,
  embedded,
  quickReply,
  preset,
  moves = [],
  extensions = [],
  dockingHost,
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
  coarsePointer: boolean;
  embedded: boolean;
  quickReply: boolean;
  preset: EditorPreset;
  moves?: readonly EditorProductCommand[];
  extensions?: readonly ExtensionAction[];
  dockingHost?: HTMLElement | null | undefined;
  onSheetOpenChange: (open: boolean) => void;
  isCurrent: () => boolean;
}) {
  const state = useCommandState(editor);
  const [tabStop, setTabStop] = useState<string>();
  const { element: bar, measure, width } = useInlineSize();
  const quote = useInlineSize();
  const spoiler = useInlineSize();
  const inset = useKeyboardInset(docked);
  useLayoutEffect(() => {
    const strip = dockingHost ?? bar.current?.closest<HTMLElement>('[data-slot="editor-tool-strip"]');
    if (!strip || !docked) return;
    strip.style.setProperty('--editor-keyboard-inset', inset + 'px');
    return () => {
      strip.style.removeProperty('--editor-keyboard-inset');
    };
  }, [bar, dockingHost, docked, inset]);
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
  const marks = state.marks.map(({ command }) => command);
  const history = availableCommands([undoCommand, redoCommand], editor);
  const commands = new Map([...marks, ...blockCommands, ...history].map((command) => [command.id, command]));
  const disabled = (id: string) =>
    (id === 'undo' && !state.canUndo) ||
    (id === 'redo' && !state.canRedo) ||
    moves.some((move) => move.id === id && move.disabled);
  const formatIds = marks.filter((command) => touchBarFormatCommands.includes(command)).map(({ id }) => id);
  const listIds = blockCommands
    .filter(
      ({ id }) =>
        id === 'bulletList' ||
        (preset !== 'compact' && id === 'orderedList') ||
        (preset === 'knowledge' && id === 'taskList'),
    )
    .map(({ id }) => id);
  const movement = moves.map(({ id }) => id);
  const historyIds = history.map(({ id }) => id);
  const blocks = blockCommands.length ? ['blocks'] : [];
  const insert = showInsert ? ['insert'] : [];
  const highlights = ['blockquote', 'spoiler'].filter((id) => commands.has(id));
  const leadingHistory = !!dockingHost && !moves.length;
  const expanded = (
    embedded && !moves.length
      ? [
          blocks,
          [...formatIds.filter((id) => id !== 'code'), ...listIds.filter((id) => id === 'bulletList')],
          highlights,
          historyIds,
          insert,
        ]
      : preset === 'compact'
        ? [formatIds, listIds, blocks, insert]
        : [
            leadingHistory ? historyIds : [],
            blocks,
            movement,
            moves.length ? historyIds : [],
            formatIds,
            leadingHistory || moves.length ? [] : historyIds,
            listIds,
            insert,
          ]
  ).filter((group) => group.length > 0);

  // Each expanded group adds a divider with spacing, each control a half-step gap.
  const expandedSize = coarsePointer ? touchSize : desktopSize;
  const expandedWidth = expanded.flat().length * (expandedSize + 0.125) + expanded.length - 1;
  const narrow = width < Math.max(24, expandedWidth);
  const slots = Math.max(1, Math.floor(width / touchSize));
  // Notebook correction keeps the arrows and history together. Quick reply has already disclosed Aa.
  const inlineInsert = showInsert && slots >= (moves.length ? moves.length + historyIds.length + 2 : 2);
  const remaining = slots - 1 - Number(inlineInsert);
  const shortcuts = moves.length
    ? [...movement, ...historyIds]
    : [...highlights, ...historyIds.filter((id) => (id === 'redo' ? width >= 20 : !embedded || width >= 15))];
  const folded = quickReply
    ? [...formatIds.slice(0, remaining), 'formatting', ...(inlineInsert ? insert : [])]
    : [...(inlineInsert ? insert : []), 'formatting', ...shortcuts.slice(0, remaining)];
  const groups = narrow ? [folded] : expanded;
  const controls = groups.flat();
  const availableTabStops = controls.filter((id) => !disabled(id));
  const defaultEntry = narrow && !quickReply ? 'formatting' : preset === 'compact' && !embedded ? 'bold' : 'blocks';
  const activeTabStop =
    [tabStop, defaultEntry].find((id) => id && availableTabStops.includes(id)) ?? availableTabStops[0];
  const roomy = narrow || coarsePointer;
  const controlSize = roomy ? 'size-11' : 'size-9';
  const extra = narrow ? width - controls.length * touchSize - (controls.length - 1) * 0.125 : width - expandedWidth;
  const showBlockLabel = !narrow && extra >= 5;
  const showInsertLabel = !narrow && extra >= 10;
  // Picker labels each reserve five rem. Captioned toggles need two rem for icon, padding and gap.
  const labelRoom = extra - Number(showBlockLabel) * 5 - Number(showInsertLabel) * 5;
  const labelCost = (size: number) => Math.max(0, size + 2 - (roomy ? touchSize : desktopSize));
  const showSpoiler = controls.includes('spoiler') && spoiler.width > 0 && labelCost(spoiler.width) <= labelRoom;
  const showQuote =
    quote.width > 0 && labelCost(quote.width) <= labelRoom - (showSpoiler ? labelCost(spoiler.width) : 0);
  const selectionRevision = useRef(0);
  const [renderedSelectionRevision, setRenderedSelectionRevision] = useState(0);
  const menuIsCurrent = () => isCurrent() && selectionRevision.current === renderedSelectionRevision;

  const scrollCaret = useCallback(() => {
    if (!docked || !isCurrent()) return;
    requestAnimationFrame(() => {
      if (isCurrent()) scrollSelectionAboveBar(editor, bar.current);
    });
  }, [bar, docked, editor, isCurrent]);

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

  function focusProps(id: string) {
    return {
      tabIndex: activeTabStop === id ? 0 : -1,
      onFocus: () => {
        if (isCurrent()) setTabStop(id);
      },
    };
  }

  function picker(kind: 'blocks' | 'formatting' | 'insert') {
    const insertionPicker = kind === 'insert';
    const formatting = kind === 'formatting';
    const title = insertionPicker
      ? insertLabel
      : formatting
        ? quickReply
          ? (labels.moreFormatting ?? productControlLabels.moreFormatting)
          : labels.formatting
        : labels.blocks;
    const labeled = insertionPicker ? showInsertLabel : !formatting && showBlockLabel;
    const includeInsert = insertionPicker || (formatting && !inlineInsert);
    return (
      <BlockMenu
        key={kind}
        editor={editor}
        labels={labels}
        title={title}
        insertion={insertionPicker}
        formatting={formatting ? state : undefined}
        extensions={includeInsert ? inserts : []}
        commands={
          formatting
            ? [...marks, ...history, ...blockCommands, ...(includeInsert ? insertion : [])]
            : insertionPicker
              ? insertion
              : blockCommands
        }
        selectedBlock={insertionPicker ? undefined : selectedBlock?.id}
        isCurrent={menuIsCurrent}
        onSelect={runCommand}
        onOpenChange={(open) => {
          if (isCurrent()) onSheetOpenChange(open);
        }}
        trigger={
          <Button
            type="button"
            variant="ghost"
            aria-label={kind !== 'blocks' || title === blockLabel ? title : `${title}: ${blockLabel}`}
            data-editor-block-trigger
            title={kind === 'blocks' ? blockLabel : title}
            className={cn(controlSize, 'shrink-0 gap-0 px-0', labeled && 'w-auto gap-1 px-2')}
            {...focusProps(kind)}
            {...focusPreservingPointer}
          >
            {formatting ? (
              quickReply ? (
                <Ellipsis aria-hidden />
              ) : (
                <span aria-hidden className="font-serif text-lg">
                  Aa
                </span>
              )
            ) : insertionPicker ? (
              <Plus aria-hidden />
            ) : !labeled ? (
              <Pilcrow aria-hidden />
            ) : null}
            {labeled && <span className="max-w-18 truncate">{insertionPicker ? title : blockLabel}</span>}
            {kind === 'blocks' && labeled && <ChevronDown aria-hidden className="size-3.5" />}
          </Button>
        }
      />
    );
  }

  function control(id: string) {
    if (id === 'blocks' || id === 'formatting' || id === 'insert') return picker(id);
    const move = moves.find((item) => item.id === id);
    if (move) {
      const { label, shortcut } = move;
      return (
        <ActionButton
          key={id}
          className={cn(controlSize, 'shrink-0 px-0')}
          label={shortcut ? `${label} (${shortcutLabel(shortcut)})` : label}
          icon={id === 'moveBlockUp' ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
          disabled={!!move.disabled}
          {...focusProps(id)}
          action={() => {
            if (menuIsCurrent()) move.run();
          }}
        />
      );
    }
    const command = commands.get(id);
    if (!command) return null;
    const Icon = commandIcons[id as keyof typeof commandIcons];
    const label = editorCommandLabel(labels, command.label);
    const caption = id === 'blockquote' ? quote : id === 'spoiler' ? spoiler : null;
    const labeled = id === 'blockquote' ? showQuote : showSpoiler;
    return (
      <ActionButton
        key={id}
        label={label}
        icon={<Icon aria-hidden />}
        className={cn(
          controlSize,
          'shrink-0 gap-0 px-0',
          caption && 'w-auto px-1.5',
          caption && (roomy ? 'min-w-11' : 'min-w-9'),
        )}
        action={() => runCommand(command)}
        {...(command.active ? { pressed: command.active(editor) } : {})}
        disabled={disabled(id)}
        {...focusProps(id)}
      >
        {caption && (
          <span aria-hidden className={cn('inline-flex overflow-hidden whitespace-nowrap', labeled ? 'ms-1' : 'w-0')}>
            <span ref={caption.measure} className="shrink-0">
              {label}
            </span>
          </span>
        )}
      </ActionButton>
    );
  }

  return (
    <TooltipProvider delay={600}>
      <div
        ref={measure}
        role="toolbar"
        aria-label={labels.toolbar}
        aria-orientation="horizontal"
        data-slot="editor-touch-bar"
        data-docked={docked || undefined}
        onKeyDownCapture={moveFocus}
        className="flex min-w-0 items-center gap-0.5 py-1 text-popover-foreground"
      >
        {groups.map((group, index) => (
          <div
            key={group[0]}
            className={cn(
              'flex shrink-0 items-center gap-0.5',
              narrow && 'flex-1 justify-between gap-0',
              index > 0 &&
                !(embedded && group === historyIds) &&
                'ms-1 ps-1.5 before:me-0.5 before:h-4 before:border-s before:border-border',
              !narrow && (embedded ? group === historyIds : group === insert) && 'ms-auto',
            )}
          >
            {group.map(control)}
          </div>
        ))}
      </div>
    </TooltipProvider>
  );
}
