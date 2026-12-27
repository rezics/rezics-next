import { defaultKeymap, historyKeymap, isolateHistory } from '@codemirror/commands';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { lazy, Suspense, useCallback, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import type { LocalSession } from './local-session.ts';
import { ManuscriptOutline, type OutlineControls } from './manuscript-outline.tsx';
import type { PreviewTarget } from './manuscript-preview.tsx';
import { markdownBuffer, markdownSource } from './markdown-buffer.ts';

const ManuscriptPreview = lazy(() => import('./manuscript-preview.tsx'));

export type ManuscriptControls = {
  focusOutline: () => void;
  focusView: () => void;
  covered: () => boolean;
  revealLine: (line: number) => void;
};

export function SourceEditor({
  ref,
  session,
  open,
  onClose,
  render,
}: {
  ref: Ref<ManuscriptControls>;
  session: LocalSession;
  open: boolean;
  onClose: () => void;
  render: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const sheets = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const outline = useRef<OutlineControls>(null);
  const [view, setView] = useState<EditorView>();
  const [target, setTarget] = useState<PreviewTarget | null>(null);
  const [missing, setMissing] = useState(false);
  const readOnly = useRef(new Compartment());
  const preview = session.mode === 'preview';

  useLayoutEffect(() => {
    const initial = session.source;
    const editor = new EditorView({
      parent: container.current!,
      state: EditorState.create({
        doc: initial,
        extensions: [
          markdownBuffer(initial),
          readOnly.current.of([]),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.contentAttributes.of({ 'aria-label': 'Markdown source' }),
          EditorView.lineWrapping,
          placeholder('Start writing Markdown…'),
          EditorView.updateListener.of((update) => {
            if (update.docChanged || update.selectionSet) {
              const state = update.state;
              setTarget(null);
              setMissing(false);
              outline.current?.follow(state.doc.lineAt(state.selection.main.head).number);
              if (update.docChanged) {
                session.edit({ length: state.doc.length, read: () => markdownSource(state) });
                render();
              }
            }
          }),
        ],
      }),
    });
    setView(editor);
    editor.focus();
    return () => editor.destroy();
  }, [session, render]);

  useLayoutEffect(() => {
    view?.dispatch({
      effects: readOnly.current.reconfigure([
        EditorState.readOnly.of(session.replacing),
        EditorView.editable.of(!session.replacing),
      ]),
    });
  }, [view, session.replacing]);

  const focusView = useCallback(() => {
    if (!view) return;
    if (preview) panel.current?.focus({ preventScroll: true });
    else {
      view.focus();
      view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head) });
    }
  }, [view, preview]);

  // On compact layouts the picker occupies the entire editing area.
  function covered() {
    return sheets.current?.getClientRects().length === 0;
  }

  function revealLine(number: number) {
    if (!view || view.state.readOnly || view.composing) return;
    const doc = view.state.doc;
    const line = doc.line(Math.min(number, doc.lines));
    const anchor = number > doc.lines ? doc.length : line.from + Number(number === 1 && line.text.startsWith('\uFEFF'));
    view.dispatch({
      selection: { anchor },
      effects: EditorView.scrollIntoView(anchor, { y: 'start', yMargin: 24 }),
      annotations: isolateHistory.of('full'),
    });
    if (!preview) view.focus();
  }

  useImperativeHandle(ref, () => ({ focusOutline: () => outline.current?.focus(), focusView, covered, revealLine }));

  const fallback = useCallback(() => {
    session.show('source');
    setTarget(null);
    setMissing(true);
    render();
  }, [session, render]);

  useLayoutEffect(() => {
    if (preview && missing) setMissing(false);
    else if (missing) focusView();
  }, [preview, missing, focusView]);

  useLayoutEffect(() => {
    if (session.conflict) setTarget(null);
  }, [session.conflict]);

  return (
    <>
      {missing ? (
        <p role="status" className="notice">
          This heading looks different in Live Preview. Showing its source.
        </p>
      ) : null}
      <div className="panes" data-preview={preview} data-outline={open}>
        {view && (
          <ManuscriptOutline
            ref={outline}
            view={view}
            open={open}
            onClose={onClose}
            onJump={(heading, levels) => {
              if (covered()) onClose();
              revealLine(heading.line);
              setTarget({ doc: view.state.doc, heading, levels });
            }}
          />
        )}
        <div ref={sheets} className="sheets">
          <div ref={container} className="source-editor" />
          {preview && view ? (
            <Suspense
              fallback={
                <p className="preview" role="status">
                  Preparing preview…
                </p>
              }
            >
              <ManuscriptPreview
                panel={panel}
                doc={view.state.doc}
                visit={session.visit}
                caret={view.state.selection.main.head}
                target={target?.doc === view.state.doc ? target : null}
                onMissing={fallback}
              />
            </Suspense>
          ) : null}
        </div>
      </div>
    </>
  );
}
