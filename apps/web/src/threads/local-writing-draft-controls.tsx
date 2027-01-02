import { useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { documentText, hasDocumentContent } from '@rezics/document';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { browserWritingEnabled, useBrowserWritingEnabled } from '../editor/browser-writing-preference';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import {
  BrowserWritingStore,
  LocalWritingDraft,
  writingIndexKey,
  type WritingIssue,
  type WritingSource,
  type SavedWriting,
  type WritingPayload,
  type WritingScope,
} from './local-writing-draft';

const action = 'ui-control text-left leading-snug';
const date = (value: number) =>
  new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(value);

type WritingVisit = {
  actor: string | null;
  scope: WritingScope | null;
  current: () => boolean;
  signal?: AbortSignal;
  admitted: boolean;
};

function useWritingRecovery<T extends WritingVisit>(input: T, store?: BrowserWritingStore) {
  const latest = useRef(input);
  latest.current = input;
  const enabled = useBrowserWritingEnabled();
  const scopeKey = JSON.stringify([input.actor, input.scope]);
  const [bound, setBound] = useState<{ key: string; draft: LocalWritingDraft } | null>(null);
  useLayoutEffect(() => {
    if (!enabled || !browserWritingEnabled() || !input.actor || !input.scope || !input.admitted || !input.current()) {
      setBound(null);
      return;
    }
    const owner = new AbortController();
    const signal = input.signal ? AbortSignal.any([owner.signal, input.signal]) : owner.signal;
    const draft = new LocalWritingDraft(
      () => store ?? new BrowserWritingStore(window.localStorage),
      input.actor,
      input.scope,
      () =>
        latest.current.current() &&
        latest.current.admitted &&
        JSON.stringify([latest.current.actor, latest.current.scope]) === scopeKey,
      signal,
    );
    draft.load();
    setBound({ key: scopeKey, draft });
    const storageChanged = (event: StorageEvent) => {
      if (event.key === null || event.key === writingIndexKey) draft.storageChanged();
    };
    window.addEventListener('storage', storageChanged);
    return () => {
      window.removeEventListener('storage', storageChanged);
      owner.abort();
    };
  }, [scopeKey, input.signal, input.admitted, enabled, store]);
  const draft = enabled && bound?.key === scopeKey && input.admitted && input.current() ? bound.draft : null;
  return { latest, draft };
}

const subscribeNone = () => () => {};

/** Only edits in the admitted scope are eligible. Opening a seed or moving a reply never copies it. */
export function useLocalWritingDraft(
  input: WritingVisit &
    WritingSource & {
      signal: AbortSignal;
      suspended: boolean;
      restoreDisabled: boolean;
      onRestore: (payload: WritingPayload) => void;
      live: () => WritingSource;
      flushEditor: () => boolean;
    },
  store?: BrowserWritingStore,
) {
  const { latest, draft } = useWritingRecovery(input, store);
  const state = useSyncExternalStore(
    draft?.subscribe ?? subscribeNone,
    () => draft?.snapshot(),
    () => undefined,
  );
  const baseline = useRef<{ draft: LocalWritingDraft; source: WritingSource } | null>(null);
  const read = () => latest.current.live();
  const edited = () => {
    const source = read();
    const start = baseline.current;
    return start?.draft === draft && (start.source.title !== source.title || start.source.body !== source.body);
  };

  useLayoutEffect(() => {
    if (!draft || draft.signal.aborted) return;
    if (baseline.current?.draft !== draft) {
      const source = read();
      baseline.current = { draft, source };
      if (!input.suspended && !input.restoreDisabled && !source.title && !hasDocumentContent(source.body)) {
        const saved = draft.restore();
        if (saved) input.onRestore(saved);
      }
      return;
    }
    if (input.suspended || (!edited() && !state?.saved) || draft.covers(read())) draft.cancel();
    else draft.schedule(read);
  }, [draft, input.title, input.body, input.suspended, state?.preview, state?.saved]);

  const flush = () => {
    if (!draft || draft.signal.aborted || !latest.current.flushEditor()) return;
    if (edited() || draft.snapshot().saved) draft.flush(read);
  };
  useLayoutEffect(() => {
    if (!draft) return;
    const hidden = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', flush);
    };
  }, [draft]);
  return {
    draft,
    read,
    flush,
    state,
    preserved: () => draft?.covers(read()) && !draft.snapshot().saved?.payload.attachmentRepair,
  };
}

function useRedaction(host: RefObject<HTMLDivElement | null>, draft: LocalWritingDraft) {
  useLayoutEffect(() => {
    const redact = () => {
      const node = host.current;
      if (!node) return;
      node.hidden = true;
      for (const preview of node.querySelectorAll<HTMLElement>('[data-private-writing]')) preview.textContent = '';
      for (const field of node.querySelectorAll('textarea')) field.value = '';
    };
    draft.signal.addEventListener('abort', redact, { once: true });
    if (draft.signal.aborted) redact();
    return () => draft.signal.removeEventListener('abort', redact);
  }, [draft, host]);
}

function SavedWritingText({ preview }: { preview: SavedWriting }) {
  return (
    <>
      <p>{m.thread_draft_dated({ date: date(preview.updated) })}</p>
      {preview.state === 'unknown' ? (
        <p role="alert">{m.thread_draft_unknown()}</p>
      ) : (
        <pre
          data-private-writing
          className="max-h-48 min-w-0 select-text overflow-y-auto whitespace-pre-wrap font-sans [overflow-wrap:anywhere]"
        >
          {[preview.payload.title, preview.payload.text].filter(Boolean).join('\n\n')}
        </pre>
      )}
      {preview.payload.attachmentRepair ? <p>{m.thread_draft_attachments()}</p> : null}
    </>
  );
}

/** A publication on another device can occupy this place while the browser still holds unsent writing. */
export function LocalWritingPreview(visit: WritingVisit) {
  const { draft } = useWritingRecovery(visit);
  return draft ? <ReadOnlyPreview draft={draft} /> : null;
}

function ReadOnlyPreview({ draft }: { draft: LocalWritingDraft }) {
  const { preview, issue } = useSyncExternalStore(draft.subscribe, draft.snapshot, draft.snapshot);
  const host = useRef<HTMLDivElement>(null);
  useRedaction(host, draft);
  if (issue) return <p role="status">{m.own_drafts_browser_unavailable()}</p>;
  if (!preview) return null;
  return (
    <div ref={host} className="mt-2 w-full min-w-0 text-sm">
      <details className="space-y-2">
        <NativeDisclosureSummary className="min-h-10 cursor-pointer font-medium underline underline-offset-4">
          {m.own_drafts_browser_source()}
        </NativeDisclosureSummary>
        <SavedWritingText preview={preview} />
        {preview.state === 'unsent' && <p>{m.thread_draft_export_hint()}</p>}
      </details>
    </div>
  );
}

function recoveryIssue(issue: WritingIssue, source: WritingSource) {
  switch (issue) {
    case 'changed':
      return m.thread_draft_changed();
    case 'limit':
      return m.thread_draft_limit();
    case 'storage':
      return source.title || hasDocumentContent(source.body)
        ? m.thread_draft_storage_error()
        : m.own_drafts_browser_unavailable();
    default:
      return m.thread_draft_version();
  }
}

/** Quiet on a normal visit, including after a successful save or restore. */
export function LocalWritingDraftControls({
  draft,
  read,
  exportText,
  suspended,
  restoreDisabled,
  onRestore,
}: {
  draft: LocalWritingDraft;
  read: () => WritingSource;
  exportText?: (() => void) | undefined;
  suspended: boolean;
  restoreDisabled: boolean;
  onRestore: (payload: WritingPayload) => void;
}) {
  const state = useSyncExternalStore(draft.subscribe, draft.snapshot, draft.snapshot);
  const host = useRef<HTMLDivElement>(null);
  const [confirmRestore, setConfirmRestore] = useState<(WritingSource & { revision: string }) | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  useRedaction(host, draft);
  const blocked = suspended || state.pending;
  const { preview, issue, replacement } = state;
  const canRestore = !blocked && !restoreDisabled && !issue && preview?.state === 'unsent';
  const reviewed = (source: WritingSource) =>
    confirmRestore?.revision === preview?.revision &&
    confirmRestore?.title === source.title &&
    confirmRestore.body === source.body;
  useLayoutEffect(() => {
    if (confirmRestore && (!canRestore || !reviewed(read()))) setConfirmRestore(null);
  });
  if (draft.signal.aborted || (!preview && !issue && !replacement)) return null;
  const restore = () => {
    if (!canRestore || !preview || draft.signal.aborted) return;
    const current = read();
    if ((current.title || hasDocumentContent(current.body)) && !reviewed(current)) {
      setConfirmRestore({ revision: preview.revision, ...current });
      return;
    }
    const payload = draft.restore();
    if (payload) {
      setConfirmRestore(null);
      onRestore(payload);
    }
  };
  return (
    <div ref={host} className="my-3 min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
      {issue ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1" role="alert">
          <p className="min-w-0">{recoveryIssue(issue, read())}</p>
          <div className="flex flex-wrap gap-1">
            <Button
              type="button"
              variant="ghost"
              className={`${action} px-2 underline underline-offset-4`}
              disabled={blocked}
              onClick={() => {
                setConfirmDiscard(false);
                draft.retry(read);
              }}
            >
              {m.thread_write_retry()}
            </Button>
            {exportText && (
              <Button
                type="button"
                variant="ghost"
                className={`${action} px-2 underline underline-offset-4`}
                onClick={exportText}
              >
                {m.thread_draft_export()}
              </Button>
            )}
            {(issue === 'version' || issue === 'corrupt') && (
              <Button
                type="button"
                variant="outline"
                className={action}
                disabled={blocked}
                onClick={() => setConfirmDiscard(true)}
              >
                {m.thread_draft_reset()}
              </Button>
            )}
          </div>
          {confirmDiscard && (issue === 'version' || issue === 'corrupt') && (
            <div className="space-y-2">
              <p>{m.thread_draft_reset_warning()}</p>
              <Button
                type="button"
                variant="outline"
                className={action}
                disabled={blocked}
                onClick={() => {
                  draft.discardBroken();
                  setConfirmDiscard(false);
                }}
              >
                {m.thread_draft_confirm_discard()}
              </Button>
            </div>
          )}
        </div>
      ) : preview ? (
        <section className="min-w-0 space-y-2" aria-label={m.thread_draft_preview()}>
          <SavedWritingText preview={preview} />
          {confirmRestore && <p role="alert">{m.thread_draft_replace_live()}</p>}
          <div className="flex min-w-0 flex-wrap gap-2">
            {preview.state === 'unsent' && (
              <Button type="button" className={action} disabled={!canRestore} onClick={restore}>
                {confirmRestore ? m.thread_draft_confirm_restore() : m.thread_draft_restore()}
              </Button>
            )}
            {confirmRestore && (
              <Button type="button" variant="outline" className={action} onClick={() => setConfirmRestore(null)}>
                {m.thread_portable_keep()}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              className={action}
              disabled={blocked}
              onClick={() => {
                draft.discard();
                setConfirmRestore(null);
              }}
            >
              {m.thread_draft_discard()}
            </Button>
          </div>
        </section>
      ) : replacement ? (
        <div className="space-y-2" role="alert">
          <p>{m.thread_draft_eviction({ date: date(replacement.updated) })}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className={action}
              disabled={blocked}
              onClick={() => draft.replace(read)}
            >
              {m.thread_draft_replace_saved()}
            </Button>
            <Button type="button" variant="ghost" className={action} disabled={blocked} onClick={() => draft.pause()}>
              {m.thread_draft_pause()}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function WritingToolsDialog({
  mode,
  signal,
  source,
  onClose,
  onClear,
}: {
  mode: 'clear' | 'clear-editor' | 'export';
  signal: AbortSignal;
  source: WritingSource;
  onClose: () => void;
  onClear: () => void;
}) {
  const exportField = useRef<HTMLTextAreaElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState(false);
  const [text] = useState(() =>
    mode === 'export' ? [source.title, documentText(source.body)].filter(Boolean).join('\n\n') : '',
  );
  useLayoutEffect(() => {
    const redact = () => {
      if (exportField.current) exportField.current.value = '';
      onClose();
    };
    signal.addEventListener('abort', redact, { once: true });
    if (signal.aborted) redact();
    return () => signal.removeEventListener('abort', redact);
  }, [signal]);
  const exporting = mode === 'export';
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="min-w-0 max-h-[85dvh] overflow-y-auto wrap-anywhere"
        initialFocus={exporting ? exportField : cancel}
      >
        <DialogHeader>
          <DialogTitle>{exporting ? m.thread_draft_export() : m.thread_draft_clear()}</DialogTitle>
          <DialogDescription>
            {exporting
              ? m.thread_draft_export_hint()
              : mode === 'clear-editor'
                ? m.thread_draft_clear_editor_warning()
                : m.thread_draft_clear_warning()}
          </DialogDescription>
        </DialogHeader>
        {exporting && (
          <Textarea
            ref={exportField}
            aria-label={m.thread_draft_export_hint()}
            onFocus={(event) => event.currentTarget.select()}
            className="min-h-40 w-full min-w-0"
            readOnly
            value={text}
          />
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {copied && <p role="status">{m.thread_draft_copied()}</p>}
          <Button ref={cancel} type="button" variant="outline" className={action} onClick={onClose}>
            {exporting ? m.thread_draft_close() : m.action_cancel()}
          </Button>
          {exporting ? (
            <Button
              type="button"
              className={action}
              onClick={async () => {
                if (signal.aborted) return;
                try {
                  await navigator.clipboard.writeText(text);
                  if (!signal.aborted) setCopied(true);
                } catch {
                  if (!signal.aborted) {
                    exportField.current?.focus();
                    exportField.current?.select();
                  }
                }
              }}
            >
              {m.thread_draft_copy()}
            </Button>
          ) : (
            <Button type="button" variant="destructive" className={action} onClick={onClear}>
              {m.thread_draft_clear()}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
