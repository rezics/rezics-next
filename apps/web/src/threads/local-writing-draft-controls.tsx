import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { documentText, type DocumentSnapshot } from '@rezics/document';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import {
  BrowserWritingStore,
  LocalWritingDraft,
  prepareWriting,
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

function useWritingRecovery<T extends WritingVisit>(input: T) {
  const latest = useRef(input);
  latest.current = input;
  const scopeKey = JSON.stringify([input.actor, input.scope]);
  const [generation, setGeneration] = useState(0);
  const [bound, setBound] = useState<{ key: string; draft: LocalWritingDraft } | null>(null);
  useLayoutEffect(() => {
    if (!input.actor || !input.scope || !input.admitted || !input.current()) {
      setBound(null);
      return;
    }
    const owner = new AbortController();
    const signal = input.signal ? AbortSignal.any([owner.signal, input.signal]) : owner.signal;
    const draft = new LocalWritingDraft(
      () => new BrowserWritingStore(window.localStorage),
      input.actor,
      input.scope,
      () =>
        latest.current.current() &&
        latest.current.admitted &&
        JSON.stringify([latest.current.actor, latest.current.scope]) === scopeKey,
      signal,
    );
    setBound({ key: scopeKey, draft });
    draft.load();
    // Another tab may have changed exact revisions. Retire instead of silently clobbering its writing.
    const storageChanged = (event: StorageEvent) => {
      if (event.key !== null && !event.key.startsWith('rezics:private-writing:v1')) return;
      owner.abort();
      if (input.scope?.kind === 'publication') setBound({ key: scopeKey, draft });
    };
    window.addEventListener('storage', storageChanged);
    return () => {
      window.removeEventListener('storage', storageChanged);
      owner.abort();
    };
  }, [scopeKey, input.signal, input.admitted, generation]);
  const draft = bound?.key === scopeKey && input.admitted && input.current() ? bound.draft : null;
  return { latest, draft, setGeneration };
}

/** Only the admitted editor can enable browser saving. */
export function useLocalWritingDraft(
  input: WritingVisit & {
    signal: AbortSignal;
    title: string;
    body: DocumentSnapshot;
    suspended: boolean;
  },
) {
  const { latest, draft, setGeneration } = useWritingRecovery(input);
  const read = () => prepareWriting(latest.current.title, latest.current.body);
  useLayoutEffect(() => {
    if (!draft) return;
    if (input.suspended) draft.cancel();
    else draft.schedule(read);
  }, [draft, input.title, input.body, input.suspended]);
  const retryRead = () => {
    if (draft?.signal.aborted && latest.current.current() && latest.current.admitted && !latest.current.suspended)
      setGeneration((value) => value + 1);
  };
  return { draft, read, retryRead };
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

export function LocalWritingDraftControls({
  draft,
  read,
  live,
  suspended,
  restoreDisabled,
  onRestore,
  hasLiveWriting,
  publication = false,
  quickReply = false,
}: {
  publication?: boolean;
  quickReply?: boolean;
  draft: LocalWritingDraft;
  read: () => WritingPayload;
  live: () => { title: string; body: DocumentSnapshot };
  suspended: boolean;
  restoreDisabled: boolean;
  onRestore: (payload: WritingPayload) => void;
  hasLiveWriting: boolean;
}) {
  const state = useSyncExternalStore(draft.subscribe, draft.snapshot, draft.snapshot);
  const exportId = useId();
  const host = useRef<HTMLDivElement>(null);
  const exportField = useRef<HTMLTextAreaElement>(null);
  const [exportText, setExportText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState<{
    draft: LocalWritingDraft;
    revision: string;
    title: string;
    body: DocumentSnapshot;
  } | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  useRedaction(host, draft);
  useLayoutEffect(() => {
    if (exportText === null) return;
    exportField.current?.focus();
    exportField.current?.select();
  }, [exportText]);
  const details = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    if (details.current && (state.preview || state.issue || state.replacement)) details.current.open = true;
  }, [state.preview, state.issue, state.replacement]);
  const blocked = suspended || state.pending;
  const preview = state.preview;
  const unavailable = state.issue !== null;
  const showRecovery = preview || unavailable || state.replacement || state.enabled || state.saved;
  const canRestore = !blocked && !restoreDisabled && !unavailable && preview?.state === 'unsent';
  const reviewed = (current: ReturnType<typeof live>) =>
    confirmRestore?.draft === draft &&
    confirmRestore.revision === preview?.revision &&
    confirmRestore.title === current.title &&
    confirmRestore.body === current.body;
  // The composer can replace its live snapshot independently of the saved browser revision.
  useLayoutEffect(() => {
    if (confirmRestore && (!canRestore || !hasLiveWriting || !reviewed(live()))) setConfirmRestore(null);
  });
  const exportLive = () => {
    if (draft.signal.aborted) return;
    const current = live();
    setCopied(false);
    // Safe plain text remains available even if schema/storage validation failed.
    setExportText(`${current.title}${current.title ? '\n\n' : ''}${documentText(current.body)}`);
  };
  const restore = () => {
    if (!canRestore || !preview || draft.signal.aborted) return;
    const current = live();
    if (hasLiveWriting && !reviewed(current)) {
      setConfirmRestore({ draft, revision: preview.revision, ...current });
      return;
    }
    const payload = draft.restore();
    if (payload) {
      setConfirmRestore(null);
      onRestore(payload);
    }
  };
  const controls = (
    <>
      {!(publication && preview) && <p>{m.thread_draft_privacy()}</p>}
      {(publication ? state.pending : blocked) ? <p role="status">{m.thread_draft_unknown()}</p> : null}
      {preview ? (
        <section className="min-w-0 space-y-2" aria-label={m.thread_draft_preview()}>
          <SavedWritingText preview={preview} />
          {confirmRestore ? <p role="alert">{m.thread_draft_replace_live()}</p> : null}
          <div className="flex min-w-0 flex-wrap gap-2">
            <Button type="button" className={action} disabled={!canRestore} onClick={restore}>
              {confirmRestore ? m.thread_draft_confirm_restore() : m.thread_draft_restore()}
            </Button>
            {confirmRestore ? (
              <Button type="button" variant="outline" className={action} onClick={() => setConfirmRestore(null)}>
                {m.thread_portable_keep()}
              </Button>
            ) : null}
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
      ) : (
        <div className="flex min-w-0 flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className={action}
            disabled={blocked || unavailable}
            onClick={() => (state.enabled ? draft.pause() : draft.enable(read))}
          >
            {state.enabled ? m.thread_draft_pause() : m.thread_draft_save()}
          </Button>
          {state.saved ? (
            <Button
              type="button"
              variant="outline"
              className={action}
              disabled={blocked}
              onClick={() => draft.discard()}
            >
              {m.thread_draft_discard()}
            </Button>
          ) : null}
        </div>
      )}
      {state.saved && !state.pending ? (
        <p role="status">
          {state.enabled
            ? m.thread_draft_saved({ date: date(state.saved.updated) })
            : m.thread_draft_dated({ date: date(state.saved.updated) })}
        </p>
      ) : null}
      {state.replacement ? (
        <div className="space-y-2" role="alert">
          <p>{m.thread_draft_eviction({ date: date(state.replacement.updated) })}</p>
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
      ) : null}
      {unavailable ? (
        <div className="space-y-2" role="alert">
          <p>
            {state.issue === 'limit'
              ? m.thread_draft_limit()
              : state.issue === 'version' || state.issue === 'document'
                ? m.thread_draft_version()
                : m.thread_draft_storage_error()}
          </p>
          <Button
            type="button"
            variant="outline"
            className={action}
            disabled={blocked || Boolean(preview)}
            onClick={() => draft.retry(read)}
          >
            {m.thread_draft_retry()}
          </Button>
          <Button
            type="button"
            variant="outline"
            className={action}
            disabled={blocked}
            onClick={() => setConfirmDiscard(true)}
          >
            {m.thread_draft_reset()}
          </Button>
          {confirmDiscard ? (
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
          ) : null}
        </div>
      ) : null}
      <Button type="button" variant="ghost" className={action} onClick={exportLive}>
        {m.thread_draft_export()}
      </Button>
      {exportText !== null ? (
        <div className="min-w-0 space-y-2">
          <label className="block" htmlFor={exportId}>
            {m.thread_draft_export_hint()}
          </label>
          <Textarea ref={exportField} id={exportId} className="min-h-32 w-full min-w-0" readOnly value={exportText} />
          <Button
            type="button"
            variant="outline"
            className={action}
            onClick={async () => {
              const owner = draft.signal;
              if (owner.aborted) return;
              try {
                await navigator.clipboard.writeText(exportText);
                if (!owner.aborted) setCopied(true);
              } catch {
                if (!owner.aborted) {
                  exportField.current?.focus();
                  exportField.current?.select();
                }
              }
            }}
          >
            {m.thread_draft_copy()}
          </Button>
          <Button type="button" variant="ghost" className={action} onClick={() => setExportText(null)}>
            {m.thread_draft_close()}
          </Button>
          {copied ? <p role="status">{m.thread_draft_copied()}</p> : null}
        </div>
      ) : null}
    </>
  );
  return (
    <div
      ref={host}
      hidden={draft.signal.aborted || (quickReply && !showRecovery)}
      className={`min-w-0 space-y-3 text-sm [overflow-wrap:anywhere] ${publication && preview ? 'border-b pb-3' : 'mt-4 border-t pt-3'}`}
      aria-label={m.thread_draft_heading()}
    >
      {publication ? (
        <details ref={details}>
          <NativeDisclosureSummary className="min-h-11 cursor-pointer content-center font-medium">
            {m.thread_draft_heading()}
            {state.saved && !state.pending ? ` · ${m.thread_draft_dated({ date: date(state.saved.updated) })}` : null}
          </NativeDisclosureSummary>
          <div className="mt-2 space-y-3 leading-relaxed">
            {!preview && <p>{m.rw_drafts_browser_scope()}</p>}
            {controls}
            {preview && <p className="text-muted-foreground">{m.rw_drafts_browser_scope()}</p>}
          </div>
        </details>
      ) : (
        <>
          <h3 className="font-medium">{m.thread_draft_heading()}</h3>
          {controls}
        </>
      )}
    </div>
  );
}
