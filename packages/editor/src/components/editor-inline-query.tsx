import { Button } from '@rezics/ui/shadcn/button';
import type { Editor, EditorEvents } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { useEditorState } from '@tiptap/react';
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { DocumentExtensionInput } from './document-extension.ts';
import {
  currentExtensionRequest,
  extensionShortcut,
  insertExtension,
  type ExtensionRequest,
} from './editor-extension-commands.ts';
import type { ExtensionShortcutHandler } from './editor-extension-tools.tsx';
import { menuPlacement, returnFocus, suggestionKey, type MenuPlacement } from './editor-menu-helpers.ts';

export type InlineQuery = {
  text: string;
  blockId: string;
  field: HTMLElement;
  keys: RefObject<((event: KeyboardEvent) => boolean) | null>;
  insert: (input: DocumentExtensionInput) => boolean;
  dismiss: () => void;
  current: () => boolean;
};

export type InlineQueryOptions = {
  trigger: string;
  label: string;
  render: (query: InlineQuery) => ReactNode;
};

type Request = ExtensionRequest & { start: number; blockId: string };

function anchor(editor: Editor) {
  const { selection, storedMarks } = editor.state;
  const { parent } = selection.$from;
  if (!selection.empty || !parent.isTextblock || parent.type.name === 'codeBlock' || !parent.attrs.id) return;
  if ((storedMarks ?? selection.$from.marks()).some((mark) => ['link', 'code', 'spoiler'].includes(mark.type.name)))
    return;
  for (let i = selection.$from.depth; i > 0; i--) if (selection.$from.node(i).attrs.conceal) return;
  return parent.attrs.id as string;
}

/** Keep the literal query in the editor. Only typing at the same caret extends its replacement range. */
export function EditorInlineQuery({
  editor,
  options,
  isCurrent,
  shortcut,
}: {
  editor: Editor;
  options: InlineQueryOptions;
  isCurrent: () => boolean;
  shortcut: RefObject<ExtensionShortcutHandler | null>;
}) {
  const { trigger } = options;
  const active = useRef<Request | null>(null);
  const generation = useRef(0);
  const [request, show] = useState<Request | null>(null);
  const keys = useRef<InlineQuery['keys']['current']>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [placement, place] = useState<MenuPlacement>();
  const available = useEditorState({ editor, selector: ({ editor }) => !!anchor(editor) });

  function update(next: Request | null) {
    active.current = next;
    show(next);
  }

  useLayoutEffect(() => {
    const field = editor.view.dom;
    shortcut.current = (view, from, to, text, insert) => {
      if (!isCurrent() || view !== editor.view || !trigger.endsWith(text)) return false;
      const blockId = anchor(editor);
      return (
        !!blockId &&
        extensionShortcut(view, from, to, text, insert, [trigger], (range) => {
          if (isCurrent()) update({ ...range, blockId, start: range.to, id: ++generation.current });
        })
      );
    };
    let frame = 0;
    // Composition can span many transactions. Only consider the committed text after the editor has flushed it.
    function committed() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => follow());
    }
    function follow(event?: EditorEvents['transaction']) {
      const last = active.current;
      if (!last || editor.view.composing) return;
      const { doc, selection } = editor.state;
      if (doc === last.doc && selection.eq(last.selection)) return;
      const to = selection.from;
      if (
        !isCurrent() ||
        doc === last.doc ||
        (event && !event.transaction.docChanged) ||
        last.blockId !== anchor(editor) ||
        to < last.start ||
        to - last.start > 512 ||
        selection.$from.start() > last.from ||
        to !== last.to + doc.content.size - last.doc.content.size ||
        doc.textBetween(last.from, last.start) !== last.doc.textBetween(last.from, last.start) ||
        /[\[\]\n\ufffc]/u.test(doc.textBetween(last.start, to, '', '\ufffc'))
      )
        return update(null);
      update({ ...last, doc, selection, to });
    }
    function key(event: KeyboardEvent) {
      if (!active.current || editor.view.composing || !suggestionKey(event) || !isCurrent()) return;
      if (event.key !== 'Escape' && !keys.current?.(event)) return;
      if (event.key === 'Escape') update(null);
      event.preventDefault();
      event.stopPropagation();
    }
    function outside(event: Event) {
      const target = event.target;
      if (
        active.current &&
        target instanceof Node &&
        !panel.current?.contains(target) &&
        (event.type === 'pointerdown' || !field.contains(target))
      )
        update(null);
    }
    editor.on('transaction', follow);
    field.addEventListener('compositionend', committed);
    field.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    return () => {
      shortcut.current = null;
      active.current = null;
      editor.off('transaction', follow);
      cancelAnimationFrame(frame);
      field.removeEventListener('compositionend', committed);
      field.removeEventListener('keydown', key, true);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
    };
  }, [editor, isCurrent, shortcut, trigger]);

  useLayoutEffect(() => {
    const menu = panel.current;
    if (!request || !menu) return;
    function position() {
      if (!isCurrent() || editor.isDestroyed || active.current !== request) return;
      const at = editor.view.coordsAtPos(request!.to);
      place(menuPlacement(new DOMRect(at.left, at.top, 0, at.bottom - at.top), menu, 200, 340));
    }
    const observer = new ResizeObserver(position);
    observer.observe(menu);
    observer.observe(editor.view.dom);
    position();
    window.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    window.visualViewport?.addEventListener('resize', position);
    window.visualViewport?.addEventListener('scroll', position);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
      window.visualViewport?.removeEventListener('resize', position);
      window.visualViewport?.removeEventListener('scroll', position);
    };
  }, [request, editor, isCurrent]);

  const current = () =>
    !!request &&
    isCurrent() &&
    active.current === request &&
    !editor.isDestroyed &&
    !editor.view.composing &&
    currentExtensionRequest(editor, request);
  function dismiss() {
    if (request !== active.current) return;
    update(null);
    returnFocus(editor, isCurrent)();
  }
  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={!available}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (!isCurrent() || editor.view.composing) return;
          const blockId = anchor(editor);
          if (!blockId) return;
          editor.view.focus();
          editor.view.dispatch(editor.state.tr.scrollIntoView());
          const { doc, selection } = editor.state;
          const from = selection.from;
          update({ doc, selection, from, start: from, to: from, blockId, id: ++generation.current });
        }}
      >
        {options.label} <kbd className="text-muted-foreground">{trigger}</kbd>
      </Button>
      {request && (
        <div
          ref={panel}
          key={request.id}
          style={{ position: 'fixed', width: 340, ...placement }}
          onMouseDown={(event) => {
            if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
          }}
          className="z-50 overflow-y-auto overscroll-contain rounded-xl border bg-popover text-sm text-popover-foreground shadow-md [overflow-wrap:anywhere]"
        >
          {options.render({
            text: request.doc.textBetween(request.start, request.to),
            blockId: request.blockId,
            field: editor.view.dom,
            keys,
            current,
            dismiss,
            insert(input) {
              if (!input.inline || !current() || !insertExtension(editor, input, isCurrent, request)) return false;
              if (!editor.isDestroyed) editor.view.dispatch(closeHistory(editor.state.tr));
              returnFocus(editor, isCurrent)();
              return true;
            },
          })}
        </div>
      )}
    </>
  );
}
