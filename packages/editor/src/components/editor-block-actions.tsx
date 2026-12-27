'use client';

import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { identifiableNodeNames } from '@rezics/document';
import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Fragment, type Node, type ResolvedPos } from '@tiptap/pm/model';
import { Selection, TextSelection, type Transaction } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { Ellipsis } from 'lucide-react';
import { useCallback, useLayoutEffect, useState } from 'react';
import { behaviorControlLabels } from './editor-behavior-labels.ts';
import { availableCommands, blockCommands, type EditorCommand } from './editor-commands.ts';
import { editorCommandLabel, type RichTextEditorLabels } from './editor-labels.ts';
import { indentList, outdentList, toggleTask } from './editor-list-behavior.ts';
import type { EditorBehaviorAction } from './editor-behavior-actions.ts';
import { editorCommandsForPresentation } from './editor-command-preferences.ts';
import { MoveBlocksDialog, type MoveTarget } from './editor-move-blocks.tsx';
import { returnFocus } from './editor-menu-helpers.ts';

export const blockActionNames = ['moveBlockUp', 'moveBlockDown', 'duplicateBlock', 'deleteBlock'] as const;
export type BlockActionName = (typeof blockActionNames)[number];
const identified = new Set<string>(identifiableNodeNames);
const listActions = { indentList, outdentList, toggleTask };
const operationNames = ['moveBlocksTo', ...blockActionNames, ...Object.keys(listActions)] as (
  | 'moveBlocksTo'
  | keyof typeof listActions
  | BlockActionName
)[];

export type ListMoveLabels = { moveBlockUp: string; moveBlockDown: string };
export function isAdjacentMove(name: string): name is keyof ListMoveLabels {
  return name === 'moveBlockUp' || name === 'moveBlockDown';
}

type BlockRange = { parent: Node; nodes: Node[]; from: number; to: number; first: number; last: number };

function currentBlocks(editor: Editor): BlockRange | null {
  const { selection, doc } = editor.state;
  const { $from, $to } = selection;
  const first = $from.index(0);
  const last = Math.max(first, $to.index(0) - ($to.depth === 0 ? 1 : 0));
  if (last >= doc.childCount || ($from.depth === 0 && selection.empty)) return null;
  return blockRange(doc, first, last, $from.depth === 0 ? $from.pos : $from.before(1));
}

// A partial selection must never lift a row out of its list or take an entire table.
function listDepth(position: ResolvedPos): number {
  for (let depth = position.depth; depth > 0; depth--) {
    const type = position.node(depth).type.name;
    if (type === 'table') return -1;
    if (type === 'listItem' || type === 'taskItem') return depth - 1;
  }
  return 0;
}

function adjacentBlocks(editor: Editor, whole: BlockRange | null): BlockRange | null {
  const { selection } = editor.state;
  if (!(selection instanceof TextSelection)) return null;
  const { $from, $to } = selection;
  const depth = listDepth($from);
  if (depth < 0 || depth !== listDepth($to) || $from.start(depth) !== $to.start(depth)) return null;
  if (!depth) return whole;
  return blockRange($from.node(depth), $from.index(depth), $to.index(depth), $from.before(depth + 1));
}

function blockRange(doc: Node, first: number, last: number, from: number): BlockRange {
  const nodes: Node[] = [];
  let to = from;
  for (let index = first; index <= last; index += 1) {
    const node = doc.child(index);
    nodes.push(node);
    to += node.nodeSize;
  }
  return { parent: doc, nodes, from, to, first, last };
}

function leavesUnresolvedFootnote(doc: Node, block: BlockRange): boolean {
  const removed = new Set(
    block.nodes.filter((node) => node.type.name === 'footnoteDefinition').map((node) => node.attrs.label),
  );
  if (!removed.size) return false;
  let referenced = false;
  const inspect = (node: Node) => {
    if (referenced) return false;
    if (node.type.name === 'footnoteReference' && removed.has(node.attrs.label)) referenced = true;
    return !referenced;
  };
  if (block.from > 0) doc.nodesBetween(0, block.from, inspect);
  if (!referenced && block.to < doc.content.size) doc.nodesBetween(block.to, doc.content.size, inspect);
  return referenced;
}

function canApplyBlockRange(editor: Editor, block: BlockRange, name: BlockActionName): boolean {
  if (name === 'moveBlockUp') return block.first > 0;
  if (name === 'moveBlockDown') return block.last < block.parent.childCount - 1;
  if (name === 'deleteBlock') return !leavesUnresolvedFootnote(editor.state.doc, block);
  return true;
}

export function canRunBlockAction(editor: Editor, name: BlockActionName): boolean {
  if (editor.isDestroyed || !editor.isEditable || editor.view.composing) return false;
  const block = currentBlocks(editor);
  return block !== null && canApplyBlockRange(editor, block, name);
}

function duplicateNode(node: Node, copiedLabels: ReadonlyMap<string, string>): Node {
  const note = ['footnoteDefinition', 'footnoteReference'].includes(node.type.name)
    ? copiedLabels.get(node.attrs.label)
    : undefined;
  if (node.isText) return node;
  return node.type.create(
    {
      ...node.attrs,
      ...(identified.has(node.type.name) ? { id: crypto.randomUUID() } : {}),
      ...(note ? { label: note } : {}),
    },
    Fragment.fromArray(
      Array.from({ length: node.childCount }, (_, index) => duplicateNode(node.child(index), copiedLabels)),
    ),
    node.marks,
  );
}

/** A moved unit is inserted intact; duplication assigns every identified descendant a new ID. */
export function runBlockAction(
  editor: Editor,
  name: BlockActionName | { before: number; section?: { first: number; last: number; from: number } },
  isCurrent: () => boolean,
  withinList = false,
): boolean {
  if (!isCurrent() || editor.isDestroyed || !editor.isEditable || editor.view.composing) return false;
  const section = typeof name === 'object' && name.section;
  const whole = section
    ? blockRange(editor.state.doc, section.first, section.last, section.from)
    : currentBlocks(editor);
  const block = withinList && typeof name === 'string' && isAdjacentMove(name) ? adjacentBlocks(editor, whole) : whole;
  if (!block || (typeof name === 'string' && !canApplyBlockRange(editor, block, name))) return false;
  const { doc, selection } = editor.state;
  const transaction = closeHistory(editor.state.tr);
  let newPos = block.from;
  if (typeof name === 'object' || name === 'moveBlockUp' || name === 'moveBlockDown') {
    // All destinations are sibling gaps in the original document. Map only the gap
    // across removal so positions in the intervening passage still map normally.
    const gap =
      typeof name === 'object'
        ? name.before
        : name === 'moveBlockUp'
          ? block.from - block.parent.child(block.first - 1).nodeSize
          : block.to + block.parent.child(block.last + 1).nodeSize;
    if (
      gap < 0 ||
      gap > doc.content.size ||
      (gap >= block.from && gap <= block.to) ||
      doc.resolve(gap).parent !== block.parent
    )
      return false;
    transaction.delete(block.from, block.to);
    newPos = transaction.mapping.map(gap);
    transaction.insert(newPos, Fragment.fromArray(block.nodes));
  } else if (name === 'duplicateBlock') {
    const labels = new Set<string>();
    if (block.nodes.some((node) => node.type.name === 'footnoteDefinition'))
      doc.forEach((node) => {
        if (node.type.name === 'footnoteDefinition') labels.add(node.attrs.label);
      });
    const copiedLabels = new Map<string, string>();
    for (const node of block.nodes) {
      if (node.type.name !== 'footnoteDefinition') continue;
      let label: string;
      let index = 1;
      do {
        label = `${String(node.attrs.label).slice(0, 110)}-copy-${index++}`;
      } while (labels.has(label));
      labels.add(label);
      copiedLabels.set(node.attrs.label, label);
    }
    const copies = block.nodes.map((node) => duplicateNode(node, copiedLabels));
    newPos = block.to;
    transaction.insert(block.to, Fragment.fromArray(copies));
  } else {
    transaction.delete(block.from, block.to);
    let ordinaryBlocks = 0;
    transaction.doc.forEach((node) => {
      if (node.type.name !== 'footnoteDefinition') ordinaryBlocks++;
    });
    if (ordinaryBlocks === 0) transaction.insert(0, editor.schema.nodes.paragraph!.create({ id: crypto.randomUUID() }));
    transaction.setSelection(
      TextSelection.near(transaction.doc.resolve(Math.min(block.from, transaction.doc.content.size))),
    );
  }
  // A section can be moved from the outline while the selection stays elsewhere.
  // The normal transaction mapping already carries that selection across both steps.
  if (name !== 'deleteBlock' && (!section || (selection.from >= block.from && selection.to <= block.to))) {
    const delta = newPos - block.from;
    const json = selection.toJSON();
    try {
      transaction.setSelection(
        Selection.fromJSON(transaction.doc, {
          ...json,
          ...(typeof json.anchor === 'number' ? { anchor: json.anchor + delta } : {}),
          ...(typeof json.head === 'number' ? { head: json.head + delta } : {}),
        }),
      );
    } catch {
      transaction.setSelection(TextSelection.near(transaction.doc.resolve(newPos + 1)));
    }
  }
  if (name !== 'deleteBlock' && editor.state.storedMarks) transaction.setStoredMarks(editor.state.storedMarks);
  editor.view.dispatch(transaction.scrollIntoView());
  if (doc === editor.state.doc) return false;
  if (isCurrent() && !editor.isDestroyed && editor.isEditable) {
    // Typing immediately at the restored caret must have its own undo step.
    editor.view.dispatch(closeHistory(editor.state.tr));
    editor.view.focus();
  }
  return true;
}

export const blockOperationCommands: readonly EditorCommand[] = blockActionNames.map((name) => ({
  id: name,
  label: name,
  available: (editor) => canRunBlockAction(editor, name),
  run: (editor) => runBlockAction(editor, name, () => true),
}));

export function BlockActions({
  editor,
  labels,
  isCurrent,
  onCommands,
  adjacentMoves,
}: {
  adjacentMoves?: ListMoveLabels | undefined;
  editor: Editor;
  labels: RichTextEditorLabels;
  isCurrent: () => boolean;
  onCommands?: (commands: readonly EditorBehaviorAction[]) => void;
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const block = currentBlocks(current);
      const adjacent = adjacentMoves ? adjacentBlocks(current, block) : block;
      const editable = current.isEditable && !current.view.composing;
      const excerpt = (node: Node) => node.textBetween(0, Math.min(node.content.size, 100), ' ', ' ').trim();
      return {
        block: block ? String(block.nodes[0]!.attrs.id ?? block.from) : undefined,
        target: block
          ? {
              first: excerpt(block.nodes[0]!),
              last: block.nodes.length > 1 ? excerpt(block.nodes.at(-1)!) : undefined,
              count: block.nodes.length,
            }
          : undefined,
        listMove: !!adjacent && adjacent.parent !== current.state.doc,
        canMoveWhole: editable && !!block && block.nodes.length < current.state.doc.childCount,
        can: Object.fromEntries(
          blockActionNames.map((name) => {
            const target = isAdjacentMove(name) ? adjacent : block;
            // A composition can finish without a final transaction. Check composition at dispatch.
            const enabled = adjacentMoves && isAdjacentMove(name) ? current.isEditable : editable;
            return [name, enabled && target !== null && canApplyBlockRange(current, target, name)];
          }),
        ) as Record<BlockActionName, boolean>,
        list: {
          indentList: indentList(current, false),
          outdentList: outdentList(current, false),
          toggleTask: toggleTask(current, false),
        },
        presented: editorCommandsForPresentation(
          operationNames.map((id) => ({ id })),
          current,
        ),
      };
    },
  });
  const [revision, setRevision] = useState(0);
  const [move, setMove] = useState<MoveTarget | null>(null);
  const openMove = useCallback(() => {
    if (!isCurrent() || editor.isDestroyed || !editor.isEditable || editor.view.composing) return false;
    const block = currentBlocks(editor);
    const { doc, selection } = editor.state;
    if (!block || block.nodes.length === doc.childCount) return false;
    setMove({ doc, selection, first: block.first, last: block.last });
    return true;
  }, [editor, isCurrent]);
  useLayoutEffect(() => {
    const update = ({ transaction }: { transaction: Transaction }) => {
      if (transaction.docChanged || transaction.selectionSet) {
        setRevision((value) => value + 1);
        setMove(null);
      }
    };
    editor.on('transaction', update);
    return () => {
      editor.off('transaction', update);
    };
  }, [editor]);
  const canMove = state.canMoveWhole;
  const labelFor = useCallback(
    (name: (typeof operationNames)[number]) =>
      state.listMove && adjacentMoves && isAdjacentMove(name)
        ? adjacentMoves[name]
        : (labels[name] ?? behaviorControlLabels[name]),
    [state.listMove, adjacentMoves, labels],
  );
  const applyAction = useCallback(
    (name: BlockActionName) => {
      if (!runBlockAction(editor, name, isCurrent, !!adjacentMoves)) return false;
      if (adjacentMoves && isAdjacentMove(name)) revealAfterMove(editor, isCurrent, 'if-covered');
      return true;
    },
    [editor, isCurrent, adjacentMoves],
  );
  const moveLabel = labels.moveBlocksTo ?? behaviorControlLabels.moveBlocksTo;
  useLayoutEffect(() => {
    onCommands?.([
      { id: 'moveBlocksTo', label: moveLabel, disabled: !canMove, afterPaletteClose: true, run: openMove },
      ...blockActionNames.map((name) => ({
        id: name,
        label: labelFor(name),
        disabled: !state.can[name],
        run: () => applyAction(name),
      })),
      ...Object.entries({ indentList, outdentList, toggleTask }).map(([id, run]) => ({
        id,
        label: labels[id as keyof typeof state.list] ?? behaviorControlLabels[id as keyof typeof state.list],
        disabled: !state.list[id as keyof typeof state.list],
        run: () => {
          if (!isCurrent()) return false;
          const handled = run(editor);
          if (handled && isCurrent()) editor.view.focus();
          return handled;
        },
      })),
    ]);
    return () => onCommands?.([]);
  }, [
    onCommands,
    editor,
    labels,
    isCurrent,
    state.can,
    state.list,
    openMove,
    canMove,
    moveLabel,
    labelFor,
    applyAction,
  ]);
  const admitted = { doc: editor.state.doc, selection: editor.state.selection };
  const current = () =>
    isCurrent() &&
    !editor.isDestroyed &&
    editor.isEditable &&
    !editor.view.composing &&
    editor.state.doc === admitted.doc &&
    editor.state.selection.eq(admitted.selection);
  if (!isCurrent() || !state.block) return null;
  const entries: MenuEntry[] = [
    ...state.presented.map(({ id: name }): MenuEntry => ({
      type: name === 'deleteBlock' ? 'destructive' : 'item',
      label: labelFor(name),
      disabled:
        name === 'moveBlocksTo'
          ? !canMove
          : name in state.list
            ? !state.list[name as keyof typeof state.list]
            : !state.can[name as BlockActionName],
      onSelect: () => {
        if (!current()) return;
        if (name === 'moveBlocksTo') {
          openMove();
          return;
        }
        if (name in listActions) listActions[name as keyof typeof listActions](editor);
        else applyAction(name as BlockActionName);
        returnFocus(editor, isCurrent)();
      },
    })),
    { type: 'separator' },
    ...availableCommands(blockCommands, editor).map((command): MenuEntry => ({
      type: 'item',
      label: `${labels.turnInto}: ${editorCommandLabel(labels, command.label)}`,
      onSelect: () => {
        if (current()) {
          command.run(editor, () => undefined);
          returnFocus(editor, isCurrent)();
        }
      },
    })),
  ];
  const title = labels.blockActions ?? behaviorControlLabels.blockActions;
  const target = state.target;
  const targetLabel =
    target && target.count > 1 ? `${target.count} · ${target.first} … ${target.last ?? ''}` : target?.first;
  return (
    <div data-slot="editor-block-actions">
      <Menu
        key={`${state.block}:${revision}`}
        title={title}
        sheetDescription={targetLabel}
        entries={entries}
        trigger={
          <Button
            type="button"
            variant="ghost"
            className="ui-control-sm text-start"
            onMouseDown={(event) => event.preventDefault()}
          >
            <Ellipsis aria-hidden="true" />
            <span className="min-w-0">{title}</span>
            {targetLabel ? <bdi className="max-w-36 truncate text-muted-foreground">{targetLabel}</bdi> : null}
          </Button>
        }
      />
      {move ? (
        <MoveBlocksDialog
          target={move}
          labels={labels}
          onClose={() => {
            setMove(null);
            returnFocus(editor, isCurrent)();
          }}
          onMove={(before) => {
            if (!current() || move.doc !== editor.state.doc || !move.selection.eq(editor.state.selection)) return;
            if (!runBlockAction(editor, { before }, isCurrent)) return;
            revealAfterMove(editor, isCurrent);
          }}
        />
      ) : null}
    </div>
  );
}

export function revealAfterMove(editor: Editor, isCurrent: () => boolean, mode: 'dialog' | 'if-covered' = 'dialog') {
  const { selection } = editor.state;
  if (mode === 'dialog') returnFocus(editor, isCurrent)();
  // The modal locks scrolling during dispatch. Reveal the landing in context once it releases.
  requestAnimationFrame(() => {
    if (!isCurrent() || editor.isDestroyed || !editor.view.hasFocus() || editor.state.selection !== selection) return;
    const { $head } = selection;
    if (mode === 'if-covered') {
      // Native scrollIntoView cannot see sticky save controls over the text.
      const { dom } = editor.view;
      const caret = editor.view.coordsAtPos($head.pos);
      if (dom.contains(dom.ownerDocument.elementFromPoint(caret.left, caret.top + 1))) return;
    }
    const block = editor.view.nodeDOM($head.depth ? $head.before() : selection.from);
    if (block instanceof HTMLElement && block.clientHeight < window.innerHeight / 2)
      block.scrollIntoView({ block: 'center', inline: 'nearest' });
    else editor.view.dispatch(editor.state.tr.scrollIntoView());
  });
}
