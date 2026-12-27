import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { LocalSession, type FileComparison, type LocalFailure, type LocalFilePort } from './local-session.ts';
import { SourceEditor, type ManuscriptControls } from './source-editor.tsx';
import { EditorDialog } from './editor-dialog.tsx';
import { ComparisonDialog } from './comparison-dialog.tsx';
import { ManuscriptNavigation } from './manuscript-navigation.ts';

function describeFailure({ operation, reason }: LocalFailure): string {
  if (operation === 'new') {
    return 'Could not start a new manuscript. Your current manuscript is still open.';
  }
  if (operation === 'open' && (reason === 'file-unavailable' || reason === 'io')) {
    return 'Could not open the selected file. Check its location and read permission, then try Open again.';
  }
  switch (reason) {
    case 'file-unavailable':
      return 'The file is no longer available. Use Save As to keep a copy of your changes.';
    case 'destination-exists':
      return 'That file already exists. Choose a new name to save a copy.';
    case 'too-large':
      return 'The manuscript exceeds the 16 MB limit.';
    case 'invalid-encoding':
      return 'Select a Markdown file encoded in UTF-8.';
    case 'unsupported-extension':
      return 'Choose a .md or .markdown file.';
    case 'safe-save-unavailable':
      return 'This location does not support safe replacement. Use Save As to keep your changes.';
    default:
      return operation === 'open'
        ? 'The file could not be opened.'
        : 'Could not save here. Check write permission or use Save As to choose another location.';
  }
}

type Dialog = 'new' | 'open' | 'close' | 'find' | FileComparison;
const isMac = navigator.platform.startsWith('Mac');

export function LocalEditor({ files }: { files: LocalFilePort }) {
  const [session] = useState(() => new LocalSession(files));
  const [, render] = useReducer((version: number) => version + 1, 0);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [windowError, setWindowError] = useState(false);
  const manuscript = useRef<ManuscriptControls>(null);
  const navigation = useMemo(() => new ManuscriptNavigation(), [session.visit]);
  const [outlineVisit, setOutlineVisit] = useState<number | null>(null);
  const open = outlineVisit === session.visit;
  const state = useRef({ dialog, session });
  state.current = { dialog, session };

  function closeOutline() {
    flushSync(() => setOutlineVisit(null));
    manuscript.current?.focusView();
  }

  function present(mode: 'source' | 'preview') {
    flushSync(() => {
      setDialog(null);
      session.show(mode);
      if (manuscript.current?.covered()) setOutlineVisit(null);
      render();
    });
  }

  function show(mode: 'source' | 'preview') {
    present(mode);
    manuscript.current?.focusView();
  }

  function run(action: () => Promise<void>, lockSource = false) {
    const settled = action();
    if (lockSource) flushSync(render);
    else render();
    void settled.then(render);
  }

  function replaceManuscript(action: 'new' | 'open', discardConfirmed = false) {
    if (session.pending) return;
    if (session.dirty && !discardConfirmed) {
      setDialog(action);
      return;
    }
    setDialog(null);
    run(() => (action === 'new' ? session.newManuscript(discardConfirmed) : session.open(discardConfirmed)), true);
  }

  function close() {
    setDialog(null);
    void getCurrentWindow()
      .destroy()
      .catch(() => setWindowError(true));
  }

  useEffect(() => {
    // CodeMirror also binds Alt+Arrow to syntax motion. Reserve these
    // combinations for manuscript navigation on Windows and Linux.
    function onNavigate(event: KeyboardEvent) {
      if (isMac || !event.altKey || event.shiftKey || event.ctrlKey || event.metaKey || event.isComposing) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat && !state.current.dialog && !session.pending) {
        manuscript.current?.go(event.key === 'ArrowLeft' ? 'back' : 'forward');
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || (!event.ctrlKey && !event.metaKey)) return;
      const { dialog, session } = state.current;
      const key = event.key.toLowerCase();
      if (key === 'f' && !event.shiftKey && (isMac ? event.metaKey : event.ctrlKey)) {
        event.preventDefault();
        if (!event.repeat && !dialog && !session.pending) setDialog('find');
        return;
      }
      if (key !== 'n' && key !== 's' && key !== 'o') return;
      const outline = key === 'o' && event.shiftKey;
      if (key === 'n' || outline) {
        const modifier = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
        if (!modifier || (key === 'n' && event.shiftKey)) return;
      }
      event.preventDefault();
      if (event.repeat || dialog || session.pending) return;
      if (outline) {
        setOutlineVisit(session.visit);
        manuscript.current?.focusOutline();
      } else if (key === 's') run(() => (event.shiftKey ? session.saveAs() : session.save()));
      else replaceManuscript(key === 'n' ? 'new' : 'open');
    }
    function protectUnload(event: BeforeUnloadEvent) {
      if (session.dirty && !isTauri()) event.preventDefault();
    }
    globalThis.addEventListener('keydown', onNavigate, true);
    globalThis.addEventListener('keydown', onKeyDown);
    globalThis.addEventListener('beforeunload', protectUnload);

    let disposed = false;
    let unlisten: (() => void) | undefined;
    if (isTauri()) {
      void getCurrentWindow()
        .onCloseRequested((event) => {
          if (session.pending || session.dirty) {
            event.preventDefault();
            if (!session.pending && !state.current.dialog) setDialog('close');
          }
        })
        .then((cleanup) => {
          if (disposed) cleanup();
          else unlisten = cleanup;
        })
        .catch(() => {
          if (!disposed) setWindowError(true);
        });
    }

    return () => {
      disposed = true;
      unlisten?.();
      globalThis.removeEventListener('keydown', onNavigate, true);
      globalThis.removeEventListener('keydown', onKeyDown);
      globalThis.removeEventListener('beforeunload', protectUnload);
    };
  }, [session]);

  const busy = session.pending !== null;
  return (
    <main className="workbench">
      <header className="toolbar">
        <div className="file-title">
          <h1 title={session.name}>
            <bdi>{session.name}</bdi>
          </h1>
          <span className="file-state" data-dirty={session.dirty} role="status">
            {busy
              ? 'Working…'
              : session.dirty
                ? 'Unsaved changes'
                : session.conflict
                  ? 'Needs review'
                  : session.hasFile
                    ? 'Saved'
                    : 'New file'}
          </span>
        </div>
        <div className="navigation" role="group" aria-label="Manuscript navigation">
          <button
            type="button"
            disabled={busy || !navigation.canGoBack}
            aria-keyshortcuts={isMac ? undefined : 'Alt+ArrowLeft'}
            title={isMac ? 'Back' : 'Back (Alt+Left)'}
            onClick={() => manuscript.current?.go('back')}
          >
            Back
          </button>
          <button
            type="button"
            disabled={busy || !navigation.canGoForward}
            aria-keyshortcuts={isMac ? undefined : 'Alt+ArrowRight'}
            title={isMac ? 'Forward' : 'Forward (Alt+Right)'}
            onClick={() => manuscript.current?.go('forward')}
          >
            Forward
          </button>
          <button
            type="button"
            disabled={busy}
            aria-keyshortcuts={isMac ? 'Meta+F' : 'Control+F'}
            title={isMac ? 'Find in manuscript (⌘F)' : 'Find in manuscript (Ctrl+F)'}
            onClick={() => setDialog('find')}
          >
            Find
          </button>
          <button
            type="button"
            className="outline-toggle"
            aria-expanded={open}
            aria-keyshortcuts={isMac ? 'Meta+Shift+O' : 'Control+Shift+O'}
            title={isMac ? 'Outline (⌘⇧O)' : 'Outline (Ctrl+Shift+O)'}
            onClick={() => (open ? closeOutline() : setOutlineVisit(session.visit))}
          >
            Outline
          </button>
        </div>
        <div className="mode-bar" role="group" aria-label="Editor view">
          <button type="button" aria-pressed={session.mode === 'source'} onClick={() => show('source')}>
            Source
          </button>
          <button type="button" aria-pressed={session.mode === 'preview'} onClick={() => show('preview')}>
            Live Preview
          </button>
        </div>
        <div className="file-actions" role="group" aria-label="File actions">
          <button
            disabled={busy}
            type="button"
            title={isMac ? 'New manuscript (⌘N)' : 'New manuscript (Ctrl+N)'}
            aria-keyshortcuts={isMac ? 'Meta+N' : 'Control+N'}
            onClick={() => replaceManuscript('new')}
          >
            New
          </button>
          <button
            disabled={busy}
            type="button"
            title={isMac ? 'Open manuscript (⌘O)' : 'Open manuscript (Ctrl+O)'}
            aria-keyshortcuts={isMac ? 'Meta+O' : 'Control+O'}
            onClick={() => replaceManuscript('open')}
          >
            Open…
          </button>
          <button
            disabled={busy}
            type="button"
            title={isMac ? 'Save As (⇧⌘S)' : 'Save As (Ctrl+Shift+S)'}
            aria-keyshortcuts={isMac ? 'Meta+Shift+S' : 'Control+Shift+S'}
            onClick={() => run(() => session.saveAs())}
          >
            Save As…
          </button>
          <button
            disabled={busy}
            className="primary"
            type="button"
            title={isMac ? 'Save (⌘S)' : 'Save (Ctrl+S)'}
            aria-keyshortcuts={isMac ? 'Meta+S' : 'Control+S'}
            onClick={() => run(() => session.save())}
          >
            Save
          </button>
        </div>
      </header>

      {windowError ? (
        <p className="notice" role="alert">
          Save your work before closing the editor.
        </p>
      ) : null}
      {session.failure ? (
        <p className="notice" role="alert">
          {describeFailure(session.failure)}
        </p>
      ) : null}
      {session.conflict ? (
        <div className="notice conflict" role="region" aria-label="External file change">
          <p role="alert">
            <strong>{session.conflict.recoveryName ? 'The save needs review.' : 'The file changed on disk.'}</strong>{' '}
            Your changes are still open.
          </p>
          {session.conflict.recoveryName ? (
            <p>
              The editor kept a recovery copy beside your manuscript at <code>{session.conflict.recoveryName}</code>.{' '}
              The selected file may already contain your submitted text.
            </p>
          ) : null}
          <div className="file-actions">
            <button disabled={busy} type="button" onClick={() => setDialog(session.comparison())}>
              Compare…
            </button>
            <button
              disabled={busy}
              type="button"
              onClick={() => {
                session.keepBuffer();
                render();
              }}
            >
              Keep Editing
            </button>
            <button disabled={busy} className="primary" type="button" onClick={() => run(() => session.saveAs())}>
              Save a Copy…
            </button>
          </div>
        </div>
      ) : null}

      <SourceEditor
        key={session.visit}
        ref={manuscript}
        session={session}
        navigation={navigation}
        present={present}
        finding={dialog === 'find'}
        cancelFind={() => setDialog(null)}
        open={open}
        onClose={closeOutline}
        render={render}
      />

      {dialog === 'new' || dialog === 'open' ? (
        <EditorDialog
          title={dialog === 'new' ? 'Start a new manuscript?' : 'Open another manuscript?'}
          onCancel={() => setDialog(null)}
        >
          <p>
            {dialog === 'new' ? 'Unsaved changes to' : 'If another file opens, unsaved changes to'}{' '}
            <strong>
              <bdi>{session.name}</bdi>
            </strong>{' '}
            will be lost.
          </p>
          <div className="dialog-actions">
            <button autoFocus className="primary" type="button" onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button type="button" onClick={() => replaceManuscript(dialog, true)}>
              {dialog === 'new' ? 'Discard and Start New' : 'Choose File…'}
            </button>
          </div>
        </EditorDialog>
      ) : null}
      {dialog === 'close' ? (
        <EditorDialog title="Close without saving?" onCancel={() => setDialog(null)}>
          <p>
            You’ll lose your unsaved changes to{' '}
            <strong>
              <bdi>{session.name}</bdi>
            </strong>
            .
          </p>
          <div className="dialog-actions">
            <button autoFocus className="primary" type="button" onClick={() => setDialog(null)}>
              Keep Editing
            </button>
            <button type="button" onClick={close}>
              Close Without Saving
            </button>
          </div>
        </EditorDialog>
      ) : null}
      {dialog && typeof dialog === 'object' ? (
        <ComparisonDialog
          comparison={dialog}
          onCancel={() => setDialog(null)}
          onSource={(line) => {
            if (!session.isCurrent(dialog)) return setDialog(null);
            manuscript.current?.revealLine(line);
          }}
          onSave={() => {
            setDialog(null);
            if (session.isCurrent(dialog)) run(() => session.saveAs());
          }}
        />
      ) : null}
    </main>
  );
}
