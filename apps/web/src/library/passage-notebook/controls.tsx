import { LibraryDisclosureSummary } from '../disclosure-summary';
import { ImportFileField } from '../../features/import-review/file-field';
import { Button } from '@rezics/ui/shadcn/button';
import { useContext, useEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { ExpectedReader } from '../../session/expected-reader';
import { deliverLocalFile } from '../private-export/artifact';
import { ExportAction } from '../private-export/controls';
import type { ExportVisit } from '../private-export/visit';
import type { useArchiveRouteLifetime } from '../recovery-lifetime';
import {
  downloadNotebook,
  PassageNotebookDownloadContext,
  type NotebookDownloadState,
  type NotebookDownloadTarget,
} from './download';
import {
  passageNotebookBytes,
  passageNotebookRowIdentity,
  passageNotebookSelectionLimit,
  readPassageNotebook,
  type PassageNotebook,
  type PassageNotebookResult,
  type PassageNotebookSelection,
  type PassageNotebookStatus,
} from './model';
import type { PassageNotebookRequest } from './server';

type RestoreCommand = PassageNotebookSelection & { key: string; sender?: string; sent: boolean };
type ArchiveScope = ReturnType<typeof useArchiveRouteLifetime>;
type Notice = 'invalid' | 'unavailable' | 'uncertain';

const csrfHeaders = (expected: ExpectedReader) => ({ 'X-CSRF-Token': expected.expectedCredential });

async function requestNotebook(data: PassageNotebookRequest, current: () => boolean, signal?: AbortSignal) {
  const { passageNotebookCall } = await import('./server');
  if (!current() || signal?.aborted) throw new Error('Retired Passage Notebook visit');
  return passageNotebookCall({ data, headers: csrfHeaders(data), ...(signal ? { signal } : {}) });
}

function noticeText(notice: Notice) {
  switch (notice) {
    case 'invalid':
      return m.library_passage_notebook_invalid();
    case 'unavailable':
      return m.library_passage_notebook_unavailable();
    case 'uncertain':
      return m.library_passage_notebook_uncertain();
  }
}

function resultText(status: PassageNotebookStatus) {
  switch (status) {
    case 'ready':
      return m.library_passage_notebook_ready();
    case 'already_imported':
      return m.library_passage_notebook_already_imported();
    case 'unavailable':
      return m.library_passage_notebook_target_unavailable();
    case 'full':
      return m.library_passage_notebook_full();
    case 'restored':
      return m.library_passage_notebook_restored();
  }
}

type DownloadAction = { label: string; target: NotebookDownloadTarget };

function downloadView(state: NotebookDownloadState): {
  notice: string;
  primary: DownloadAction;
  secondary?: DownloadAction;
} {
  const first = { number: 1, cursor: null };
  const restart = { label: m.library_export_restart(), target: first };
  switch (state.kind) {
    case 'initial':
      return { notice: '', primary: { label: m.library_passage_notebook_download(), target: first } };
    case 'stale':
      return { notice: m.library_passage_notebook_restart(), primary: restart };
    case 'denied':
      return { notice: m.library_passage_notebook_unavailable(), primary: restart };
    case 'unavailable':
      return {
        notice: m.library_passage_notebook_unavailable(),
        primary: { label: m.library_export_retry_save(), target: state.read },
      };
    case 'save-failed':
      return {
        notice: m.library_export_save_failed(),
        primary: { label: m.library_export_retry_save(), target: state.part },
      };
    case 'offered': {
      const { number, count, nextCursor } = state.part;
      const again = { label: m.library_passage_notebook_retry({ number }), target: state.part };
      if (nextCursor === null)
        return {
          notice: count ? m.library_passage_notebook_last({ number, count }) : m.library_passage_notebook_empty(),
          primary: again,
          secondary: restart,
        };
      return {
        notice: m.library_passage_notebook_part({ number, count }),
        primary: {
          label: m.library_passage_notebook_next({ number: number + 1 }),
          target: { number: number + 1, cursor: nextCursor },
        },
        secondary: again,
      };
    }
  }
}

export function PassageNotebookDownload({ visit }: { visit: ExportVisit }) {
  const port = useContext(PassageNotebookDownloadContext);
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<NotebookDownloadState>({ kind: 'initial' });
  const { notice, primary, secondary } = downloadView(state);

  async function download(target: NotebookDownloadTarget) {
    if (inFlight.current || !visit.current()) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const next = await downloadNotebook(
        visit,
        target,
        port ?? {
          async read(data, current, signal) {
            const result = await requestNotebook(data, current, signal);
            return result.kind === 'invalid' || result.kind === 'results' ? { kind: 'unavailable' as const } : result;
          },
          deliver: deliverLocalFile,
        },
      );
      if (visit.current()) setState(next);
    } finally {
      inFlight.current = false;
      if (visit.current()) setBusy(false);
    }
  }

  return (
    <details className="space-y-3 border-t border-border pt-3">
      <LibraryDisclosureSummary className="w-fit">{m.library_passage_notebook_title()}</LibraryDisclosureSummary>
      <p role="status" className="text-sm empty:hidden">
        {notice}
      </p>
      <div className="flex flex-wrap gap-2" aria-busy={busy}>
        <ExportAction
          type="button"
          variant="outline"
          disabled={busy}
          focusableWhenDisabled
          onClick={() => void download(primary.target)}
        >
          {primary.label}
        </ExportAction>
        {secondary ? (
          <ExportAction
            type="button"
            variant="ghost"
            disabled={busy}
            focusableWhenDisabled
            onClick={() => void download(secondary.target)}
          >
            {secondary.label}
          </ExportAction>
        ) : null}
      </div>
    </details>
  );
}

export function PassageNotebookRestore({ scope }: { scope: ArchiveScope }) {
  const inFlight = useRef(false);
  const requestScope = useRef<AbortController | null>(null);
  const command = useRef<RestoreCommand | null>(null);
  const reviewed = useRef<PassageNotebookSelection | null>(null);
  const [notebook, setNotebook] = useState<PassageNotebook | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [results, setResults] = useState<PassageNotebookResult[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    requestScope.current = controller;
    const stop = scope.onRetire(() => {
      controller.abort();
      command.current = null;
      reviewed.current = null;
    });
    return () => {
      stop();
      controller.abort();
      requestScope.current = null;
      command.current = null;
      reviewed.current = null;
    };
  }, [scope]);

  const current = () => scope.current() && requestScope.current?.signal.aborted === false;
  const begin = () => {
    if (!current() || inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    setNotice(null);
    return true;
  };
  const finish = () => {
    inFlight.current = false;
    if (current()) setBusy(false);
  };
  const expected = () => ({ expectedReader: scope.subject!, expectedCredential: scope.csrfToken! });

  async function chooseFile(file: File | undefined) {
    if (command.current || !begin()) return;
    setNotebook(null);
    setSelected([]);
    setResults([]);
    reviewed.current = null;
    try {
      if (!file) return;
      if (file.size > passageNotebookBytes) {
        setNotice('invalid');
        return;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (current()) setNotebook(readPassageNotebook(bytes));
    } catch {
      if (current()) setNotice('invalid');
    } finally {
      finish();
    }
  }

  function chooseRow(ordinal: number, checked: boolean) {
    if (!current() || inFlight.current || command.current) return;
    reviewed.current = null;
    setSelected((previous) => {
      if (!checked) return previous.filter((value) => value !== ordinal);
      if (previous.includes(ordinal) || previous.length >= passageNotebookSelectionLimit) return previous;
      return [...previous, ordinal].sort((left, right) => left - right);
    });
    setResults([]);
    setNotice(null);
  }

  async function preview() {
    if (!notebook || selected.length === 0 || command.current || !begin()) return;
    reviewed.current = null;
    setResults([]);
    try {
      const result = await requestNotebook(
        {
          kind: 'preview',
          ...expected(),
          notebook,
          ordinals: selected,
        },
        current,
        requestScope.current?.signal,
      );
      if (!current()) return;
      if (result.kind === 'results') {
        const ready = new Set(result.rows.filter(({ status }) => status === 'ready').map(({ ordinal }) => ordinal));
        reviewed.current = { notebook, ordinals: selected.filter((ordinal) => ready.has(ordinal)) };
        setResults(result.rows);
      } else setNotice(result.kind === 'invalid' ? 'invalid' : 'unavailable');
    } catch {
      if (current()) setNotice('unavailable');
    } finally {
      finish();
    }
  }

  async function restore() {
    const review = reviewed.current;
    if ((!command.current && !review?.ordinals.length) || !begin()) return;
    const original: RestoreCommand = command.current ?? { ...review!, key: crypto.randomUUID(), sent: false };
    command.current = original;
    const retrying = original.sent;
    const retain = () => {
      setUncertain(true);
      setNotice('uncertain');
    };
    const release = () => {
      command.current = null;
      reviewed.current = null;
      setUncertain(false);
    };
    try {
      const reader = expected();
      const signal = requestScope.current?.signal;
      if (!original.sent) {
        const { archiveRecoverySender } = await import('../archive-entry-recovery/server');
        if (!current()) return;
        const sender = await archiveRecoverySender({
          data: reader,
          headers: csrfHeaders(reader),
          ...(signal ? { signal } : {}),
        });
        if (!current()) return;
        if (sender !== undefined) original.sender = sender;
      }
      original.sent = true;
      const result = await requestNotebook(
        {
          kind: 'restore',
          ...reader,
          key: original.key,
          notebook: original.notebook,
          ordinals: original.ordinals,
          ...(original.sender === undefined ? {} : { sender: original.sender }),
        },
        current,
        signal,
      );
      if (!current()) return;
      if (result.kind === 'results') {
        const updated = new Map(result.rows.map((row) => [row.ordinal, row]));
        setResults((rows) => rows.map((row) => updated.get(row.ordinal) ?? row));
        setSelected([]);
        release();
      } else if (!retrying && (result.kind === 'denied' || result.kind === 'invalid')) {
        release();
        setResults([]);
        setNotice(result.kind === 'invalid' ? 'invalid' : 'unavailable');
      } else retain();
    } catch {
      if (!current()) return;
      if (original.sent) retain();
      else {
        release();
        setNotice('unavailable');
      }
    } finally {
      finish();
    }
  }

  const statusByOrdinal = new Map(results.map(({ ordinal, status }) => [ordinal, status]));
  const locked = busy || uncertain;
  return (
    <details className="space-y-3 border-t border-border pt-3">
      <LibraryDisclosureSummary className="w-fit">{m.library_passage_notebook_title()}</LibraryDisclosureSummary>
      <ImportFileField
        label={m.library_passage_notebook_file()}
        accept=".json,application/json"
        disabled={locked}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          void chooseFile(file);
        }}
      />
      {notebook?.rows.length === 0 ? <p>{m.library_passage_notebook_empty()}</p> : null}
      {notebook && notebook.rows.length > 0 ? (
        <>
          <fieldset disabled={locked} className="space-y-2">
            <legend className="text-sm font-medium">
              {m.library_passage_notebook_selected({ count: selected.length, maximum: passageNotebookSelectionLimit })}
            </legend>
            <ul className="max-h-64 space-y-2 overflow-auto p-1">
              {notebook.rows.map((row, ordinal) => {
                const checked = selected.includes(ordinal);
                const status = statusByOrdinal.get(ordinal);
                return (
                  <li key={passageNotebookRowIdentity(row)}>
                    <label className="flex items-start gap-2 text-sm [overflow-wrap:anywhere]">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={checked}
                        disabled={!checked && selected.length === passageNotebookSelectionLimit}
                        onChange={(event) => chooseRow(ordinal, event.currentTarget.checked)}
                      />
                      <span>
                        {row.name}
                        {status ? <span className="block text-muted-foreground">{resultText(status)}</span> : null}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={locked || selected.length === 0}
              onClick={() => void preview()}
            >
              {m.library_passage_notebook_preview()}
            </Button>
            {uncertain ? (
              <Button className="ui-control" type="button" disabled={busy} onClick={() => void restore()}>
                {m.library_archive_recovery_retry_original()}
              </Button>
            ) : (
              <Button
                className="ui-control"
                type="button"
                disabled={busy || !reviewed.current?.ordinals.length}
                onClick={() => void restore()}
              >
                {m.library_passage_notebook_restore()}
              </Button>
            )}
          </div>
        </>
      ) : null}
      <p role="status" className="empty:hidden">
        {notice ? noticeText(notice) : ''}
      </p>
    </details>
  );
}
