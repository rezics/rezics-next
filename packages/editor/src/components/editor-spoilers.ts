import { Extension } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
import { ReplaceStep } from '@tiptap/pm/transform';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

const masks = new PluginKey<DecorationSet>('editorSpoilers');
const selector = '[data-slot="editor-spoiler-mask"]';

function mask(from: number, to: number, label: string, readOnly = false) {
  return Decoration.inline(from, to, {
    nodeName: 'span',
    class: 'opacity-70 blur-[0.38em]',
    'data-slot': 'editor-spoiler-mask',
    title: label,
    ...(readOnly ? { role: 'button', tabindex: '0', 'aria-label': label } : {}),
  });
}

/** Formatting can split a single spoiler across text nodes. */
function spoilerRanges(doc: Node) {
  const ranges: { from: number; to: number }[] = [];
  doc.descendants((node, from) => {
    if (!node.isInline || !node.marks.some((mark) => mark.type.name === 'spoiler')) return;
    const previous = ranges.at(-1);
    if (previous?.to === from) previous.to += node.nodeSize;
    else ranges.push({ from, to: from + node.nodeSize });
    return false;
  });
  return ranges;
}

function suppliedMasks(doc: Node, label: string) {
  return DecorationSet.create(
    doc,
    spoilerRanges(doc).map(({ from, to }) => mask(from, to, label)),
  );
}

/** A complete nonempty text block needs two boundaries and at least one inline unit. */
function insertsBlocks(tr: Transaction) {
  return tr.steps.some(
    (step) => step instanceof ReplaceStep && step.slice.content.firstChild?.isBlock && step.slice.size >= 3,
  );
}

/**
 * Moving a block deletes its inline decorations before inserting the block again.
 * Native history replays the same replacements, without command-specific metadata.
 */
function restoreBlocks(tr: Transaction, previous: DecorationSet, mapped: DecorationSet, label: string) {
  const span = tr.changedRange();
  if (!span) return mapped;
  const { from, to } = span;
  const inverse = tr.mapping.invert();
  const inserted: { node: Node; at: number }[] = [];
  const ids = new Set<string>();
  const ambiguous = new Set<string>();
  tr.doc.nodesBetween(from, to, (node, at) => {
    if (!node.isTextblock) return;
    // Blocks between the source and destination still map normally.
    if (at >= from && at + node.nodeSize <= to && inverse.mapResult(at + 1).deletedAcross) {
      inserted.push({ node, at });
      const id = node.attrs.id;
      if (id && !ids.has(id)) ids.add(id);
      else ambiguous.add(id);
    }
    return false;
  });
  if (!inserted.length) return mapped;

  // The unchanged suffix has the same length on both sides. Collect old masks once
  // to avoid searching the decoration tree separately for each paragraph.
  const oldEnd = to + tr.before.content.size - tr.doc.content.size;
  const hidden = previous.find(from, oldEnd).sort((a, b) => a.from - b.from);
  let index = 0;
  const removed = new Map<string, { node: Node; at: number; masks: Decoration[] }>();
  tr.before.nodesBetween(from, oldEnd, (node, at) => {
    if (!node.isTextblock) return;
    const id = node.attrs.id;
    if (!ids.has(id) || at < from || at + node.nodeSize > oldEnd) return false;
    if (removed.has(id) || !tr.mapping.mapResult(at + 1).deletedAcross) ambiguous.add(id);
    while (index < hidden.length && hidden[index]!.from < at) index++;
    const start = index;
    while (index < hidden.length && hidden[index]!.from < at + node.nodeSize) index++;
    removed.set(id, { node, at, masks: hidden.slice(start, index) });
    return false;
  });

  const additions: Decoration[] = [];
  for (const { node, at } of inserted) {
    const original = removed.get(node.attrs.id);
    if (original?.node.eq(node) && !ambiguous.has(node.attrs.id)) {
      const delta = at - original.at;
      for (const range of original.masks) additions.push(mask(range.from + delta, range.to + delta, label));
    } else {
      for (const range of spoilerRanges(node)) additions.push(mask(at + 1 + range.from, at + 1 + range.to, label));
    }
  }
  return mapped.add(tr.doc, additions);
}

function targetMask(event: Event) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  return target.closest(selector) ?? target.closest('[data-spoiler]')?.querySelector(selector);
}

/** Editor decorations never enter document marks, clipboard serialization or history. */
export function editorSpoilers(reset: PluginKey, presentation: () => { label: string; readOnly: boolean }) {
  return Extension.create({
    name: 'editorSpoilers',
    addProseMirrorPlugins() {
      let pressedLink = false;
      function reveal(view: EditorView, target: Element) {
        const position = view.posAtDOM(target, 0);
        view.dispatch(view.state.tr.setMeta(masks, position).setMeta('addToHistory', false));
      }
      return [
        new Plugin({
          key: masks,
          state: {
            init: (_, state) => suppliedMasks(state.doc, presentation().label),
            apply(transaction, previous) {
              if (transaction.getMeta(reset)) return suppliedMasks(transaction.doc, presentation().label);
              let current = previous.map(transaction.mapping, transaction.doc);
              const position = transaction.getMeta(masks);
              if (typeof position === 'number') return current.remove(current.find(position, position));
              if (!transaction.selectionSet && !transaction.docChanged) return current;
              if (current !== DecorationSet.empty) {
                const { from, to, empty } = transaction.selection;
                current = current.remove(
                  current
                    .find(from, to)
                    .filter((range) =>
                      empty ? from > range.from && from <= range.to : from < range.to && to > range.from,
                    ),
                );
              }
              // A restored history selection is not a request to reveal a newly inserted passage.
              return insertsBlocks(transaction)
                ? restoreBlocks(transaction, previous, current, presentation().label)
                : current;
            },
          },
          props: {
            decorations(state) {
              const current = masks.getState(state);
              const { label, readOnly } = presentation();
              if (!current || current === DecorationSet.empty || !readOnly) return current;
              // An existing link is already a keyboard target for the range.
              const link = state.schema.marks.link;
              return DecorationSet.create(
                state.doc,
                current
                  .find()
                  .map(({ from, to }) => mask(from, to, label, !link || !state.doc.rangeHasMark(from, to, link))),
              );
            },
            handleDOMEvents: {
              mousedown(_view, event) {
                // Native selection can retire the decoration before the link receives its click.
                pressedLink = !!targetMask(event)?.closest('a');
                return false;
              },
              click(view, event) {
                const target = targetMask(event);
                const guard = pressedLink && event.detail > 0;
                pressedLink = false;
                if (!target && !guard) return false;
                event.preventDefault();
                if (target && view.dom.getAttribute('aria-disabled') !== 'true') reveal(view, target);
                return true;
              },
              keydown(view, event) {
                if (view.editable || event.isComposing || !['Enter', ' '].includes(event.key)) return false;
                const target = targetMask(event);
                if (!target || !presentation().readOnly) return false;
                event.preventDefault();
                const focus = target.closest('a') ?? view.dom;
                reveal(view, target);
                focus.focus({ preventScroll: true });
                return true;
              },
            },
          },
        }),
      ];
    },
  });
}
