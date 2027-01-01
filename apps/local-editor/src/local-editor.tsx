import { Menu } from '@rezics/ui/menu';
import { Alert } from '@rezics/ui/shadcn/alert';
import { Button } from '@rezics/ui/shadcn/button';
import { ActionBar, ToolbarButton } from '@rezics/ui/toolbar';
import { cn } from '@rezics/ui/utils';
import {
  ArrowLeft,
  ArrowRight,
  BookCheck,
  Eye,
  FileDiff,
  FilePlus2,
  FolderOpen,
  History,
  ListTodo,
  ListTree,
  Link2,
  Pencil,
  SavePen,
  Search,
  Square,
  SquareCheck,
  TriangleAlert,
} from 'lucide-react';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { LocalSession, type LocalFailure, type EditorFilePort } from './local-session.ts';
import type { FileLink } from './file-links.ts';
import type { MoveRequest } from './scene-move.ts';
import { ProofDialog } from './proof-dialog.tsx';
import { SourceEditor, type ManuscriptControls } from './source-editor.tsx';
import { DiscardDialog } from './editor-dialog.tsx';
import { ComparisonReturn, restartReview, type PausedComparison, type Review } from './comparison-return.tsx';
import { ComparisonDialog } from './comparison-dialog.tsx';
import { CompareFileDialog } from './compare-file-dialog.tsx';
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

type Dialog =
  | 'links'
  | { links: FileLink[] }
  | 'new'
  | 'open'
  | 'close'
  | 'history'
  | 'find'
  | 'compare'
  | 'proof'
  | { move: MoveRequest }
  | { returning: PausedComparison }
  | Review;
const isMac = navigator.platform.startsWith('Mac');

export function LocalEditor({ files }: { files: EditorFilePort }) {
  const [session] = useState(() => new LocalSession(files));
  const [, render] = useReducer((version: number) => version + 1, 0);
  const [reviewId, nextReview] = useReducer((version: number) => version + 1, 0);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [pause, setPause] = useState<PausedComparison | 'replaced'>();
  const paused = pause === 'replaced' ? undefined : pause;
  if ((pause && !session.conflict) || (paused && paused.visit !== session.visit)) setPause(undefined);
  else if (paused && paused.conflict !== session.conflict) setPause('replaced');

  // Keep the pause until a successful check hands the choices back to Compare.
  const openReview = useCallback((review: Review | null) => {
    setPause(undefined);
    if (review) nextReview();
    setDialog(review);
  }, []);
  const [task, setTask] = useState<boolean | null>(null);
  const [windowError, setWindowError] = useState(false);
  const earlierFile = useRef<HTMLInputElement>(null);
  const manuscript = useRef<ManuscriptControls>(null);
  useEffect(() => {
    if (session.resolved) manuscript.current?.focusView();
  }, [session.resolved]);
  const navigation = useMemo(() => new ManuscriptNavigation(), [session.visit]);
  const [outlineVisit, setOutlineVisit] = useState<number | null>(null);
  const open = outlineVisit === session.visit;
  const pausedChoices = paused?.progress.choices.size ?? 0;
  const state = useRef({ dialog, session, pausedChoices });
  state.current = { dialog, session, pausedChoices };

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
    if (mode === 'source') manuscript.current?.rememberPreview();
    present(mode);
    manuscript.current?.focusView();
  }

  function focusManuscript() {
    if (manuscript.current?.covered()) manuscript.current.focusOutline();
    else manuscript.current?.focusView();
  }

  function run(action: () => Promise<void>, lockSource = false) {
    const refresh = () => (lockSource ? flushSync(render) : render());
    const settled = action();
    refresh();
    void settled.then(() => {
      // Restore the editable CodeMirror view before returning focus after a cancelled file picker.
      refresh();
      if (!session.pending && !state.current.dialog && document.activeElement === document.body) focusManuscript();
    });
  }

  function replaceManuscript(action: 'new' | 'open', discardConfirmed = false) {
    if (session.pending) return;
    if ((session.dirty || state.current.pausedChoices) && !discardConfirmed) {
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

  function preserve(action: 'open' | 'new' | 'close') {
    if (paused && pausedChoices) return setDialog({ returning: paused });
    setDialog(null);
    run(async () => {
      if (!(await session.saveBeforeLeaving())) return;
      if (action === 'close') close();
      else replaceManuscript(action);
    });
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
      if ((key === 'j' || key === 'l') && event.shiftKey && (isMac ? event.metaKey : event.ctrlKey)) {
        event.preventDefault();
        if (!event.repeat && !dialog && !session.pending) setDialog(key === 'j' ? 'history' : 'links');
        return;
      }
      const proof = key === 'p' && event.shiftKey;
      if ((proof || (key === 'f' && !event.shiftKey)) && (isMac ? event.metaKey : event.ctrlKey)) {
        event.preventDefault();
        if (!event.repeat && !dialog && !session.pending) setDialog(proof ? 'proof' : 'find');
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
      if ((session.dirty || state.current.pausedChoices) && !isTauri()) event.preventDefault();
    }
    globalThis.addEventListener('keydown', onNavigate, true);
    globalThis.addEventListener('keydown', onKeyDown);
    globalThis.addEventListener('beforeunload', protectUnload);

    let disposed = false;
    let unlisten: (() => void) | undefined;
    if (isTauri()) {
      void getCurrentWindow()
        .onCloseRequested((event) => {
          if (session.pending || session.dirty || state.current.pausedChoices || state.current.dialog === 'proof') {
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
  const taskAction = task === null ? 'Place the caret on a task' : task ? 'Reopen task' : 'Mark task complete';
  const empty = !session.hasFile && !session.dirty && !navigation.canGoBack && !navigation.canGoForward;
  const fileActions = [
    {
      label: 'Open…',
      icon: <FolderOpen />,
      title: isMac ? 'Open manuscript (⌘O)' : 'Open manuscript (Ctrl+O)',
      shortcut: isMac ? 'Meta+O' : 'Control+O',
      onSelect: () => replaceManuscript('open'),
    },
    {
      label: 'New',
      icon: <FilePlus2 />,
      title: isMac ? 'New manuscript (⌘N)' : 'New manuscript (Ctrl+N)',
      shortcut: isMac ? 'Meta+N' : 'Control+N',
      onSelect: () => replaceManuscript('new'),
    },
    {
      label: 'Compare with…',
      compactClass: 'max-[72rem]:px-1.5 max-[72rem]:[&>span:last-child]:hidden',
      icon: <FileDiff />,
      title: 'Compare with an earlier file',
      onSelect: () => {
        flushSync(() => setDialog('compare'));
        earlierFile.current?.click();
      },
    },
    {
      label: 'File links',
      compactClass: '',
      icon: <Link2 />,
      title: isMac ? 'File links (⇧⌘L)' : 'File links (Ctrl+Shift+L)',
      shortcut: isMac ? 'Meta+Shift+L' : 'Control+Shift+L',
      onSelect: () => setDialog('links'),
    },
    {
      label: 'Save As…',
      icon: <SavePen />,
      title: isMac ? 'Save As (⇧⌘S)' : 'Save As (Ctrl+Shift+S)',
      shortcut: isMac ? 'Meta+Shift+S' : 'Control+Shift+S',
      onSelect: () => run(() => session.saveAs()),
    },
  ];
  const openFile = fileActions[0]!;
  const desktopActions = empty ? fileActions.slice(1) : fileActions;
  return (
    <main className="flex h-dvh flex-col text-sm antialiased">
      <header className="shrink-0 border-b px-3 py-2 max-[23rem]:px-1 sm:px-4">
        <ActionBar
          label="Manuscript"
          className="gap-x-1 max-[23rem]:gap-x-0 max-lg:justify-between lg:flex-nowrap [&>div:first-child]:flex-nowrap max-lg:[&>div:first-child]:basis-full"
          context={
            <>
              {empty && (
                <Button
                  variant="outline"
                  className="ui-control"
                  disabled={busy}
                  title={openFile.title}
                  aria-keyshortcuts={openFile.shortcut}
                  onClick={openFile.onSelect}
                >
                  {openFile.icon}
                  {openFile.label}
                </Button>
              )}
              <div role="group" aria-label="Manuscript navigation" className={empty ? 'hidden' : 'flex shrink-0'}>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="ui-touch-target"
                  aria-label="Back"
                  disabled={busy || !navigation.canGoBack}
                  aria-keyshortcuts={isMac ? undefined : 'Alt+ArrowLeft'}
                  title={isMac ? 'Back' : 'Back (Alt+Left)'}
                  onClick={() => manuscript.current?.go('back')}
                >
                  <ArrowLeft aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="ui-touch-target"
                  aria-label="Forward"
                  disabled={busy || !navigation.canGoForward}
                  aria-keyshortcuts={isMac ? undefined : 'Alt+ArrowRight'}
                  title={isMac ? 'Forward' : 'Forward (Alt+Right)'}
                  onClick={() => manuscript.current?.go('forward')}
                >
                  <ArrowRight aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="ui-touch-target"
                  aria-label="Jump history"
                  aria-haspopup="dialog"
                  aria-keyshortcuts={isMac ? 'Meta+Shift+J' : 'Control+Shift+J'}
                  title={isMac ? 'Jump history (⇧⌘J)' : 'Jump history (Ctrl+Shift+J)'}
                  disabled={busy}
                  onClick={() => setDialog('history')}
                >
                  <History aria-hidden />
                </Button>
              </div>
              <h1 className="min-w-0 flex-1 truncate text-base font-semibold lg:flex-initial" title={session.name}>
                <bdi>{session.name}</bdi>
              </h1>
              <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground" role="status">
                {session.dirty && <span aria-hidden className="size-1.5 rounded-full bg-foreground" />}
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
            </>
          }
          primary={
            <Button
              disabled={busy}
              className="ui-control max-[23rem]:px-1 min-[23rem]:ms-1"
              title={isMac ? 'Save (⌘S)' : 'Save (Ctrl+S)'}
              aria-keyshortcuts={isMac ? 'Meta+S' : 'Control+S'}
              onClick={() => run(() => session.save())}
            >
              Save
            </Button>
          }
        >
          <div className="flex shrink-0 items-center min-[23rem]:gap-0.5" role="group" aria-label="Editor view">
            <ToolbarButton
              label="Find"
              icon={<Search />}
              compact
              disabled={busy}
              aria-keyshortcuts={isMac ? 'Meta+F' : 'Control+F'}
              title={isMac ? 'Find in manuscript (⌘F)' : 'Find in manuscript (Ctrl+F)'}
              onClick={() => setDialog('find')}
            />
            <ToolbarButton
              label="Outline"
              icon={<ListTree />}
              compact
              aria-expanded={open}
              aria-keyshortcuts={isMac ? 'Meta+Shift+O' : 'Control+Shift+O'}
              title={isMac ? 'Outline (⌘⇧O)' : 'Outline (Ctrl+Shift+O)'}
              onClick={() => (open ? closeOutline() : setOutlineVisit(session.visit))}
            />
            <ToolbarButton
              icon={session.mode === 'source' ? <Eye /> : <Pencil />}
              label={session.mode === 'source' ? 'Live Preview' : 'Source'}
              compact
              onClick={() => show(session.mode === 'source' ? 'preview' : 'source')}
            />
            <ToolbarButton
              label="Proof"
              icon={<BookCheck />}
              compact
              disabled={busy}
              aria-haspopup="dialog"
              aria-keyshortcuts={isMac ? 'Meta+Shift+P' : 'Control+Shift+P'}
              title={isMac ? 'Chapter proof (⇧⌘P)' : 'Chapter proof (Ctrl+Shift+P)'}
              onClick={() => setDialog('proof')}
            />
            <ToolbarButton
              label="Task"
              icon={task === null ? <ListTodo /> : task ? <SquareCheck /> : <Square />}
              compact
              className={cn(
                'aria-pressed:bg-muted lg:max-[80rem]:px-1.5 lg:max-[80rem]:[&>span:last-child]:hidden',
                session.mode === 'preview' && 'max-[45rem]:hidden',
              )}
              aria-label="Toggle task"
              aria-pressed={task ?? false}
              aria-keyshortcuts={isMac ? 'Meta+Shift+Enter' : 'Control+Shift+Enter'}
              title={`${taskAction} (${isMac ? '⇧⌘Enter' : 'Ctrl+Shift+Enter'})`}
              disabled={busy || task === null}
              onClick={() => {
                if (manuscript.current?.covered()) closeOutline();
                manuscript.current?.toggleTask();
              }}
            />
          </div>
          <div
            className="ms-auto flex shrink-0 items-center border-s ps-1 max-[23rem]:ps-0"
            role="group"
            aria-label="File actions"
          >
            <div className="flex lg:hidden">
              <Menu
                title="File actions"
                sheetDescription={session.name}
                trigger={
                  <ToolbarButton
                    label="File"
                    aria-label="File actions"
                    className="max-[26rem]:px-1.5 max-[26rem]:[&>span:last-of-type]:hidden max-[26rem]:[&>svg]:hidden"
                    icon={<FolderOpen />}
                    disclosure
                    disabled={busy}
                  />
                }
                entries={fileActions.map(({ label, icon, onSelect }) => ({ type: 'item', label, icon, onSelect }))}
              />
            </div>
            <div className="hidden gap-0.5 lg:flex">
              {desktopActions.map(({ label, icon, title, shortcut, compactClass, onSelect }) => (
                <ToolbarButton
                  key={label}
                  className={compactClass ?? 'max-[86rem]:px-1.5 max-[86rem]:[&>span:last-child]:hidden'}
                  label={label}
                  icon={icon}
                  compact
                  disabled={busy}
                  title={title}
                  aria-keyshortcuts={shortcut}
                  onClick={onSelect}
                />
              ))}
            </div>
          </div>
        </ActionBar>
      </header>

      {windowError && <Alert variant="destructive">Save your work before closing the editor.</Alert>}
      {session.failure && <Alert variant="destructive">{describeFailure(session.failure)}</Alert>}
      {session.resolved && (
        <p role="status" className="border-b bg-muted px-4 py-2">
          The file matched your last save. Your draft stayed unchanged.
        </p>
      )}
      {session.conflict && (
        <section className="shrink-0 border-b bg-muted/50 px-3 py-2 sm:px-4" aria-label="External file change">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="alert" className="flex min-w-0 flex-[1_1_20rem] gap-2 wrap-anywhere">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              <div>
                <p>
                  <strong>
                    <bdi>{session.name}</bdi>
                    {session.conflict.recoveryName
                      ? ' needs review after saving.'
                      : session.conflict.externalSource === null
                        ? ' is missing or unreadable.'
                        : ' changed on disk.'}
                  </strong>{' '}
                  {paused ? (
                    <span className="tabular-nums">
                      Paused · {paused.progress.choices.size} of {paused.progress.changes.length} chosen
                    </span>
                  ) : pause === 'replaced' ? (
                    'The previous comparison ended.'
                  ) : session.reviewed ? (
                    'Save a Copy to keep your current draft.'
                  ) : (
                    'Your changes are still open.'
                  )}
                </p>
                {session.conflict.recoveryName && (
                  <p>
                    The editor kept a recovery copy beside your manuscript at{' '}
                    <code>{session.conflict.recoveryName}</code>. The selected file may already contain your submitted
                    text.
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1 max-[27rem]:[&>button]:px-2">
              <Button
                className="ui-control-sm"
                size="sm"
                variant={paused ? 'default' : 'outline'}
                disabled={busy}
                aria-haspopup="dialog"
                onClick={() => {
                  if (paused) return setDialog({ returning: paused });
                  const comparison = session.comparison();
                  if (comparison) openReview(comparison);
                }}
              >
                {paused ? 'Resume comparison' : 'Compare…'}
              </Button>
              <Button
                className="ui-control-sm"
                size="sm"
                variant="ghost"
                disabled={busy}
                title={paused ? 'Discard comparison choices and keep editing' : undefined}
                onClick={() => {
                  session.keepBuffer();
                  render();
                  manuscript.current?.focusView();
                }}
              >
                {paused ? 'End review' : 'Keep Editing'}
              </Button>
              <Button
                className="ui-control-sm"
                size="sm"
                variant={paused ? 'outline' : 'default'}
                disabled={busy}
                onClick={() => run(() => session.saveAs())}
              >
                Save a Copy…
              </Button>
            </div>
          </div>
        </section>
      )}

      <SourceEditor
        key={session.visit}
        ref={manuscript}
        session={session}
        navigation={navigation}
        present={present}
        finding={dialog === 'find'}
        historyOpen={dialog === 'history'}
        links={
          dialog === 'links' ? 'all' : dialog && typeof dialog === 'object' && 'links' in dialog ? dialog.links : null
        }
        onTask={setTask}
        onLinks={(links) => setDialog({ links })}
        move={dialog && typeof dialog === 'object' && 'move' in dialog ? dialog.move : undefined}
        onMove={(move) => setDialog({ move })}
        cancelDialog={() => setDialog(null)}
        open={open}
        onClose={closeOutline}
        render={render}
      />

      {dialog === 'proof' && <ProofDialog session={session} onClose={() => setDialog(null)} />}
      {dialog === 'compare' && (
        <CompareFileDialog
          input={earlierFile}
          session={session}
          onClose={() => {
            setDialog(null);
            focusManuscript();
          }}
          onSource={(line) => manuscript.current?.revealLine(line)}
        />
      )}
      {(dialog === 'new' || dialog === 'open' || dialog === 'close') && (
        <DiscardDialog
          action={dialog}
          name={session.name}
          dirty={session.dirty}
          pausedChoices={pausedChoices}
          copy={!!session.conflict}
          onPreserve={() => preserve(dialog)}
          onCancel={() => setDialog(null)}
          onConfirm={() => (dialog === 'close' ? close() : replaceManuscript(dialog, true))}
        />
      )}
      {dialog && typeof dialog === 'object' && 'returning' in dialog && (
        <ComparisonReturn
          session={session}
          paused={dialog.returning}
          onReady={openReview}
          onCancel={() => {
            if (session.conflict) setDialog(null);
            else show(session.mode);
          }}
        />
      )}
      {dialog && typeof dialog === 'object' && 'conflict' in dialog ? (
        <ComparisonDialog
          key={`review-${reviewId}`}
          name={session.name}
          comparison={dialog}
          onApply={async (draft, signal) => {
            const current = await session.recheck(dialog, signal);
            if (signal.aborted) return 'changed';
            if (!current || !session.isCurrent(dialog)) {
              const latest = session.comparison();
              openReview(latest?.visit === dialog.visit ? restartReview(latest, dialog) : null);
              return 'changed';
            }
            return manuscript.current?.apply(draft) ? 'applied' : 'invalid';
          }}
          onCancel={() => setDialog(null)}
          onSource={(line, progress) => {
            if (!session.isCurrent(dialog)) return setDialog(null);
            if (progress) setPause({ ...dialog, progress });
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
