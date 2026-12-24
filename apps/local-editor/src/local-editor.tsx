import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, useReducer, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { LocalSession, type LocalFailure, type LocalFilePort } from './local-session.ts';
import { ManuscriptPreview } from './manuscript-preview.tsx';
import { SourceEditor } from './source-editor.tsx';
import { EditorDialog } from './editor-dialog.tsx';

function describeFailure({ operation, reason }: LocalFailure): string {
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

type Dialog = 'open' | 'close' | 'compare';

export function LocalEditor({ files }: { files: LocalFilePort }) {
  const [session] = useState(() => new LocalSession(files));
  const [, render] = useReducer((version: number) => version + 1, 0);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [windowError, setWindowError] = useState(false);
  const state = useRef({ dialog, session });
  state.current = { dialog, session };

  function run(action: () => Promise<void>, lockSource = false) {
    const settled = action();
    if (lockSource) flushSync(render);
    else render();
    void settled.then(render);
  }

  function open() {
    if (session.dirty) setDialog('open');
    else run(() => session.open(), true);
  }

  function close() {
    setDialog(null);
    void getCurrentWindow()
      .destroy()
      .catch(() => setWindowError(true));
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((!event.ctrlKey && !event.metaKey) || event.altKey) return;
      const { dialog, session } = state.current;
      if (dialog || session.pending) return;
      if (event.key.toLowerCase() === 's') {
        event.preventDefault();
        run(() => (event.shiftKey ? session.saveAs() : session.save()));
      }
      if (event.key.toLowerCase() === 'o') {
        event.preventDefault();
        open();
      }
    }
    function protectUnload(event: BeforeUnloadEvent) {
      if (session.dirty && !isTauri()) event.preventDefault();
    }
    globalThis.addEventListener('keydown', onKeyDown);
    globalThis.addEventListener('beforeunload', protectUnload);

    let disposed = false;
    let unlisten: (() => void) | undefined;
    if (isTauri()) {
      void getCurrentWindow()
        .onCloseRequested((event) => {
          if (session.pending || session.dirty) {
            event.preventDefault();
            if (!session.pending) setDialog('close');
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
            {busy ? 'Working…' : session.dirty ? 'Unsaved changes' : session.hasFile ? 'Saved' : 'New file'}
          </span>
        </div>
        <div className="mode-bar" role="group" aria-label="Editor view">
          <button
            type="button"
            aria-pressed={session.mode === 'source'}
            onClick={() => {
              session.show('source');
              render();
            }}
          >
            Source
          </button>
          <button
            type="button"
            aria-pressed={session.mode === 'preview'}
            onClick={() => {
              session.show('preview');
              render();
            }}
          >
            Live Preview
          </button>
        </div>
        <div className="file-actions" role="group" aria-label="File actions">
          <button disabled={busy} type="button" onClick={open}>
            Open…
          </button>
          <button disabled={busy} type="button" onClick={() => run(() => session.saveAs())}>
            Save As…
          </button>
          <button disabled={busy} className="primary" type="button" onClick={() => run(() => session.save())}>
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
            <button disabled={busy} type="button" onClick={() => setDialog('compare')}>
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

      <div className="panes" data-preview={session.mode === 'preview'}>
        <SourceEditor
          key={'source-' + session.visit}
          initialSource={session.source}
          reading={session.pending === 'open'}
          onChange={(source) => {
            session.edit(source);
            render();
          }}
        />
        {session.mode === 'preview' ? (
          <ManuscriptPreview key={'preview-' + session.visit} source={session.source} visit={session.visit} />
        ) : null}
      </div>

      {dialog === 'open' ? (
        <EditorDialog title="Open another manuscript?" onCancel={() => setDialog(null)}>
          <p>
            If another file opens, you’ll lose your unsaved changes to{' '}
            <strong>
              <bdi>{session.name}</bdi>
            </strong>
            .
          </p>
          <div className="dialog-actions">
            <button autoFocus className="primary" type="button" onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setDialog(null);
                run(() => session.open(true), true);
              }}
            >
              Choose File…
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
      {dialog === 'compare' && session.conflict ? (
        <EditorDialog title="Compare file versions" wide onCancel={() => setDialog(null)}>
          <div className="comparison">
            <section aria-label="Your edits">
              <h3>Your edits</h3>
              <pre tabIndex={0}>{session.source}</pre>
            </section>
            <section aria-label={session.conflict.recoveryName ? 'Recovery copy' : 'File on disk'}>
              <h3>{session.conflict.recoveryName ? 'Recovery copy' : 'File on disk'}</h3>
              {session.conflict.externalSource === null ? (
                <p>The current file could not be read as Markdown.</p>
              ) : (
                <pre tabIndex={0}>{session.conflict.externalSource}</pre>
              )}
            </section>
          </div>
          <div className="dialog-actions">
            <button autoFocus type="button" onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button
              className="primary"
              type="button"
              onClick={() => {
                setDialog(null);
                run(() => session.saveAs());
              }}
            >
              Save a Copy…
            </button>
          </div>
        </EditorDialog>
      ) : null}
    </main>
  );
}
