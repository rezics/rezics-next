import type { Editor } from '@tiptap/core';
import type { EditorView } from '@tiptap/pm/view';
import type { Transaction } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { extensionContext } from './document-extension.ts';
import {
  currentExtensionRequest,
  extensionSnapshot,
  extensionShortcut,
  insertExtension,
  insertExtensionText,
  prepareBlockInsertion,
  prepareRevision,
  selectedProse,
  type EditorExtensionTools,
  type ExtensionRequest,
} from './editor-extension-commands.ts';
import { returnFocus } from './editor-menu-helpers.ts';

export type ExtensionShortcutHandler = (
  view: EditorView,
  from: number,
  to: number,
  text: string,
  defaultInsert: () => Transaction,
) => boolean;

/** One visit owns the toolbar and all typed requests, even when the picker lives in a portal. */
export function ExtensionTools({
  editor,
  render,
  shortcuts,
  handleShortcut,
  isCurrent,
}: {
  editor: Editor;
  render: (tools: EditorExtensionTools) => ReactNode;
  shortcuts?: readonly string[];
  handleShortcut: RefObject<ExtensionShortcutHandler | null>;
  isCurrent: () => boolean;
}) {
  const mounted = useRef(false);
  const next = useRef(0);
  const [request, setRequest] = useState<ExtensionRequest | null>(null);
  const active = useRef<ExtensionRequest | null>(null);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    if (!shortcuts?.length) return;
    handleShortcut.current = (view, from, to, text, defaultInsert) =>
      isCurrent() &&
      view === editor.view &&
      extensionShortcut(view, from, to, text, defaultInsert, shortcuts, (range) => {
        if (!isCurrent()) return;
        active.current = { ...range, id: ++next.current };
        setRequest(active.current);
      });
    return () => {
      handleShortcut.current = null;
    };
  }, [editor, isCurrent, shortcuts, handleShortcut]);
  const { context, stale } = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const { $from, from, to } = current.state.selection;
      return {
        context: extensionContext($from, request ? request.to - request.from : to - from),
        stale: request !== null && !currentExtensionRequest(current, request),
      };
    },
  });
  useLayoutEffect(() => {
    if (stale && active.current === request) {
      active.current = null;
      setRequest(null);
    }
  }, [request, stale]);
  const tools = useMemo<EditorExtensionTools>(() => {
    const current = () => mounted.current && active.current === request && isCurrent();
    const dismiss = () => {
      if (!current()) return;
      active.current = null;
      setRequest(null);
      returnFocus(editor, isCurrent)();
    };
    return {
      context,
      request: stale ? null : (request?.id ?? null),
      shortcut: !stale && request ? request.doc.textBetween(request.from, request.to) : null,
      dismiss,
      snapshot: () => (request ? null : extensionSnapshot(editor, current)),
      selectedProse: () => selectedProse(editor, current),
      prepareRevision: () => (request ? null : prepareRevision(editor, current)),
      prepareInsertion(options) {
        const insert = prepareBlockInsertion(editor, current, request, options);
        if (!insert) return null;
        return (body) => {
          if (!insert(body)) return false;
          dismiss();
          return true;
        };
      },
      insertText(value) {
        if (request || !insertExtensionText(editor, value, current)) return false;
        dismiss();
        return true;
      },
      insert(input) {
        if (!insertExtension(editor, input, current, request)) return false;
        dismiss();
        return true;
      },
    };
  }, [context, request, stale, editor, isCurrent]);
  return render(tools);
}
