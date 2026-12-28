import { defaultKeymap, historyKeymap, isolateHistory } from '@codemirror/commands';
import { Compartment, EditorSelection, EditorState } from '@codemirror/state';
import { EditorView, highlightActiveLineGutter, keymap, lineNumbers, placeholder } from '@codemirror/view';
import {
  lazy,
  Suspense,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type Ref,
} from 'react';
import type { LocalSession } from './local-session.ts';
import { ManuscriptOutline, outlineLine, type OutlineControls } from './manuscript-outline.tsx';
import type { PreviewTarget } from './manuscript-preview.tsx';
import type { ReviewedDraft } from './reviewed-draft.ts';
import { markdownBuffer, markdownSource, reviewTransaction } from './markdown-buffer.ts';
import { exchanged, movePlace, sceneHistory } from './scene-history.ts';
import { MoveDialog } from './move-dialog.tsx';
import type { MoveRequest } from './scene-move.ts';
import type { FileLink } from './file-links.ts';
import { JumpHistory } from './jump-history.tsx';
import { FindDialog } from './find-dialog.tsx';
import { activeTask, sourceLists, toggleTask } from './source-lists.ts';
import { sourceWrapping } from './source-wrapping.ts';
import { lineAnchor, type ManuscriptNavigation, type Place, type PreviewPosition } from './manuscript-navigation.ts';

const FileLinksDialog = lazy(() => import('./file-links-dialog.tsx'));
const ManuscriptPreview = lazy(() => import('./manuscript-preview.tsx'));

function keepNavigationLocal(event: MouseEvent<HTMLElement>) {
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest('a');
  if (link && !link.getAttribute('href')?.startsWith('#')) event.preventDefault();
}

export type ManuscriptControls = {
  focusOutline: () => void;
  toggleTask: () => void;
  focusView: () => void;
  rememberPreview: () => void;
  covered: () => boolean;
  revealLine: (line: number) => void;
  apply: (draft: ReviewedDraft) => boolean;
  go: (direction: 'back' | 'forward') => void;
};

export function SourceEditor({
  ref,
  session,
  navigation,
  present,
  finding,
  historyOpen,
  links,
  onLinks,
  onTask,
  move,
  onMove,
  cancelDialog,
  open,
  onClose,
  render,
}: {
  ref: Ref<ManuscriptControls>;
  session: LocalSession;
  navigation: ManuscriptNavigation;
  present: (mode: 'source' | 'preview') => void;
  finding: boolean;
  historyOpen: boolean;
  links: FileLink[] | 'all' | null;
  onTask: (checked: boolean | null) => void;
  onLinks: (links: FileLink[]) => void;
  move?: MoveRequest;
  onMove: (request: MoveRequest) => void;
  cancelDialog: () => void;
  open: boolean;
  onClose: () => void;
  render: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const sheets = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const reading = useRef<PreviewPosition | null>(null);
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
          sceneHistory,
          readOnly.current.of([]),
          sourceLists,
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.contentAttributes.of({ 'aria-label': 'Markdown source' }),
          sourceWrapping,
          lineNumbers(),
          highlightActiveLineGutter(),
          placeholder('Start writing Markdown…'),
          EditorView.updateListener.of((update) => {
            onTask(activeTask(update.state));
            if (update.docChanged || update.selectionSet) {
              const state = update.state;
              setTarget(null);
              setMissing(false);
              outline.current?.follow(outlineLine(update.view));
              if (update.docChanged) {
                for (const transaction of update.transactions) {
                  if (!transaction.docChanged) continue;
                  const swap = transaction.effects.find((effect) => effect.is(exchanged));
                  if (swap) navigation.remap((place) => movePlace(place, swap.value));
                  else navigation.map(transaction.changes);
                }
                session.edit({ length: state.doc.length, read: () => markdownSource(state) });
                render();
              }
            }
          }),
        ],
      }),
    });
    onTask(activeTask(editor.state));
    setView(editor);
    editor.focus();
    return () => editor.destroy();
  }, [session, render, navigation, onTask]);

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

  function here(view: EditorView): Place {
    const position = reading.current;
    const { clientWidth: width, clientHeight: height } = view.scrollDOM;
    const caret = height && view.coordsAtPos(view.state.selection.main.head);
    const bounds = view.scrollDOM.getBoundingClientRect();
    const visible = caret && caret.top >= bounds.top && caret.bottom <= bounds.bottom;
    return {
      selection: view.state.selection,
      scroll: visible ? { snapshot: view.scrollSnapshot(), width, height } : undefined,
      preview: preview
        ? {
            ...position,
            at: position?.at ?? view.state.doc.lineAt(view.state.selection.main.head).from,
            previous: position?.previous ?? false,
            scrollTop: panel.current?.clientHeight ? panel.current.scrollTop : (position?.scrollTop ?? 0),
          }
        : undefined,
    };
  }

  function visit(view: EditorView, place: Place, heading?: PreviewTarget) {
    const { selection, scroll } = place;
    const showPreview = place.preview || (heading && preview);
    present(showPreview ? 'preview' : 'source');
    const sameSize =
      scroll && scroll.width === view.scrollDOM.clientWidth && scroll.height === view.scrollDOM.clientHeight;
    view.dispatch({
      selection,
      effects: sameSize
        ? scroll.snapshot
        : EditorView.scrollIntoView(selection.main, { y: selection.main.empty ? 'start' : 'center', yMargin: 24 }),
      annotations: isolateHistory.of('full'),
    });
    if (heading) setTarget(heading);
    else if (place.preview) setTarget({ doc: view.state.doc, position: place.preview });
    if (!showPreview) view.focus();
  }

  function jump(selection: EditorSelection, heading?: PreviewTarget) {
    if (!view || view.state.readOnly || view.composing) return;
    if (preview || !selection.eq(view.state.selection)) navigation.leave(here(view));
    visit(view, { selection }, heading);
  }

  function revealLine(number: number, heading?: PreviewTarget) {
    if (!view) return;
    jump(EditorSelection.single(lineAnchor(view.state.doc, number)), heading);
  }

  function go(direction: 'back' | 'forward', steps = 1) {
    if (!view || view.state.readOnly || view.composing) return;
    const destination = navigation.go(direction, here(view), steps);
    if (destination) visit(view, destination);
  }

  function apply(draft: ReviewedDraft) {
    if (!view || view.state.readOnly || view.composing) return false;
    const transaction = reviewTransaction(view.state, draft);
    if (!transaction) return false;
    const first = draft.revisions[0];
    if (first || preview) navigation.leave(here(view));
    session.markReviewed();
    if (first) view.dispatch(transaction);
    const selection = first ? EditorSelection.single(lineAnchor(view.state.doc, first.line)) : view.state.selection;
    visit(view, { selection });
    return true;
  }

  useImperativeHandle(ref, () => ({
    apply,
    toggleTask: () => {
      if (view && view.dom.getClientRects().length && toggleTask(view)) view.focus();
    },
    focusOutline: () => outline.current?.focus(),
    focusView,
    rememberPreview: () => {
      if (!view) return;
      const position = here(view).preview;
      if (position) setTarget({ doc: view.state.doc, position });
    },
    covered,
    revealLine,
    go,
  }));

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

  return (
    <>
      {move && view && (
        <MoveDialog
          view={view}
          request={move}
          onCancel={cancelDialog}
          onApply={(transaction) => {
            const origin = here(view);
            const swap = transaction.effects.find((effect) => effect.is(exchanged));
            if (swap) movePlace(origin, swap.value);
            view.dispatch(transaction);
            if (preview || !origin.selection.eq(view.state.selection)) navigation.leave(origin);
            visit(view, { selection: view.state.selection });
          }}
        />
      )}
      {links && view && (
        <Suspense fallback={null}>
          <FileLinksDialog
            editor={view}
            parent={session.name}
            preview={preview ? reading.current : null}
            links={links}
            onClose={() => {
              cancelDialog();
              if (covered()) outline.current?.focus();
              else focusView();
            }}
          />
        </Suspense>
      )}
      {historyOpen && view && (
        <JumpHistory doc={view.state.doc} navigation={navigation} onJump={go} onCancel={cancelDialog} />
      )}
      {finding && view && (
        <FindDialog
          view={view}
          onCancel={cancelDialog}
          onJump={(from, to) => jump(EditorSelection.single(from, to))}
          onReplace={(transaction, remember) => {
            if (remember) navigation.leave(here(view));
            view.dispatch(transaction);
          }}
          onFinish={() => visit(view, { selection: view.state.selection })}
        />
      )}
      {missing ? (
        <p role="status" className="border-b bg-muted px-4 py-2">
          This heading looks different in Live Preview. Showing its source.
        </p>
      ) : null}
      <div className="panes" data-preview={preview} data-outline={open}>
        {view && (
          <ManuscriptOutline
            ref={outline}
            view={view}
            open={open}
            onMove={onMove}
            busy={session.pending !== null}
            onClose={onClose}
            onJump={(heading, levels) => {
              revealLine(heading.line, { doc: view.state.doc, heading, levels });
            }}
          />
        )}
        <div ref={sheets} className="sheets">
          <div ref={container} className="source-editor" />
          {preview && view ? (
            <section
              ref={panel}
              className="preview"
              tabIndex={0}
              aria-label="Markdown preview"
              onClick={keepNavigationLocal}
              onAuxClick={keepNavigationLocal}
              onContextMenu={keepNavigationLocal}
            >
              <Suspense fallback={<p role="status">Preparing preview…</p>}>
                <ManuscriptPreview
                  panel={panel}
                  position={reading}
                  doc={view.state.doc}
                  visit={session.visit}
                  caret={view.state.selection.main.head}
                  target={target?.doc === view.state.doc ? target : null}
                  onMissing={fallback}
                  onLinks={onLinks}
                  busy={session.pending !== null}
                />
              </Suspense>
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}
