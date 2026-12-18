import { inlineSpoilerMaskClass } from '@rezics/ui/inline-spoiler-blur';
import { Extension } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

const masks = new PluginKey<DecorationSet>('editorSpoilers');
const selector = '[data-slot="editor-spoiler-mask"]';

function mask(from: number, to: number, label: string, readOnly = false) {
  return Decoration.inline(from, to, {
    nodeName: 'span',
    class: inlineSpoilerMaskClass,
    'data-slot': 'editor-spoiler-mask',
    title: label,
    ...(readOnly ? { role: 'button', tabindex: '0', 'aria-label': label } : {}),
  });
}

/** Seed only from the supplied document. Formatting can split a single spoiler across text nodes. */
function suppliedMasks(doc: Node, label: string) {
  const ranges: { from: number; to: number }[] = [];
  doc.descendants((node, from) => {
    if (!node.isInline || !node.marks.some((mark) => mark.type.name === 'spoiler')) return;
    const previous = ranges.at(-1);
    if (previous?.to === from) previous.to += node.nodeSize;
    else ranges.push({ from, to: from + node.nodeSize });
    return false;
  });
  return DecorationSet.create(
    doc,
    ranges.map(({ from, to }) => mask(from, to, label)),
  );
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
              const current = previous.map(transaction.mapping, transaction.doc);
              if (current === DecorationSet.empty) return current;
              const position = transaction.getMeta(masks);
              if (typeof position === 'number') return current.remove(current.find(position, position));
              if (!transaction.selectionSet && !transaction.docChanged) return current;
              const { from, to, empty } = transaction.selection;
              return current.remove(
                current
                  .find(from, to)
                  .filter((range) =>
                    empty ? from > range.from && from <= range.to : from < range.to && to > range.from,
                  ),
              );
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
